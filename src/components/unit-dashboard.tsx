"use client";
import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, BarChart3, RotateCw } from "lucide-react";
import {
  derived,
  fieldKey,
  formatDate,
  formatDay,
  formatNumber,
  formatRate,
} from "@/lib/forms";
import type { Assignment, Bootstrap } from "@/lib/types";
import { ValuesMatrix, allVehicleValues } from "./vehicle-report";

/** Nhãn tháng ngắn theo tháng cuối của khoảng số liệu, ví dụ "T12/26". */
function monthLabel(a: Assignment) {
  const [, m, y] = formatDay(a.period.endAt).split("/");
  return `T${Number(m)}/${y.slice(-2)}`;
}
function summary(a: Assignment) {
  const all = allVehicleValues(a.report!.values);
  const d = derived(all, "oto");
  return {
    total: d.total ?? 0,
    fee: all[fieldKey("oto", "lephi")] ?? 0,
    dvcRate: d.dvcRate,
    vneidRate: d.vneidRate,
    fines: all[fieldKey("oto", "xp_th")] ?? 0,
    fineMoney: all[fieldKey("oto", "xp_tien")] ?? 0,
    dvc: all[fieldKey("oto", "dvc")] ?? 0,
    vneid: all[fieldKey("oto", "vneid")] ?? 0,
  };
}
function money(value: number) {
  if (value >= 1e9)
    return `${(value / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`;
  if (value >= 1e6)
    return `${(value / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  return value.toLocaleString("vi-VN");
}
/** Nhãn thay đổi so với kỳ trước; null khi không so sánh được. */
function Delta({
  now,
  before,
  rate = false,
}: {
  now: number | null;
  before: number | null | undefined;
  rate?: boolean;
}) {
  if (now == null || before == null) return null;
  if (rate) {
    const diff = Math.round((now - before) * 1000) / 10;
    if (!diff) return <em className="delta flat">Không đổi</em>;
    return (
      <em className={`delta ${diff > 0 ? "up" : "down"}`}>
        {diff > 0 ? "+" : ""}
        {diff.toLocaleString("vi-VN")} điểm %
        {diff > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
      </em>
    );
  }
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return <em className="delta flat">Không đổi</em>;
  return (
    <em className={`delta ${pct > 0 ? "up" : "down"}`}>
      {pct > 0 ? "+" : ""}
      {pct}%
      {pct > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
    </em>
  );
}

export default function UnitDashboard({
  data,
  initialId,
  refresh,
}: {
  data: Bootstrap;
  initialId?: string | null;
  refresh: () => Promise<void>;
}) {
  // Kỳ đã gửi số liệu, cũ → mới để vẽ xu hướng.
  const reported = useMemo(
    () =>
      (data.assignments || [])
        .filter((a) => a.report)
        .sort(
          (x, y) =>
            new Date(x.period.endAt).getTime() -
            new Date(y.period.endAt).getTime(),
        ),
    [data.assignments],
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    initialId && reported.some((a) => a.id === initialId)
      ? initialId
      : (reported.at(-1)?.id ?? null),
  );
  const index = reported.findIndex((a) => a.id === selectedId);
  const current = reported[index];
  const previous = index > 0 ? reported[index - 1] : undefined;
  const now = current ? summary(current) : null;
  const before = previous ? summary(previous) : null;
  const trend = reported.slice(-12);
  const max = Math.max(1, ...trend.map((a) => summary(a).total));
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            {data.me.unit?.code} · SỐ LIỆU CỦA ĐƠN VỊ
          </div>
          <h1>Dashboard đơn vị</h1>
          <p>{data.me.unit?.name}</p>
        </div>
        <div className="actions">
          {!!reported.length && (
            <select
              className="period-select"
              value={selectedId ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              aria-label="Chọn kỳ báo cáo"
            >
              {[...reported].reverse().map((a) => (
                <option key={a.id} value={a.id}>
                  {a.period.title}
                </option>
              ))}
            </select>
          )}
          <button className="button secondary" onClick={() => refresh()}>
            <RotateCw size={16} />
            Làm mới
          </button>
        </div>
      </div>
      {!current || !now ? (
        <div className="empty card">
          <BarChart3 size={34} />
          <h3>Chưa có số liệu đã gửi</h3>
          <p>
            Sau khi gửi báo cáo (gửi tạm hoặc nộp đủ), số liệu của đơn vị sẽ
            hiện ở đây.
          </p>
        </div>
      ) : (
        <>
          <div className="stats five">
            {[
              {
                label: "Tổng hồ sơ",
                value: formatNumber(now.total),
                delta: <Delta now={now.total} before={before?.total} />,
                text: "4 loại xe",
              },
              {
                label: "Lệ phí",
                value: money(now.fee),
                delta: <Delta now={now.fee} before={before?.fee} />,
                text: "đồng",
              },
              {
                label: "Tỷ lệ dịch vụ công",
                value: formatRate(now.dvcRate),
                delta: (
                  <Delta now={now.dvcRate} before={before?.dvcRate} rate />
                ),
                text: `${formatNumber(now.dvc)} trường hợp`,
              },
              {
                label: "Tỷ lệ đánh giá VNeID",
                value: formatRate(now.vneidRate),
                delta: (
                  <Delta now={now.vneidRate} before={before?.vneidRate} rate />
                ),
                text: `${formatNumber(now.vneid)} hồ sơ đánh giá`,
              },
              {
                label: "Xử phạt",
                value: formatNumber(now.fines),
                delta: <Delta now={now.fines} before={before?.fines} />,
                text: `trường hợp · ${money(now.fineMoney)} đ`,
              },
            ].map((k) => (
              <div className="card stat-card kpi-delta" key={k.label}>
                <span>{k.label}</span>
                <div className="kpi-line">
                  <strong>{k.value}</strong>
                  {k.delta}
                </div>
                <small>{k.text}</small>
              </div>
            ))}
          </div>
          <p className="kpi-note">
            {previous
              ? `So sánh với ${previous.period.title}.`
              : "Chưa có kỳ trước để so sánh."}{" "}
            Trạng thái:{" "}
            <strong>
              {current.report!.status === "COMPLETE"
                ? "Đã nộp đủ"
                : "Gửi tạm"}
            </strong>{" "}
            · phiên bản v{current.report!.version} · cập nhật{" "}
            {formatDate(current.report!.updatedAt)}
          </p>
          <div className="unit-dash-grid">
            <section className="card unit-trend">
              <header>
                <h2>Tổng hồ sơ theo kỳ</h2>
                <p>Bấm vào cột để xem chi tiết kỳ đó</p>
              </header>
              <div className="trend-chart" role="list">
                {trend.map((a) => {
                  const total = summary(a).total;
                  const active = a.id === selectedId;
                  return (
                    <button
                      key={a.id}
                      role="listitem"
                      className={`trend-bar ${active ? "active" : ""}`}
                      onClick={() => setSelectedId(a.id)}
                      title={`${a.period.title}: ${formatNumber(total)} hồ sơ`}
                      aria-label={`${a.period.title}: ${formatNumber(total)} hồ sơ`}
                    >
                      <span className="trend-value">{formatNumber(total)}</span>
                      <span className="trend-track">
                        <span
                          className="trend-fill"
                          style={{ height: `${(total / max) * 100}%` }}
                        />
                      </span>
                      <span className="trend-label">{monthLabel(a)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="card unit-notes">
              <header>
                <h2>Thông tin kỳ</h2>
              </header>
              <dl>
                <div>
                  <dt>Khoảng số liệu</dt>
                  <dd>
                    {formatDay(current.period.startAt)} —{" "}
                    {formatDay(current.period.endAt)}
                  </dd>
                </div>
                <div>
                  <dt>Người nhập</dt>
                  <dd>
                    {current.report!.reporterName} ·{" "}
                    {current.report!.reporterPhone}
                  </dd>
                </div>
                <div>
                  <dt>Giải trình số liệu</dt>
                  <dd>{current.report!.notes?.highlights || "—"}</dd>
                </div>
                <div>
                  <dt>Khó khăn, kiến nghị</dt>
                  <dd>{current.report!.notes?.difficulties || "—"}</dd>
                </div>
              </dl>
            </section>
          </div>
          <section className="card unit-matrix">
            <header>
              <h2>Số liệu đã nhập · {current.period.title}</h2>
              <p>Theo loại xe; dòng tô nền được tính tự động</p>
            </header>
            <ValuesMatrix values={current.report!.values} />
          </section>
        </>
      )}
    </>
  );
}
