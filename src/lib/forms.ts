import { z } from "zod";

/**
 * Biểu báo cáo đăng ký xe theo mẫu "BÁO CÁO THÁNG CHI TIẾT":
 * 4 loại xe × 11 ô nhập; tổng hồ sơ và 2 tỷ lệ được tính tự động.
 */
export const FORM_VERSION = 2;
export const kinds = {
  WEEK: "Tuần",
  MONTH: "Tháng",
  QUARTER: "Quý",
  HALF_YEAR: "6 tháng",
  YEAR: "Năm",
};
export type Kind = keyof typeof kinds;
/** Ứng dụng chỉ dùng kỳ báo cáo tháng; các loại khác chỉ còn để đọc dữ liệu cũ. */
export const REPORT_KIND = "MONTH" as const;

export const vehicles = [
  { id: "oto", name: "Ô tô", short: "Ô tô", feeLabel: "Lệ phí xe ô tô (toàn trình và trực tiếp)" },
  { id: "moto", name: "Mô tô", short: "Mô tô", feeLabel: "Lệ phí xe mô tô" },
  { id: "xmd", name: "Xe máy điện", short: "XM điện", feeLabel: "Lệ phí xe máy điện" },
  { id: "khac", name: "Xe khác", short: "Xe khác", feeLabel: "Lệ phí xe khác" },
] as const;
export type VehicleId = (typeof vehicles)[number]["id"];

export const sections = [
  {
    id: "records",
    name: "Hồ sơ đăng ký",
    description: "Bốn loại hồ sơ cộng thành Tổng hồ sơ",
  },
  {
    id: "online",
    name: "Toàn trình và số hóa",
    description: "Hồ sơ giải quyết toàn trình và hồ sơ đã số hóa",
  },
  { id: "fee", name: "Lệ phí", description: "Tổng lệ phí thu được trong kỳ" },
  {
    id: "public",
    name: "Dịch vụ công",
    description: "Trường hợp qua dịch vụ công và đánh giá trên VNeID",
  },
  { id: "penalty", name: "Xử phạt", description: "Số trường hợp và số tiền xử phạt" },
] as const;
export type SectionId = (typeof sections)[number]["id"];

const metricDefs = [
  {
    id: "dkm",
    section: "records",
    label: "Đăng ký xe mới",
    hint: "Số hồ sơ ĐKM 1 phần + hồ sơ toàn trình",
    unit: "Hồ sơ",
  },
  { id: "sangten", section: "records", label: "Sang tên", hint: "", unit: "Hồ sơ" },
  {
    id: "capdoi",
    section: "records",
    label: "Cấp đổi, cấp lại",
    hint: "",
    unit: "Hồ sơ",
  },
  { id: "thuhoi", section: "records", label: "Thu hồi", hint: "", unit: "Hồ sơ" },
  {
    id: "toantrinh",
    section: "online",
    label: "Hồ sơ toàn trình",
    hint: "Không tính hồ sơ ĐKM 1 phần",
    unit: "Hồ sơ",
  },
  { id: "sohoa", section: "online", label: "Hồ sơ số hóa", hint: "", unit: "Hồ sơ" },
  { id: "lephi", section: "fee", label: "Lệ phí", hint: "", unit: "Đồng" },
  {
    id: "dvc",
    section: "public",
    label: "Trường hợp qua dịch vụ công",
    hint: "Tỷ lệ = trường hợp DVC / Tổng hồ sơ",
    unit: "Trường hợp",
  },
  {
    id: "vneid",
    section: "public",
    label: "Số hồ sơ đánh giá VNeID",
    hint: "Tỷ lệ = hồ sơ đánh giá / trường hợp DVC",
    unit: "Hồ sơ",
  },
  {
    id: "xp_th",
    section: "penalty",
    label: "Trường hợp xử phạt",
    hint: "",
    unit: "Trường hợp",
  },
  {
    id: "xp_tien",
    section: "penalty",
    label: "Số tiền xử phạt",
    hint: "",
    unit: "Đồng",
  },
] as const;
export type MetricId = (typeof metricDefs)[number]["id"];
export const MAX_COUNT = 10_000_000;
export const MAX_MONEY = 1_000_000_000_000;

export type Field = {
  key: string;
  code: string;
  label: string;
  hint: string;
  unit: string;
  money: boolean;
  max: number;
  vehicle: VehicleId;
  metric: MetricId;
  section: SectionId;
  aggregation: "sum";
};
export const fields: Field[] = vehicles.flatMap((v) =>
  metricDefs.map((m) => ({
    key: `${v.id}_${m.id}`,
    code: `${v.name} · ${m.label}`,
    label: m.id === "lephi" ? v.feeLabel : m.label,
    hint: m.hint,
    unit: m.unit,
    money: m.unit === "Đồng",
    max: m.unit === "Đồng" ? MAX_MONEY : MAX_COUNT,
    vehicle: v.id,
    metric: m.id,
    section: m.section,
    aggregation: "sum" as const,
  })),
);
export const fieldKey = (vehicle: VehicleId, metric: MetricId) =>
  `${vehicle}_${metric}`;
export const fieldByKey = new Map(fields.map((f) => [f.key, f]));

export type Values = Record<string, number | null>;

/** Các chỉ số tính tự động giống công thức trong file Excel mẫu. */
export function derived(values: Values, vehicle: VehicleId) {
  const get = (m: MetricId) => values[fieldKey(vehicle, m)];
  const parts = (["dkm", "sangten", "capdoi", "thuhoi"] as const).map(get);
  const total = parts.every((v) => v == null)
    ? null
    : parts.reduce<number>((s, v) => s + (v ?? 0), 0);
  const dvc = get("dvc"),
    vneid = get("vneid");
  return {
    total,
    dvcRate: dvc != null && total ? dvc / total : null,
    vneidRate: vneid != null && dvc ? vneid / dvc : null,
  };
}
export function formatNumber(value: number | null | undefined) {
  return value == null ? "—" : value.toLocaleString("vi-VN");
}
/** Tiền viết gọn: 16.700.000 → "16,7 tr", 2.300.000.000 → "2,3 tỷ". */
export function formatMoneyShort(value: number | null | undefined) {
  if (value == null) return "—";
  if (Math.abs(value) >= 1e9)
    return `${(value / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`;
  if (Math.abs(value) >= 1e6)
    return `${(value / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  return value.toLocaleString("vi-VN");
}
export function formatRate(value: number | null) {
  return value == null
    ? "—"
    : `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
}

export const phoneSchema = z
  .string()
  // Cho phép gõ có dấu cách, chấm, gạch: "0912 345 678" → "0912345678".
  .transform((v) => v.trim().replace(/[\s.\-()]/g, ""))
  .pipe(
    z
      .string()
      .regex(
        /^(?:0[0-9]{9}|\+84[0-9]{9})$/,
        "Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0 (hoặc +84).",
      ),
  );
export const notesSchema = z.object({
  highlights: z.string().max(5000),
  difficulties: z.string().max(5000),
  progress: z.string().max(5000).default(""),
});
export const reportSchema = z.object({
  periodId: z.string().min(1).max(100),
  formVersion: z.literal(FORM_VERSION),
  version: z.number().int().nonnegative(),
  idempotencyKey: z.uuid(),
  intent: z.enum(["DRAFT", "COMPLETE"]),
  values: z.record(z.string(), z.number().int().min(0).max(MAX_MONEY).nullable()),
  notes: notesSchema,
  reporterName: z.string().trim().min(2, "Nhập tên người gửi.").max(120),
  reporterPhone: phoneSchema,
});
export type ReportInput = z.infer<typeof reportSchema>;
export const draftImportSchema = reportSchema
  .omit({ idempotencyKey: true, intent: true })
  .extend({
    reporterName: z.string().max(120),
    reporterPhone: z.string().max(30),
  });

/** Mọi loại kỳ dùng chung một biểu. */
export function applicableFields() {
  return fields;
}
export function inspectValues(values: Values) {
  const missing = fields.filter((f) => values[f.key] == null).map((f) => f.key);
  const errors: Record<string, string> = {};
  const warnings: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const field = fieldByKey.get(key);
    if (!field) {
      errors[key] = "Ô không thuộc biểu đang nhập.";
      continue;
    }
    if (
      value != null &&
      (!Number.isSafeInteger(value) || value < 0 || value > field.max)
    )
      errors[key] =
        `Nhập số nguyên từ 0 đến ${field.max.toLocaleString("vi-VN")}.`;
  }
  for (const v of vehicles) {
    const { total } = derived(values, v.id);
    const dvc = values[fieldKey(v.id, "dvc")],
      vneid = values[fieldKey(v.id, "vneid")],
      fine = values[fieldKey(v.id, "xp_th")],
      money = values[fieldKey(v.id, "xp_tien")];
    if (dvc != null && dvc > (total ?? 0))
      warnings[fieldKey(v.id, "dvc")] =
        "Lớn hơn Tổng hồ sơ: tỷ lệ dịch vụ công sẽ vượt 100%.";
    if (vneid != null && vneid > (dvc ?? 0))
      warnings[fieldKey(v.id, "vneid")] =
        "Lớn hơn số trường hợp DVC: tỷ lệ đánh giá sẽ vượt 100%.";
    if (fine === 0 && money != null && money > 0)
      warnings[fieldKey(v.id, "xp_tien")] =
        "Có số tiền xử phạt nhưng số trường hợp bằng 0.";
    if (fine != null && fine > 0 && money === 0)
      warnings[fieldKey(v.id, "xp_tien")] =
        "Có trường hợp xử phạt nhưng số tiền bằng 0.";
  }
  return {
    missing,
    errors,
    warnings,
    completed: fields.length - missing.length,
    required: fields.length,
    complete: !missing.length && !Object.keys(errors).length,
  };
}
export function canonicalValues(values: Values): Values {
  return Object.fromEntries(fields.map((f) => [f.key, values[f.key] ?? null]));
}
export function initialValues(stored: Values = {}): Values {
  return Object.fromEntries(fields.map((f) => [f.key, stored[f.key] ?? 0]));
}
export function slug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 70);
}
export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
}
export function formatDay(value: string | Date) {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
}
export function timing(
  due: string | Date,
  firstComplete?: string | Date | null,
  now = new Date(),
) {
  if (firstComplete)
    return new Date(firstComplete) <= new Date(due) ? "ON_TIME" : "LATE";
  return now > new Date(due) ? "OVERDUE" : "PENDING";
}
