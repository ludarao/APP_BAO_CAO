"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { CalendarDays, MapPin, RefreshCw } from "lucide-react";
import { api } from "@/lib/client";
import { campaignDay, MAX_COUNT, vietnamDay } from "@/lib/campaign";
import { campaignBaselineDay, previousCampaignDay } from "@/lib/campaign-dashboard";
import type { CampaignComparisonInput, CampaignDashboardRow } from "@/lib/campaign-dashboard";
import styles from "./campaign-dashboard.module.css";

const endpoint = "/api/admin/campaign";
const integers = new Intl.NumberFormat("vi-VN");
const percentages = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 2 });
const format = (value: number | null) => value === null ? "—" : integers.format(value);
const signed = (value: number) => (value > 0 ? "+" : "") + format(value);
const dateLabel = (day: string) => day.split("-").reverse().join("/");
const baselineLabel = dateLabel(campaignBaselineDay).slice(0, 5);
type ComparisonField = CampaignComparisonInput["field"];
type View = "comparison" | "targets";

export default function CampaignDashboard() {
  const [day, setDay] = useState("");
  const [view, setView] = useState<View>("comparison");
  const selected = campaignDay.safeParse(day);
  useEffect(() => setDay(vietnamDay()), []);
  return (
    <div className={styles.workspace}>
      <header className={styles.header}>
        <div>
          <span><MapPin size={17} /> VNeID · Gia Lai</span>
          <h1>Tổng hợp chiến dịch 15 ngày đêm</h1>
          <p>Kết quả thu nhận và quân số theo từng địa bàn.</p>
        </div>
        <label>
          <span><CalendarDays size={17} /> Ngày báo cáo</span>
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
        </label>
      </header>
      {selected.success
        ? <DailyDashboard key={day} day={day} view={view} setView={setView} />
        : <p>Chọn ngày báo cáo.</p>}
    </div>
  );
}

function DailyDashboard({ day, view, setView }: { day: string; view: View; setView: (view: View) => void }) {
  const [rows, setRows] = useState<CampaignDashboardRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const previousDay = dateLabel(previousCampaignDay(day));
  const read = useCallback(async () => {
    const response: { rows: CampaignDashboardRow[] } = await api(`${endpoint}?day=${encodeURIComponent(day)}`);
    setRows(response.rows);
  }, [day]);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await read();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }, [read]);
  useEffect(() => void refresh(), [refresh]);

  async function save(team: string, field: ComparisonField, value: number | null) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api(endpoint, { day, team, field, value }, "PATCH");
      setNotice(`Đã lưu ${field === "target" ? "chỉ tiêu" : "số ngày trước"} của ${team}.`);
      await refresh();
      return true;
    } catch (cause) {
      setError((cause as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  const busy = loading || saving;
  const reported = rows?.filter((row) => row.received !== null) ?? [];
  const personnel = reported.filter((row) => row.personnel !== null);
  return (
    <>
      <div className={styles.toolbar}>
        <div aria-label="Mục tổng hợp" role="group">
          <button type="button" className={`button ${view === "comparison" ? "" : "secondary"}`} aria-pressed={view === "comparison"}
            onClick={() => setView("comparison")}>Kết quả theo địa bàn</button>
          <button type="button" className={`button ${view === "targets" ? "" : "secondary"}`} aria-pressed={view === "targets"}
            onClick={() => setView("targets")}>Nhập chỉ tiêu ngày</button>
        </div>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw size={16} /> {loading ? "Đang tải…" : "Làm mới"}
        </button>
      </div>
      {error && <p className="alert warning" role="alert">{error}</p>}
      {notice && <p className="alert success" role="status">{notice}</p>}
      {rows && (view === "comparison" ? (
        <>
          <div className={styles.stats} aria-label="Tổng kết trong ngày">
            <div><span>Tổng thu nhận</span><strong>{format(reported.length ? reported.reduce((sum, row) => sum + (row.received ?? 0), 0) : null)}</strong></div>
            <div><span>Địa bàn có số liệu</span><strong>{format(reported.length)}<small> / {format(rows.length)}</small></strong></div>
            <div><span>Quân số tham gia</span><strong>{format(personnel.length ? personnel.reduce((sum, row) => sum + (row.personnel ?? 0), 0) : null)}</strong>
              <small>{format(personnel.length)} địa bàn có quân số</small></div>
          </div>
          <section className={styles.panel} aria-labelledby="campaign-comparison-title">
            <h2 id="campaign-comparison-title">Kết quả và đối chiếu</h2>
            <p>Ngày {dateLabel(day)} · Đối chiếu ngày {previousDay} và mốc {baselineLabel}</p>
            <div className={styles.table}>
              <table>
                <thead><tr>
                  <th scope="col">Địa bàn</th><th scope="col">Thu nhận trong ngày</th><th scope="col">So với ngày trước</th>
                  <th scope="col">So với chỉ tiêu</th><th scope="col">So với mốc {baselineLabel}</th><th scope="col">Quân số</th>
                </tr></thead>
                <tbody>{rows.map((row) => (
                  <ComparisonRow key={row.key} row={row} previousDay={previousDay} disabled={busy}
                    onSave={(value) => save(row.team, "previousReceived", value)} />
                ))}</tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <section className={styles.panel} aria-labelledby="campaign-targets-title">
          <h2 id="campaign-targets-title">Chỉ tiêu ngày {dateLabel(day)}</h2>
          <p>Nhập chỉ tiêu riêng cho từng địa bàn. Để trống nếu chưa giao chỉ tiêu.</p>
          <div className={styles.targetList}>
            {rows.map((row) => (
              <div className={styles.targetRow} key={row.key}>
                <div>
                  <strong>{row.team}</strong>
                  {row.targetOverride === null && row.target !== null && <small>Chỉ tiêu theo báo cáo Word · {format(row.target)}</small>}
                </div>
                <NumberEditor label={`Chỉ tiêu ngày của ${row.team}`} value={row.targetOverride} disabled={busy}
                  onSave={(value) => save(row.team, "target", value)} />
              </div>
            ))}
          </div>
          <NewTarget disabled={busy} onSave={(team, value) => save(team, "target", value)} />
        </section>
      ))}
    </>
  );
}

function ComparisonRow({ row, previousDay, disabled, onSave }: {
  row: CampaignDashboardRow;
  previousDay: string;
  disabled: boolean;
  onSave: (value: number | null) => Promise<boolean>;
}) {
  const delta = row.received !== null && row.previousReceived !== null
    ? row.received - row.previousReceived : null;
  const targetDelta = row.received !== null && row.target !== null
    ? row.received - row.target : null;
  const targetRate = targetDelta !== null && row.target !== null && row.target > 0
    ? ` (${percentages.format(Math.abs(targetDelta) / row.target)})` : "";
  const baselineDelta = row.received !== null && row.baselineReceived !== null
    ? row.received - row.baselineReceived : null;
  return (
    <tr>
      <th scope="row">{row.team}</th>
      <td>
        <strong className={styles.received}>{format(row.received)}</strong>
        {row.received === null && <small>Chưa gửi</small>}
        {row.receivedFromReference && <small>Theo báo cáo Word</small>}
      </td>
      <td className={styles.previous}>
        <strong>{format(row.previousReceived)}</strong>
        {row.previousFromReference && <small>Theo báo cáo Word</small>}
        {delta !== null && (
          <small className={delta < 0 ? styles.below : styles.above}>
            {signed(delta)} trường hợp
            {row.previousReceived !== null && row.previousReceived > 0
              && ` (${delta > 0 ? "+" : ""}${percentages.format(delta / row.previousReceived)})`}
          </small>
        )}
        {!row.previousReported && (
          <NumberEditor label={`Số ngày ${previousDay} của ${row.team}`} value={row.previousOverride} disabled={disabled}
            onSave={onSave} />
        )}
      </td>
      <td>
        {row.target === null ? <small>Chưa đặt chỉ tiêu</small> : <strong>Chỉ tiêu {format(row.target)}</strong>}
        {row.received !== null && row.target !== null && row.target > 0 && <small>Đạt {percentages.format(row.received / row.target)}</small>}
        {targetDelta !== null && <small className={targetDelta < 0 ? styles.below : styles.above}>
          {targetDelta > 0 ? `Vượt ${format(targetDelta)} trường hợp${targetRate}`
            : targetDelta < 0 ? `Thiếu ${format(-targetDelta)} trường hợp${targetRate}` : "Đủ chỉ tiêu"}
        </small>}
      </td>
      <td>
        <strong>{format(row.baselineReceived)}</strong>
        {baselineDelta !== null && <small className={baselineDelta < 0 ? styles.below : styles.above}>
          {signed(baselineDelta)} trường hợp
        </small>}
      </td>
      <td>
        <strong>{format(row.personnel)}</strong>
        {row.personnelDetails && <details><summary>Thành phần</summary><small>{row.personnelDetails}</small></details>}
      </td>
    </tr>
  );
}

function NumberEditor({ label, value, disabled, onSave }: {
  label: string;
  value: number | null;
  disabled: boolean;
  onSave: (value: number | null) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value?.toString() ?? "";
  const next = text === "" ? null : Number(text);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && next !== value && await onSave(next)) setDraft(null);
  }
  return (
    <form className={styles.editor} onSubmit={submit}>
      <input type="number" inputMode="numeric" min={0} max={MAX_COUNT} step={1} value={text} disabled={disabled}
        placeholder="Nhập số" aria-label={label} onChange={(event) => setDraft(event.target.value)} />
      <button type="submit" className="button secondary small" disabled={disabled || next === value} aria-label={`Lưu ${label.toLowerCase()}`}>Lưu</button>
    </form>
  );
}

function NewTarget({ disabled, onSave }: {
  disabled: boolean; onSave: (team: string, value: number) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && name.trim() && target !== "" && await onSave(name.trim(), Number(target))) {
      setName("");
      setTarget("");
    }
  }
  return (
    <details className={styles.newTarget}>
      <summary>Thêm địa bàn khác</summary>
      <form onSubmit={submit}>
        <label>Tên địa bàn<input value={name} required maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
        <label>Chỉ tiêu ngày<input type="number" value={target} required min={0} max={MAX_COUNT} step={1}
          inputMode="numeric" onChange={(event) => setTarget(event.target.value)} /></label>
        <button type="submit" className="button secondary" disabled={disabled}>Lưu chỉ tiêu</button>
      </form>
    </details>
  );
}
