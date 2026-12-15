import { z } from "zod";
import { kinds, type Kind } from "./forms";
const DAY = 86400000,
  VN = 7 * 3600000;
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const scheduleSchema = z
  .object({
    kind: z.enum(["WEEK", "MONTH", "QUARTER", "HALF_YEAR", "YEAR"]),
    enabled: z.boolean(),
    openingDay: z.number().int().min(1).max(31),
    opensTime: time,
    dueTime: time,
    closesTime: time,
    dueAfterDays: z.number().int().min(0).max(31),
    closeAfterDays: z.number().int().min(0).max(62),
    dataStartDay: z.number().int().min(1).max(31).default(1),
    dataEndDay: z.number().int().min(1).max(31).default(31),
    dataEndInOpenMonth: z.boolean().default(false),
  })
  .refine(
    (r) => r.kind !== "WEEK" || (r.dataEndDay ?? 5) <= 7,
    "Ngày chốt số liệu tuần phải từ thứ Hai đến Chủ nhật.",
  )
  .refine(
    (r) => r.kind === "WEEK" || r.dataEndInOpenMonth || r.dataEndDay >= r.dataStartDay,
    "Ngày kết thúc khoảng số liệu phải sau ngày bắt đầu.",
  )
  .refine(
    (r) => r.kind === "WEEK" || !r.dataEndInOpenMonth || r.dataEndDay < r.dataStartDay,
    "Khoảng số liệu kéo sang tháng mở cổng phải kết thúc trước ngày bắt đầu của tháng đó, để các kỳ không chồng nhau.",
  )
  .refine(
    (r) => r.kind === "WEEK" || !r.dataEndInOpenMonth || r.dataEndDay < r.openingDay,
    "Khoảng số liệu phải kết thúc trước ngày mở cổng.",
  )
  .refine(
    (r) => r.kind !== "WEEK" || r.openingDay <= 7,
    "Ngày mở báo cáo tuần phải từ thứ Hai đến Chủ nhật.",
  )
  .refine(
    (r) => r.dueAfterDays * 1440 + minutes(r.dueTime) >= minutes(r.opensTime),
    "Hạn nộp phải sau thời điểm mở.",
  )
  .refine(
    (r) =>
      r.closeAfterDays * 1440 + minutes(r.closesTime) >=
      r.dueAfterDays * 1440 + minutes(r.dueTime),
    "Thời điểm khóa phải sau hạn nộp.",
  );
export type ScheduleRule = z.input<typeof scheduleSchema> & {
  effectiveFrom: string | Date;
};
export function minutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function shift(d: Date, amount: number, kind: Kind) {
  if (kind === "WEEK") return new Date(d.getTime() + amount * 7 * DAY);
  const months =
    kind === "MONTH"
      ? 1
      : kind === "QUARTER"
        ? 3
        : kind === "HALF_YEAR"
          ? 6
          : 12;
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + amount * months, 1),
  );
}
function cycleStart(now: Date, kind: Kind) {
  const d = new Date(now.getTime() + VN),
    y = d.getUTCFullYear(),
    m = d.getUTCMonth();
  const day = new Date(Date.UTC(y, m, d.getUTCDate()));
  if (kind === "WEEK")
    return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
  return new Date(
    Date.UTC(
      y,
      kind === "MONTH"
        ? m
        : kind === "QUARTER"
          ? Math.floor(m / 3) * 3
          : kind === "HALF_YEAR"
            ? Math.floor(m / 6) * 6
            : 0,
      1,
    ),
  );
}
const daysIn = (y: number, m: number) =>
  new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
/** Khoảng số liệu kỳ tháng theo cấu hình; ngày 29–31 lùi về cuối tháng nếu tháng không có ngày đó. */
function monthDataRange(
  rule: ScheduleRule,
  monthStart: Date,
  openMonth: Date,
) {
  const sy = monthStart.getUTCFullYear(),
    sm = monthStart.getUTCMonth();
  const startDay = Math.min(rule.dataStartDay ?? 1, daysIn(sy, sm));
  const endMonth = rule.dataEndInOpenMonth ? openMonth : monthStart;
  const ey = endMonth.getUTCFullYear(),
    em = endMonth.getUTCMonth();
  const endDay = Math.min(rule.dataEndDay ?? 31, daysIn(ey, em));
  const first = Date.UTC(sy, sm, startDay),
    last = Date.UTC(ey, em, endDay);
  const custom =
    startDay !== 1 || !!rule.dataEndInOpenMonth || endDay !== daysIn(sy, sm);
  const dm = (t: number) => {
    const d = new Date(t);
    return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
  };
  return {
    startAt: new Date(first - VN),
    endAt: new Date(last + DAY - VN - 1),
    custom,
    label: `${dm(first)}–${dm(last)}/${ey}`,
    /** Kỳ mang tên tháng cuối của khoảng số liệu, ví dụ 15/11–14/12 là tháng 12. */
    month: `${em + 1}/${ey}`,
  };
}
export const weekdays = ["", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
/**
 * Kỳ tuần của cấp phòng: số liệu từ ngày sau ngày chốt tuần trước đến hết ngày chốt
 * (dataEndDay: 1 = thứ Hai … 7 = Chủ nhật, mặc định thứ Sáu). Cổng mở vào openingDay
 * đầu tiên kể từ ngày chốt (trùng ngày chốt thì mở ngay hôm đó).
 */
function weekPeriods(rule: ScheduleRule, now: Date, horizonDays: number) {
  // Dòng lịch cũ có ngày chốt ngoài 1–7: dùng mặc định, chốt thứ Sáu và mở cổng ngay ngày chốt.
  const raw = rule.dataEndDay ?? 5;
  const legacy = raw < 1 || raw > 7 || rule.openingDay < 1 || rule.openingDay > 7;
  const endDow = legacy ? 5 : raw;
  const openDow = legacy ? endDow : rule.openingDay;
  const d = new Date(now.getTime() + VN);
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const todayDow = ((new Date(today).getUTCDay() + 6) % 7) + 1;
  let end = today - ((todayDow - endDow + 7) % 7) * DAY - 7 * DAY;
  const offset = (openDow - endDow + 7) % 7;
  const limit = now.getTime() + horizonDays * DAY;
  const dm = (t: number) => {
    const x = new Date(t);
    return `${x.getUTCDate()}/${x.getUTCMonth() + 1}`;
  };
  const result = [];
  for (let i = 0; i < 60; i++, end += 7 * DAY) {
    const start = end - 6 * DAY;
    const openDay = end + offset * DAY - VN;
    const opensAt = new Date(openDay + minutes(rule.opensTime) * 60000);
    if (opensAt.getTime() > limit) break;
    if (opensAt < new Date(rule.effectiveFrom)) continue;
    const ey = new Date(end).getUTCFullYear();
    result.push({
      autoKey: `WEEK:${new Date(start).toISOString().slice(0, 10)}`,
      kind: "WEEK" as Kind,
      title: `Báo cáo tuần ${dm(start)}${new Date(start).getUTCFullYear() !== ey ? `/${new Date(start).getUTCFullYear()}` : ""}–${dm(end)}/${ey}`,
      startAt: new Date(start - VN),
      endAt: new Date(end + DAY - VN - 1),
      opensAt,
      dueAt: new Date(openDay + rule.dueAfterDays * DAY + minutes(rule.dueTime) * 60000),
      closesAt: new Date(openDay + rule.closeAfterDays * DAY + minutes(rule.closesTime) * 60000),
    });
  }
  return result;
}
export function plannedPeriods(
  rule: ScheduleRule,
  now = new Date(),
  horizonDays = 366,
) {
  if (!rule.enabled) return [];
  if (rule.kind === "WEEK") return weekPeriods(rule, now, horizonDays);
  const result = [];
  const limit = now.getTime() + horizonDays * DAY;
  for (
    let boundary = cycleStart(now, rule.kind), i = 0;
    i < 60;
    i++, boundary = shift(boundary, 1, rule.kind)
  ) {
    if (boundary.getTime() - VN > limit) break;
    const start = shift(boundary, -1, rule.kind);
    const maxDay =
      (rule.kind as Kind) === "WEEK"
        ? 7
        : new Date(
            Date.UTC(boundary.getUTCFullYear(), boundary.getUTCMonth() + 1, 0),
          ).getUTCDate();
    const openDay =
      boundary.getTime() + (Math.min(rule.openingDay, maxDay) - 1) * DAY - VN;
    const opensAt = new Date(openDay + minutes(rule.opensTime) * 60000);
    if (opensAt < new Date(rule.effectiveFrom) || opensAt.getTime() > limit)
      continue;
    let startAt = new Date(start.getTime() - VN),
      endAt = new Date(boundary.getTime() - VN - 1);
    const lastDay = new Date(boundary.getTime() - DAY);
    let range = "",
      monthLabel = `${start.getUTCMonth() + 1}/${start.getUTCFullYear()}`;
    if (rule.kind === "MONTH") {
      const data = monthDataRange(rule, start, boundary);
      startAt = data.startAt;
      endAt = data.endAt;
      range = data.custom ? ` (${data.label})` : "";
      monthLabel = data.month;
    }
    const label =
      (rule.kind as Kind) === "WEEK"
        ? `${start.getUTCDate()}/${start.getUTCMonth() + 1}${start.getUTCFullYear() !== lastDay.getUTCFullYear() ? `/${start.getUTCFullYear()}` : ""}–${lastDay.getUTCDate()}/${lastDay.getUTCMonth() + 1}/${lastDay.getUTCFullYear()}`
        : rule.kind === "MONTH"
          ? monthLabel
          : rule.kind === "QUARTER"
            ? `${Math.floor(start.getUTCMonth() / 3) + 1}/${start.getUTCFullYear()}`
            : rule.kind === "HALF_YEAR"
              ? `${start.getUTCMonth() < 6 ? "đầu" : "cuối"} năm ${start.getUTCFullYear()}`
              : `${start.getUTCFullYear()}`;
    result.push({
      autoKey: `${rule.kind}:${start.toISOString().slice(0, 10)}`,
      kind: rule.kind,
      title: `Báo cáo ${kinds[rule.kind].toLowerCase()} ${label}${range}`,
      startAt,
      endAt,
      opensAt,
      dueAt: new Date(
        openDay + rule.dueAfterDays * DAY + minutes(rule.dueTime) * 60000,
      ),
      closesAt: new Date(
        openDay + rule.closeAfterDays * DAY + minutes(rule.closesTime) * 60000,
      ),
    });
  }
  return result;
}
export function periodPriority<
  T extends { opensAt: string | Date; closesAt: string | Date },
>(periods: T[], now = new Date()): T[] {
  const rank = (p: T) =>
    now < new Date(p.opensAt) ? 1 : now > new Date(p.closesAt) ? 2 : 0;
  return [...periods].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (rank(a) === 2
        ? new Date(b.closesAt).getTime() - new Date(a.closesAt).getTime()
        : new Date(a.opensAt).getTime() - new Date(b.opensAt).getTime()),
  );
}
