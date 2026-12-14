"use client";
import { useEffect, useRef, useState } from "react";
import { Bike, Car, Truck, Zap } from "lucide-react";
import { formatMoneyShort, formatNumber, formatRate } from "@/lib/forms";
import {
  cellKey,
  isMoneyRow,
  isRatio,
  rowColumns,
  valueOf,
  vehicles,
  type Column,
  type FormDef,
  type FormRow,
  type Values,
  type VehicleId,
} from "@/lib/form-def";

/** Hiển thị giá trị một dòng: tỷ lệ theo %, tiền đầy đủ hoặc viết gọn. */
export function formatRowValue(
  form: FormDef,
  row: FormRow,
  value: number | null,
  short = false,
) {
  if (isRatio(row)) return formatRate(value);
  if (short && isMoneyRow(form, row)) return formatMoneyShort(value);
  return formatNumber(value);
}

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
export type InputCell = {
  key: string;
  label: string;
  money: boolean;
  vehicle: VehicleId | "unit";
};
export function NumberInput({
  field,
  value,
  onChange,
  invalid,
  onEnter,
  order,
  compact,
}: {
  field: InputCell;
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
        aria-label={field.label}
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
        <span className="vr-input-unit">{field.money ? "đ" : ""}</span>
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

/**
 * Bảng ma trận: dòng là chỉ tiêu, cột là loại xe và cột Cộng (giống file Excel).
 * Dòng chung đơn vị chỉ có số ở cột Cộng. Dòng tự tính được tô nền.
 */
export function ValuesMatrix({
  form,
  values,
  active,
  onSelect,
  compact = false,
  highlight,
}: {
  form: FormDef;
  values: Values;
  active?: VehicleId;
  onSelect?: (id: VehicleId) => void;
  compact?: boolean;
  highlight?: Record<string, string>;
}) {
  const cell = (row: FormRow, col: Column) =>
    rowColumns(row).includes(col)
      ? formatRowValue(form, row, valueOf(form, values, row.id, col), compact)
      : "";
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
          {form.sections.map((sec) => {
            const rows = form.rows.filter((r) => r.section === sec.id);
            if (!rows.length) return null;
            return [
              <tr key={`s-${sec.id}`} className="section">
                <td colSpan={vehicles.length + 2}>{sec.name}</td>
              </tr>,
              ...rows.map((row) => (
                <tr key={row.id} className={row.calc ? "derived" : ""}>
                  <td>{compact ? row.short || row.label : row.label}</td>
                  {vehicles.map((v) => (
                    <td
                      key={v.id}
                      className={[
                        active === v.id ? "active" : "",
                        highlight?.[cellKey(row, v.id)] ? "warn" : "",
                      ].join(" ")}
                    >
                      {row.scope === "unit" ? "" : cell(row, v.id)}
                    </td>
                  ))}
                  <td
                    className={`sum ${row.scope === "unit" && highlight?.[cellKey(row, null)] ? "warn" : ""}`}
                  >
                    {cell(row, "all")}
                  </td>
                </tr>
              )),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
