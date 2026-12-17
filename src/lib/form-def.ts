import { z } from "zod";

/**
 * Biểu báo cáo dạng cấu hình. Mỗi kỳ lưu kèm định nghĩa biểu (Period.formSnapshot)
 * nên báo cáo cũ luôn hiển thị theo đúng biểu lúc nhập.
 *
 * - Dòng "theo loại xe" có 4 ô: khóa `<loại xe>_<id>`, ví dụ `oto_dkm`.
 * - Dòng "chung đơn vị" có 1 ô: khóa `unit_<id>`.
 * - Dòng tính tự động (tổng, tỷ lệ) không lưu, tính lại khi hiển thị.
 */

export const vehicles = [
  { id: "oto", name: "Ô tô", short: "Ô tô" },
  { id: "moto", name: "Mô tô", short: "Mô tô" },
  { id: "xmd", name: "Xe máy điện", short: "XM điện" },
  { id: "khac", name: "Xe máy chuyên dùng", short: "XM chuyên dùng" },
] as const;
export type VehicleId = (typeof vehicles)[number]["id"];
export type Column = VehicleId | "all";

export const MAX_COUNT = 10_000_000;
export const MAX_MONEY = 1_000_000_000_000;

/** Vai trò để dashboard biết dòng nào là tổng hồ sơ, tỷ lệ, lệ phí… */
export const roles = {
  total: "Tổng hồ sơ",
  recordPart: "Thành phần tổng hồ sơ (biểu đồ cơ cấu)",
  dvcTotal: "Tổng hồ sơ qua DVC",
  dvcRate: "Tỷ lệ DVC",
  vneidRate: "Tỷ lệ đánh giá VNeID",
  fee: "Tổng lệ phí",
  penaltyCount: "Trường hợp xử phạt",
  penaltyMoney: "Số tiền xử phạt",
} as const;
export type Role = keyof typeof roles;
export const uniqueRoles = Object.keys(roles).filter(
  (r) => r !== "recordPart",
) as Exclude<Role, "recordPart">[];

const idSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, "Mã chỉ gồm chữ thường, số và dấu _.");

export const calcSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("sum"), of: z.array(idSchema).min(1).max(40) }),
  z.object({ type: z.literal("ratio"), num: idSchema, den: idSchema }),
]);
export const rowSchema = z.object({
  id: idSchema,
  section: idSchema,
  label: z.string().trim().min(1, "Nhập tên chỉ tiêu.").max(200),
  short: z.string().trim().max(40).optional(),
  hint: z.string().trim().max(300).optional(),
  unit: z.enum(["count", "money"]).default("count"),
  scope: z.enum(["vehicle", "unit"]).default("vehicle"),
  calc: calcSchema.optional(),
  role: z.enum(Object.keys(roles) as [Role, ...Role[]]).optional(),
});
export const sectionSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1, "Nhập tên nhóm.").max(120),
  description: z.string().trim().max(300).optional(),
});
export const ruleSchema = z.object({
  id: idSchema,
  left: idSchema,
  op: z.enum(["lte", "gte", "eq"]),
  right: idSchema,
  level: z.enum(["error", "warning"]),
  message: z.string().trim().min(1).max(300),
});
export const formDefSchema = z.object({
  title: z.string().trim().min(1).max(200),
  sections: z.array(sectionSchema).min(1).max(30),
  rows: z.array(rowSchema).min(1).max(120),
  rules: z.array(ruleSchema).max(60).default([]),
});
export type FormRow = z.infer<typeof rowSchema>;
export type FormSection = z.infer<typeof sectionSchema>;
export type FormRule = z.infer<typeof ruleSchema>;
export type FormDef = z.infer<typeof formDefSchema>;
export type Values = Record<string, number | null>;

export const opText = { lte: "≤", gte: "≥", eq: "=" } as const;

export function cellKey(row: FormRow, vehicle: VehicleId | null) {
  return row.scope === "unit" ? `unit_${row.id}` : `${vehicle}_${row.id}`;
}
export const isInput = (row: FormRow) => !row.calc;
export const isRatio = (row: FormRow) => row.calc?.type === "ratio";
export const isMoneyRow = (def: FormDef, row: FormRow): boolean =>
  row.calc?.type === "sum"
    ? row.calc.of.every((id) => {
        const r = rowById(def, id);
        return r ? isMoneyRow(def, r) : false;
      })
    : row.calc?.type === "ratio"
      ? false
      : row.unit === "money";

const rowCache = new WeakMap<FormDef, Map<string, FormRow>>();
export function rowById(def: FormDef, id: string) {
  let map = rowCache.get(def);
  if (!map) {
    map = new Map(def.rows.map((r) => [r.id, r]));
    rowCache.set(def, map);
  }
  return map.get(id);
}
export function roleRow(def: FormDef, role: Role) {
  return def.rows.find((r) => r.role === role);
}
export function roleRows(def: FormDef, role: Role) {
  return def.rows.filter((r) => r.role === role);
}

/** Danh sách ô nhập (theo thứ tự hiển thị). */
export function inputCells(def: FormDef) {
  const cells: { key: string; row: FormRow; vehicle: VehicleId | null }[] = [];
  for (const row of def.rows.filter(isInput)) {
    if (row.scope === "unit") cells.push({ key: cellKey(row, null), row, vehicle: null });
    else for (const v of vehicles) cells.push({ key: cellKey(row, v.id), row, vehicle: v.id });
  }
  return cells;
}

/** Giá trị một dòng cho một loại xe hoặc cột Cộng ("all"). */
export function valueOf(
  def: FormDef,
  values: Values,
  rowId: string,
  column: Column,
  depth = 0,
): number | null {
  const row = rowById(def, rowId);
  if (!row || depth > 20) return null;
  if (!row.calc) {
    if (row.scope === "unit") return values[cellKey(row, null)] ?? null;
    if (column !== "all") return values[cellKey(row, column)] ?? null;
    const parts = vehicles.map((v) => values[cellKey(row, v.id)]);
    return parts.every((p) => p == null)
      ? null
      : parts.reduce<number>((s, p) => s + (p ?? 0), 0);
  }
  if (row.calc.type === "sum") {
    const parts = row.calc.of.map((id) => valueOf(def, values, id, column, depth + 1));
    return parts.every((p) => p == null)
      ? null
      : parts.reduce<number>((s, p) => s + (p ?? 0), 0);
  }
  const n = valueOf(def, values, row.calc.num, column, depth + 1);
  const d = valueOf(def, values, row.calc.den, column, depth + 1);
  return n != null && d ? n / d : null;
}
export function roleValue(def: FormDef, values: Values, role: Role, column: Column) {
  const row = roleRow(def, role);
  return row ? valueOf(def, values, row.id, column) : null;
}
/** Các cột cần hiển thị của một dòng: dòng chung đơn vị chỉ có cột Cộng. */
export function rowColumns(row: FormRow): Column[] {
  return row.scope === "unit" ? ["all"] : [...vehicles.map((v) => v.id), "all"];
}

export function inspectValues(def: FormDef, values: Values) {
  const cells = inputCells(def);
  const known = new Map(cells.map((c) => [c.key, c]));
  const missing = cells.filter((c) => values[c.key] == null).map((c) => c.key);
  const errors: Record<string, string> = {};
  const ruleErrors: Record<string, string> = {};
  const warnings: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const cell = known.get(key);
    if (!cell) {
      errors[key] = "Ô không thuộc biểu đang nhập.";
      continue;
    }
    const max = cell.row.unit === "money" ? MAX_MONEY : MAX_COUNT;
    if (value != null && (!Number.isSafeInteger(value) || value < 0 || value > max))
      errors[key] = `Nhập số nguyên từ 0 đến ${max.toLocaleString("vi-VN")}.`;
  }
  for (const rule of def.rules) {
    const left = rowById(def, rule.left),
      right = rowById(def, rule.right);
    if (!left || !right) continue;
    const columns: Column[] =
      left.scope === "unit" && right.scope === "unit"
        ? ["all"]
        : vehicles.map((v) => v.id);
    for (const col of columns) {
      const a = valueOf(def, values, left.id, col),
        b = valueOf(def, values, right.id, col);
      if (a == null || b == null) continue;
      const ok =
        rule.op === "lte" ? a <= b + 1e-9 : rule.op === "gte" ? a + 1e-9 >= b : Math.abs(a - b) < 1e-9;
      if (ok) continue;
      const key = cellKey(left, col === "all" ? null : col);
      (rule.level === "error" ? ruleErrors : warnings)[key] = rule.message;
    }
  }
  return {
    missing,
    errors,
    ruleErrors,
    warnings,
    completed: cells.length - missing.length,
    required: cells.length,
    complete:
      !missing.length &&
      !Object.keys(errors).length &&
      !Object.keys(ruleErrors).length,
  };
}
export function canonicalValues(def: FormDef, values: Values): Values {
  return Object.fromEntries(inputCells(def).map((c) => [c.key, values[c.key] ?? null]));
}

export function onlyCarHasValues(def: FormDef, values: Values): boolean {
  const groups = new Set<VehicleId>();
  for (const { key, vehicle } of inputCells(def))
    if (vehicle && (values[key] ?? 0) > 0) groups.add(vehicle);
  return groups.size === 1 && groups.has("oto");
}

export function initialValues(def: FormDef, stored: Values = {}): Values {
  return Object.fromEntries(inputCells(def).map((c) => [c.key, stored[c.key] ?? 0]));
}

/** Kiểm tra định nghĩa biểu trước khi lưu (tham chiếu, vòng lặp, phạm vi). */
export function validateForm(def: FormDef): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const s of def.sections)
    if (ids.has(`s:${s.id}`)) problems.push(`Trùng mã nhóm "${s.id}".`);
    else ids.add(`s:${s.id}`);
  const rowIds = new Set<string>();
  for (const r of def.rows) {
    if (rowIds.has(r.id)) problems.push(`Trùng mã chỉ tiêu "${r.id}".`);
    rowIds.add(r.id);
    if (!ids.has(`s:${r.section}`))
      problems.push(`"${r.label}" thuộc nhóm không tồn tại.`);
  }
  for (const s of def.sections)
    if (!def.rows.some((r) => r.section === s.id))
      problems.push(`Nhóm "${s.name}" chưa có chỉ tiêu nào.`);
  if (!def.rows.some(isInput)) problems.push("Biểu cần ít nhất một ô nhập.");
  const refs = (r: FormRow) =>
    !r.calc ? [] : r.calc.type === "sum" ? r.calc.of : [r.calc.num, r.calc.den];
  for (const r of def.rows) {
    for (const id of refs(r)) {
      const target = rowById(def, id);
      if (!target) problems.push(`"${r.label}" dùng chỉ tiêu không tồn tại "${id}".`);
      else if (id === r.id) problems.push(`"${r.label}" không được tự tham chiếu.`);
      else if (r.calc?.type === "sum" && target.scope !== r.scope)
        problems.push(
          `"${r.label}" cộng chỉ tiêu khác phạm vi ("${target.label}"): chỉ cộng các dòng cùng theo loại xe hoặc cùng chung đơn vị.`,
        );
      else if (r.calc?.type === "sum" && isRatio(target))
        problems.push(`"${r.label}" không được cộng một tỷ lệ ("${target.label}").`);
    }
    if (r.calc?.type === "ratio") {
      const n = rowById(def, r.calc.num),
        d = rowById(def, r.calc.den);
      if (n && d && n.scope !== d.scope)
        problems.push(`"${r.label}": tử số và mẫu số phải cùng phạm vi.`);
      if (n && d && (n.scope !== r.scope || d.scope !== r.scope))
        problems.push(`"${r.label}": phạm vi tỷ lệ phải giống tử số và mẫu số.`);
    }
  }
  // Phát hiện vòng lặp công thức.
  const state = new Map<string, number>();
  const visit = (id: string, path: string[]): boolean => {
    const s = state.get(id);
    if (s === 2) return false;
    if (s === 1) {
      problems.push(`Công thức vòng lặp: ${[...path, id].join(" → ")}.`);
      return true;
    }
    state.set(id, 1);
    const r = rowById(def, id);
    if (r) for (const next of refs(r)) if (visit(next, [...path, id])) return true;
    state.set(id, 2);
    return false;
  };
  for (const r of def.rows) if (visit(r.id, [])) break;
  for (const role of uniqueRoles)
    if (roleRows(def, role).length > 1)
      problems.push(`Vai trò "${roles[role]}" chỉ gán cho một chỉ tiêu.`);
  const ruleIds = new Set<string>();
  for (const rule of def.rules) {
    if (ruleIds.has(rule.id)) problems.push(`Trùng mã ràng buộc "${rule.id}".`);
    ruleIds.add(rule.id);
    const l = rowById(def, rule.left),
      rr = rowById(def, rule.right);
    if (!l || !rr) problems.push(`Ràng buộc "${rule.message}" dùng chỉ tiêu không tồn tại.`);
    else if (l.scope !== rr.scope)
      problems.push(`Ràng buộc "${rule.message}": hai vế phải cùng phạm vi.`);
  }
  return [...new Set(problems)];
}

/** Đọc định nghĩa biểu của một kỳ; kỳ cũ lưu danh sách ô kiểu cũ dùng biểu dựng sẵn. */
export function formOfPeriod(period: { formVersion: number; formSnapshot?: unknown }): FormDef | null {
  const parsed = formDefSchema.safeParse(period.formSnapshot);
  if (parsed.success) return parsed.data;
  if (period.formVersion === 2) return legacyForm2;
  return null;
}

/** Biểu 2 (11 ô × 4 loại xe), giữ để xem lại các kỳ đã nhập. */
export const legacyForm2: FormDef = {
  title: "Biểu đăng ký xe (bản 2)",
  sections: [
    { id: "records", name: "Hồ sơ đăng ký", description: "Bốn loại hồ sơ cộng thành Tổng hồ sơ" },
    { id: "online", name: "Toàn trình và số hóa" },
    { id: "fee", name: "Lệ phí" },
    { id: "public", name: "Dịch vụ công" },
    { id: "penalty", name: "Xử phạt" },
  ],
  rows: [
    { id: "dkm", section: "records", label: "Đăng ký xe mới", short: "ĐKM", hint: "Số hồ sơ ĐKM 1 phần + hồ sơ toàn trình", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "sangten", section: "records", label: "Sang tên", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "capdoi", section: "records", label: "Cấp đổi, cấp lại", short: "Cấp đổi/lại", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "thuhoi", section: "records", label: "Thu hồi", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "total", section: "records", label: "Tổng hồ sơ", short: "Tổng HS", unit: "count", scope: "vehicle", calc: { type: "sum", of: ["dkm", "sangten", "capdoi", "thuhoi"] }, role: "total" },
    { id: "toantrinh", section: "online", label: "Hồ sơ toàn trình", short: "Toàn trình", hint: "Không tính hồ sơ ĐKM 1 phần", unit: "count", scope: "vehicle" },
    { id: "sohoa", section: "online", label: "Hồ sơ số hóa", short: "Số hóa", unit: "count", scope: "vehicle" },
    { id: "lephi", section: "fee", label: "Lệ phí", unit: "money", scope: "vehicle", role: "fee" },
    { id: "dvc", section: "public", label: "Trường hợp qua dịch vụ công", short: "DVC", unit: "count", scope: "vehicle", role: "dvcTotal" },
    { id: "dvc_rate", section: "public", label: "Tỷ lệ DVC", unit: "count", scope: "vehicle", calc: { type: "ratio", num: "dvc", den: "total" }, role: "dvcRate" },
    { id: "vneid", section: "public", label: "Số hồ sơ đánh giá VNeID", short: "VNeID", unit: "count", scope: "vehicle" },
    { id: "vneid_rate", section: "public", label: "Tỷ lệ VNeID", unit: "count", scope: "vehicle", calc: { type: "ratio", num: "vneid", den: "dvc" }, role: "vneidRate" },
    { id: "xp_th", section: "penalty", label: "Trường hợp xử phạt", short: "XP · TH", unit: "count", scope: "vehicle", role: "penaltyCount" },
    { id: "xp_tien", section: "penalty", label: "Số tiền xử phạt", short: "XP · Tiền", unit: "money", scope: "vehicle", role: "penaltyMoney" },
  ],
  rules: [
    { id: "dvc_le_total", left: "dvc", op: "lte", right: "total", level: "warning", message: "Lớn hơn Tổng hồ sơ: tỷ lệ dịch vụ công sẽ vượt 100%." },
    { id: "vneid_le_dvc", left: "vneid", op: "lte", right: "dvc", level: "warning", message: "Lớn hơn số trường hợp DVC: tỷ lệ đánh giá sẽ vượt 100%." },
  ],
};

export const defaultForm: FormDef = {
  title: "Biểu báo cáo đăng ký xe",
  sections: [
    { id: "records", name: "Hồ sơ đăng ký xe", description: "Bốn loại hồ sơ cộng thành Tổng hồ sơ" },
    { id: "public", name: "Hồ sơ dịch vụ công", description: "Hồ sơ toàn trình, DVC 1 phần hoặc trực tiếp và đánh giá VNeID" },
    { id: "fee", name: "Lệ phí và xử phạt" },
    { id: "cchc", name: "Cải cách hành chính", description: "Nhập một số chung cho cả đơn vị" },
  ],
  rows: [
    { id: "dkm", section: "records", label: "Đăng ký xe mới", short: "ĐKM", hint: "Tổng hồ sơ ĐKM toàn trình + hồ sơ ĐKM 1 phần", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "sangten", section: "records", label: "Sang tên", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "capdoi", section: "records", label: "Cấp đổi, cấp lại", short: "Cấp đổi/lại", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "thuhoi", section: "records", label: "Thu hồi", unit: "count", scope: "vehicle", role: "recordPart" },
    { id: "total", section: "records", label: "Tổng hồ sơ", short: "Tổng HS", hint: "ĐKM + Sang tên + Cấp đổi, cấp lại + Thu hồi", unit: "count", scope: "vehicle", calc: { type: "sum", of: ["dkm", "sangten", "capdoi", "thuhoi"] }, role: "total" },
    { id: "tt_ld", section: "public", label: "Toàn trình xe lắp ráp trong nước (125)", short: "TT lắp ráp", hint: "Hồ sơ tiếp nhận dịch vụ công toàn trình", unit: "count", scope: "vehicle" },
    { id: "tt_nk", section: "public", label: "Toàn trình xe nhập khẩu (126)", short: "TT nhập khẩu", hint: "Hồ sơ tiếp nhận dịch vụ công toàn trình", unit: "count", scope: "vehicle" },
    { id: "tt_dkm", section: "public", label: "Tổng số hồ sơ đăng ký mới toàn trình", short: "ĐKM toàn trình", hint: "(125) + (126), không lớn hơn Đăng ký xe mới", unit: "count", scope: "vehicle", calc: { type: "sum", of: ["tt_ld", "tt_nk"] } },
    { id: "dvc_127", section: "public", label: "Đăng ký cấp biển số lần đầu (127)", short: "127", hint: "DVC 1 phần hoặc trực tiếp", unit: "count", scope: "vehicle" },
    { id: "dvc_128", section: "public", label: "Đăng ký sang tên (128)", short: "128", unit: "count", scope: "vehicle" },
    { id: "dvc_129", section: "public", label: "Cấp đổi chứng nhận đăng ký xe, biển số xe (129)", short: "129", unit: "count", scope: "vehicle" },
    { id: "dvc_131", section: "public", label: "Cấp lại chứng nhận đăng ký xe, biển số xe (131)", short: "131", hint: "DVC 1 phần hoặc trực tiếp", unit: "count", scope: "vehicle" },
    { id: "dvc_133", section: "public", label: "Đăng ký xe tạm thời trực tuyến (133)", short: "133", hint: "DVC 1 phần hoặc trực tiếp", unit: "count", scope: "vehicle" },
    { id: "dvc_135", section: "public", label: "Thu hồi (135)", short: "135", hint: "DVC 1 phần hoặc trực tiếp", unit: "count", scope: "vehicle" },
    { id: "vneid", section: "public", label: "Số hồ sơ đánh giá VNeID", short: "VNeID", unit: "count", scope: "vehicle" },
    { id: "dvc_total", section: "public", label: "Tổng hồ sơ qua DVC", short: "Tổng DVC", hint: "(125) + (126) + (127) + (128) + (129) + (131) + (133) + (135)", unit: "count", scope: "vehicle", calc: { type: "sum", of: ["tt_ld", "tt_nk", "dvc_127", "dvc_128", "dvc_129", "dvc_131", "dvc_133", "dvc_135"] }, role: "dvcTotal" },
    { id: "dvc_rate", section: "public", label: "Tỷ lệ DVC", hint: "Tổng hồ sơ qua DVC / Tổng hồ sơ", unit: "count", scope: "vehicle", calc: { type: "ratio", num: "dvc_total", den: "total" }, role: "dvcRate" },
    { id: "sohoa", section: "public", label: "23. Hồ sơ đã số hóa", short: "Số hóa", unit: "count", scope: "vehicle" },
    { id: "sohoa_rate", section: "public", label: "24. Tỷ lệ hồ sơ đã số hóa / hồ sơ phát sinh cùng kỳ", short: "Tỷ lệ số hóa", unit: "count", scope: "vehicle", calc: { type: "ratio", num: "sohoa", den: "total" } },
    { id: "vneid_rate", section: "public", label: "Tỷ lệ đánh giá VNeID", short: "Tỷ lệ VNeID", hint: "Số hồ sơ đánh giá VNeID / Tổng hồ sơ qua DVC", unit: "count", scope: "vehicle", calc: { type: "ratio", num: "vneid", den: "dvc_total" }, role: "vneidRate" },
    { id: "lephi_tt", section: "fee", label: "Lệ phí đăng ký xe toàn trình", short: "LP toàn trình", unit: "money", scope: "vehicle" },
    { id: "lephi_tp", section: "fee", label: "Lệ phí đăng ký xe 1 phần hoặc trực tiếp", short: "LP 1 phần", unit: "money", scope: "vehicle" },
    { id: "lephi", section: "fee", label: "Tổng lệ phí đăng ký xe", short: "Lệ phí", unit: "money", scope: "vehicle", calc: { type: "sum", of: ["lephi_tt", "lephi_tp"] }, role: "fee" },
    { id: "xp_th", section: "fee", label: "Trường hợp xử phạt", short: "XP · TH", unit: "count", scope: "vehicle", role: "penaltyCount" },
    { id: "xp_tien", section: "fee", label: "Số tiền xử phạt", short: "XP · Tiền", unit: "money", scope: "vehicle", role: "penaltyMoney" },
    { id: "pakn", section: "cchc", label: "Phản ánh kiến nghị trong tháng", short: "PAKN", unit: "count", scope: "unit" },
    { id: "pakn_tl", section: "cchc", label: "Đã trả lời PAKN", short: "Đã trả lời PAKN", unit: "count", scope: "unit" },
    { id: "tuyentruyen", section: "cchc", label: "Công tác tuyên truyền", short: "Tuyên truyền", hint: "Số bài đăng tin trên các trang mạng xã hội", unit: "count", scope: "unit" },
    { id: "vnetraffic", section: "cchc", label: "Số lượt hướng dẫn cài đặt VNeTraffic", short: "VNeTraffic", unit: "count", scope: "unit" },
  ],
  rules: [
    { id: "tt_le_dkm", left: "tt_dkm", op: "lte", right: "dkm", level: "error", message: "Tổng hồ sơ đăng ký mới toàn trình không được lớn hơn Đăng ký xe mới." },
    { id: "dvc_le_total", left: "dvc_total", op: "lte", right: "total", level: "warning", message: "Tổng hồ sơ qua DVC lớn hơn Tổng hồ sơ: tỷ lệ DVC sẽ vượt 100%." },
    { id: "sohoa_le_total", left: "sohoa", op: "lte", right: "total", level: "warning", message: "Hồ sơ số hóa lớn hơn tổng tiếp nhận: tỷ lệ số hóa sẽ vượt 100%." },
    { id: "vneid_le_dvc", left: "vneid", op: "lte", right: "dvc_total", level: "warning", message: "Lớn hơn Tổng hồ sơ qua DVC: tỷ lệ đánh giá sẽ vượt 100%." },
    { id: "pakn_tl_le", left: "pakn_tl", op: "lte", right: "pakn", level: "warning", message: "Số PAKN đã trả lời lớn hơn số PAKN trong tháng." },
  ],
};
export const DEFAULT_FORM_VERSION = 4;

/** Nhóm biểu: xã phường nhập biểu tháng, cấp phòng nhập biểu tuần. */
export const families = {
  COMMUNE: { name: "Xã phường", kind: "MONTH", report: "tháng" },
  DEPARTMENT: { name: "Cấp phòng", kind: "WEEK", report: "tuần" },
} as const;
export type Family = keyof typeof families;
export const familyOfKind = (kind: string): Family =>
  kind === "WEEK" ? "DEPARTMENT" : "COMMUNE";
export const tierOfFamily = (family: Family) => family;

/**
 * Các dòng của biểu dịch vụ công (A24:L48). `source` là mã chỉ tiêu cung cấp số trực tuyến,
 * theo ghi chú trong sheet: (10) là dòng 10 của bảng nhập cấp phòng… Dòng không có nguồn để 0.
 * Mã nguồn trùng với biểu xã phường nên toàn tỉnh cộng được cả hai cấp.
 */
export const dvcServices = [
  { group: "TT", label: "Cấp giấy phép sử dụng thiết bị phát tín hiệu của xe được quyền ưu tiên", ref: "10", source: "tt_tbut", level: "Cục, Tỉnh" },
  { group: "TT", label: "Đăng ký, cấp biển số xe lần đầu đối với xe sản xuất, lắp ráp trong nước", ref: "11", source: "tt_ld", level: "Cục, Tỉnh, Xã" },
  { group: "TT", label: "Đăng ký, cấp biển số xe lần đầu đối với xe nhập khẩu", ref: "12", source: "tt_nk", level: "Cục, Tỉnh, Xã" },
  { group: "TT", label: "Cấp lại chứng nhận đăng ký xe, biển số xe", ref: "", source: null, level: "Cục, Tỉnh, Xã" },
  { group: "TT", label: "Đăng ký xe tạm thời", ref: "", source: null, level: "Cục, Tỉnh, Xã" },
  { group: "TT", label: "Thu hồi chứng nhận đăng ký xe, biển số xe", ref: "", source: null, level: "Cục, Tỉnh, Xã" },
  { group: "TT", label: "Nộp phạt vi phạm hành chính trong lĩnh vực giao thông", ref: "28", source: "xp_vu", level: "Cục, Tỉnh, Xã" },
  { group: "MP", label: "Đăng ký, cấp biển số xe lần đầu", ref: "14", source: "dvc_127", level: "Cục, Tỉnh, Xã" },
  { group: "MP", label: "Đăng ký sang tên, di chuyển xe", ref: "15", source: "dvc_128", level: "Cục, Tỉnh, Xã" },
  { group: "MP", label: "Cấp đổi chứng nhận đăng ký xe, biển số xe", ref: "16", source: "dvc_129", level: "Cục, Tỉnh, Xã" },
  { group: "MP", label: "Cấp lại chứng nhận đăng ký xe, biển số xe", ref: "17", source: "dvc_131", level: "Cục, Tỉnh, Xã" },
  { group: "MP", label: "Đăng ký xe tạm thời", ref: "18", source: "dvc_133", level: "Cục, Tỉnh, Xã" },
  { group: "MP", label: "Thu hồi giấy chứng nhận đăng ký xe, biển số xe", ref: "19", source: "dvc_135", level: "Cục, Tỉnh, Xã" },
] as const;

const v = (id: string, section: string, label: string, extra: Partial<FormRow> = {}): FormRow => ({
  id, section, label, unit: "count", scope: "vehicle", ...extra,
});
const sumRow = (id: string, section: string, label: string, of: string[], extra: Partial<FormRow> = {}): FormRow =>
  v(id, section, label, { calc: { type: "sum", of }, ...extra });
const ratioRow = (id: string, section: string, label: string, num: string, den: string, extra: Partial<FormRow> = {}): FormRow =>
  v(id, section, label, { calc: { type: "ratio", num, den }, ...extra });

const unitRow = (id: string, section: string, label: string, extra: Partial<FormRow> = {}): FormRow =>
  v(id, section, label, { ...extra, scope: "unit" });

export const departmentForm: FormDef = {
  title: "Biểu báo cáo tuần cấp phòng",
  sections: [
    { id: "tiepnhan", name: "Tiếp nhận hồ sơ" },
    { id: "dvc", name: "Dịch vụ công và số hóa" },
    { id: "nghiepvu", name: "Công tác nghiệp vụ" },
    { id: "dangkiem", name: "Công tác đăng kiểm" },
    { id: "cchc", name: "Công tác cải cách hành chính" },
  ],
  rows: [
    sumRow("tn_total", "tiepnhan", "I. Tổng hồ sơ tiếp nhận trong tuần", ["dkm", "sangten", "thuhoi", "capdoi", "bien_xanh", "bien_nv"], { short: "Tổng HS", hint: "(1) + (2) + (3) + (4) + (5) + (6)", role: "total" }),
    v("dkm", "tiepnhan", "1. Đăng ký mới (bao gồm hồ sơ TT + hồ sơ 1 phần)", { short: "ĐKM", role: "recordPart" }),
    v("sangten", "tiepnhan", "2. Sang tên (hồ sơ)", { short: "Sang tên", role: "recordPart" }),
    v("thuhoi", "tiepnhan", "3. Thu hồi đăng ký, biển số (hồ sơ)", { short: "Thu hồi", role: "recordPart" }),
    v("capdoi", "tiepnhan", "4. Cấp đổi, cấp lại đăng ký, biển số (hồ sơ)", { short: "Cấp đổi/lại", role: "recordPart" }),
    v("bien_xanh", "tiepnhan", "5. Cấp biển số XANH", { short: "Biển xanh", role: "recordPart" }),
    v("bien_nv", "tiepnhan", "6. Cấp biển số Nghiệp vụ", { short: "Biển NV", role: "recordPart" }),
    v("vuong", "tiepnhan", "7. Hồ sơ vướng gửi C08 / đã giải quyết", { short: "HS vướng" }),
    v("vnetraffic", "tiepnhan", "8. Hướng dẫn cài đặt VNeTraffic", { short: "VNeTraffic" }),
    v("lephi_tt", "tiepnhan", "9. Tiền DVC toàn trình", { short: "Tiền toàn trình", unit: "money" }),
    v("lephi_tp", "tiepnhan", "10. Tiền hồ sơ 1 phần + trực tiếp", { short: "Tiền 1 phần", unit: "money" }),
    sumRow("lephi", "tiepnhan", "11. Tổng tiền", ["lephi_tt", "lephi_tp"], { short: "Lệ phí", hint: "(9) + (10)", unit: "money", role: "fee" }),
    v("tt_tbut", "dvc", "10. Cấp giấy phép sử dụng thiết bị phát tín hiệu của xe quyền ưu tiên", { short: "Thiết bị ưu tiên" }),
    v("tt_ld", "dvc", "11. Hồ sơ tiếp nhận dịch vụ công toàn trình xe lắp ráp trong nước", { short: "TT lắp ráp" }),
    v("tt_nk", "dvc", "12. Hồ sơ tiếp nhận dịch vụ công toàn trình xe nhập khẩu", { short: "TT nhập khẩu" }),
    sumRow("tt_total", "dvc", "13. Tổng hồ sơ tiếp nhận dịch vụ công toàn trình", ["tt_tbut", "tt_ld", "tt_nk"], { short: "Toàn trình", hint: "(10) + (11) + (12)" }),
    v("dvc_127", "dvc", "14. Đăng ký cấp biển số lần đầu (1 phần)", { short: "1P lần đầu" }),
    v("dvc_128", "dvc", "15. Đăng ký sang tên, di chuyển xe", { short: "1P sang tên" }),
    v("dvc_129", "dvc", "16. Cấp đổi, cấp lại chứng nhận đăng ký, biển số xe", { short: "1P cấp đổi" }),
    v("dvc_131", "dvc", "17. Cấp lại chứng nhận đăng ký, biển số xe", { short: "1P cấp lại" }),
    v("dvc_133", "dvc", "18. Đăng ký xe tạm thời", { short: "1P tạm thời" }),
    v("dvc_135", "dvc", "19. Thu hồi giấy chứng nhận đăng ký, biển số xe", { short: "1P thu hồi" }),
    sumRow("mp_total", "dvc", "20. Tổng hồ sơ tiếp nhận dịch vụ công một phần", ["dvc_127", "dvc_128", "dvc_129", "dvc_131", "dvc_133", "dvc_135"], { short: "Một phần", hint: "(14) + … + (19)" }),
    sumRow("dvc_total", "dvc", "II. Tổng số hồ sơ DVC", ["tt_total", "mp_total"], { short: "Tổng DVC", hint: "(13) + (20)", role: "dvcTotal" }),
    v("tructiep", "dvc", "21. Hồ sơ tiếp nhận trực tiếp", { short: "Trực tiếp" }),
    ratioRow("dvc_rate", "dvc", "22. Tỷ lệ tiếp nhận DVC / tổng tiếp nhận", "dvc_total", "tn_total", { short: "Tỷ lệ DVC", role: "dvcRate" }),
    v("sohoa", "dvc", "23. Hồ sơ đã số hóa", { short: "Số hóa" }),
    ratioRow("sohoa_rate", "dvc", "24. Tỷ lệ hồ sơ đã số hóa / hồ sơ phát sinh cùng kỳ", "sohoa", "tn_total", { short: "Tỷ lệ số hóa" }),
    v("vneid", "dvc", "25. Hồ sơ được đánh giá trên VNeID", { short: "VNeID" }),
    ratioRow("vneid_rate", "dvc", "26. Tỷ lệ hồ sơ được đánh giá trên VNeID / hồ sơ DVC", "vneid", "dvc_total", { short: "Tỷ lệ VNeID", role: "vneidRate" }),
    v("buuchinh", "dvc", "27. Hồ sơ đã chuyển trả kết quả qua bưu chính", { short: "Bưu chính" }),
    unitRow("xp_vu", "nghiepvu", "28. Lập biên bản vi phạm hành chính (vụ)", { short: "XP · Vụ", role: "penaltyCount" }),
    unitRow("xp_tien", "nghiepvu", "29. Tiền phạt theo quyết định", { short: "XP · Tiền", unit: "money", role: "penaltyMoney" }),
    unitRow("tracuu", "nghiepvu", "30. Tiếp nhận / tra cứu, xác minh", { short: "Tra cứu" }),
    unitRow("trungcau", "nghiepvu", "31. Trưng cầu giám định", { short: "Trưng cầu" }),
    unitRow("trungcau_bd", "nghiepvu", "32. Hồ sơ trưng cầu bảo đảm / nguyên thủy", { short: "TC bảo đảm" }),
    unitRow("chuyen_cqdt", "nghiepvu", "33. Hồ sơ đã chuyển cơ quan điều tra", { short: "Chuyển CQĐT" }),
    unitRow("cqdt_tien", "nghiepvu", "34. Tiền phạt theo quyết định", { short: "Tiền phạt (34)", unit: "money" }),
    unitRow("dongso", "nghiepvu", "35. Đóng số máy / đóng số khung", { short: "Đóng số" }),
    unitRow("dk_bo", "dangkiem", "36. Công tác ĐĂNG KIỂM PT ĐƯỜNG BỘ", { short: "ĐK đường bộ" }),
    unitRow("dk_thuy", "dangkiem", "37. Công tác ĐĂNG KIỂM PT ĐƯỜNG THỦY", { short: "ĐK đường thủy" }),
    unitRow("pakn_tn", "cchc", "38. Phản ánh, kiến nghị đã tiếp nhận", { short: "PAKN tiếp nhận" }),
    unitRow("pakn_gq", "cchc", "39. Phản ánh, kiến nghị đã giải quyết", { short: "PAKN đã GQ" }),
    unitRow("pakn_cho", "cchc", "40. Phản ánh, kiến nghị còn chờ", { short: "PAKN còn chờ" }),
    unitRow("tuyentruyen", "cchc", "41. Công tác tuyên truyền (viết / đăng bài trên trang C08)", { short: "Tuyên truyền" }),
  ],
  rules: [
    { id: "dvc_le_total", left: "dvc_total", op: "lte", right: "tn_total", level: "warning", message: "Tổng hồ sơ DVC lớn hơn tổng tiếp nhận: tỷ lệ DVC sẽ vượt 100%." },
    { id: "sohoa_le_total", left: "sohoa", op: "lte", right: "tn_total", level: "warning", message: "Hồ sơ số hóa lớn hơn tổng tiếp nhận: tỷ lệ số hóa sẽ vượt 100%." },
    { id: "vneid_le_dvc", left: "vneid", op: "lte", right: "dvc_total", level: "warning", message: "Lớn hơn tổng hồ sơ DVC: tỷ lệ đánh giá sẽ vượt 100%." },
    { id: "pakn_gq_le", left: "pakn_gq", op: "lte", right: "pakn_tn", level: "warning", message: "PAKN đã giải quyết lớn hơn PAKN đã tiếp nhận." },
  ],
};
export const DEPARTMENT_FORM_VERSION = 4;
export const builtinForm = (family: Family) =>
  family === "DEPARTMENT"
    ? { version: DEPARTMENT_FORM_VERSION, def: departmentForm }
    : { version: DEFAULT_FORM_VERSION, def: defaultForm };
