import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit, requireUser } from "@/lib/auth";
import { body, endpoint, ApiError } from "@/lib/http";
import { periodSchema } from "@/lib/admin";
import { activeForm } from "@/lib/form-store";
import { familyOfKind } from "@/lib/form-def";
import { formatDay } from "@/lib/forms";
import { confirmsDelete, deletedPeriodKey } from "@/lib/period-delete";
export const POST = endpoint(async (req) => {
  const actor = await requireUser(true);
  const input = periodSchema.parse(await body(req));
  const unitIds = [...new Set(input.unitIds)];
  const count = await db().unit.count({
    where: { id: { in: unitIds }, active: true },
  });
  if (count !== unitIds.length)
    throw new ApiError(400, "Có đơn vị không tồn tại hoặc đã bị khóa.");
  const { unitIds: _, ...rest } = input;
  const period = await db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(701030)`;
    const form = await activeForm(tx, familyOfKind(rest.kind));
    const created = await tx.period.create({
      data: {
        ...rest,
        formVersion: form.version,
        formSnapshot: form.def,
        assignments: {
          createMany: { data: unitIds.map((unitId) => ({ unitId })) },
        },
      },
    });
    await tx.audit.create({
      data: {
        actorId: actor.id,
        action: "CREATE_PERIOD",
        target: created.id,
        detail: { title: created.title, units: unitIds.length },
      },
    });
    return created;
  });
  return NextResponse.json({ period });
});

/** Số liệu liên quan của một kỳ, cho hộp xác nhận xóa. */
async function impact(client: Pick<ReturnType<typeof db>, "assignment" | "report" | "revision">, periodId: string) {
  const [assignments, complete, draft, revisions] = await Promise.all([
    client.assignment.count({ where: { periodId } }),
    client.report.count({ where: { assignment: { periodId }, status: "COMPLETE" } }),
    client.report.count({ where: { assignment: { periodId }, status: { not: "COMPLETE" } } }),
    client.revision.count({ where: { report: { assignment: { periodId } } } }),
  ]);
  return { assignments, complete, draft, reports: complete + draft, revisions };
}

export const GET = endpoint(async (req) => {
  await requireUser(true);
  const id = new URL(req.url).searchParams.get("id") || "";
  const period = await db().period.findUnique({
    where: { id },
    select: { id: true, title: true, kind: true, startAt: true, endAt: true, autoKey: true, scheduleOverride: true },
  });
  if (!period) throw new ApiError(404, "Kỳ báo cáo không còn tồn tại.");
  return NextResponse.json({ period, ...(await impact(db(), id)) });
});

// Xóa đúng một kỳ: phân công, báo cáo, lịch sử sửa của kỳ đó. Kỳ khác không bị đụng tới.
// Kỳ đã có báo cáo phải gõ "XÓA"; số báo cáo phải khớp số admin đã xem trong hộp xác nhận.
export const DELETE = endpoint(async (req) => {
  const actor = await requireUser(true);
  await rateLimit(`period-delete:${actor.id}`, 30, 60);
  const input = z
    .object({
      periodId: z.string().min(1),
      expectedReports: z.number().int().min(0),
      confirmText: z.string().max(20).optional(),
    })
    .parse(await body(req));
  const result = await db().$transaction(
    async (tx) => {
      // Chặn báo cáo đang gửi (khóa chia sẻ 701030), nhập đơn vị và lịch tự động.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(701030)`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(701028)`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(701029)`;
      const period = await tx.period.findUnique({ where: { id: input.periodId } });
      if (!period) throw new ApiError(404, "Kỳ báo cáo không còn tồn tại.");
      const counts = await impact(tx, period.id);
      if (counts.reports !== input.expectedReports)
        throw new ApiError(
          409,
          `Kỳ này hiện có ${counts.reports} báo cáo, khác lúc mở hộp xác nhận. Hãy mở lại để xem số mới.`,
        );
      if (counts.reports > 0 && !confirmsDelete(input.confirmText))
        throw new ApiError(400, "Kỳ đã có báo cáo: hãy gõ XÓA để xác nhận.");
      const where = { assignment: { periodId: period.id } };
      const revisions = await tx.revision.deleteMany({ where: { report: where } });
      const reports = await tx.report.deleteMany({ where });
      const assignments = await tx.assignment.deleteMany({ where: { periodId: period.id } });
      await tx.period.delete({ where: { id: period.id } });
      // Ghi nhớ để lịch tự động không tạo lại kỳ vừa xóa.
      const key = deletedPeriodKey(period);
      const tomb = {
        kind: period.kind,
        startDay: formatDay(period.startAt),
        endDay: formatDay(period.endAt),
        autoKey: period.autoKey,
        title: period.title,
        deletedBy: actor.id,
        deletedAt: new Date(),
      };
      await tx.deletedPeriod.upsert({ where: { key }, create: { key, ...tomb }, update: tomb });
      const detail = {
        title: period.title,
        kind: period.kind,
        startAt: period.startAt,
        endAt: period.endAt,
        autoKey: period.autoKey,
        assignments: assignments.count,
        reports: reports.count,
        complete: counts.complete,
        draft: counts.draft,
        revisions: revisions.count,
      };
      await tx.audit.create({
        data: { actorId: actor.id, action: "DELETE_PERIOD", target: period.id, detail },
      });
      return detail;
    },
    { maxWait: 10000, timeout: 30000 },
  );
  return NextResponse.json({ ok: true, ...result });
});
