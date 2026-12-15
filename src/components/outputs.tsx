"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, CalendarRange, RotateCw, Table2 } from "lucide-react";
import { api } from "@/lib/client";
import { formatDay } from "@/lib/forms";
import { formatCell, type OutputTable } from "@/lib/outputs";
import type { Period } from "@/lib/types";

export type OutputScope = "dept" | "commune" | "province";
interface Result {
  label: string;
  from: string;
  to: string;
  periods: {
    id: string;
    title: string;
    kind: string;
    startAt: string;
    endAt: string;
    assigned: number;
    complete: number;
    draft: number;
  }[];
  reports: { dept: number; commune: number };
  tables: OutputTable[];
}
const today = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const daysAgo = (n: number) =>
  new Date(Date.now() + 7 * 3600000 - n * 86400000).toISOString().slice(0, 10);

/** Ba biểu đầu ra (A4:Z11, A16:E21, A24:L48) của một phạm vi, kèm tải Excel 3 sheet. */
export default function Outputs({
  scope,
  periods,
  notify,
  allowRange,
  rangeOnly = false,
}: {
  scope: OutputScope;
  periods: Period[];
  notify: (message: string) => void;
  allowRange: boolean;
  rangeOnly?: boolean;
}) {
  // Mặc định chọn kỳ đã có số liệu gần nhất (kỳ đã mở, khoảng số liệu kết thúc muộn nhất).
  const sorted = useMemo(
    () =>
      [...periods].sort(
        (a, b) => new Date(b.endAt).getTime() - new Date(a.endAt).getTime(),
      ),
    [periods],
  );
  const initial =
    sorted.find((p) => new Date(p.opensAt) <= new Date()) ?? sorted[0];
  const [periodId, setPeriodId] = useState(
    rangeOnly ? "" : initial?.id ?? "",
  );
  const [from, setFrom] = useState(daysAgo(30)),
    [to, setTo] = useState(today()),
    [drafts, setDrafts] = useState(false),
    [result, setResult] = useState<Result | null>(null),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0);
  const range = rangeOnly || (allowRange && periodId === "");
  const query = useMemo(() => {
    const q = new URLSearchParams({ scope, drafts: String(drafts) });
    if (range) {
      q.set("from", from);
      q.set("to", to);
    } else if (periodId) q.set("periodId", periodId);
    return q.toString();
  }, [scope, drafts, range, from, to, periodId]);
  const ready = range ? !!from && !!to : !!periodId;
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoading(true);
    api(`/api/admin/outputs?${query}`)
      .then((value) => alive && setResult(value))
      .catch((e) => {
        if (alive) {
          setResult(null);
          notify(e.message);
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [query, ready, revision, notify]);

  const weeks = result?.periods.filter((p) => p.kind === "WEEK") ?? [];
  const months = result?.periods.filter((p) => p.kind === "MONTH") ?? [];
  return (
    <>
      <section className="card analytics-filters outputs-filters">
        {!rangeOnly && (
          <label>
            {scope === "dept" ? "Kỳ báo cáo tuần" : "Kỳ báo cáo tháng"}
            <select value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              {!sorted.length && (
                <option value="" disabled>
                  Chưa có kỳ
                </option>
              )}
              {sorted.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
              {allowRange && <option value="">Khoảng thời gian tự chọn…</option>}
            </select>
          </label>
        )}
        {range && (
          <>
            <label>
              Từ ngày
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              Đến ngày
              <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </label>
          </>
        )}
        <label className="check-row">
          <input type="checkbox" checked={drafts} onChange={(e) => setDrafts(e.target.checked)} />
          Bao gồm bản gửi tạm
        </label>
        <div className="actions">
          <button
            className="button secondary"
            onClick={() => setRevision((v) => v + 1)}
            disabled={loading || !ready}
          >
            <RotateCw size={16} />
            Làm mới
          </button>
          {ready && (
            <a className="button" href={`/api/admin/outputs?${query}&format=xlsx`}>
              <ArrowDownToLine size={16} />
              Tải Excel 3 biểu
            </a>
          )}
        </div>
      </section>
      {!ready ? (
        <div className="card empty">
          <Table2 size={32} />
          <h3>Chưa có kỳ báo cáo</h3>
          <p>
            {scope === "dept"
              ? "Lưu lịch tuần cấp phòng trong mục Kỳ báo cáo, hoặc chọn khoảng thời gian tự chọn."
              : "Lưu lịch tháng xã phường trong mục Kỳ báo cáo."}
          </p>
        </div>
      ) : loading && !result ? (
        <div className="card empty" role="status">
          Đang tổng hợp số liệu…
        </div>
      ) : (
        result && (
          <>
            <div className="output-coverage card">
              <CalendarRange size={18} />
              <div>
                <strong>
                  Số liệu {result.label}
                </strong>
                <span>
                  {scope === "province"
                    ? `${months[0]?.title ?? "Kỳ tháng"} của xã phường + ${weeks.length} kỳ tuần cấp phòng chốt trong tháng`
                    : `${result.periods.length} kỳ ${scope === "dept" ? "tuần" : "tháng"}`}
                  {" · "}
                  {result.reports.dept + result.reports.commune} báo cáo
                  {drafts ? " (gồm bản gửi tạm)" : " đã nộp đủ"}
                </span>
                {!!result.periods.length && (
                  <div className="coverage-chips">
                    {result.periods.map((p) => (
                      <span
                        key={p.id}
                        className={`chip ${p.kind === "WEEK" ? "week" : "month"}`}
                        title={`${formatDay(p.startAt)} – ${formatDay(p.endAt)}`}
                      >
                        {p.title}
                        <b>
                          {p.complete}/{p.assigned}
                        </b>
                      </span>
                    ))}
                  </div>
                )}
                {scope === "dept" && (
                  <small>Biểu tổng hợp riêng cấp phòng: các cột, dòng của xã phường để trống.</small>
                )}
                {scope === "commune" && (
                  <small>Biểu tổng hợp riêng xã phường: các cột, dòng của cấp phòng để trống.</small>
                )}
                {!result.periods.length && (
                  <small>Không có kỳ nào kết thúc trong khoảng này.</small>
                )}
              </div>
            </div>
            {result.tables.map((t) => (
              <OutputTableView key={t.key} table={t} />
            ))}
          </>
        )
      )}
    </>
  );
}

function OutputTableView({ table }: { table: OutputTable }) {
  const covered = new Set<string>();
  const spans = new Map<string, { rowSpan: number; colSpan: number }>();
  for (const [r1, c1, r2, c2] of table.merges) {
    spans.set(`${r1}:${c1}`, { rowSpan: r2 - r1 + 1, colSpan: c2 - c1 + 1 });
    for (let r = r1; r <= r2; r++)
      for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(`${r}:${c}`);
  }
  return (
    <section className="card output-table">
      <div className="output-title">
        <h2>{table.sheet}</h2>
        <span>{table.title}</span>
      </div>
      <div className="table-scroll">
        <table className={`out-${table.key}`}>
          <thead>
            {table.header.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) =>
                  covered.has(`${r}:${c}`) ? null : (
                    <th key={c} {...(spans.get(`${r}:${c}`) ?? {})}>
                      {cell}
                    </th>
                  ),
                )}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i} className={table.strong.includes(i) ? "strong" : ""}>
                {row.map((cell, c) => (
                  <td key={c} className={table.formats[c] === "text" ? "text" : "num"}>
                    {formatCell(cell, table.formats[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
