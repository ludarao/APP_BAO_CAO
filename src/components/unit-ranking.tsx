"use client";
import { useState } from "react";
import { formatMoneyShort, formatNumber, formatRate } from "@/lib/forms";
import {
  isMoneyRow,
  isRatio,
  rowById,
  valueOf,
  vehicles,
  type FormDef,
  type Values,
  type VehicleId,
} from "@/lib/form-def";
import { VehicleIcon } from "./vehicle-report";

/** Cột so sánh giữa đơn vị = mã một chỉ tiêu của biểu (cả dòng tự tính). */
export type ColumnId = string;
export function unitColumns(form: FormDef) {
  return form.rows.map((r) => ({
    id: r.id,
    label: r.short || r.label,
    long: r.label,
    derived: !!r.calc,
  }));
}
export const isRate = (form: FormDef, id: ColumnId) => {
  const r = rowById(form, id);
  return r ? isRatio(r) : false;
};
const isMoney = (form: FormDef, id: ColumnId) => {
  const r = rowById(form, id);
  return r ? isMoneyRow(form, r) : false;
};

/** Giá trị một chỉ tiêu theo loại xe (hoặc cộng 4 loại xe); dòng chung đơn vị luôn lấy số chung. */
export function columnValue(
  form: FormDef,
  values: Values,
  vehicle: VehicleId | "all",
  id: ColumnId,
): number | null {
  const r = rowById(form, id);
  if (!r) return null;
  return valueOf(form, values, id, r.scope === "unit" ? "all" : vehicle);
}
/** Hiển thị gọn: tiền viết tắt (tr, tỷ), tỷ lệ theo %. */
export function formatColumn(form: FormDef, id: ColumnId, value: number | null) {
  if (isRate(form, id)) return formatRate(value);
  if (isMoney(form, id)) return formatMoneyShort(value);
  return formatNumber(value);
}
export function fullColumn(form: FormDef, id: ColumnId, value: number | null) {
  if (isMoney(form, id) && value != null) return `${formatNumber(value)} đồng`;
  return formatColumn(form, id, value);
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
  form,
  rows,
  totals,
  vehicle,
  column,
  desc,
  onPick,
}: {
  form: FormDef;
  rows: RankRow[];
  totals: Values;
  vehicle: VehicleId | "all";
  column: ColumnId;
  desc: boolean;
  onPick: (unitId: string) => void;
}) {
  const [all, setAll] = useState(false);
  const items = rows
    .map((r) => ({ ...r, value: columnValue(form, r.values, vehicle, column) }))
    .filter((r) => r.value != null) as (RankRow & { value: number })[];
  items.sort((a, b) => (desc ? b.value - a.value : a.value - b.value));
  const rate = isRate(form, column);
  // Mức chung: tỷ lệ tính trên tổng (không phải trung bình cộng tỷ lệ);
  // chỉ tiêu số lượng dùng trung bình mỗi đơn vị.
  const reference = rate
    ? columnValue(form, totals, vehicle, column)
    : items.length
      ? items.reduce((s, r) => s + r.value, 0) / items.length
      : null;
  // Thanh luôn bắt đầu từ 0; thang đo theo giá trị lớn nhất để dễ so sánh.
  const max = Math.max(reference ?? 0, ...items.map((r) => r.value));
  const shown = all ? items : items.slice(0, SHOWN);
  const pct = (v: number) => (max > 0 ? (v / max) * 100 : 0);
  const label = rowById(form, column)?.label ?? "";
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
              title={`${r.name}: ${fullColumn(form, column, r.value)} · bấm để xem chi tiết`}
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
              <span className="rank-value">{formatColumn(form, column, r.value)}</span>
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
              {formatColumn(form, column, rate ? reference : Math.round(reference))}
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
  form,
  totals,
  column,
  vehicle,
  onPick,
}: {
  form: FormDef;
  totals: Values;
  column: ColumnId;
  vehicle: VehicleId | "all";
  onPick: (v: VehicleId | "all") => void;
}) {
  const items = vehicles.map((v) => ({
    ...v,
    value: columnValue(form, totals, v.id, column),
  }));
  const max = Math.max(0, ...items.map((i) => i.value ?? 0));
  return (
    <div className="veh-bars">
      {items.map((v) => (
        <button
          key={v.id}
          className={`veh-bar ${vehicle === v.id ? "active" : ""}`}
          onClick={() => onPick(vehicle === v.id ? "all" : v.id)}
          title={`${v.name}: ${fullColumn(form, column, v.value)}`}
          aria-pressed={vehicle === v.id}
        >
          <span className="veh-name">
            <VehicleIcon id={v.id} size={14} /> {v.name}
          </span>
          <span className="veh-value">{formatColumn(form, column, v.value)}</span>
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
