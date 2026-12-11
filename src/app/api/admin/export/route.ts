import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requireUser, rateLimit } from "@/lib/auth";
import { endpoint, ApiError } from "@/lib/http";
import {
  derived,
  fieldKey,
  formatDate,
  timing,
  vehicles,
  type MetricId,
  type Values,
} from "@/lib/forms";
import { aggregateScope, metricSummary } from "@/lib/aggregation";
export const maxDuration = 60;
export const GET = endpoint(async (req) => {
  const user = await requireUser(true);
  await rateLimit(`export:${user.id}`, 10, 60);
  const url = new URL(req.url);
  const periodId = url.searchParams.get("periodId");
  if (!periodId) throw new ApiError(400, "Hãy chọn kỳ báo cáo.");
  const includeDrafts = url.searchParams.get("drafts") === "true";
  const { period, unitGraph } = await db().$transaction(
    async (tx) => ({
      period: await tx.period.findUnique({
        where: { id: periodId },
        include: { assignments: { include: { unit: true, report: true } } },
      }),
      unitGraph: await tx.unit.findMany({
        select: { code: true, parentCode: true, scope: true },
      }),
    }),
    { isolationLevel: "RepeatableRead" },
  );
  if (!period) throw new ApiError(404, "Không tìm thấy kỳ.");
  const unitId = url.searchParams.get("unitId");
  if (unitId) {
    period.assignments = period.assignments.filter((a) => a.unitId === unitId);
    if (!period.assignments.length)
      throw new ApiError(404, "Đơn vị không thuộc kỳ này.");
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "Cổng báo cáo đơn vị";
  wb.created = new Date();
  const meta = wb.addWorksheet("Thông tin");
  meta.addRows([
    ["BÁO CÁO TỔNG HỢP", period.title],
    ["Thời điểm chốt", formatDate(new Date())],
    [
      "Khoảng số liệu",
      `${formatDate(period.startAt)} – ${formatDate(period.endAt)}`,
    ],
    ["Phiên bản biểu", period.formVersion],
    [
      "Phạm vi",
      includeDrafts ? "Gồm cả bản gửi tạm" : "Chỉ bản nộp đủ hiện hành",
    ],
    [
      "Lưu ý",
      "Chỉ tổng hợp giữa đơn vị trong một kỳ. Không cộng các kỳ thời gian. Tổng hồ sơ = ĐKM + Sang tên + Cấp đổi, cấp lại + Thu hồi. Tỷ lệ DVC = Trường hợp DVC / Tổng hồ sơ; Tỷ lệ VNeID = Hồ sơ đánh giá / Trường hợp DVC.",
    ],
    [
      "Phạm vi cấp trên",
      "Đơn vị có số liệu bao gồm cấp dưới sẽ thay thế các cấp dưới khi đơn vị đó có bản được chọn tổng hợp.",
    ],
  ]);
  const detail = wb.addWorksheet("Chi tiết đơn vị");
  const detailRows: { code: string; name: string; status: string; v: Values }[] =
    [];
  const progress = wb.addWorksheet("Tiến độ");
  progress.addRow([
    "Mã",
    "Đơn vị",
    "Tiến độ",
    "Hoàn thành",
    "Hạn nộp",
    "Đủ lần đầu",
    "Sửa cuối",
    "Thời hạn",
    "Người nhập",
    "Điện thoại",
  ]);
  const notes = wb.addWorksheet("Nhận xét");
  notes.addRow([
    "Mã",
    "Đơn vị",
    "Trạng thái",
    "Hoạt động nổi bật",
    "Khó khăn kiến nghị",
    "Tiến độ nhiệm vụ",
  ]);
  const { selected, excluded } = aggregateScope(
    period.assignments,
    unitGraph,
    includeDrafts,
  );
  const eligible = period.assignments.filter(
    (a) => a.report && (includeDrafts || a.report.status === "COMPLETE"),
  );
  meta.addRow([
    "Đơn vị được chọn",
    unitId ? period.assignments[0].unit.name : "Tất cả đơn vị được giao",
  ]);
  meta.addRow([
    "Đơn vị tính vào tổng",
    selected.map((a) => a.unit.code).join(", "),
  ]);
  meta.addRow([
    "Đơn vị loại để tránh cộng trùng cấp trên",
    eligible
      .filter((a) => !selected.includes(a))
      .map((a) => a.unit.code)
      .join(", "),
  ]);
  meta.addRow([
    "Đơn vị chưa nộp đủ trong kỳ",
    period.assignments
      .filter((a) => a.report?.status !== "COMPLETE")
      .map((a) => a.unit.code)
      .join(", "),
  ]);
  for (const a of period.assignments) {
    const r = a.report;
    const due = a.dueAt || period.dueAt;
    progress.addRow([
      a.unit.code,
      a.unit.name,
      !r
        ? "Chưa nhận dữ liệu"
        : r.status === "COMPLETE"
          ? "Đã nộp đủ"
          : "Gửi tạm",
      r ? `${r.completed}/${r.required}` : "",
      formatDate(due),
      r?.firstCompleteAt ? formatDate(r.firstCompleteAt) : "",
      r ? formatDate(r.updatedAt) : "",
      {
        ON_TIME: "Đúng hạn",
        LATE: "Nộp muộn",
        OVERDUE: "Quá hạn chưa đủ",
        PENDING: "Còn hạn",
      }[timing(due, r?.firstCompleteAt)],
      r?.reporterName || "",
      r?.reporterPhone || "",
    ]);
    if (r && (includeDrafts || r.status === "COMPLETE")) {
      const n = r.notes as Record<string, string>;
      detailRows.push({
        code: a.unit.code,
        name: a.unit.name,
        status: r.status === "COMPLETE" ? "Nộp đủ" : "Gửi tạm",
        v: r.values as Values,
      });
      notes.addRow([
        a.unit.code,
        a.unit.name,
        r.status === "COMPLETE" ? "Đủ" : "Tạm",
        n.highlights,
        n.difficulties,
        n.progress,
      ]);
    }
  }
  writeDetail(
    detail,
    detailRows.sort((x, y) => x.code.localeCompare(y.code, "vi")),
  );
  const summary = wb.addWorksheet("Tổng hợp");
  summary.addRow([
    "Loại xe",
    "Chỉ tiêu",
    "Đơn vị tính",
    "Tổng số đã nhận",
    "Nguồn có số liệu",
    "Nguồn thiếu ô",
  ]);
  const totals = metricSummary(
    period.assignments,
    unitGraph,
    includeDrafts,
  ).metrics;
  const totalValues: Values = Object.fromEntries(
    totals.map((f) => [f.key, f.value]),
  );
  for (const v of vehicles) {
    const d = derived(totalValues, v.id);
    summary.addRow([v.name, "Tổng hồ sơ (tự tính)", "Hồ sơ", d.total, "", ""]);
    for (const f of totals.filter((f) => f.vehicle === v.id)) {
      summary.addRow([
        v.name,
        f.label,
        f.unit,
        f.value,
        f.contributors,
        f.missing,
      ]);
      if (f.metric === "dvc")
        summary.addRow([v.name, "Tỷ lệ DVC (tự tính)", "%", d.dvcRate, "", ""]);
      if (f.metric === "vneid")
        summary.addRow([
          v.name,
          "Tỷ lệ đánh giá VNeID (tự tính)",
          "%",
          d.vneidRate,
          "",
          "",
        ]);
    }
  }
  summary.eachRow((row, i) => {
    if (i > 1 && row.getCell(3).value === "%") row.getCell(4).numFmt = "0.00%";
    else if (i > 1) row.getCell(4).numFmt = "#,##0";
  });
  for (const sheet of wb.worksheets) {
    if (sheet === detail) continue;
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF116B59" },
    };
    sheet.columns.forEach((col, i) => {
      col.width = i === 1 ? 52 : 24;
    });
    sheet.eachRow((row) => {
      row.alignment = { vertical: "top", wrapText: true };
    });
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, sheet.rowCount), column: sheet.columnCount },
    };
  }
  const buffer = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="bao-cao-${period.id}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
});

const COLUMNS: { metric: MetricId | "total" | "dvcRate" | "vneidRate"; title: string; group?: string; sub?: string }[] = [
  { metric: "total", title: "TỔNG HỒ SƠ" },
  { metric: "dkm", title: "ĐĂNG KÝ XE MỚI (SỐ HỒ SƠ ĐKM 1 PHẦN + HỒ SƠ TOÀN TRÌNH)" },
  { metric: "sangten", title: "SANG TÊN" },
  { metric: "capdoi", title: "CẤP ĐỔI, CẤP LẠI" },
  { metric: "thuhoi", title: "THU HỒI" },
  { metric: "toantrinh", title: "HỒ SƠ TOÀN TRÌNH (KHÔNG CÓ ĐKM 1 PHẦN)" },
  { metric: "sohoa", title: "HỒ SƠ SỐ HÓA" },
  { metric: "lephi", title: "LỆ PHÍ" },
  { metric: "dvc", title: "", group: "DỊCH VỤ CÔNG", sub: "TRƯỜNG HỢP" },
  { metric: "dvcRate", title: "", group: "DỊCH VỤ CÔNG", sub: "TỶ LỆ" },
  { metric: "vneid", title: "", group: "DỊCH VỤ CÔNG", sub: "SỐ HỒ SƠ ĐÁNH GIÁ VNEID" },
  { metric: "vneidRate", title: "", group: "DỊCH VỤ CÔNG", sub: "TỶ LỆ" },
  { metric: "xp_th", title: "", group: "XỬ PHẠT", sub: "TRƯỜNG HỢP" },
  { metric: "xp_tien", title: "", group: "XỬ PHẠT", sub: "SỐ TIỀN" },
];
const VEHICLE_COLORS = ["FFDDEBF7", "FFE2EFDA", "FFFFF2CC", "FFFCE4D6"];
/** Bố cục giống file "BÁO CÁO THÁNG CHI TIẾT": 3 dòng tiêu đề, tỷ lệ bằng công thức. */
function writeDetail(
  sheet: ExcelJS.Worksheet,
  rows: { code: string; name: string; status: string; v: Values }[],
) {
  const first = 5; // cột E: sau STT, Mã, Tên, Trạng thái
  const width = COLUMNS.length;
  const col = (vi: number, ci: number) => first + vi * width + ci;
  const letter = (n: number) => sheet.getColumn(n).letter;
  for (const [i, title] of ["STT", "MÃ ĐƠN VỊ", "TÊN ĐƠN VỊ", "TRẠNG THÁI"].entries()) {
    sheet.getCell(1, i + 1).value = title;
    sheet.mergeCells(1, i + 1, 3, i + 1);
  }
  vehicles.forEach((v, vi) => {
    sheet.getCell(1, col(vi, 0)).value = `${v.name.toUpperCase()} (Hồ sơ)`;
    sheet.mergeCells(1, col(vi, 0), 1, col(vi, width - 1));
    COLUMNS.forEach((c, ci) => {
      const n = col(vi, ci);
      if (c.group) {
        if (c.sub) sheet.getCell(3, n).value = c.sub;
        if (COLUMNS.findIndex((x) => x.group === c.group) === ci) {
          sheet.getCell(2, n).value = c.group;
          const last = COLUMNS.map((x) => x.group).lastIndexOf(c.group);
          sheet.mergeCells(2, n, 2, col(vi, last));
        }
      } else {
        sheet.getCell(2, n).value =
          c.metric === "lephi" ? v.feeLabel.toUpperCase() : c.title;
        sheet.mergeCells(2, n, 3, n);
      }
    });
  });
  const start = 4;
  rows.forEach((r, ri) => {
    const rowNo = start + ri;
    const row = sheet.getRow(rowNo);
    row.getCell(1).value = ri + 1;
    row.getCell(2).value = r.code;
    row.getCell(3).value = r.name;
    row.getCell(4).value = r.status;
    vehicles.forEach((v, vi) => {
      const ref = (m: string) =>
        `${letter(col(vi, COLUMNS.findIndex((c) => c.metric === m)))}${rowNo}`;
      COLUMNS.forEach((c, ci) => {
        const cell = row.getCell(col(vi, ci));
        if (c.metric === "total")
          cell.value = {
            formula: `${ref("dkm")}+${ref("sangten")}+${ref("capdoi")}+${ref("thuhoi")}`,
          };
        else if (c.metric === "dvcRate")
          cell.value = { formula: `IFERROR(${ref("dvc")}/${ref("total")},"")` };
        else if (c.metric === "vneidRate")
          cell.value = { formula: `IFERROR(${ref("vneid")}/${ref("dvc")},"")` };
        else cell.value = r.v[fieldKey(v.id, c.metric)] ?? null;
        cell.numFmt = c.metric.endsWith("Rate") ? "0.00%" : "#,##0";
      });
    });
  });
  const totalRow = sheet.getRow(start + rows.length);
  totalRow.getCell(3).value = "TỔNG CỘNG";
  vehicles.forEach((v, vi) =>
    COLUMNS.forEach((c, ci) => {
      const n = col(vi, ci),
        L = letter(n),
        cell = totalRow.getCell(n),
        at = (m: string) =>
          `${letter(col(vi, COLUMNS.findIndex((x) => x.metric === m)))}${start + rows.length}`;
      if (c.metric === "dvcRate")
        cell.value = { formula: `IFERROR(${at("dvc")}/${at("total")},"")` };
      else if (c.metric === "vneidRate")
        cell.value = { formula: `IFERROR(${at("vneid")}/${at("dvc")},"")` };
      else
        cell.value = rows.length
          ? { formula: `SUM(${L}${start}:${L}${start + rows.length - 1})` }
          : 0;
      cell.numFmt = c.metric.endsWith("Rate") ? "0.00%" : "#,##0";
    }),
  );
  totalRow.font = { bold: true };
  const border = {
    top: { style: "thin" as const },
    left: { style: "thin" as const },
    bottom: { style: "thin" as const },
    right: { style: "thin" as const },
  };
  const lastCol = col(vehicles.length - 1, width - 1);
  for (let r = 1; r <= start + rows.length; r++)
    for (let c = 1; c <= lastCol; c++) {
      const cell = sheet.getCell(r, c);
      cell.border = border;
      if (r <= 3) {
        cell.font = { bold: true };
        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true,
        };
        const vi = Math.floor((c - first) / width);
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: c < first ? "FFD9D9D9" : VEHICLE_COLORS[vi] },
        };
      }
    }
  sheet.getRow(2).height = 66;
  sheet.getRow(3).height = 36;
  sheet.getColumn(1).width = 6;
  sheet.getColumn(2).width = 14;
  sheet.getColumn(3).width = 28;
  sheet.getColumn(4).width = 12;
  for (let c = first; c <= lastCol; c++) sheet.getColumn(c).width = 13;
  sheet.views = [{ state: "frozen", xSplit: 3, ySplit: 3 }];
}
