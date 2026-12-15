"use client";
import { useEffect, useState } from "react";
import { CalendarClock, Save } from "lucide-react";
import { api } from "@/lib/client";
import {
  plannedPeriods,
  scheduleSchema,
  weekdays,
  type ScheduleRule,
} from "@/lib/schedule-calendar";

type Kind = "WEEK" | "MONTH";
const defaults: Record<Kind, ScheduleRule> = {
  WEEK: { kind: "WEEK", enabled: true, openingDay: 5, opensTime: "08:00", dueTime: "17:00", closesTime: "17:00", dueAfterDays: 0, closeAfterDays: 2, dataStartDay: 1, dataEndDay: 5, dataEndInOpenMonth: false, effectiveFrom: new Date(0) },
  MONTH: { kind: "MONTH", enabled: true, openingDay: 1, opensTime: "08:00", dueTime: "16:00", closesTime: "17:00", dueAfterDays: 0, closeAfterDays: 0, dataStartDay: 1, dataEndDay: 31, dataEndInOpenMonth: false, effectiveFrom: new Date(0) },
};

const vnTime = (d: Date) =>
  d.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  });
/** Lịch tự động tách hai phần: cấp phòng báo cáo tuần, xã phường báo cáo tháng. */
export default function ScheduleSettings({
  notify,
  done,
}: {
  notify: (message: string) => void;
  done: () => Promise<void>;
}) {
  const [rules, setRules] = useState<ScheduleRule[] | null>(null);
  useEffect(() => {
    api("/api/admin/schedules")
      .then((r) => setRules(r.schedules))
      .catch((e) => notify(e.message));
  }, [notify]);
  if (!rules)
    return (
      <section className="card schedule-settings">
        <p>Đang tải lịch mặc định…</p>
      </section>
    );
  return (
    <div className="schedule-split">
      {(["WEEK", "MONTH"] as Kind[]).map((kind) => (
        <ScheduleCard
          key={kind}
          kind={kind}
          initial={normalize(kind, rules.find((r) => r.kind === kind))}
          notify={notify}
          done={done}
        />
      ))}
    </div>
  );
}

/** Dòng lịch tuần còn từ thời app có nhiều loại kỳ mang ngày chốt 31: dùng mặc định thứ Sáu. */
function normalize(kind: Kind, row?: ScheduleRule): ScheduleRule {
  if (!row) return defaults[kind];
  if (kind === "WEEK" && ((row.dataEndDay ?? 5) > 7 || row.openingDay > 7))
    return { ...defaults.WEEK, enabled: row.enabled };
  return row;
}
function ScheduleCard({
  kind,
  initial,
  notify,
  done,
}: {
  kind: Kind;
  initial: ScheduleRule;
  notify: (message: string) => void;
  done: () => Promise<void>;
}) {
  const [rule, setRule] = useState<ScheduleRule>(initial),
    [busy, setBusy] = useState(false),
    [applyOpen, setApplyOpen] = useState(false);
  const week = kind === "WEEK";
  const check = rule ? scheduleSchema.safeParse(rule) : null;
  const problem = check && !check.success ? check.error.issues[0].message : "";
  const next =
    rule && !problem
      ? plannedPeriods(
          { ...rule, enabled: true, effectiveFrom: new Date() },
          new Date(),
          400,
        )[0]
      : undefined;
  const update = (patch: Partial<ScheduleRule>) =>
    setRule((r) => ({ ...r, ...patch }));
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!rule) return;
    if (problem) return notify(problem);
    setBusy(true);
    try {
      const result = await api("/api/admin/schedules", {
        schedule: rule,
        applyToOpen: applyOpen,
      });
      notify(
        `Đã lưu lịch ${week ? "tuần cấp phòng" : "tháng xã phường"}. Tạo ${result.created} kỳ mới, cập nhật ${result.updated} kỳ.${result.skipped ? ` Giữ nguyên ${result.skipped} kỳ do xung đột với hạn riêng của đơn vị.` : ""}`,
      );
      await done();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={`card schedule-settings ${week ? "tier-dept" : "tier-commune"}`}>
      <div className="section-heading">
        <span className="section-icon">
          <CalendarClock size={22} />
        </span>
        <div>
          <span className={`badge ${week ? "blue" : "green"}`}>
            {week ? "Cấp phòng" : "Xã phường"}
          </span>
          <h2>{week ? "Lịch báo cáo tuần tự động" : "Lịch báo cáo tháng tự động"}</h2>
          <p>
            {week
              ? "Giao một loạt kỳ tuần cho các đơn vị cấp phòng, số liệu chốt theo ngày chốt hằng tuần. Chuẩn bị trước 12 tháng."
              : "Giao kỳ tháng cho các xã phường, mỗi tháng mở cổng báo cáo số liệu tháng trước. Chuẩn bị trước 12 tháng."}{" "}
            Cổng tự mở và khóa theo giờ Việt Nam.
          </p>
        </div>
      </div>
      {(
        <form onSubmit={save}>
          <div className="form-grid">
            {week ? (
              <>
                <label>
                  Ngày chốt số liệu hằng tuần
                  <select
                    value={rule.dataEndDay ?? 5}
                    onChange={(e) => update({ dataEndDay: Number(e.target.value) })}
                  >
                    {weekdays.slice(1).map((name, i) => (
                      <option key={name} value={i + 1}>{name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Ngày mở cổng nhập
                  <select
                    value={rule.openingDay}
                    onChange={(e) => update({ openingDay: Number(e.target.value) })}
                  >
                    {weekdays.slice(1).map((name, i) => (
                      <option key={name} value={i + 1}>
                        {name}
                        {i + 1 === (rule.dataEndDay ?? 5) ? " (ngay ngày chốt)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
            <label>
              Ngày mở cổng trong tháng (báo cáo số liệu tháng trước)
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={rule.openingDay}
                  onChange={(e) =>
                    update({ openingDay: Number(e.target.value) })
                  }
                />
            </label>
            )}
            <label>
              Giờ mở cổng
              <input
                type="time"
                required
                value={rule.opensTime}
                onChange={(e) => update({ opensTime: e.target.value })}
              />
            </label>
            <label>
              Hạn đúng giờ — sau ngày mở (ngày)
              <input
                type="number"
                min={0}
                max={31}
                required
                value={rule.dueAfterDays}
                onChange={(e) =>
                  update({ dueAfterDays: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Giờ hạn nộp
              <input
                type="time"
                required
                value={rule.dueTime}
                onChange={(e) => update({ dueTime: e.target.value })}
              />
            </label>
            <label>
              Khóa nhận — sau ngày mở (ngày)
              <input
                type="number"
                min={0}
                max={62}
                required
                value={rule.closeAfterDays}
                onChange={(e) =>
                  update({ closeAfterDays: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Giờ khóa nhận
              <input
                type="time"
                required
                value={rule.closesTime}
                onChange={(e) => update({ closesTime: e.target.value })}
              />
            </label>
          </div>
          {week ? (
            <p className="muted">
              Số liệu mỗi kỳ tuần tính từ ngày sau ngày chốt tuần trước đến hết ngày chốt.
              Khi tổng hợp toàn tỉnh, tháng nào lấy các tuần có ngày chốt nằm trong khoảng
              số liệu của tháng đó; các ngày sau tuần cuối được tính sang tháng sau.
            </p>
          ) : (
          <fieldset className="data-range">
            <legend>Khoảng số liệu của mỗi kỳ</legend>
            <div className="form-grid">
              <label>
                Từ ngày (của tháng trước)
                <input
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={rule.dataStartDay ?? 1}
                  onChange={(e) =>
                    update({ dataStartDay: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Đến hết ngày
                <span className="inline-fields">
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={rule.dataEndDay ?? 31}
                    onChange={(e) =>
                      update({ dataEndDay: Number(e.target.value) })
                    }
                  />
                  <select
                    value={rule.dataEndInOpenMonth ? "open" : "previous"}
                    onChange={(e) =>
                      update({ dataEndInOpenMonth: e.target.value === "open" })
                    }
                  >
                    <option value="previous">của tháng trước</option>
                    <option value="open">của tháng mở cổng</option>
                  </select>
                </span>
              </label>
            </div>
            <small>
              Trọn tháng trước: từ ngày 1 đến ngày 31 “của tháng trước” (tháng
              ngắn hơn tự lùi về ngày cuối tháng). Chọn “của tháng mở cổng” để
              lấy số liệu lệch tháng, ví dụ từ 6 tháng trước đến hết 5 tháng này;
              ngày kết thúc phải trước ngày mở cổng.
            </small>
          </fieldset>
          )}
          {problem ? (
            <p className="form-error">{problem}</p>
          ) : (
            next && (
              <div className="schedule-preview">
                <strong>Kỳ kế tiếp sẽ tạo:</strong> {next.title}
                <span>
                  Số liệu {vnTime(next.startAt)} → {vnTime(next.endAt)}
                </span>
                <span>
                  Mở cổng {vnTime(next.opensAt)} · Hạn {vnTime(next.dueAt)} ·
                  Khóa {vnTime(next.closesAt)}
                </span>
              </div>
            )
          )}
          <label className="check-row">
            <input
              type="checkbox"
              checked={rule.enabled}
              onChange={(e) => update({ enabled: e.target.checked })}
            />
            Tự tạo thêm các kỳ kế tiếp theo lịch này
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={applyOpen}
              onChange={(e) => setApplyOpen(e.target.checked)}
            />
            Áp dụng thay đổi cả kỳ tự động đang mở (giữ hạn riêng của đơn vị)
          </label>
          <p className="muted">
            Mặc định chỉ cập nhật kỳ tự động chưa mở. Kỳ chỉnh thủ công và hạn
            riêng được giữ nguyên; không sửa kỳ đã khóa. Tắt tự tạo không hủy
            các kỳ đã lên lịch.
            {week
              ? " Kỳ tuần chỉ giao cho đơn vị cấp phòng."
              : " Ngày 29–31 được lùi về ngày cuối tháng nếu tháng không có ngày đó. Kỳ tháng chỉ giao cho xã phường."}
          </p>
          <div className="actions end">
            <button className="button" disabled={busy}>
              <Save size={16} />
              {busy ? "Đang cập nhật lịch…" : week ? "Lưu lịch tuần" : "Lưu lịch tháng"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
