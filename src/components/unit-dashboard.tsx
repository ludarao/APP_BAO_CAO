"use client";
import { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  CircleCheckBig,
  Clock3,
  FileStack,
  Gavel,
  Globe,
  RotateCw,
  Wallet,
} from "lucide-react";
import {
  defaultForm,
  formOfPeriod,
  roleValue,
  type FormDef,
} from "@/lib/form-def";
import {
  formatDate,
  formatDay,
  formatNumber,
  formatMoneyShort,
  formatRate,
  vehicles,
} from "@/lib/forms";
import type { Assignment, Bootstrap } from "@/lib/types";
import { ValuesMatrix } from "./vehicle-report";
import { Gauge, KpiTile, RecordColumns, VehicleCards } from "./admin-charts";

/** Nhãn tháng ngắn theo tháng cuối của khoảng số liệu, ví dụ "T12/26". */
function monthLabel(a: Assignment) {
  const [d, m, y] = formatDay(a.period.endAt).split("/");
  // Kỳ tuần ghi ngày chốt, ví dụ "18/12".
  if (a.period.kind === "WEEK") return `${Number(d)}/${Number(m)}`;
  return `T${Number(m)}/${y.slice(-2)}`;
}
const formOf = (a: Assignment): FormDef => formOfPeriod(a.period) ?? defaultForm;
/** Chỉ số chính của một kỳ, đọc theo vai trò trong biểu của kỳ đó. */
function summary(a: Assignment) {
  const form = formOf(a);
  const v = a.report!.values;
  const r = (role: Parameters<typeof roleValue>[2]) => roleValue(form, v, role, "all");
  return {
    total: r("total") ?? 0,
    fee: r("fee") ?? 0,
    dvcRate: r("dvcRate"),
    vneidRate: r("vneidRate"),
    fines: r("penaltyCount") ?? 0,
    fineMoney: r("penaltyMoney") ?? 0,
    dvc: r("dvcTotal") ?? 0,
  };
}
const money = (value: number) => formatMoneyShort(value);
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
          <div className="kpi-tiles">
            {current.report!.status === "COMPLETE" ? (
              <KpiTile
                icon={<CircleCheckBig size={18} />}
                tone="green"
                label="Trạng thái"
                value="Đã nộp đủ"
                sub={`v${current.report!.version} · ${formatDate(current.report!.updatedAt)}`}
              />
            ) : (
              <KpiTile
                icon={<Clock3 size={18} />}
                tone="orange"
                label="Trạng thái"
                value="Gửi tạm"
                sub={`v${current.report!.version} · ${formatDate(current.report!.updatedAt)}`}
              />
            )}
            <KpiTile
              icon={<FileStack size={18} />}
              tone="blue"
              label="Tổng hồ sơ"
              value={
                <>
                  {formatNumber(now.total)}
                  <small>hồ sơ</small>
                </>
              }
              sub="4 loại xe"
            >
              <Delta now={now.total} before={before?.total} />
            </KpiTile>
            <KpiTile
              icon={<Globe size={18} />}
              tone="aqua"
              label="Tỷ lệ DVC"
              value={formatRate(now.dvcRate)}
              sub={`${formatNumber(now.dvc)} hồ sơ qua DVC`}
            >
              <Delta now={now.dvcRate} before={before?.dvcRate} rate />
            </KpiTile>
            <KpiTile
              icon={<BadgeCheck size={18} />}
              tone="violet"
              label="Tỷ lệ VNeID"
              value={formatRate(now.vneidRate)}
              sub={`Trên ${formatNumber(now.dvc)} hồ sơ qua DVC`}
            >
              <Delta now={now.vneidRate} before={before?.vneidRate} rate />
            </KpiTile>
            <KpiTile
              icon={<Gavel size={18} />}
              tone="red"
              label="Xử phạt"
              value={
                <>
                  {formatNumber(now.fines)}
                  <small>trường hợp</small>
                </>
              }
              title={`${formatNumber(now.fineMoney)} đồng`}
              sub={`Số tiền ${money(now.fineMoney)} đ`}
            >
              <Delta now={now.fines} before={before?.fines} />
            </KpiTile>
            <KpiTile
              hero
              icon={<Wallet size={18} />}
              tone="orange"
              label="Tổng lệ phí thu"
              value={`${money(now.fee)} đ`}
              title={`${formatNumber(now.fee)} đồng`}
              sub={vehicles
                .map(
                  (v) =>
                    `${v.short}: ${money(roleValue(formOf(current), current.report!.values, "fee", v.id) ?? 0)}`,
                )
                .join(" · ")}
            >
              <Delta now={now.fee} before={before?.fee} />
            </KpiTile>
          </div>
          <p className="kpi-note">
            {previous
              ? `So sánh với ${previous.period.title}.`
              : "Chưa có kỳ trước để so sánh."}{" "}
            Mũi tên xanh là tăng, đỏ là giảm.
          </p>
          <VehicleCards form={formOf(current)} values={current.report!.values} />
          <div className="chart-row two">
            <section className="card chart-card">
              <header>
                <h2>Tỷ lệ dịch vụ công &amp; VNeID</h2>
                <p>{current.period.title}</p>
              </header>
              <div className="gauges">
                <Gauge
                  value={now.dvcRate}
                  label="Tỷ lệ DVC"
                  sub={`${formatNumber(now.dvc)} / ${formatNumber(now.total)} hồ sơ`}
                />
                <Gauge
                  value={now.vneidRate}
                  label="Tỷ lệ VNeID"
                  sub={`Trên ${formatNumber(now.dvc)} hồ sơ qua DVC`}
                />
              </div>
            </section>
            <section className="card chart-card">
              <header>
                <h2>Cơ cấu hồ sơ theo loại xe</h2>
                <p>Tổng hồ sơ chia theo nghiệp vụ</p>
              </header>
              <RecordColumns form={formOf(current)} totals={current.report!.values} />
            </section>
          </div>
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
                  <dd>{current.report!.reporterName}</dd>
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
            <ValuesMatrix form={formOf(current)} values={current.report!.values} />
          </section>
        </>
      )}
    </>
  );
}
