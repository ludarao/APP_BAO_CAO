import { describe, expect, it } from "vitest";
import {
  plannedPeriods,
  periodPriority,
  scheduleSchema,
  type ScheduleRule,
} from "../src/lib/schedule-calendar";
const now = new Date("2026-10-29T02:00:00Z");
const rule: ScheduleRule = {
  kind: "WEEK",
  enabled: true,
  openingDay: 1,
  opensTime: "08:00",
  dueTime: "16:00",
  closesTime: "17:00",
  dueAfterDays: 0,
  closeAfterDays: 0,
  effectiveFrom: now,
};
describe("Lịch theo giờ Việt Nam", () => {
  it("tuần trước đầy đủ, mở đúng thứ Hai lúc 08h VN", () => {
    const p = plannedPeriods({ ...rule, dataEndDay: 7 }, now)[0];
    expect(p.startAt.toISOString()).toBe("2026-10-25T17:00:00.000Z");
    expect(p.endAt.toISOString()).toBe("2026-11-01T16:59:59.999Z");
    expect(p.opensAt.toISOString()).toBe("2026-11-02T01:00:00.000Z");
    expect(p.dueAt.toISOString()).toBe("2026-11-02T09:00:00.000Z");
  });
  it("tháng chuyển năm và quý/6 tháng/năm không lệch khoảng", () => {
    const d = new Date("2026-12-28T00:00:00Z");
    const r = { ...rule, effectiveFrom: d };
    expect(
      plannedPeriods({ ...r, dataEndDay: 7 }, d).find((p) =>
        p.startAt.toISOString().startsWith("2026-12-27"),
      )?.title,
    ).toBe("Báo cáo tuần 28/12/2026–3/1/2027");
    const month = plannedPeriods({ ...r, kind: "MONTH" }, d)[0];
    expect(month.startAt.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(month.opensAt.toISOString()).toBe("2027-01-01T01:00:00.000Z");
    expect(
      plannedPeriods({ ...r, kind: "QUARTER" }, d)[0].startAt.toISOString(),
    ).toBe("2026-09-30T17:00:00.000Z");
    expect(
      plannedPeriods({ ...r, kind: "HALF_YEAR" }, d)[0].startAt.toISOString(),
    ).toBe("2026-06-30T17:00:00.000Z");
    expect(
      plannedPeriods({ ...r, kind: "YEAR" }, d)[0].startAt.toISOString(),
    ).toBe("2025-12-31T17:00:00.000Z");
  });
  it("ngày 31 lùi về cuối tháng 2 năm nhuận", () => {
    const d = new Date("2028-02-01T00:00:00Z");
    expect(
      plannedPeriods(
        { ...rule, kind: "MONTH", openingDay: 31, effectiveFrom: d },
        d,
      )[0].opensAt.toISOString(),
    ).toBe("2028-02-29T01:00:00.000Z");
  });
  it("không tạo nghĩa vụ quá hạn trước ngày bắt đầu áp dụng", () => {
    expect(plannedPeriods(rule, now).every((p) => p.opensAt >= now)).toBe(true);
    expect(plannedPeriods({ ...rule, enabled: false }, now)).toEqual([]);
    expect(plannedPeriods(rule, now).length).toBeGreaterThan(50);
  });
  it("hạn qua ngày được tính đúng, từ chối lịch đảo ngược", () => {
    expect(
      plannedPeriods(
        { ...rule, dueAfterDays: 1, closeAfterDays: 2 },
        now,
      )[0].dueAt.toISOString(),
    ).toBe("2026-11-03T09:00:00.000Z");
    expect(
      scheduleSchema.safeParse({ ...rule, dueTime: "07:00" }).success,
    ).toBe(false);
    expect(
      scheduleSchema.safeParse({ ...rule, closesTime: "15:00" }).success,
    ).toBe(false);
    expect(scheduleSchema.safeParse({ ...rule, openingDay: 8 }).success).toBe(
      false,
    );
  });
  it("ưu tiên kỳ đang mở rồi kỳ sắp đến, không đẩy kỳ năm sau lên đầu", () => {
    const list = [
      {
        id: "future",
        opensAt: "2027-01-01T00:00Z",
        closesAt: "2027-01-02T00:00Z",
      },
      {
        id: "active",
        opensAt: "2026-10-28T00:00Z",
        closesAt: "2026-10-30T00:00Z",
      },
      {
        id: "past",
        opensAt: "2026-10-01T00:00Z",
        closesAt: "2026-10-02T00:00Z",
      },
    ];
    expect(periodPriority(list, now).map((x) => x.id)).toEqual([
      "active",
      "future",
      "past",
    ]);
  });
});
describe("Khoảng số liệu kỳ tháng", () => {
  const d = new Date("2026-12-11T00:00:00Z");
  const month: ScheduleRule = {
    ...rule,
    kind: "MONTH",
    openingDay: 10,
    effectiveFrom: d,
  };
  it("mặc định trọn tháng trước, tên kỳ không đổi", () => {
    const p = plannedPeriods(month, d)[0];
    expect(p.title).toBe("Báo cáo tháng 12/2026");
    expect(p.startAt.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(p.endAt.toISOString()).toBe("2026-12-31T16:59:59.999Z");
    expect(p.opensAt.toISOString()).toBe("2027-01-10T01:00:00.000Z");
  });
  it("từ ngày 15 tháng trước đến hết ngày 14 tháng mở cổng", () => {
    const p = plannedPeriods(
      { ...month, dataStartDay: 15, dataEndDay: 14, dataEndInOpenMonth: true },
      d,
    )[0];
    expect(p.startAt.toISOString()).toBe("2026-12-14T17:00:00.000Z");
    expect(p.endAt.toISOString()).toBe("2027-01-14T16:59:59.999Z");
    expect(p.title).toBe("Báo cáo tháng 1/2027 (15/12–14/1/2027)");
  });
  it("ngày 31 lùi về cuối tháng 2 và kiểm tra cấu hình sai", () => {
    const p = plannedPeriods(
      { ...month, dataStartDay: 5, dataEndDay: 31 },
      new Date("2027-02-11T00:00:00Z"),
    ).find((x) => x.title.includes("tháng 2/2027"))!;
    expect(p.endAt.toISOString()).toBe("2027-02-28T16:59:59.999Z");
    const ok = (r: Partial<ScheduleRule>) =>
      scheduleSchema.safeParse({ ...month, ...r }).success;
    expect(ok({ dataStartDay: 20, dataEndDay: 10 })).toBe(false);
    expect(ok({ dataStartDay: 15, dataEndDay: 20, dataEndInOpenMonth: true })).toBe(false);
    expect(ok({ dataStartDay: 15, dataEndDay: 12, dataEndInOpenMonth: true })).toBe(false);
    expect(ok({ dataStartDay: 15, dataEndDay: 9, dataEndInOpenMonth: true })).toBe(true);
  });
});

describe("Kỳ tuần cấp phòng", () => {
  const week: ScheduleRule = {
    ...rule,
    openingDay: 5,
    dataEndDay: 5,
    closeAfterDays: 2,
    effectiveFrom: new Date("2026-01-01T00:00:00Z"),
  };
  const at = new Date("2026-12-15T03:00:00Z");
  it("số liệu thứ Bảy → hết thứ Sáu, mở nhập ngay thứ Sáu", () => {
    const p = plannedPeriods(week, at).find((x) => x.autoKey === "WEEK:2026-12-12")!;
    expect(p.title).toBe("Báo cáo tuần 12/12–18/12/2026");
    expect(p.startAt.toISOString()).toBe("2026-12-11T17:00:00.000Z");
    expect(p.endAt.toISOString()).toBe("2026-12-18T16:59:59.999Z");
    expect(p.opensAt.toISOString()).toBe("2026-12-18T01:00:00.000Z");
    expect(p.closesAt.toISOString()).toBe("2026-12-20T10:00:00.000Z");
  });
  it("các tuần nối liền, không trùng, không hở", () => {
    const list = plannedPeriods(week, at);
    for (let i = 1; i < list.length; i++)
      expect(list[i].startAt.getTime()).toBe(list[i - 1].endAt.getTime() + 1);
    expect(list.length).toBeGreaterThan(50);
  });
  it("mở cổng thứ Hai sau ngày chốt thứ Sáu", () => {
    const p = plannedPeriods({ ...week, openingDay: 1 }, at).find(
      (x) => x.autoKey === "WEEK:2026-12-12",
    )!;
    expect(p.opensAt.toISOString()).toBe("2026-12-21T01:00:00.000Z");
  });
  it("lịch tuần không bị chặn bởi quy tắc khoảng số liệu của tháng", () => {
    expect(scheduleSchema.safeParse({ ...week, dataStartDay: 20 }).success).toBe(true);
    expect(scheduleSchema.safeParse({ ...week, dataEndDay: 8 }).success).toBe(false);
  });
});

describe("Dòng lịch tuần cũ", () => {
  it("ngày chốt 31 vẫn ra tuần chốt thứ Sáu, mở cổng ngay ngày chốt", () => {
    const legacy: ScheduleRule = { ...rule, kind: "WEEK", dataEndDay: 31, openingDay: 1, closeAfterDays: 2, effectiveFrom: new Date("2026-01-01T00:00:00Z") };
    const plans = plannedPeriods(legacy, new Date("2026-12-15T03:00:00Z"));
    expect(plans.length).toBeGreaterThan(40);
    for (const p of plans.slice(0, 5)) {
      const end = new Date(p.endAt.getTime() + 7 * 3600_000);
      expect(end.getUTCDay()).toBe(5);
      // Mở 08:00 thứ Sáu, trước giờ chốt 23:59 cùng ngày.
      expect(p.endAt.getTime() - p.opensAt.getTime()).toBeGreaterThan(0);
      expect(p.endAt.getTime() - p.opensAt.getTime()).toBeLessThan(86400_000);
    }
  });
});

