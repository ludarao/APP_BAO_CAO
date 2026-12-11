"use client";
import { useState } from "react";
import {
  derived,
  fieldKey,
  formatMoneyShort,
  formatNumber,
  formatRate,
  vehicles,
  type MetricId,
  type Values,
  type VehicleId,
} from "@/lib/forms";
import { VehicleIcon, allVehicleValues } from "./vehicle-report";

/** Các cột so sánh giữa đơn vị (bảng chi tiết và biểu đồ xếp hạng dùng chung). */
export type ColumnId = MetricId | "total" | "dvcRate" | "vneidRate";
export const unitColumns: { id: ColumnId; label: string; long: string }[] = [
  { id: "total", label: "Tổng HS", long: "Tổng hồ sơ" },
  { id: "dkm", label: "ĐKM", long: "Đăng ký xe mới" },
  { id: "sangten", label: "Sang tên", long: "Sang tên" },
  { id: "capdoi", label: "Cấp đổi/lại", long: "Cấp đổi, cấp lại" },
  { id: "thuhoi", label: "Thu hồi", long: "Thu hồi" },
  { id: "toantrinh", label: "Toàn trình", long: "Hồ sơ toàn trình" },
  { id: "sohoa", label: "Số hóa", long: "Hồ sơ số hóa" },
  { id: "lephi", label: "Lệ phí", long: "Lệ phí" },
  { id: "dvc", label: "DVC", long: "Trường hợp DVC" },
  { id: "dvcRate", label: "Tỷ lệ DVC", long: "Tỷ lệ DVC" },
  { id: "vneid", label: "VNeID", long: "Hồ sơ đánh giá VNeID" },
  { id: "vneidRate", label: "Tỷ lệ VNeID", long: "Tỷ lệ VNeID" },
  { id: "xp_th", label: "XP · TH", long: "Xử phạt · trường hợp" },
  { id: "xp_tien", label: "XP · Tiền", long: "Xử phạt · số tiền" },
];
export const isRate = (id: ColumnId) => id === "dvcRate" || id === "vneidRate";
const isMoney = (id: ColumnId) => id === "lephi" || id === "xp_tien";

/** Giá trị số của một chỉ tiêu theo loại xe (hoặc cộng 4 loại xe). */
export function columnValue(
  values: Values,
  vehicle: VehicleId | "all",
  id: ColumnId,
): number | null {
  const source = vehicle === "all" ? allVehicleValues(values) : values;
  const vid = vehicle === "all" ? "oto" : vehicle;
  const d = derived(source, vid);
  if (id === "total") return d.total;
  if (id === "dvcRate") return d.dvcRate;
  if (id === "vneidRate") return d.vneidRate;
  return source[fieldKey(vid, id)] ?? null;
}
/** Hiển thị gọn: tiền viết tắt (tr, tỷ), tỷ lệ theo %. */
export function formatColumn(id: ColumnId, value: number | null) {
  if (isRate(id)) return formatRate(value);
  if (isMoney(id)) return formatMoneyShort(value);
  return formatNumber(value);
}
export function fullColumn(id: ColumnId, value: number | null) {
  if (isMoney(id) && value != null) return `${formatNumber(value)} đồng`;
  return formatColumn(id, value);
}

export interface RankRow {
  unitId: string;
  name: string;
  values: Values;
}

const SHOWN = 12;

/**
 * Biểu đồ thanh ngang xếp hạng đơn vị theo chỉ tiêu đang chọn. Một màu duy
 * nhất (độ lớn), đường đứt nét là mức chung để thấy đơn vị cao/thấp hơn.
 */
export function RankingChart({
  rows,
  totals,
  vehicle,
  column,
  desc,
  onPick,
}: {
  rows: RankRow[];
  totals: Values;
  vehicle: VehicleId | "all";
  column: ColumnId;
  desc: boolean;
  onPick: (unitId: string) => void;
}) {
  const [all, setAll] = useState(false);
  const items = rows
    .map((r) => ({ ...r, value: columnValue(r.values, vehicle, column) }))
    .filter((r) => r.value != null) as (RankRow & { value: number })[];
  items.sort((a, b) => (desc ? b.value - a.value : a.value - b.value));
  const rate = isRate(column);
  // Mức chung: tỷ lệ tính trên tổng (không phải trung bình cộng tỷ lệ);
  // chỉ tiêu số lượng dùng trung bình mỗi đơn vị.
  const reference = rate
    ? columnValue(totals, vehicle, column)
    : items.length
      ? items.reduce((s, r) => s + r.value, 0) / items.length
      : null;
  // Thanh luôn bắt đầu từ 0; thang đo theo giá trị lớn nhất để dễ so sánh.
  const max = Math.max(reference ?? 0, ...items.map((r) => r.value));
  const shown = all ? items : items.slice(0, SHOWN);
  const pct = (v: number) => (max > 0 ? (v / max) * 100 : 0);
  const label = unitColumns.find((c) => c.id === column)!.long;
  if (!items.length)
    return <div className="empty small">Chưa có đơn vị có số liệu {label}.</div>;
  return (
    <div className="rank-chart">
      <div className="rank-rows" role="list">
        {shown.map((r, i) => {
          const above = reference != null && r.value >= reference;
          return (
            <button
              key={r.unitId}
              role="listitem"
              className="rank-row"
              onClick={() => onPick(r.unitId)}
              title={`${r.name}: ${fullColumn(column, r.value)} · bấm để xem chi tiết`}
            >
              <span className="rank-no">{i + 1}</span>
              <span className="rank-name">{r.name}</span>
              <span className="rank-track">
                <span
                  className={`rank-fill ${above ? "above" : ""}`}
                  style={{ width: `${pct(r.value)}%` }}
                />
                {reference != null && (
                  <span
                    className="rank-ref"
                    style={{ left: `${pct(reference)}%` }}
                  />
                )}
              </span>
              <span className="rank-value">{formatColumn(column, r.value)}</span>
            </button>
          );
        })}
      </div>
      <div className="rank-foot">
        {reference != null && (
          <span className="rank-legend">
            <i className="rank-ref-key" />
            {rate ? "Tỷ lệ chung" : "Trung bình mỗi đơn vị"}:{" "}
            <strong>
              {formatColumn(column, rate ? reference : Math.round(reference))}
            </strong>
          </span>
        )}
        {items.length > SHOWN && (
          <button className="link-button" onClick={() => setAll(!all)}>
            {all ? `Chỉ hiện ${SHOWN} đơn vị đầu` : `Hiện cả ${items.length} đơn vị`}
          </button>
        )}
      </div>
    </div>
  );
}

/** Chỉ tiêu đang chọn chia theo 4 loại xe; bấm để lọc theo loại xe. */
export function VehicleBars({
  totals,
  column,
  vehicle,
  onPick,
}: {
  totals: Values;
  column: ColumnId;
  vehicle: VehicleId | "all";
  onPick: (v: VehicleId | "all") => void;
}) {
  const items = vehicles.map((v) => ({
    ...v,
    value: columnValue(totals, v.id, column),
  }));
  const max = Math.max(0, ...items.map((i) => i.value ?? 0));
  return (
    <div className="veh-bars">
      {items.map((v) => (
        <button
          key={v.id}
          className={`veh-bar ${vehicle === v.id ? "active" : ""}`}
          onClick={() => onPick(vehicle === v.id ? "all" : v.id)}
          title={`${v.name}: ${fullColumn(column, v.value)}`}
          aria-pressed={vehicle === v.id}
        >
          <span className="veh-name">
            <VehicleIcon id={v.id} size={14} /> {v.name}
          </span>
          <span className="veh-value">{formatColumn(column, v.value)}</span>
          <span className="veh-track">
            <span
              className="veh-fill"
              style={{ width: `${max > 0 ? ((v.value ?? 0) / max) * 100 : 0}%` }}
            />
          </span>
        </button>
      ))}
    </div>
  );
}
