"use client";
import { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  BarChart3,
  Building2,
  RotateCw,
} from "lucide-react";
import { api } from "@/lib/client";
import {
  derived,
  fieldKey,
  formatDate,
  formatDay,
  formatNumber,
  formatRate,
  vehicles,
  type Field,
  type MetricId,
  type Values,
  type VehicleId,
} from "@/lib/forms";
import type { Bootstrap } from "@/lib/types";
import {
  ValuesMatrix,
  VehicleIcon,
  allVehicleValues,
} from "./vehicle-report";
type Metric = Field & {
  value: number | null;
  contributors: number;
  expected: number;
  missing: number;
};
interface Summary {
  period: { id: string; title: string; startAt: string; endAt: string };
  units: { id: string; code: string; name: string }[];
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
      reporterPhone: string;
      updatedAt: string;
      notes: Record<string, string>;
    };
  };
}
const unitColumns: {
  id: MetricId | "total" | "dvcRate" | "vneidRate";
  label: string;
}[] = [
  { id: "total", label: "Tổng HS" },
  { id: "dkm", label: "ĐKM" },
  { id: "sangten", label: "Sang tên" },
  { id: "capdoi", label: "Cấp đổi/lại" },
  { id: "thuhoi", label: "Thu hồi" },
  { id: "toantrinh", label: "Toàn trình" },
  { id: "sohoa", label: "Số hóa" },
  { id: "lephi", label: "Lệ phí (đ)" },
  { id: "dvc", label: "DVC" },
  { id: "dvcRate", label: "Tỷ lệ DVC" },
  { id: "vneid", label: "VNeID" },
  { id: "vneidRate", label: "Tỷ lệ VNeID" },
  { id: "xp_th", label: "XP · TH" },
  { id: "xp_tien", label: "XP · Tiền (đ)" },
];
export default function Analytics({
  data,
  notify,
}: {
  data: Bootstrap;
  notify: (message: string) => void;
}) {
  const [periodId, setPeriod] = useState(data.selectedId || "");
  const [unitId, setUnit] = useState(""),
    [drafts, setDrafts] = useState(false),
    [vehicle, setVehicle] = useState<VehicleId | "all">("all"),
    [result, setResult] = useState<Summary | null>(null),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0);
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
  const all = allVehicleValues(totals);
  const overall = derived(all, "oto");
  const missingSources = Math.max(
    0,
    ...(result?.metrics || []).map((f) => f.missing),
  );
  const unitValue = (
    values: Values,
    v: VehicleId | "all",
    id: (typeof unitColumns)[number]["id"],
  ) => {
    const source = v === "all" ? allVehicleValues(values) : values;
    const vid = v === "all" ? "oto" : v;
    const d = derived(source, vid);
    if (id === "total") return formatNumber(d.total);
    if (id === "dvcRate") return formatRate(d.dvcRate);
    if (id === "vneidRate") return formatRate(d.vneidRate);
    return formatNumber(source[fieldKey(vid, id)]);
  };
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
              className="button"
              href={`/api/admin/export?periodId=${periodId}&unitId=${encodeURIComponent(unitId)}&drafts=${drafts}`}
            >
              <ArrowDownToLine size={16} />
              Xuất Excel theo bộ lọc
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
            {data.periods?.map((p) => (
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
            <div className="stats five">
              {[
                { label: "Đơn vị được chọn", value: result.stats.assigned },
                { label: "Đã nộp đủ", value: result.stats.complete },
                { label: "Đã gửi tạm", value: result.stats.draft },
                { label: "Chưa gửi", value: result.stats.empty },
                { label: "Nguồn tính tổng", value: result.sources.length },
              ].map((s) => (
                <div className="card stat-card" key={s.label}>
                  <span>{s.label}</span>
                  <strong>{s.value}</strong>
                </div>
              ))}
            </div>
            <div className="indicator-highlights five">
              {[
                {
                  label: "Tổng hồ sơ",
                  value: formatNumber(overall.total),
                  text: "ĐKM + Sang tên + Cấp đổi, cấp lại + Thu hồi",
                },
                {
                  label: "Lệ phí",
                  value: formatNumber(all[fieldKey("oto", "lephi")]),
                  text: "Đồng · 4 loại xe",
                },
                {
                  label: "Tỷ lệ dịch vụ công",
                  value: formatRate(overall.dvcRate),
                  text: `${formatNumber(all[fieldKey("oto", "dvc")])} trường hợp DVC`,
                },
                {
                  label: "Tỷ lệ đánh giá VNeID",
                  value: formatRate(overall.vneidRate),
                  text: `${formatNumber(all[fieldKey("oto", "vneid")])} hồ sơ đánh giá`,
                },
                {
                  label: "Xử phạt",
                  value: formatNumber(all[fieldKey("oto", "xp_th")]),
                  text: `Trường hợp · ${formatNumber(all[fieldKey("oto", "xp_tien")])} đồng`,
                },
              ].map((c) => (
                <article className="card indicator-card" key={c.label}>
                  <h3>{c.label}</h3>
                  <strong>{c.value}</strong>
                  <small>{c.text}</small>
                </article>
              ))}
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
                        Điện thoại: {result.detail.report.reporterPhone}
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
              <ValuesMatrix values={totals} />
            </section>
            {!unitId && (
              <section className="card analytics-table">
                <div className="table-title">
                  <div>
                    <h2>Chi tiết từng đơn vị</h2>
                    <p>
                      {result.rows.length} đơn vị có số liệu · bố cục giống
                      file Excel tổng hợp
                    </p>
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
                <div className="vr-matrix vr-unit-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Đơn vị</th>
                        {unitColumns.map((c) => (
                          <th key={c.id}>{c.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.rows.map((r) => (
                        <tr key={r.unitId}>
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
                          {unitColumns.map((c) => (
                            <td
                              key={c.id}
                              className={
                                c.id === "total" || c.id.endsWith("Rate")
                                  ? "derived-cell"
                                  : ""
                              }
                            >
                              {unitValue(r.values, vehicle, c.id)}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {!!result.rows.length && (
                        <tr className="derived">
                          <td>Tổng cộng</td>
                          {unitColumns.map((c) => (
                            <td key={c.id}>
                              {unitValue(totals, vehicle, c.id)}
                            </td>
                          ))}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {!result.rows.length && (
                  <div className="empty">Chưa có đơn vị nộp số liệu.</div>
                )}
                <div className="table-footer">
                  Tổng cộng loại trừ đơn vị con đã được cấp trên báo cáo gộp.
                  Tổng hồ sơ và tỷ lệ được tính tự động.
                </div>
              </section>
            )}
          </>
        )
      )}
    </>
  );
}
