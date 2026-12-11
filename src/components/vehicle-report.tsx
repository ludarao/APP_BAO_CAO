"use client";
import { useEffect, useRef, useState } from "react";
import { Bike, Car, Truck, Zap } from "lucide-react";
import {
  derived,
  fieldKey,
  fields,
  formatNumber,
  formatRate,
  vehicles,
  type Field,
  type MetricId,
  type Values,
  type VehicleId,
} from "@/lib/forms";

export function VehicleIcon({ id, size = 18 }: { id: VehicleId; size?: number }) {
  const Icon = { oto: Car, moto: Bike, xmd: Zap, khac: Truck }[id];
  return <Icon size={size} aria-hidden />;
}

/** Số tiền gọn để người nhập tự đối chiếu, ví dụ 1.250.000 → "1,25 triệu đồng". */
export function moneyWords(value: number | null) {
  if (!value) return "";
  const units: [number, string][] = [
    [1e9, "tỷ"],
    [1e6, "triệu"],
    [1e3, "nghìn"],
  ];
  for (const [size, name] of units)
    if (value >= size)
      return `≈ ${(value / size).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ${name} đồng`;
  return `${value.toLocaleString("vi-VN")} đồng`;
}

/**
 * Ô nhập số: khi đang gõ chỉ hiện chữ số, khi rời ô hiện dấu chấm phân cách
 * hàng nghìn. Ô để trống được lưu là null để phân biệt với 0.
 */
export function NumberInput({
  field,
  value,
  onChange,
  invalid,
  onEnter,
  order,
  compact,
}: {
  field: Field;
  value: number | null;
  onChange: (value: number | null) => void;
  invalid?: boolean;
  onEnter?: (input: HTMLInputElement, back?: boolean) => boolean | void;
  /** Thứ tự khi bấm Enter (loại xe × 100 + chỉ tiêu). */
  order?: number;
  /** Ô gọn trong bảng nhập: không hiện đơn vị. */
  compact?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Chọn toàn bộ sau khi React đã đổi sang dạng chữ số thô, để gõ là thay số cũ.
    if (focused) ref.current?.select();
  }, [focused]);
  const text =
    value == null ? "" : focused ? String(value) : value.toLocaleString("vi-VN");
  return (
    <div
      className={`vr-input ${compact ? "compact" : ""} ${invalid ? "invalid" : ""} ${value === 0 ? "zero" : value != null ? "filled" : ""}`}
    >
      <input
        ref={ref}
        id={`f-${field.key}`}
        data-entry-input
        data-order={order}
        data-vehicle={field.vehicle}
        data-first={order != null && order % 100 === 0 ? "" : undefined}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={`${field.code} (${field.unit})`}
        placeholder="0"
        value={text}
        onFocus={(e) => {
          e.currentTarget.select();
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
          if (value == null) onChange(0);
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 13);
          onChange(digits === "" ? null : Number(digits));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (onEnter?.(e.currentTarget, e.shiftKey) === false)
              e.currentTarget.blur();
          } else if (e.key === "Tab" && order != null && onEnter) {
            // Tab đi theo cùng thứ tự với Enter (hết một loại xe rồi mới sang
            // loại khác); ở ô cuối để trình duyệt chuyển sang phần ghi chú.
            if (onEnter(e.currentTarget, e.shiftKey)) e.preventDefault();
          }
        }}
      />
      {!compact && (
        <span className="vr-input-unit">{field.money ? "đ" : field.unit}</span>
      )}
    </div>
  );
}

export function RateBar({ value, label }: { value: number | null; label: string }) {
  const percent = value == null ? 0 : Math.min(100, value * 100);
  return (
    <div className={`vr-rate ${value != null && value > 1 ? "over" : ""}`}>
      <div className="vr-rate-head">
        <span>{label}</span>
        <strong>{formatRate(value)}</strong>
      </div>
      <div className="vr-rate-track">
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

type Row =
  | { kind: "metric"; metric: MetricId; label: string; money?: boolean }
  | { kind: "total" | "dvcRate" | "vneidRate"; label: string };
const rows: Row[] = [
  { kind: "total", label: "Tổng hồ sơ" },
  { kind: "metric", metric: "dkm", label: "Đăng ký xe mới" },
  { kind: "metric", metric: "sangten", label: "Sang tên" },
  { kind: "metric", metric: "capdoi", label: "Cấp đổi, cấp lại" },
  { kind: "metric", metric: "thuhoi", label: "Thu hồi" },
  { kind: "metric", metric: "toantrinh", label: "Hồ sơ toàn trình" },
  { kind: "metric", metric: "sohoa", label: "Hồ sơ số hóa" },
  { kind: "metric", metric: "lephi", label: "Lệ phí (đồng)", money: true },
  { kind: "metric", metric: "dvc", label: "DVC · Trường hợp" },
  { kind: "dvcRate", label: "DVC · Tỷ lệ" },
  { kind: "metric", metric: "vneid", label: "VNeID · Hồ sơ đánh giá" },
  { kind: "vneidRate", label: "VNeID · Tỷ lệ" },
  { kind: "metric", metric: "xp_th", label: "Xử phạt · Trường hợp" },
  { kind: "metric", metric: "xp_tien", label: "Xử phạt · Số tiền (đồng)", money: true },
];

/** Cộng 4 loại xe thành cột "Cộng" theo cùng công thức. */
export function allVehicleValues(values: Values) {
  const sum: Values = {};
  for (const f of fields) {
    const key = fieldKey("oto", f.metric);
    const v = values[f.key];
    if (v != null) sum[key] = (sum[key] ?? 0) + v;
    else if (!(key in sum)) sum[key] = null;
  }
  return sum;
}

/**
 * Bảng ma trận: dòng là chỉ tiêu, cột là loại xe (giống file Excel nhưng xoay
 * dọc để đọc trên màn hình hẹp). Ô tính tự động được tô nền.
 */
export function ValuesMatrix({
  values,
  active,
  onSelect,
  compact = false,
  highlight,
}: {
  values: Values;
  active?: VehicleId;
  onSelect?: (id: VehicleId) => void;
  compact?: boolean;
  highlight?: Record<string, string>;
}) {
  const all = allVehicleValues(values);
  const cell = (source: Values, vehicle: VehicleId, row: Row) => {
    if (row.kind === "metric") {
      const v = source[fieldKey(vehicle, row.metric)];
      // Bảng thu gọn hiển thị tiền theo triệu đồng để vừa khung.
      if (compact && row.money && v != null)
        return (v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
      return formatNumber(v);
    }
    const d = derived(source, vehicle);
    if (row.kind === "total") return formatNumber(d.total);
    return formatRate(row.kind === "dvcRate" ? d.dvcRate : d.vneidRate);
  };
  return (
    <div className={`vr-matrix ${compact ? "compact" : ""}`}>
      <table>
        <thead>
          <tr>
            <th>Chỉ tiêu</th>
            {vehicles.map((v) => (
              <th
                key={v.id}
                className={active === v.id ? "active" : ""}
                onClick={onSelect ? () => onSelect(v.id) : undefined}
                style={onSelect ? { cursor: "pointer" } : undefined}
              >
                <span>
                  <VehicleIcon id={v.id} size={14} />
                  {compact ? v.short : v.name}
                </span>
              </th>
            ))}
            <th>Cộng</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className={row.kind !== "metric" ? "derived" : ""}>
              <td>
                {compact && row.kind === "metric" && row.money
                  ? row.label.replace("(đồng)", "(triệu đ)")
                  : row.label}
              </td>
              {vehicles.map((v) => (
                <td
                  key={v.id}
                  className={[
                    active === v.id ? "active" : "",
                    row.kind === "metric" && highlight?.[fieldKey(v.id, row.metric)]
                      ? "warn"
                      : "",
                  ].join(" ")}
                >
                  {cell(values, v.id, row)}
                </td>
              ))}
              <td className="sum">{cell(all, "oto", row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
