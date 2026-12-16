import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requireUser, rateLimit } from "@/lib/auth";
import { endpoint, ApiError } from "@/lib/http";
import { formatDate, timing } from "@/lib/forms";
import {
  cellKey,
  formOfPeriod,
  isMoneyRow,
  isRatio,
  roleRow,
  valueOf,
  vehicles,
  type FormDef,
  type FormRow,
  type Values,
} from "@/lib/form-def";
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
  const form = formOfPeriod(period);
  if (!form) throw new ApiError(400, "Kỳ này dùng biểu cũ (bản 1), không xuất được.");
  const unitId = url.searchParams.get("unitId");
  if (unitId) {
    period.assignments = period.assignments.filter((a) => a.unitId === unitId);
    if (!period.assignments.length)
      throw new ApiError(404, "Đơn vị không thuộc kỳ này.");
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "Hệ thống báo cáo nội bộ";
  wb.created = new Date();
  const total = roleRow(form, "total");
  const totalFormula = total?.calc?.type === "sum"
    ? total.calc.of.map((id) => {
        const part = form.rows.find((row) => row.id === id);
        return part?.short ?? part?.label ?? id;
      }).join(" + ")
    : null;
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
      `Chỉ tổng hợp giữa đơn vị trong một kỳ. Không cộng các kỳ thời gian. ${totalFormula ? `Tổng hồ sơ = ${totalFormula}. ` : ""}Tỷ lệ DVC = Trường hợp DVC / Tổng hồ sơ; Tỷ lệ VNeID = Hồ sơ đánh giá / Trường hợp DVC.`,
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
    form,
    detail,
    detailRows.sort((x, y) => x.code.localeCompare(y.code, "vi")),
  );
  const summary = wb.addWorksheet("Tổng hợp");
  summary.addRow([
    "Nhóm",
    "Chỉ tiêu",
    "Đơn vị tính",
    ...vehicles.map((v) => v.name),
    "Cộng",
    "Nguồn có số liệu",
    "Nguồn thiếu ô",
  ]);
  const totals = metricSummary(
    form,
    period.assignments,
    unitGraph,
    includeDrafts,
  ).metrics;
  const totalValues: Values = Object.fromEntries(
    totals.map((f) => [f.key, f.value]),
  );
  for (const row of form.rows) {
    const section = form.sections.find((x) => x.id === row.section)?.name || "";
    const unit = isRatio(row) ? "%" : isMoneyRow(form, row) ? "Đồng" : "Số lượng";
    const keys = row.calc
      ? []
      : row.scope === "unit"
        ? [cellKey(row, null)]
        : vehicles.map((v) => cellKey(row, v.id));
    const input = totals.filter((t) => keys.includes(t.key));
    summary.addRow([
      section,
      row.calc ? `${row.label} (tự tính)` : row.label,
      unit,
      ...vehicles.map((v) =>
        row.scope === "unit" ? null : valueOf(form, totalValues, row.id, v.id),
      ),
      valueOf(form, totalValues, row.id, "all"),
      input.length ? Math.min(...input.map((t) => t.contributors)) : "",
      input.length ? Math.max(...input.map((t) => t.missing)) : "",
    ]);
  }
  summary.eachRow((row, i) => {
    if (i === 1) return;
    for (let c = 4; c <= 4 + vehicles.length; c++)
      row.getCell(c).numFmt = row.getCell(3).value === "%" ? "0.00%" : "#,##0";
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

const VEHICLE_COLORS = ["FFDDEBF7", "FFE2EFDA", "FFFFF2CC", "FFFCE4D6", "FFEDE7F6"];
/**
 * Bố cục giống file mẫu: 3 dòng tiêu đề (loại xe → nhóm → chỉ tiêu), dòng tự
 * tính bằng công thức, cuối cùng là các chỉ tiêu chung của đơn vị.
 */
function writeDetail(
  form: FormDef,
  sheet: ExcelJS.Worksheet,
  rows: { code: string; name: string; status: string; v: Values }[],
) {
  const first = 5; // cột E: sau STT, Mã, Tên, Trạng thái
  const vehicleRows = form.rows.filter((r) => r.scope === "vehicle");
  const unitRows = form.rows.filter((r) => r.scope === "unit");
  const groups: { title: string; vehicle: string | null; rows: FormRow[] }[] = [
    ...vehicles.map((v) => ({ title: v.name.toUpperCase(), vehicle: v.id as string, rows: vehicleRows })),
    ...(unitRows.length ? [{ title: "CHUNG ĐƠN VỊ", vehicle: null, rows: unitRows }] : []),
  ].filter((g) => g.rows.length);
  const colOf = new Map<string, number>();
  let n = first;
  for (const g of groups)
    for (const r of g.rows) colOf.set(`${g.vehicle ?? "unit"}:${r.id}`, n++);
  const lastCol = n - 1;
  const letter = (c: number) => sheet.getColumn(c).letter;
  for (const [i, title] of ["STT", "MÃ ĐƠN VỊ", "TÊN ĐƠN VỊ", "TRẠNG THÁI"].entries()) {
    sheet.getCell(1, i + 1).value = title;
    sheet.mergeCells(1, i + 1, 3, i + 1);
  }
  groups.forEach((g, gi) => {
    const start = colOf.get(`${g.vehicle ?? "unit"}:${g.rows[0].id}`)!;
    const end = start + g.rows.length - 1;
    sheet.getCell(1, start).value = g.title;
    if (end > start) sheet.mergeCells(1, start, 1, end);
    let s = 0;
    while (s < g.rows.length) {
      let e = s;
      while (e + 1 < g.rows.length && g.rows[e + 1].section === g.rows[s].section) e++;
      sheet.getCell(2, start + s).value = (
        form.sections.find((x) => x.id === g.rows[s].section)?.name || ""
      ).toUpperCase();
      if (e > s) sheet.mergeCells(2, start + s, 2, start + e);
      s = e + 1;
    }
    g.rows.forEach((r, ri) => {
      sheet.getCell(3, start + ri).value = r.label.toUpperCase();
    });
    void gi;
  });
  const start = 4;
  const formulaFor = (g: (typeof groups)[number], r: FormRow, at: (c: number) => string) => {
    const ref = (id: string) => at(colOf.get(`${g.vehicle ?? "unit"}:${id}`)!);
    if (r.calc?.type === "sum") return r.calc.of.map(ref).join("+");
    if (r.calc?.type === "ratio") return `IFERROR(${ref(r.calc.num)}/${ref(r.calc.den)},"")`;
    return null;
  };
  rows.forEach((item, i) => {
    const rowNo = start + i;
    const row = sheet.getRow(rowNo);
    row.getCell(1).value = i + 1;
    row.getCell(2).value = item.code;
    row.getCell(3).value = item.name;
    row.getCell(4).value = item.status;
    for (const g of groups)
      for (const r of g.rows) {
        const c = colOf.get(`${g.vehicle ?? "unit"}:${r.id}`)!;
        const cell = row.getCell(c);
        const formula = formulaFor(g, r, (x) => `${letter(x)}${rowNo}`);
        cell.value = formula
          ? { formula }
          : (item.v[g.vehicle ? `${g.vehicle}_${r.id}` : `unit_${r.id}`] ?? null);
        cell.numFmt = isRatio(r) ? "0.00%" : "#,##0";
      }
  });
  const totalNo = start + rows.length;
  const totalRow = sheet.getRow(totalNo);
  totalRow.getCell(3).value = "TỔNG CỘNG";
  for (const g of groups)
    for (const r of g.rows) {
      const c = colOf.get(`${g.vehicle ?? "unit"}:${r.id}`)!;
      const cell = totalRow.getCell(c);
      if (isRatio(r)) cell.value = { formula: formulaFor(g, r, (x) => `${letter(x)}${totalNo}`)! };
      else
        cell.value = rows.length
          ? { formula: `SUM(${letter(c)}${start}:${letter(c)}${totalNo - 1})` }
          : 0;
      cell.numFmt = isRatio(r) ? "0.00%" : "#,##0";
    }
  totalRow.font = { bold: true };
  const border = {
    top: { style: "thin" as const },
    left: { style: "thin" as const },
    bottom: { style: "thin" as const },
    right: { style: "thin" as const },
  };
  for (let r = 1; r <= totalNo; r++)
    for (let c = 1; c <= lastCol; c++) {
      const cell = sheet.getCell(r, c);
      cell.border = border;
      if (r <= 3) {
        cell.font = { bold: true };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        const gi = groups.findIndex((g) => {
          const s0 = colOf.get(`${g.vehicle ?? "unit"}:${g.rows[0].id}`)!;
          return c >= s0 && c < s0 + g.rows.length;
        });
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: c < first ? "FFD9D9D9" : VEHICLE_COLORS[gi % VEHICLE_COLORS.length] },
        };
      }
    }
  sheet.getRow(2).height = 36;
  sheet.getRow(3).height = 80;
  sheet.getColumn(1).width = 6;
  sheet.getColumn(2).width = 14;
  sheet.getColumn(3).width = 28;
  sheet.getColumn(4).width = 12;
  for (let c = first; c <= lastCol; c++) sheet.getColumn(c).width = 13;
  sheet.views = [{ state: "frozen", xSplit: 3, ySplit: 3 }];
}
