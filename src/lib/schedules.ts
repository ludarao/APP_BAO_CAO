import { db } from "./db";
import { REPORT_KIND, formatDay } from "./forms";
import { activeForm } from "./form-store";
import { plannedPeriods, type ScheduleRule } from "./schedule-calendar";
import { randomUUID } from "node:crypto";
export async function syncSchedules(
  now = new Date(),
  updateOpen = false,
  actorId = "system",
) {
  return db().$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(701029)`;
      const [rules, existing] = await Promise.all([
        tx.reportingSchedule.findMany({ where: { kind: REPORT_KIND } }),
        tx.period.findMany({
          where: { startAt: { gte: new Date(now.getTime() - 400 * 86400000) } },
        }),
      ]);
      let created = 0,
        updated = 0,
        skipped = 0;
      const creations: (ReturnType<typeof plannedPeriods>[number] & {
        id: string;
      })[] = [];
      for (const rule of rules)
        for (const plan of plannedPeriods(rule as ScheduleRule, now)) {
          if (plan.closesAt < now) continue;
          // Ưu tiên kỳ tự động cùng autoKey; chỉ khi chưa có mới coi kỳ tạo tay
          // trùng khoảng số liệu là đã có (để không tạo trùng).
          const old =
            existing.find((p) => p.autoKey === plan.autoKey) ||
            existing.find(
              (p) =>
                p.kind === plan.kind &&
                formatDay(p.startAt) === formatDay(plan.startAt) &&
                formatDay(p.endAt) === formatDay(plan.endAt),
            );
          if (old) {
            if (
              !old.autoKey ||
              old.scheduleOverride ||
              old.closesAt < now ||
              (!updateOpen && old.opensAt <= now)
            )
              continue;
            if (
              old.title === plan.title &&
              old.startAt.getTime() === plan.startAt.getTime() &&
              old.endAt.getTime() === plan.endAt.getTime() &&
              old.opensAt.getTime() === plan.opensAt.getTime() &&
              old.dueAt.getTime() === plan.dueAt.getTime() &&
              old.closesAt.getTime() === plan.closesAt.getTime()
            )
              continue;
            await tx.$queryRaw`SELECT "id" FROM "Period" WHERE "id" = ${old.id} FOR UPDATE`;
            const conflict = await tx.assignment.findFirst({
              where: { periodId: old.id, dueAt: { lt: plan.opensAt } },
              select: { id: true },
            });
            if (conflict) {
              skipped++;
              continue;
            }
            await tx.period.update({
              where: { id: old.id },
              data: {
                title: plan.title,
                startAt: plan.startAt,
                endAt: plan.endAt,
                opensAt: plan.opensAt,
                dueAt: plan.dueAt,
                closesAt: plan.closesAt,
              },
            });
            updated++;
          } else {
            creations.push({ ...plan, id: randomUUID() });
            created++;
          }
        }
      const form = await activeForm(tx);
      if (creations.length) {
        await tx.period.createMany({
          data: creations.map((plan) => ({
            ...plan,
            formVersion: form.version,
            formSnapshot: form.def,
          })),
        });
      }
      // Kỳ cũ chưa có báo cáo nào được chuyển sang biểu hiện hành để đơn vị nhập được.
      const upgraded = await tx.period.updateMany({
        where: {
          formVersion: { lt: form.version },
          assignments: { none: { report: { isNot: null } } },
        },
        data: { formVersion: form.version, formSnapshot: form.def },
      });
      const enrolled =
        await tx.$executeRaw`INSERT INTO "Assignment" ("id", "unitId", "periodId")
        SELECT gen_random_uuid()::text, u."id", p."id" FROM "Unit" u CROSS JOIN "Period" p
        WHERE u."active" = true AND p."autoKey" IS NOT NULL AND p."dueAt" >= ${now}
        AND p."kind" = ${REPORT_KIND}
        AND NOT EXISTS (SELECT 1 FROM "Assignment" a WHERE a."unitId" = u."id" AND a."periodId" = p."id")
        ON CONFLICT ("unitId", "periodId") DO NOTHING`;
      if (created || updated || upgraded.count)
        await tx.audit.create({
          data: {
            actorId,
            action: "SYNC_SCHEDULES",
            target: "automatic",
            detail: {
              created,
              updated,
              skipped,
              enrolled,
              updateOpen,
              upgraded: upgraded.count,
            },
          },
        });
      return { created, updated, skipped, enrolled };
    },
    { maxWait: 10000, timeout: 60000 },
  );
}
