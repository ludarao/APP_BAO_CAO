"use client";
import { useState, type ReactNode } from "react";
import {
  fieldKey,
  formatNumber,
  formatRate,
  vehicles,
  type Values,
  type VehicleId,
} from "@/lib/forms";
import { VehicleIcon } from "./vehicle-report";

/** Ô chỉ số có biểu tượng màu (kiểu thẻ dashboard). */
export function KpiTile({
  icon,
  tone,
  label,
  value,
  sub,
  title,
  children,
}: {
  icon: ReactNode;
  tone: "blue" | "green" | "orange" | "aqua" | "violet" | "red" | "gray";
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="kpi-tile" title={title}>
      <div className="kpi-head">
        <span className={`kpi-icon ${tone}`}>{icon}</span>
        <span className="kpi-label">{label}</span>
      </div>
      <div className="kpi-body">
        <strong className="kpi-value">{value}</strong>
        {children}
        {sub && <small className="kpi-sub">{sub}</small>}
      </div>
    </div>
  );
}

/** Biểu đồ vành khuyên: các phần cách nhau 2px, số tổng ở giữa. */
export function Donut({
  segments,
  center,
  caption,
}: {
  segments: { label: string; value: number; color: string }[];
  center: ReactNode;
  caption: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = segments.reduce((s, x) => s + x.value, 0);
  const r = 52,
    c = 2 * Math.PI * r;
  const shown = segments.filter((s) => s.value > 0);
  const gap = shown.length > 1 ? 2 : 0;
  let offset = 0;
  return (
    <div className="ring-wrap">
      <div className="ring-chart">
        <svg viewBox="0 0 140 140" role="img" aria-label={caption}>
          <circle cx="70" cy="70" r={r} className="ring-track" />
          {total > 0 &&
            segments.map((s, i) => {
              if (!s.value) return null;
              const len = (s.value / total) * c;
              const el = (
                <circle
                  key={s.label}
                  cx="70"
                  cy="70"
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={hover === i ? 20 : 16}
                  strokeDasharray={`${Math.max(len - gap, 0.5)} ${c}`}
                  // Xoay từng phần tới vị trí bắt đầu (ổn định hơn dashoffset âm).
                  transform={`rotate(${-90 + (offset / c) * 360} 70 70)`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  <title>{`${s.label}: ${s.value}`}</title>
                </circle>
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="ring-center">{center}</div>
      </div>
      <ul className="chart-legend vertical">
        {segments.map((s, i) => (
          <li
            key={s.label}
            className={hover === i ? "active" : ""}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <i style={{ background: s.color }} />
            <span>{s.label}</span>
            <strong>{s.value}</strong>
            <em>{total ? Math.round((s.value / total) * 100) : 0}%</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Đồng hồ nửa vòng cho một tỷ lệ (0–100%). */
export function Gauge({
  value,
  label,
  sub,
}: {
  value: number | null;
  label: string;
  sub: string;
}) {
  const pct = value == null ? 0 : Math.min(Math.max(value, 0), 1) * 100;
  const arc = "M 16 84 A 64 64 0 0 1 144 84";
  return (
    <div className="gauge">
      <svg viewBox="0 0 160 96" role="img" aria-label={`${label}: ${formatRate(value)}`}>
        <path d={arc} className="gauge-track" pathLength={100} />
        {pct > 0 && (
          <path
            d={arc}
            className="gauge-fill"
            pathLength={100}
            strokeDasharray={`${pct} 100`}
          />
        )}
      </svg>
      <div className="gauge-text">
        <strong>{formatRate(value)}</strong>
        <span>{label}</span>
      </div>
      <small>{sub}</small>
    </div>
  );
}

/** 4 loại nghiệp vụ tạo nên Tổng hồ sơ; màu theo bảng màu đã kiểm định. */
const parts = [
  { id: "dkm", label: "Đăng ký mới", color: "#257de0" },
  { id: "sangten", label: "Sang tên", color: "#f47230" },
  { id: "capdoi", label: "Cấp đổi, lại", color: "#00b894" },
  { id: "thuhoi", label: "Thu hồi", color: "#f2a600" },
] as const;

/** Cột chồng: Tổng hồ sơ của từng loại xe chia theo nghiệp vụ. */
export function RecordColumns({
  totals,
  vehicle = "all",
  onPick,
}: {
  totals: Values;
  vehicle?: VehicleId | "all";
  /** Bỏ trống khi chỉ xem (dashboard đơn vị): cột không lọc được. */
  onPick?: (v: VehicleId | "all") => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const cols = vehicles.map((v) => {
    const segs = parts.map((p) => ({
      ...p,
      value: totals[fieldKey(v.id, p.id)] ?? 0,
    }));
    return { ...v, segs, total: segs.reduce((s, x) => s + x.value, 0) };
  });
  const max = Math.max(1, ...cols.map((c) => c.total));
  const hovered = (() => {
    if (!hover) return null;
    const [vid, pid] = hover.split(":");
    const col = cols.find((c) => c.id === vid)!;
    const seg = col.segs.find((s) => s.id === pid)!;
    return `${col.name} · ${seg.label}: ${formatNumber(seg.value)} hồ sơ (${
      col.total ? Math.round((seg.value / col.total) * 100) : 0
    }%)`;
  })();
  return (
    <div className="columns-chart">
      <ul className="chart-legend">
        {parts.map((p) => (
          <li key={p.id}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
          </li>
        ))}
      </ul>
      <div className="columns" role="list">
        {cols.map((c) => (
          <button
            key={c.id}
            role="listitem"
            className={`column ${vehicle === c.id ? "active" : ""} ${
              vehicle !== "all" && vehicle !== c.id ? "dim" : ""
            }`}
            onClick={() => onPick?.(vehicle === c.id ? "all" : c.id)}
            aria-pressed={onPick ? vehicle === c.id : undefined}
            tabIndex={onPick ? undefined : -1}
            aria-label={`${c.name}: ${formatNumber(c.total)} hồ sơ`}
          >
            <span className="column-total">{formatNumber(c.total)}</span>
            <span className="column-track">
              <span
                className="column-stack"
                style={{ height: `${(c.total / max) * 100}%` }}
              >
                {c.segs.map((s) =>
                  s.value ? (
                    <span
                      key={s.id}
                      className="column-seg"
                      style={{ flexGrow: s.value, background: s.color }}
                      onMouseEnter={() => setHover(`${c.id}:${s.id}`)}
                      onMouseLeave={() => setHover(null)}
                    />
                  ) : null,
                )}
              </span>
            </span>
            <span className="column-label">
              <VehicleIcon id={c.id} size={14} /> {c.name}
            </span>
          </button>
        ))}
      </div>
      <p className="chart-caption" aria-live="polite">
        {hovered ??
          `Rê chuột vào cột để xem từng nghiệp vụ${onPick ? " · bấm để lọc theo loại xe" : ""}`}
      </p>
    </div>
  );
}
