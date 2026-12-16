import { db } from "./db";
import { formatDay } from "./forms";
import { families, familyOfKind } from "./form-def";
import { activeForm } from "./form-store";
import { plannedPeriods, type ScheduleRule } from "./schedule-calendar";
import { randomUUID } from "node:crypto";
import { wasDeleted } from "./period-delete";
export const SCHEDULE_KINDS = ["MONTH", "WEEK"];
export async function syncSchedules(
  now = new Date(),
  updateOpen = false,
  actorId = "system",
) {
  return db().$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(701029)`;
      const [rules, existing, deleted] = await Promise.all([
        tx.reportingSchedule.findMany({ where: { kind: { in: SCHEDULE_KINDS } } }),
        tx.period.findMany({
          where: { startAt: { gte: new Date(now.getTime() - 400 * 86400000) } },
        }),
        tx.deletedPeriod.findMany({
          select: { kind: true, startDay: true, endDay: true, autoKey: true },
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
          // Kỳ admin đã xóa thì không tạo lại.
          if (wasDeleted(plan, deleted)) continue;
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
      let upgradedCount = 0,
        enrolled = 0;
      for (const family of Object.keys(families) as (keyof typeof families)[]) {
        const kind = families[family].kind;
        const form = await activeForm(tx, family);
        const mine = creations.filter((p) => familyOfKind(p.kind) === family);
        if (mine.length)
          await tx.period.createMany({
            data: mine.map((plan) => ({
              ...plan,
              formVersion: form.version,
              formSnapshot: form.def,
            })),
          });
        // Kỳ cũ chưa có báo cáo nào được chuyển sang biểu hiện hành để đơn vị nhập được.
        const upgraded = await tx.period.updateMany({
          where: {
            kind,
            formVersion: { lt: form.version },
            assignments: { none: { report: { isNot: null } } },
          },
          data: { formVersion: form.version, formSnapshot: form.def },
        });
        upgradedCount += upgraded.count;
        // Kỳ tháng giao cho xã phường, kỳ tuần giao cho cấp phòng.
        enrolled +=
          await tx.$executeRaw`INSERT INTO "Assignment" ("id", "unitId", "periodId")
          SELECT gen_random_uuid()::text, u."id", p."id" FROM "Unit" u CROSS JOIN "Period" p
          WHERE u."active" = true AND u."tier" = ${family} AND p."autoKey" IS NOT NULL
          AND p."dueAt" >= ${now} AND p."kind" = ${kind}
          AND NOT EXISTS (SELECT 1 FROM "Assignment" a WHERE a."unitId" = u."id" AND a."periodId" = p."id")
          ON CONFLICT ("unitId", "periodId") DO NOTHING`;
      }
      const upgraded = { count: upgradedCount };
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
