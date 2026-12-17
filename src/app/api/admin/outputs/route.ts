import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit, requireUser } from "@/lib/auth";
import { endpoint, ApiError } from "@/lib/http";
import { aggregateScope } from "@/lib/aggregation";
import { formOfPeriod, type Values } from "@/lib/form-def";
import { formatDate, formatDay } from "@/lib/forms";
import { Totals, buildOutputs, type OutputTable } from "@/lib/outputs";
export const maxDuration = 60;

const VN = 7 * 3600000;
const day = z.iso.date();
const querySchema = z.object({
  scope: z.enum(["dept", "commune", "province"]),
  periodId: z.string().max(100).optional(),
  from: day.optional(),
  to: day.optional(),
  drafts: z.enum(["true", "false"]).default("false"),
  format: z.enum(["json", "xlsx"]).default("json"),
});
const scopeNames = {
  dept: "Cấp phòng",
  commune: "Cấp xã phường",
  province: "Toàn tỉnh",
} as const;

/**
 * Biểu đầu ra của ba phạm vi:
 * - dept: các kỳ tuần của cấp phòng (một kỳ, hoặc các kỳ kết thúc trong khoảng tự chọn).
 * - commune: các kỳ tháng của xã phường (một kỳ, hoặc khoảng tự chọn).
 * - province: một kỳ tháng của xã phường cộng các kỳ tuần cấp phòng kết thúc trong khoảng
 *   số liệu của tháng đó, hoặc các kỳ của cả hai cấp kết thúc trong khoảng tự chọn.
 */
export const GET = endpoint(async (req) => {
  const user = await requireUser(true);
  const q = querySchema.parse(
    Object.fromEntries(new URL(req.url).searchParams.entries()),
  );
  if (q.format === "xlsx") await rateLimit(`outputs:${user.id}`, 20, 60);
  const includeDrafts = q.drafts === "true";
  const include = {
    assignments: {
      include: {
        unit: true,
        report: { select: { status: true, values: true } },
      },
    },
  } as const;
  const data = await db().$transaction(
    async (tx) => {
      const byId = async (kind: string) => {
        if (!q.periodId) return null;
        const p = await tx.period.findUnique({ where: { id: q.periodId }, include });
        if (!p || p.kind !== kind)
          throw new ApiError(404, "Không tìm thấy kỳ báo cáo phù hợp.");
        return p;
      };
      const inRange = (kind: string, from: Date, to: Date) =>
        tx.period.findMany({
          where: { kind, endAt: { gte: from, lte: to } },
          orderBy: { startAt: "asc" },
          include,
        });
      let from: Date, to: Date;
      let weeks: Awaited<ReturnType<typeof inRange>> = [],
        months: Awaited<ReturnType<typeof inRange>> = [];
      if (q.scope === "province" && q.periodId) {
        const month = await byId("MONTH");
        if (!month) throw new ApiError(400, "Chọn kỳ báo cáo tháng để tổng hợp toàn tỉnh.");
        months = [month];
        from = month.startAt;
        to = month.endAt;
        weeks = await inRange("WEEK", from, to);
      } else {
        const kind = q.scope === "dept" ? "WEEK" : "MONTH";
        const one = await byId(kind);
        if (one) {
          from = one.startAt;
          to = one.endAt;
          if (kind === "WEEK") weeks = [one];
          else months = [one];
        } else {
          if (!q.from || !q.to) throw new ApiError(400, "Chọn kỳ báo cáo hoặc khoảng thời gian.");
          from = new Date(Date.parse(`${q.from}T00:00:00Z`) - VN);
          to = new Date(Date.parse(`${q.to}T00:00:00Z`) + 86400000 - VN - 1);
          if (from > to) throw new ApiError(400, "Ngày bắt đầu phải trước ngày kết thúc.");
          if (to.getTime() - from.getTime() > 800 * 86400000)
            throw new ApiError(400, "Khoảng thời gian tối đa khoảng 2 năm.");
          [weeks, months] = await Promise.all([
            q.scope === "commune" ? [] : inRange("WEEK", from, to),
            q.scope === "dept" ? [] : inRange("MONTH", from, to),
          ]);
        }
      }
      const graph = await tx.unit.findMany({
        select: { code: true, parentCode: true, scope: true },
      });
      return { from, to, weeks, months, graph };
    },
    { isolationLevel: "RepeatableRead", timeout: 20000 },
  );

  const collect = (periods: typeof data.weeks) => {
    if (!periods.length) return null;
    const totals = new Totals();
    for (const p of periods) {
      const def = formOfPeriod(p);
      if (!def) continue;
      const { selected } = aggregateScope(p.assignments, data.graph, includeDrafts);
      for (const a of selected) totals.add(def, a.report!.values as Values);
    }
    return totals;
  };
  const dept = q.scope === "commune" ? null : collect(data.weeks);
  const commune = q.scope === "dept" ? null : collect(data.months);
  const label = `từ ${formatDay(data.from)} đến ${formatDay(data.to)}`;
  const tables = buildOutputs({ dept, commune, label });
  const periods = [...data.months, ...data.weeks].map((p) => ({
    id: p.id,
    title: p.title,
    kind: p.kind,
    startAt: p.startAt,
    endAt: p.endAt,
    assigned: p.assignments.length,
    complete: p.assignments.filter((a) => a.report?.status === "COMPLETE").length,
    draft: p.assignments.filter((a) => a.report?.status === "DRAFT").length,
  }));
  if (q.format === "json")
    return NextResponse.json({
      scope: q.scope,
      label,
      from: data.from,
      to: data.to,
      periods,
      reports: { dept: dept?.count ?? 0, commune: commune?.count ?? 0 },
      tables,
      refreshedAt: new Date().toISOString(),
    });

  const wb = new ExcelJS.Workbook();
  wb.creator = "Hệ thống báo cáo nội bộ";
  wb.created = new Date();
  const note = [
    `Phạm vi: ${scopeNames[q.scope]} · ${label}`,
    `Gồm: ${periods.map((p) => p.title).join("; ") || "không có kỳ nào"}`,
    `${includeDrafts ? "Gồm cả bản gửi tạm" : "Chỉ bản đã nộp đủ"} · Xuất lúc ${formatDate(new Date())}`,
  ];
  for (const t of tables) writeSheet(wb, t, label, note);
  const buffer = await wb.xlsx.writeBuffer();
  const stamp = `${formatDay(data.from)}_${formatDay(data.to)}`.replace(/\//g, "-");
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="bieu-dau-ra-${q.scope}-${stamp}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
});

const thin = { style: "thin" as const, color: { argb: "FF9AA4B2" } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
function writeSheet(wb: ExcelJS.Workbook, t: OutputTable, label: string, note: string[]) {
  const ws = wb.addWorksheet(t.sheet);
  const width = t.formats.length;
  ws.columns = t.widths.map((w) => ({ width: w }));
  ws.addRow([t.title]);
  ws.mergeCells(1, 1, 1, width);
  ws.addRow([`(${label})`]);
  ws.mergeCells(2, 1, 2, width);
  for (const r of [1, 2]) {
    const cell = ws.getCell(r, 1);
    cell.alignment = { horizontal: "center" };
    cell.font = { bold: r === 1, italic: r === 2, size: r === 1 ? 13 : 11 };
  }
  ws.addRow([]);
  const top = 4;
  t.header.forEach((h) => ws.addRow(h.map((x) => x ?? "")));
  for (const [r1, c1, r2, c2] of t.merges)
    ws.mergeCells(top + r1, c1 + 1, top + r2, c2 + 1);
  for (let r = 0; r < t.header.length; r++)
    for (let c = 1; c <= width; c++) {
      const cell = ws.getCell(top + r, c);
      cell.font = { bold: true };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF8" } };
      cell.border = border;
    }
  t.rows.forEach((row, i) => {
    const added = ws.addRow(row.map((x) => (x === null ? "" : x)));
    row.forEach((_, c) => {
      const cell = added.getCell(c + 1);
      const f = t.formats[c];
      cell.border = border;
      if (f === "rate") cell.numFmt = "0.00%";
      else if (f === "money") cell.numFmt = "#,##0.###";
      else if (f === "int") cell.numFmt = "#,##0";
      cell.alignment = f === "text" ? { vertical: "middle", wrapText: true } : { horizontal: "right" };
      if (t.strong.includes(i)) cell.font = { bold: true };
    });
  });
  ws.addRow([]);
  for (const line of note) ws.addRow([line]).getCell(1).font = { italic: true, size: 9 };
  ws.views = [{ state: "frozen", ySplit: top + t.header.length - 1, xSplit: 2 }];
}
