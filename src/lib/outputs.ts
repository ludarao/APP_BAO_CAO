import {
  dvcServices,
  isRatio,
  valueOf,
  vehicles,
  type Column,
  type FormDef,
  type Values,
  type VehicleId,
} from "./form-def";

/**
 * Biểu đầu ra theo bảng trích xuất kết quả:
 * - Biểu 1 (A4:Z11): hồ sơ theo loại xe, cột PC08 và CẤP XÃ.
 * - Biểu 2 (A16:E21): tỷ lệ tiếp nhận qua DVC trực tuyến.
 * - Biểu 3 (A24:L48): dịch vụ công theo thủ tục.
 * Số liệu cộng theo mã chỉ tiêu nên dùng được cho mọi phiên bản biểu.
 */

/** Cộng giá trị nhiều báo cáo theo mã chỉ tiêu và cột loại xe. */
export class Totals {
  private sums = new Map<string, number>();
  count = 0;
  add(def: FormDef, values: Values) {
    this.count++;
    const hasCurrentRegistration = def.rows.some((row) => row.id === "tt_dkm");
    for (const row of def.rows) {
      if (isRatio(row)) continue;
      const cols: Column[] =
        row.scope === "unit" ? ["all"] : [...vehicles.map((v) => v.id), "all"];
      for (const col of cols) {
        const v = valueOf(def, values, row.id, col);
        if (v == null) continue;
        const keys = [`${row.id}|${col}`];
        if (row.role && row.role !== "recordPart") keys.push(`@${row.role}|${col}`);
        if (row.id === "toantrinh" && !hasCurrentRegistration) keys.push(`tt_dkm|${col}`);
        for (const key of keys)
          this.sums.set(key, (this.sums.get(key) ?? 0) + v);
      }
    }
  }
  get(rowId: string, col: Column = "all"): number | null {
    return this.sums.get(`${rowId}|${col}`) ?? null;
  }
}

export type Cell = string | number | null;
export type Format = "text" | "int" | "money" | "rate";
export interface OutputTable {
  key: string;
  sheet: string;
  title: string;
  /** Các dòng tiêu đề; ô gộp ghi ở merges theo tọa độ (dòng, cột) tính từ 0 trong phần tiêu đề. */
  header: Cell[][];
  merges: [number, number, number, number][];
  rows: Cell[][];
  formats: Format[];
  /** Chỉ số các dòng in đậm (dòng tổng, dòng nhóm). */
  strong: number[];
  widths: number[];
}

const sum = (...xs: (number | null)[]) =>
  xs.every((x) => x == null) ? null : xs.reduce<number>((s, x) => s + (x ?? 0), 0);
const ratio = (n: number | null, d: number | null) => (n != null && d ? n / d : null);
const million = (x: number | null) => (x == null ? null : x / 1e6);

/**
 * Mã chỉ tiêu của từng cấp dùng cho biểu đầu ra. "@vai trò" đọc theo vai trò của dòng
 * (tổng hồ sơ, tổng DVC, lệ phí, xử phạt) nên vẫn đúng khi biểu cũ hoặc admin đổi mã.
 */
const ids = {
  DEPARTMENT: {
    total: "@total", dkm: "dkm", sangten: "sangten", capdoi: "capdoi", thuhoi: "thuhoi",
    toantrinh: "tt_total", sohoa: "sohoa", lephi: "@fee", dvc: "@dvcTotal", xp: "@penaltyCount", xptien: "@penaltyMoney",
  },
  COMMUNE: {
    total: "@total", dkm: "dkm", sangten: "sangten", capdoi: "capdoi", thuhoi: "thuhoi",
    toantrinh: "tt_dkm", sohoa: "sohoa", lephi: "@fee", dvc: "@dvcTotal", xp: "@penaltyCount", xptien: "@penaltyMoney",
  },
} as const;
type Metric = keyof (typeof ids)["DEPARTMENT"];

export const vehicleNames: Record<VehicleId, string> = {
  oto: "Ô tô",
  moto: "Mô tô",
  xmd: "Xe máy điện",
  khac: "Xe máy chuyên dùng",
};

export function buildOutputs(input: {
  dept: Totals | null;
  commune: Totals | null;
  label: string;
}): OutputTable[] {
  const { dept, commune } = input;
  const d = (m: Metric, col: Column) => (dept ? dept.get(ids.DEPARTMENT[m], col) : null);
  const c = (m: Metric, col: Column) => (commune ? commune.get(ids.COMMUNE[m], col) : null);

  // Biểu 1
  const cols: Column[] = [...vehicles.map((v) => v.id), "all"];
  const t1rows: Cell[][] = cols.map((col, i) => {
    const pair = (m: Metric, f = (x: number | null) => x) => [f(d(m, col)), f(c(m, col))];
    return [
      col === "all" ? "Tổng" : i + 1,
      col === "all" ? "" : vehicleNames[col],
      ...pair("total"),
      ...pair("dkm"),
      ...pair("sangten"),
      ...pair("capdoi"),
      ...pair("thuhoi"),
      ...pair("toantrinh"),
      ...pair("sohoa"),
      ...pair("lephi", million),
      d("dvc", col),
      ratio(d("dvc", col), d("total", col)),
      c("dvc", col),
      ratio(c("dvc", col), c("total", col)),
      d("xp", col),
      million(d("xptien", col)),
      c("xp", col),
      million(c("xptien", col)),
    ];
  });
  const pairCols = (names: string[]) => names.flatMap(() => ["PC08", "CẤP XÃ"]);
  const t1: OutputTable = {
    key: "b1",
    sheet: "Biểu 1 - Theo loại xe",
    title: "BẢNG NHẬP DỮ LIỆU CÔNG TÁC ĐĂNG KÝ XE",
    header: [
      ["STT", "LOẠI XE", "Hồ sơ tiếp nhận trong kỳ", null, null, null, null, null, null, null, null, null, "Toàn trình", null, "Số hóa", null, "Lệ phí (triệu đồng)", null, "Dịch vụ công", null, null, null, "Xử phạt", null, null, null],
      [null, null, "Tổng hồ sơ", null, "Đăng ký mới", null, "Sang tên", null, "Cấp đổi, cấp lại", null, "Thu hồi", null, null, null, null, null, null, null, "PC08", null, "CẤP XÃ", null, "PC08", null, "CẤP XÃ", null],
      [null, null, ...pairCols(["", "", "", "", "", "", "", ""]), "Tr/hợp", "Tỷ lệ", "Tr/hợp", "Tỷ lệ", "Tr/hợp", "Số tiền (triệu đồng)", "Tr/hợp", "Số tiền (triệu đồng)"],
    ],
    merges: [
      [0, 0, 2, 0], [0, 1, 2, 1], [0, 2, 0, 11], [0, 12, 1, 13], [0, 14, 1, 15], [0, 16, 1, 17], [0, 18, 0, 21], [0, 22, 0, 25],
      [1, 2, 1, 3], [1, 4, 1, 5], [1, 6, 1, 7], [1, 8, 1, 9], [1, 10, 1, 11], [1, 18, 1, 19], [1, 20, 1, 21], [1, 22, 1, 23], [1, 24, 1, 25],
    ],
    rows: t1rows,
    formats: ["text", "text", ...Array(14).fill("int"), "money", "money", "int", "rate", "int", "rate", "int", "money", "int", "money"],
    strong: [4],
    widths: [6, 20, ...Array(24).fill(9)],
  };

  // Biểu 2
  const province = dept && commune;
  const line = (no: number, label: string, total: number | null, dvc: number | null): Cell[] => [
    no, label, total, dvc, ratio(dvc, total),
  ];
  const both = (m: Metric, col: VehicleId) => (province ? sum(d(m, col), c(m, col)) : null);
  const t2: OutputTable = {
    key: "b2",
    sheet: "Biểu 2 - Tỷ lệ DVC",
    title: "TỶ LỆ TIẾP NHẬN HỒ SƠ QUA DỊCH VỤ CÔNG TRỰC TUYẾN",
    header: [
      ["TT", "Thủ tục hành chính", "TỔNG SỐ HỒ SƠ", null, null],
      [null, null, "Tổng hồ sơ tiếp nhận", "Tiếp nhận qua dịch vụ công trực tuyến", "Tỷ lệ"],
    ],
    merges: [[0, 0, 1, 0], [0, 1, 1, 1], [0, 2, 0, 4]],
    rows: [
      line(4, "Đăng ký cấp biển số xe ô tô toàn tỉnh", both("total", "oto"), both("dvc", "oto")),
      line(5, "Đăng ký cấp biển số xe mô tô toàn tỉnh", both("total", "moto"), both("dvc", "moto")),
      line(6, "Đăng ký cấp biển số xe ô tô tính riêng PC08", d("total", "oto"), d("dvc", "oto")),
      line(7, "Đăng ký cấp biển số xe mô tô tính riêng PC08", d("total", "moto"), d("dvc", "moto")),
    ],
    formats: ["text", "text", "int", "int", "rate"],
    strong: [],
    widths: [6, 48, 16, 22, 10],
  };

  // Biểu 3: trực tuyến lấy từ dòng nguồn đã ghi chú; trực tiếp luôn 0, tổng = trực tuyến,
  // tỷ lệ 100% khi có hồ sơ; các cột giải quyết (5)–(8) giữ theo mẫu: (6), (7), (8) = 0.
  const online = (id: string | null) =>
    id ? (sum(dept?.get(id) ?? null, commune?.get(id) ?? null) ?? 0) : 0;
  const nums = (n: number): Cell[] => [n, n, 0, n > 0 ? 1 : "-", n, 0, 0, 0];
  const label = (x: (typeof dvcServices)[number]) => (x.ref ? `${x.label} (${x.ref})` : x.label);
  const tt = dvcServices.filter((x) => x.group === "TT").map((x) => ({ ...x, n: online(x.source) }));
  const mp = dvcServices.filter((x) => x.group === "MP").map((x) => ({ ...x, n: online(x.source) }));
  const ttSum = tt.filter((service) => service.source !== "xp_vu").reduce((a, x) => a + x.n, 0),
    mpSum = mp.reduce((a, x) => a + x.n, 0),
    all = ttSum + mpSum;
  const blank: Cell[] = Array(8).fill(null);
  const t3rows: Cell[][] = [
    ["", "Tổng cộng", "", "", ...nums(all)],
    ["", "(5) Lĩnh vực giao thông", "C08", "", ...nums(all)],
    ["A", "DỊCH VỤ CÔNG TOÀN TRÌNH", "", "", ...blank],
    ["VIII", "Lĩnh vực Giao thông", "", "", ...nums(ttSum)],
    ...tt.map((x, i) => [i + 1, label(x), "C08", x.level, ...nums(x.n)]),
    ["B", "DỊCH VỤ CÔNG MỘT PHẦN", "", "", ...blank],
    ["VII", "Lĩnh vực Giao thông", "", "", ...nums(mpSum)],
    ...mp.map((x, i) => [i + 1, label(x), "C08", x.level, ...nums(x.n)]),
    ["", "Tổng cộng toàn trình", "", "", ...nums(ttSum)],
    ["", "Tổng cộng một phần", "", "", ...nums(mpSum)],
  ];
  const t3: OutputTable = {
    key: "b3",
    sheet: "Biểu 3 - Dịch vụ công",
    title: "KẾT QUẢ TIẾP NHẬN, GIẢI QUYẾT DỊCH VỤ CÔNG",
    header: [
      ["TT", "Tên dịch vụ công", "Hệ lực lượng", "Cấp thực hiện", "Tổng", "Trực tuyến", "Trực tiếp", "Tỷ lệ", "Tổng", "Tổng", "Trong hạn", "Quá hạn"],
      [null, null, null, null, "(1)=(2)+(3)", "(2)", "(3)", "(4)=(2)/(1)", "(5)=(1)-(6)", "(6)=(7)+(8)", "(7)", "(8)"],
    ],
    merges: [[0, 0, 1, 0], [0, 1, 1, 1], [0, 2, 1, 2], [0, 3, 1, 3]],
    rows: t3rows,
    formats: ["text", "text", "text", "text", "int", "int", "int", "rate", "int", "int", "int", "int"],
    strong: [0, 1, 2, 3, 4 + tt.length, 5 + tt.length, t3rows.length - 2, t3rows.length - 1],
    widths: [6, 60, 10, 14, 10, 11, 10, 10, 12, 12, 11, 10],
  };
  const tables = [t1, t2, t3];
  if (commune) {
    tables.push({
      key: "commune-vehicles",
      sheet: "Tháng - Xe cấp xã",
      title: "TỔNG HỢP ĐĂNG KÝ XE THÁNG – XÃ/PHƯỜNG",
      header: [
        ["STT", "LOẠI XE", "Hồ sơ tiếp nhận trong kỳ", null, null, null, null, "Toàn trình", "Số hóa", "Lệ phí (triệu đồng)", "Dịch vụ công", null, "Xử phạt", null],
        [null, null, "Tổng hồ sơ", "Đăng ký mới", "Sang tên", "Cấp đổi", "Thu hồi", null, null, null, "Trường hợp", "Tỷ lệ", "Trường hợp", "Số tiền (triệu đồng)"],
      ],
      merges: [
        [0, 0, 1, 0], [0, 1, 1, 1], [0, 2, 0, 6], [0, 7, 1, 7], [0, 8, 1, 8],
        [0, 9, 1, 9], [0, 10, 0, 11], [0, 12, 0, 13],
      ],
      rows: cols.map((col, index) => {
        const total = c("total", col);
        const dvc = c("dvc", col);
        return [
          col === "all" ? "Tổng" : index + 1,
          col === "all" ? "" : vehicleNames[col],
          total, c("dkm", col), c("sangten", col), c("capdoi", col), c("thuhoi", col),
          c("toantrinh", col), c("sohoa", col), million(c("lephi", col)),
          dvc, ratio(dvc, total), c("xp", col), million(c("xptien", col)),
        ];
      }),
      formats: ["text", "text", "int", "int", "int", "int", "int", "int", "int", "money", "int", "rate", "int", "money"],
      strong: [cols.length - 1],
      widths: [8, 24, 13, 13, 10, 10, 10, 12, 11, 16, 12, 11, 12, 17],
    });
  }
  return tables;
}

export function formatCell(value: Cell, format: Format) {
  if (value == null || value === "") return "";
  if (typeof value === "string") return value;
  if (format === "rate")
    return `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
  if (format === "money")
    return value.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
  return value.toLocaleString("vi-VN");
}
