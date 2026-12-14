"use client";
import { useState, type ReactNode } from "react";
import { formatMoneyShort, formatNumber, formatRate } from "@/lib/forms";
import {
  roleRow,
  roleRows,
  roleValue,
  valueOf,
  vehicles,
  type FormDef,
  type Values,
  type VehicleId,
} from "@/lib/form-def";
import { VehicleIcon } from "./vehicle-report";

export type Tone = "blue" | "green" | "orange" | "aqua" | "violet" | "red" | "gray";

/**
 * Ô chỉ số: nhãn chữ hoa và biểu tượng màu ở trên, số lớn tô màu theo nhóm.
 * `hero` là thẻ nổi bật nền đỏ đậm (dùng cho Lệ phí).
 */
export function KpiTile({
  icon,
  tone,
  label,
  value,
  sub,
  title,
  hero = false,
  children,
}: {
  icon: ReactNode;
  tone: Tone;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  title?: string;
  hero?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`kpi-tile tone-${tone} ${hero ? "hero" : ""}`} title={title}>
      <div className="kpi-head">
        <span className="kpi-label">{label}</span>
        <span className={`kpi-icon ${tone}`}>{icon}</span>
      </div>
      <div className="kpi-body">
        <strong className="kpi-value">{value}</strong>
        {children}
        {sub && <small className="kpi-sub">{sub}</small>}
      </div>
    </div>
  );
}

/** Màu nhận diện từng loại xe trên thẻ (viền trái, nhãn, biểu tượng, lệ phí). */
export const vehicleTone: Record<VehicleId, Tone> = {
  oto: "blue",
  moto: "aqua",
  xmd: "violet",
  khac: "orange",
};

/**
 * 4 thẻ loại xe có viền màu bên trái: tổng hồ sơ, tỷ lệ DVC/VNeID và lệ phí.
 * Có `onPick` thì bấm thẻ để lọc theo loại xe (dashboard admin).
 */
export function VehicleCards({
  form,
  values,
  vehicle = "all",
  onPick,
}: {
  form: FormDef;
  values: Values;
  vehicle?: VehicleId | "all";
  onPick?: (v: VehicleId | "all") => void;
}) {
  const rows = vehicles.map((v) => ({
    ...v,
    d: {
      total: roleValue(form, values, "total", v.id),
      dvcRate: roleValue(form, values, "dvcRate", v.id),
      vneidRate: roleValue(form, values, "vneidRate", v.id),
    },
    fee: roleValue(form, values, "fee", v.id) ?? 0,
  }));
  const hasFee = !!roleRow(form, "fee");
  const sum = rows.reduce((s, r) => s + (r.d.total ?? 0), 0);
  return (
    <div className="vehicle-cards">
      {rows.map((r, i) => {
        const total = r.d.total ?? 0;
        const share = sum ? total / sum : 0;
        const Tag = onPick ? "button" : "div";
        return (
          <Tag
            key={r.id}
            className={`vehicle-card tone-${vehicleTone[r.id]} ${
              vehicle === r.id ? "active" : ""
            } ${vehicle !== "all" && vehicle !== r.id ? "dim" : ""}`}
            {...(onPick
              ? {
                  onClick: () => onPick(vehicle === r.id ? "all" : r.id),
                  "aria-pressed": vehicle === r.id,
                  title: "Bấm để lọc theo loại xe này",
                }
              : {})}
          >
            <div className="vc-head">
              <div>
                <span className="vc-badge">Loại xe {i + 1}</span>
                <h3>{r.name}</h3>
              </div>
              <span className={`kpi-icon ${vehicleTone[r.id]}`}>
                <VehicleIcon id={r.id} size={18} />
              </span>
            </div>
            <div className="vc-share" title={`${Math.round(share * 100)}% tổng hồ sơ`}>
              <span style={{ width: `${share * 100}%` }} />
            </div>
            <dl className="vc-stats">
              <div>
                <dt>Tổng HS</dt>
                <dd>{formatNumber(total)}</dd>
              </div>
              <div className="vc-fee" hidden={!hasFee}>
                <dt>Lệ phí</dt>
                <dd title={`${formatNumber(r.fee)} đồng`}>
                  {formatMoneyShort(r.fee)} đ
                </dd>
              </div>
              <div>
                <dt>Tỷ lệ DVC</dt>
                <dd>{formatRate(r.d.dvcRate)}</dd>
              </div>
              <div className="vc-fee">
                <dt>Tỷ lệ VNeID</dt>
                <dd className="plain">{formatRate(r.d.vneidRate)}</dd>
              </div>
            </dl>
          </Tag>
        );
      })}
    </div>
  );
}

/** Danh sách đơn vị cần đôn đốc: chưa gửi trước, rồi đến gửi tạm. */
export function AttentionList({
  items,
  onPick,
  limit = 4,
}: {
  items: { id: string; name: string; code: string; state: "empty" | "draft" }[];
  onPick?: (id: string) => void;
  limit?: number;
}) {
  const [all, setAll] = useState(false);
  if (!items.length)
    return (
      <div className="attention-empty">
        <strong>Tất cả đơn vị đã nộp đủ</strong>
        <span>Không còn đơn vị nào cần đôn đốc trong kỳ này.</span>
      </div>
    );
  const shown = all ? items : items.slice(0, limit);
  return (
    <>
      <ul className="attention-list">
        {shown.map((u) => (
          <li key={u.id}>
            <button
              className={`attention-item ${u.state}`}
              onClick={() => onPick?.(u.id)}
              disabled={!onPick}
            >
              <span className="attention-state">
                {u.state === "empty" ? "Chưa gửi" : "Gửi tạm, chưa nộp đủ"}
              </span>
              <strong>{u.name}</strong>
              <small>{u.code}</small>
            </button>
          </li>
        ))}
      </ul>
      {items.length > limit && (
        <button className="link-button attention-more" onClick={() => setAll(!all)}>
          {all ? "Thu gọn" : `Xem cả ${items.length} đơn vị`}
        </button>
      )}
    </>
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

/** Màu đã kiểm định cho tối đa 4 nghiệp vụ; nhiều hơn thì gộp phần còn lại vào "Khác". */
const PART_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600"];
function recordParts(form: FormDef) {
  const rows = roleRows(form, "recordPart");
  const shown = rows.length > 4 ? rows.slice(0, 3) : rows;
  const rest = rows.length > 4 ? rows.slice(3) : [];
  return [
    ...shown.map((r, i) => ({ ids: [r.id], id: r.id, label: r.short || r.label, color: PART_COLORS[i] })),
    ...(rest.length
      ? [{ ids: rest.map((r) => r.id), id: "other", label: "Khác", color: PART_COLORS[3] }]
      : []),
  ];
}

/** Cột chồng: Tổng hồ sơ của từng loại xe chia theo nghiệp vụ. */
export function RecordColumns({
  form,
  totals,
  vehicle = "all",
  onPick,
}: {
  form: FormDef;
  totals: Values;
  vehicle?: VehicleId | "all";
  /** Bỏ trống khi chỉ xem (dashboard đơn vị): cột không lọc được. */
  onPick?: (v: VehicleId | "all") => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const parts = recordParts(form);
  const cols = vehicles.map((v) => {
    const segs = parts.map((p) => ({
      ...p,
      value: p.ids.reduce((sum, id) => sum + (valueOf(form, totals, id, v.id) ?? 0), 0),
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
