import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { endpoint, ApiError } from "@/lib/http";
import { metricSummary } from "@/lib/aggregation";
import { formOfPeriod } from "@/lib/form-def";
export const GET = endpoint(async (req) => {
  await requireUser(true);
  const query = new URL(req.url).searchParams,
    periodId = query.get("periodId"),
    unitId = query.get("unitId");
  if (!periodId) throw new ApiError(400, "Chọn kỳ báo cáo để xem số liệu.");
  const result = await db().$transaction(
    async (tx) => {
      const period = await tx.period.findUnique({
        where: { id: periodId },
        include: {
          assignments: {
            include: {
              unit: true,
              report: {
                select: {
                  id: true,
                  values: true,
                  status: true,
                  completed: true,
                  required: true,
                  reporterName: true,
                  firstCompleteAt: true,
                  updatedAt: true,
                },
              },
            },
          },
        },
      });
      if (!period) throw new ApiError(404, "Không tìm thấy kỳ báo cáo.");
      const graph = await tx.unit.findMany({
        select: { code: true, parentCode: true, scope: true },
      });
      const selectedUnit = unitId
        ? period.assignments.find((a) => a.unitId === unitId)
        : null;
      if (unitId && !selectedUnit)
        throw new ApiError(404, "Đơn vị không thuộc kỳ báo cáo này.");
      const input = selectedUnit ? [selectedUnit] : period.assignments;
      const includeDrafts = query.get("drafts") === "true";
      const form = formOfPeriod(period);
      if (!form)
        throw new ApiError(400, "Kỳ này dùng biểu cũ (bản 1), không còn hiển thị được.");
      const summary = metricSummary(form, input, graph, includeDrafts);
      const notes = selectedUnit?.report
        ? await tx.report.findUnique({
            where: { id: selectedUnit.report.id },
            select: { notes: true },
          })
        : null;
      return {
        period: {
          id: period.id,
          title: period.title,
          kind: period.kind,
          startAt: period.startAt,
          endAt: period.endAt,
          dueAt: period.dueAt,
          formVersion: period.formVersion,
        },
        form,
        units: period.assignments.map((a) => ({
          id: a.unitId,
          code: a.unit.code,
          name: a.unit.name,
          status: a.report?.status ?? null,
        })),
        ...summary,
        rows: period.assignments
          .filter(
            (a) =>
              a.report &&
              (includeDrafts || a.report.status === "COMPLETE"),
          )
          .sort((x, y) => x.unit.code.localeCompare(y.unit.code, "vi"))
          .map((a) => ({
            unitId: a.unitId,
            code: a.unit.code,
            name: a.unit.name,
            status: a.report!.status,
            values: a.report!.values,
          })),
        stats: {
          assigned: input.length,
          complete: input.filter((a) => a.report?.status === "COMPLETE").length,
          draft: input.filter((a) => a.report?.status === "DRAFT").length,
          empty: input.filter((a) => !a.report).length,
        },
        detail: selectedUnit
          ? {
              unit: selectedUnit.unit,
              report: selectedUnit.report
                ? {
                    status: selectedUnit.report.status,
                    completed: selectedUnit.report.completed,
                    required: selectedUnit.report.required,
                    reporterName: selectedUnit.report.reporterName,
                    updatedAt: selectedUnit.report.updatedAt,
                    firstCompleteAt: selectedUnit.report.firstCompleteAt,
                    notes: notes?.notes,
                  }
                : null,
              dueAt: selectedUnit.dueAt || period.dueAt,
            }
          : null,
        refreshedAt: new Date().toISOString(),
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
  return NextResponse.json(result);
});
