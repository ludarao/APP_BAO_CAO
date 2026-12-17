"use client";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpDown,
  BadgeCheck,
  BarChart3,
  Building2,
  CircleCheckBig,
  FileStack,
  Gavel,
  Globe,
  RotateCw,
  Wallet,
} from "lucide-react";
import { api } from "@/lib/client";
import {
  formatDate,
  formatDay,
  formatMoneyShort,
  formatNumber,
  formatRate,
} from "@/lib/forms";
import {
  defaultForm,
  roleValue,
  vehicles,
  type FormDef,
  type Role,
  type Values,
  type VehicleId,
} from "@/lib/form-def";
import type { Bootstrap, Period } from "@/lib/types";
import Outputs from "./outputs";
import { ValuesMatrix, VehicleIcon } from "./vehicle-report";
import {
  RankingChart,
  VehicleBars,
  columnValue,
  formatColumn,
  fullColumn,
  isRate,
  unitColumns,
  type ColumnId,
} from "./unit-ranking";
import {
  AttentionList,
  Donut,
  Gauge,
  KpiTile,
  RecordColumns,
  VehicleCards,
} from "./admin-charts";
type Metric = {
  key: string;
  value: number | null;
  contributors: number;
  expected: number;
  missing: number;
};
interface Summary {
  form: FormDef;
  period: { id: string; title: string; startAt: string; endAt: string };
  units: {
    id: string;
    code: string;
    name: string;
    status: "COMPLETE" | "DRAFT" | null;
  }[];
  stats: { assigned: number; complete: number; draft: number; empty: number };
  metrics: Metric[];
  rows: {
    unitId: string;
    code: string;
    name: string;
    status: string;
    values: Values;
  }[];
  sources: string[];
  excluded: string[];
  expectedSources: number;
  refreshedAt: string;
  detail: null | {
    unit: { name: string; code: string };
    dueAt: string;
    report: null | {
      status: string;
      reporterName: string;
      updatedAt: string;
      notes: Record<string, string>;
    };
  };
}
type Scope = "dept" | "commune" | "province";
const scopes: { id: Scope; label: string; hint: string }[] = [
  { id: "dept", label: "Cấp phòng", hint: "Theo kỳ tuần đã giao hoặc khoảng tự chọn" },
  { id: "commune", label: "Xã phường", hint: "Theo kỳ tháng đã giao hoặc khoảng tự chọn" },
  { id: "province", label: "Toàn tỉnh", hint: "Kỳ tháng xã phường + các tuần cấp phòng chốt trong tháng" },
];
/** Số liệu tổng hợp chia ba phạm vi: cấp phòng (tuần), xã phường (tháng), toàn tỉnh (tháng). */
export default function Analytics({
  data,
  notify,
}: {
  data: Bootstrap;
  notify: (message: string) => void;
}) {
  const [scope, setScope] = useState<Scope>("commune"),
    [view, setView] = useState<"dashboard" | "tables">("dashboard");
  const weeks = (data.periods || []).filter((p) => p.kind === "WEEK");
  const months = (data.periods || []).filter((p) => p.kind === "MONTH");
  return (
    <>
      <div className="pf-tabs scope-tabs three" role="tablist" aria-label="Phạm vi tổng hợp">
        {scopes.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={scope === s.id}
            className={`pf-tab ${scope === s.id ? "selected" : ""}`}
            onClick={() => setScope(s.id)}
          >
            <span className="pf-label">{s.label}</span>
            <b>{s.id === "dept" ? weeks.length : months.length}</b>
          </button>
        ))}
      </div>
      {scope === "commune" ? (
        <>
          <div className="pf-tabs view-tabs two" role="tablist" aria-label="Cách xem">
            {(
              [
                ["dashboard", "Dashboard theo kỳ"],
                ["tables", "Biểu đầu ra"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={view === id}
                className={`pf-tab ${view === id ? "selected" : ""}`}
                onClick={() => setView(id)}
              >
                <span className="pf-label">{label}</span>
              </button>
            ))}
          </div>
          {view === "dashboard" ? (
            <CommuneDashboard data={data} periods={months} notify={notify} />
          ) : (
            <Outputs key="commune" scope="commune" periods={months} notify={notify} allowRange />
          )}
        </>
      ) : (
        <>
          <div className="page-heading compact">
            <div>
              <div className="eyebrow">SỐ LIỆU ĐÃ NHẬP</div>
              <h1>{scope === "dept" ? "Tổng hợp cấp phòng" : "Tổng hợp toàn tỉnh"}</h1>
              <p>
                {scope === "dept"
                  ? "Theo từng kỳ tuần đã giao hoặc khoảng thời gian tự chọn. Các mục của xã phường để trống."
                  : "Cộng số liệu kỳ tháng của xã phường với các kỳ tuần cấp phòng có ngày chốt nằm trong khoảng số liệu của tháng đó."}
              </p>
            </div>
          </div>
          <Outputs
            key={scope}
            scope={scope}
            periods={scope === "dept" ? weeks : months}
            notify={notify}
            allowRange={scope === "dept"}
          />
        </>
      )}
    </>
  );
}

function CommuneDashboard({
  data,
  periods,
  notify,
}: {
  data: Bootstrap;
  periods: Period[];
  notify: (message: string) => void;
}) {
  const [periodId, setPeriod] = useState(
    periods.find((p) => p.id === data.selectedId)?.id || periods[0]?.id || "",
  );
  const [unitId, setUnit] = useState(""),
    [drafts, setDrafts] = useState(false),
    [vehicle, setVehicle] = useState<VehicleId | "all">("all"),
    [result, setResult] = useState<Summary | null>(null),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0),
    [sortKey, setSortKey] = useState<ColumnId>("total"),
    [desc, setDesc] = useState(true);
  const sortBy = (id: ColumnId) => {
    if (id === sortKey) setDesc(!desc);
    else {
      setSortKey(id);
      setDesc(true);
    }
  };
  useEffect(() => {
    if (!periodId) return;
    let alive = true;
    setLoading(true);
    api(
      `/api/admin/analytics?periodId=${encodeURIComponent(periodId)}&unitId=${encodeURIComponent(unitId)}&drafts=${drafts}`,
    )
      .then((value) => {
        if (alive) setResult(value);
      })
      .catch((e) => {
        if (alive) {
          setResult(null);
          notify(e.message);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [periodId, unitId, drafts, revision, notify]);
  const totals: Values = Object.fromEntries(
    (result?.metrics || []).map((f) => [f.key, f.value]),
  );
  const form = result?.form ?? defaultForm;
  const R = (role: Role, col: VehicleId | "all" = "all") =>
    roleValue(form, totals, role, col);
  const missingSources = Math.max(
    0,
    ...(result?.metrics || []).map((f) => f.missing),
  );
  // Sắp xếp đơn vị theo cột đang chọn; ô trống luôn nằm cuối.
  const sortedRows = [...(result?.rows || [])]
    .map((r) => ({ ...r, sortValue: columnValue(form, r.values, vehicle, sortKey) }))
    .sort((a, b) => {
      if (a.sortValue == null) return b.sortValue == null ? 0 : 1;
      if (b.sortValue == null) return -1;
      return desc ? b.sortValue - a.sortValue : a.sortValue - b.sortValue;
    });
  const sortLabel =
    unitColumns(form).find((c) => c.id === sortKey)?.long ?? "";
  const vehicleLabel =
    vehicle === "all"
      ? "cộng 4 loại xe"
      : vehicles.find((v) => v.id === vehicle)!.name;
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">SỐ LIỆU ĐÃ NHẬP</div>
          <h1>
            {unitId ? "Số liệu của đơn vị" : "Dashboard số liệu tổng hợp"}
          </h1>
          <p>
            Xem đầy đủ các chỉ tiêu trong một kỳ, theo toàn bộ đơn vị hoặc từng
            đơn vị.
          </p>
        </div>
        <div className="actions">
          <button
            className="button secondary"
            onClick={() => setRevision((v) => v + 1)}
            disabled={loading}
          >
            <RotateCw size={16} />
            Làm mới
          </button>
          {periodId && (
            <a
              className="button secondary"
              href={`/api/admin/export?periodId=${periodId}&unitId=${encodeURIComponent(unitId)}&drafts=${drafts}`}
            >
              <ArrowDownToLine size={16} />
              Xuất Excel theo bộ lọc
            </a>
          )}
          {periodId && !unitId && (
            <a
              className="button"
              href={`/api/admin/outputs?scope=commune&periodId=${periodId}&drafts=${drafts}&format=xlsx`}
            >
              <ArrowDownToLine size={16} />
              Tải Excel các biểu đầu ra
            </a>
          )}
        </div>
      </div>
      <section className="card analytics-filters">
        <label>
          Kỳ báo cáo
          <select
            value={periodId}
            onChange={(e) => {
              setUnit("");
              setPeriod(e.target.value);
            }}
          >
            <option value="" disabled>
              Chưa có kỳ
            </option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Đơn vị
          <select
            disabled={loading || !result}
            value={unitId}
            onChange={(e) => setUnit(e.target.value)}
          >
            <option value="">Tất cả đơn vị trong kỳ</option>
            {(result?.units || []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={drafts}
            onChange={(e) => setDrafts(e.target.checked)}
          />
          Bao gồm bản gửi tạm
        </label>
      </section>
      {!periodId ? (
        <div className="card empty">
          <BarChart3 size={32} />
          <h3>Chưa có kỳ báo cáo</h3>
          <p>Tạo hoặc thiết lập lịch tự động trong mục Kỳ báo cáo.</p>
        </div>
      ) : loading ? (
        <div className="card empty" role="status">
          Đang tổng hợp số liệu…
        </div>
      ) : (
        result && (
          <>
            <div className="analytics-scope">
              <span>
                <strong>
                  {unitId
                    ? result.detail?.unit.name
                    : `${result.stats.assigned} đơn vị được giao`}
                </strong>{" "}
                · {formatDay(result.period.startAt)} —{" "}
                {formatDay(result.period.endAt)}
              </span>
              <span className={`badge ${drafts ? "amber" : "green"}`}>
                {drafts ? "Gồm cả bản gửi tạm" : "Chỉ bản đã nộp đủ"}
              </span>
            </div>
            <div className="kpi-tiles">
              <KpiTile
                icon={<CircleCheckBig size={18} />}
                tone="green"
                label="Đơn vị nộp đủ"
                value={
                  <>
                    {result.stats.complete}
                    <small>/{result.stats.assigned}</small>
                  </>
                }
                sub={`${result.stats.draft} gửi tạm · ${result.stats.empty} chưa gửi`}
              />
              <KpiTile
                icon={<FileStack size={18} />}
                tone="blue"
                label="Tổng hồ sơ"
                value={
                  <>
                    {formatNumber(R("total"))}
                    <small>hồ sơ</small>
                  </>
                }
                sub="ĐKM, sang tên, cấp đổi, thu hồi"
              />
              <KpiTile
                icon={<Globe size={18} />}
                tone="aqua"
                label="Tỷ lệ DVC"
                value={
                  <>
                    {formatRate(R("dvcRate"))}
                    <small>({formatNumber(R("dvcTotal"))} HS)</small>
                  </>
                }
                sub="Trên tổng hồ sơ"
              />
              <KpiTile
                icon={<BadgeCheck size={18} />}
                tone="violet"
                label="Tỷ lệ VNeID"
                value={
                  <>
                    {formatRate(R("vneidRate"))}
                    <small>(trên {formatNumber(R("dvcTotal"))} HS DVC)</small>
                  </>
                }
                sub="Đánh giá trên hồ sơ DVC"
              />
              <KpiTile
                icon={<Gavel size={18} />}
                tone="red"
                label="Xử phạt"
                value={
                  <>
                    {formatNumber(R("penaltyCount"))}
                    <small>trường hợp</small>
                  </>
                }
                title={`${formatNumber(R("penaltyMoney"))} đồng`}
                sub={`Số tiền ${formatMoneyShort(R("penaltyMoney"))} đ`}
              />
              <KpiTile
                hero
                icon={<Wallet size={18} />}
                tone="orange"
                label="Tổng lệ phí thu"
                value={`${formatMoneyShort(R("fee"))} đ`}
                title={`${formatNumber(R("fee"))} đồng`}
                sub={vehicles
                  .map(
                    (v) =>
                      `${v.short}: ${formatMoneyShort(R("fee", v.id))}`,
                  )
                  .join(" · ")}
              />
            </div>
            <VehicleCards form={form} values={totals} vehicle={vehicle} onPick={setVehicle} />
            <div className="chart-row">
              {!unitId ? (
                <section className="card chart-card">
                  <header>
                    <h2>Đơn vị cần đôn đốc</h2>
                    <p>
                      {result.stats.empty + result.stats.draft
                        ? `${result.stats.empty} chưa gửi · ${result.stats.draft} gửi tạm`
                        : "Đã đủ báo cáo"}
                    </p>
                  </header>
                  <AttentionList
                    items={[
                      ...result.units
                        .filter((u) => !u.status)
                        .map((u) => ({ ...u, state: "empty" as const })),
                      ...result.units
                        .filter((u) => u.status === "DRAFT")
                        .map((u) => ({ ...u, state: "draft" as const })),
                    ]}
                    onPick={setUnit}
                  />
                </section>
              ) : (
                <section className="card chart-card">
                  <header>
                    <h2>Tỷ lệ dịch vụ công &amp; VNeID</h2>
                    <p>{result.detail?.unit.name}</p>
                  </header>
                  <div className="gauges">
                    <Gauge
                      value={R("dvcRate")}
                      label="Tỷ lệ DVC"
                      sub={`${formatNumber(R("dvcTotal"))} / ${formatNumber(R("total"))} hồ sơ`}
                    />
                    <Gauge
                      value={R("vneidRate")}
                      label="Tỷ lệ VNeID"
                      sub={`Trên ${formatNumber(R("dvcTotal"))} hồ sơ qua DVC`}
                    />
                  </div>
                </section>
              )}
              <section className="card chart-card">
                <header>
                  <h2>Tình trạng nộp báo cáo</h2>
                  <p>{result.stats.assigned} đơn vị được giao trong kỳ</p>
                </header>
                <Donut
                  caption="Tình trạng nộp báo cáo của các đơn vị"
                  segments={[
                    {
                      label: "Đã nộp đủ",
                      value: result.stats.complete,
                      color: "#079455",
                    },
                    {
                      label: "Gửi tạm",
                      value: result.stats.draft,
                      color: "#f79009",
                    },
                    {
                      label: "Chưa gửi",
                      value: result.stats.empty,
                      color: "#98a2b3",
                    },
                  ]}
                  center={
                    <>
                      <strong>
                        {result.stats.assigned
                          ? Math.round(
                              (result.stats.complete / result.stats.assigned) *
                                100,
                            )
                          : 0}
                        %
                      </strong>
                      <span>đã nộp đủ</span>
                    </>
                  }
                />
              </section>
              <section className="card chart-card wide">
                <header>
                  <h2>Cơ cấu hồ sơ theo loại xe</h2>
                  <p>Tổng hồ sơ chia theo nghiệp vụ</p>
                </header>
                <RecordColumns
                  form={form}
                  totals={totals}
                  vehicle={vehicle}
                  onPick={setVehicle}
                />
              </section>
            </div>
            {!!result.excluded.length && (
              <div className="alert">
                Đã loại {result.excluded.join(", ")} khỏi tổng vì số liệu đã nằm
                trong đơn vị cấp trên. Chọn riêng đơn vị để xem số của đơn vị
                đó.
              </div>
            )}
            {result.detail && (
              <section className="card analytics-detail">
                <h2>
                  <Building2 size={19} /> {result.detail.unit.name}
                </h2>
                {result.detail.report ? (
                  <>
                    <div className="form-grid">
                      <p>
                        Trạng thái:{" "}
                        <strong>
                          {result.detail.report.status === "COMPLETE"
                            ? "Đã nộp đủ"
                            : "Gửi tạm"}
                        </strong>
                        <br />
                        Cập nhật: {formatDate(result.detail.report.updatedAt)}
                      </p>
                      <p>
                        Người nhập:{" "}
                        <strong>{result.detail.report.reporterName}</strong>
                        <br />
                        Hạn nộp: {formatDate(result.detail.dueAt)}
                      </p>
                    </div>
                    {result.detail.report.status === "DRAFT" && !drafts && (
                      <p className="text-amber">
                        Bật “Bao gồm bản gửi tạm” để xem các số đã nhập của bản
                        này.
                      </p>
                    )}
                    <details>
                      <summary>Ghi chú và kiến nghị</summary>
                      {Object.entries(result.detail.report.notes || {}).map(
                        ([key, value]) => (
                          <p key={key}>
                            <strong>
                              {(
                                {
                                  highlights: "Giải trình số liệu",
                                  difficulties: "Khó khăn, kiến nghị",
                                  progress: "Tiến độ, đánh giá",
                                } as Record<string, string>
                              )[key] || key}
                              :
                            </strong>{" "}
                            {value || "Không có nội dung"}
                          </p>
                        ),
                      )}
                    </details>
                  </>
                ) : (
                  <p>Đơn vị chưa gửi dữ liệu trong kỳ này.</p>
                )}
              </section>
            )}
            {!unitId && !!result.rows.length && (
              <section className="card compare-card">
                <div className="compare-head">
                  <div>
                    <h2>So sánh các đơn vị</h2>
                    <p>
                      Xếp hạng theo <strong>{sortLabel}</strong> ·{" "}
                      {vehicleLabel}. Bấm tên đơn vị để xem chi tiết.
                    </p>
                  </div>
                  <div className="compare-controls">
                    <label>
                      Chỉ tiêu
                      <select
                        value={sortKey}
                        onChange={(e) => {
                          setSortKey(e.target.value as ColumnId);
                          setDesc(true);
                        }}
                      >
                        {unitColumns(form).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.long}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="button secondary small"
                      onClick={() => setDesc(!desc)}
                      title="Đổi chiều sắp xếp"
                    >
                      {desc ? <ArrowDown size={15} /> : <ArrowUp size={15} />}
                      {desc ? "Cao → thấp" : "Thấp → cao"}
                    </button>
                  </div>
                </div>
                <div className="segmented vr-filter">
                  <button
                    className={vehicle === "all" ? "selected" : ""}
                    onClick={() => setVehicle("all")}
                  >
                    Cộng 4 loại xe
                  </button>
                  {vehicles.map((v) => (
                    <button
                      key={v.id}
                      className={vehicle === v.id ? "selected" : ""}
                      onClick={() => setVehicle(v.id)}
                    >
                      <VehicleIcon id={v.id} size={14} /> {v.name}
                    </button>
                  ))}
                </div>
                <div className="compare-grid">
                  <div>
                    <h3>Xếp hạng đơn vị</h3>
                    <RankingChart
                      form={form}
                      rows={result.rows}
                      totals={totals}
                      vehicle={vehicle}
                      column={sortKey}
                      desc={desc}
                      onPick={setUnit}
                    />
                  </div>
                  <div>
                    <h3>Theo loại xe · toàn bộ</h3>
                    <VehicleBars
                      form={form}
                      totals={totals}
                      column={sortKey}
                      vehicle={vehicle}
                      onPick={setVehicle}
                    />
                  </div>
                </div>
              </section>
            )}
            <section className="card analytics-table">
              <div className="table-title">
                <div>
                  <h2>Tổng hợp theo loại xe</h2>
                  <p>
                    {result.sources.length} nguồn tính tổng
                    {missingSources
                      ? ` · còn ${missingSources} nguồn chưa có số liệu`
                      : ""}{" "}
                    · Cập nhật {formatDate(result.refreshedAt)}
                  </p>
                </div>
              </div>
              <ValuesMatrix form={form} values={totals} />
            </section>
            {!unitId && (
              <section className="card analytics-table">
                <div className="table-title">
                  <div>
                    <h2>Chi tiết từng đơn vị</h2>
                    <p>
                      {result.rows.length} đơn vị có số liệu · {vehicleLabel} ·
                      bấm tiêu đề cột để sắp xếp
                    </p>
                  </div>
                </div>
                <div className="vr-matrix vr-unit-table">
                  <table>
                    <thead>
                      <tr>
                        <th className="rank-col">#</th>
                        <th>Đơn vị</th>
                        {unitColumns(form).map((c) => {
                          const active = c.id === sortKey;
                          return (
                            <th
                              key={c.id}
                              aria-sort={
                                active
                                  ? desc
                                    ? "descending"
                                    : "ascending"
                                  : "none"
                              }
                            >
                              <button
                                className={`sort-head ${active ? "active" : ""}`}
                                onClick={() => sortBy(c.id)}
                                title={`Sắp xếp theo ${c.long}`}
                              >
                                {c.label}
                                {active ? (
                                  desc ? (
                                    <ArrowDown size={13} />
                                  ) : (
                                    <ArrowUp size={13} />
                                  )
                                ) : (
                                  <ArrowUpDown size={13} />
                                )}
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedRows.map((r, i) => (
                        <tr key={r.unitId}>
                          <td className="rank-col">{i + 1}</td>
                          <td>
                            <button
                              className="link-button"
                              onClick={() => setUnit(r.unitId)}
                            >
                              {r.name}
                            </button>
                            {r.status !== "COMPLETE" && (
                              <small className="text-amber"> · gửi tạm</small>
                            )}
                          </td>
                          {unitColumns(form).map((c) => {
                            const v = columnValue(form, r.values, vehicle, c.id);
                            return (
                              <td
                                key={c.id}
                                title={fullColumn(form, c.id, v)}
                                className={[
                                  c.derived
                                    ? "derived-cell"
                                    : "",
                                  c.id === sortKey ? "sorted" : "",
                                ].join(" ")}
                              >
                                {formatColumn(form, c.id, v)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {!!result.rows.length && (
                        <tr className="derived">
                          <td className="rank-col" />
                          <td>Tổng cộng</td>
                          {unitColumns(form).map((c) => {
                            const v = columnValue(form, totals, vehicle, c.id);
                            return (
                              <td key={c.id} title={fullColumn(form, c.id, v)}>
                                {formatColumn(form, c.id, v)}
                              </td>
                            );
                          })}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {!result.rows.length && (
                  <div className="empty">Chưa có đơn vị nộp số liệu.</div>
                )}
                <div className="table-footer">
                  Tiền viết gọn (tr = triệu, tỷ = tỷ đồng); rê chuột vào ô để
                  xem số đầy đủ, hoặc xuất Excel. Tổng cộng loại trừ đơn vị con
                  đã được cấp trên báo cáo gộp.
                </div>
              </section>
            )}
          </>
        )
      )}
    </>
  );
}
