import { z } from "zod";

/** Định nghĩa biểu nằm ở form-def.ts; file này giữ loại kỳ, định dạng và schema gửi báo cáo. */
export {
  vehicles,
  MAX_COUNT,
  MAX_MONEY,
  type VehicleId,
  type Values,
} from "./form-def";
import { MAX_MONEY } from "./form-def";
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

export const notesSchema = z.object({
  highlights: z.string().max(5000),
  difficulties: z.string().max(5000),
  progress: z.string().max(5000).default(""),
});
export const reportSchema = z.object({
  periodId: z.string().min(1).max(100),
  formVersion: z.number().int().positive(),
  version: z.number().int().nonnegative(),
  idempotencyKey: z.uuid(),
  intent: z.enum(["DRAFT", "COMPLETE"]),
  values: z.record(z.string(), z.number().int().min(0).max(MAX_MONEY).nullable()),
  notes: notesSchema,
  reporterName: z.string().trim().min(2, "Nhập tên người gửi.").max(120),
});
export type ReportInput = z.infer<typeof reportSchema>;
export const draftImportSchema = reportSchema
  .omit({ idempotencyKey: true, intent: true })
  .extend({
    reporterName: z.string().max(120),
  });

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
