import { describe, expect, it } from "vitest";
import { confirmsDelete, deletedPeriodKey, wasDeleted } from "../src/lib/period-delete";
import { plannedPeriods, type ScheduleRule } from "../src/lib/schedule-calendar";
import { formatDay } from "../src/lib/forms";

const week: ScheduleRule = {
  kind: "WEEK", enabled: true, openingDay: 5, opensTime: "08:00", dueTime: "17:00", closesTime: "17:00",
  dueAfterDays: 0, closeAfterDays: 2, dataStartDay: 1, dataEndDay: 5, dataEndInOpenMonth: false,
  effectiveFrom: new Date("2026-01-01T00:00:00Z"),
};
const at = new Date("2026-12-16T03:00:00Z");

describe("Xóa kỳ báo cáo", () => {
  it("xác nhận chỉ nhận đúng chữ XÓA (có hoặc không dấu)", () => {
    for (const ok of ["XÓA", "xóa", " xoa ", "XOA"]) expect(confirmsDelete(ok)).toBe(true);
    for (const no of ["", "XO", "XÓA KỲ", "delete", undefined]) expect(confirmsDelete(no)).toBe(false);
  });
  it("lịch tự động bỏ qua đúng kỳ đã xóa, các tuần khác vẫn tạo", () => {
    const plans = plannedPeriods(week, at);
    const target = plans[2];
    const tomb = { kind: target.kind, startDay: formatDay(target.startAt), endDay: formatDay(target.endAt), autoKey: target.autoKey };
    expect(deletedPeriodKey({ ...target, autoKey: target.autoKey })).toBe(target.autoKey);
    const kept = plans.filter((p) => !wasDeleted(p, [tomb]));
    expect(kept.length).toBe(plans.length - 1);
    expect(kept.some((p) => p.autoKey === target.autoKey)).toBe(false);
  });
  it("kỳ tạo tay đã xóa (không có mã tự động) vẫn chặn kỳ tự động cùng khoảng số liệu", () => {
    const target = plannedPeriods(week, at)[0];
    const manual = { kind: "WEEK", startAt: target.startAt, endAt: target.endAt, autoKey: null };
    const key = deletedPeriodKey(manual);
    expect(key.startsWith("WEEK:")).toBe(true);
    const tomb = { kind: "WEEK", startDay: formatDay(target.startAt), endDay: formatDay(target.endAt), autoKey: null };
    expect(wasDeleted(target, [tomb])).toBe(true);
    // Khác loại kỳ thì không chặn.
    expect(wasDeleted(target, [{ ...tomb, kind: "MONTH" }])).toBe(false);
  });
});
