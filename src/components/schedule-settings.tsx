"use client";
import { useEffect, useState } from "react";
import { CalendarClock, Save } from "lucide-react";
import { api } from "@/lib/client";
import { REPORT_KIND } from "@/lib/forms";
import {
  plannedPeriods,
  scheduleSchema,
  type ScheduleRule,
} from "@/lib/schedule-calendar";

const vnTime = (d: Date) =>
  d.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  });
export default function ScheduleSettings({
  notify,
  done,
}: {
  notify: (message: string) => void;
  done: () => Promise<void>;
}) {
  const [rules, setRules] = useState<ScheduleRule[]>([]),
    [busy, setBusy] = useState(false),
    [applyOpen, setApplyOpen] = useState(false);
  useEffect(() => {
    api("/api/admin/schedules")
      .then((r) => setRules(r.schedules))
      .catch((e) => notify(e.message));
  }, [notify]);
  const kind = REPORT_KIND;
  const rule = rules.find((r) => r.kind === kind);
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
    setRules((rows) =>
      rows.map((r) => (r.kind === kind ? { ...r, ...patch } : r)),
    );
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
        `Đã lưu lịch mặc định. Tạo ${result.created} kỳ mới, cập nhật ${result.updated} kỳ.${result.skipped ? ` Giữ nguyên ${result.skipped} kỳ do xung đột với hạn riêng của đơn vị.` : ""}`,
      );
      await done();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card schedule-settings">
      <div className="section-heading">
        <span className="section-icon">
          <CalendarClock size={22} />
        </span>
        <div>
          <h2>Lịch báo cáo tháng tự động</h2>
          <p>
            Mỗi tháng mở cổng để các đơn vị báo cáo số liệu tháng trước. Chuẩn bị
            trước 12 tháng; cổng tự mở và khóa theo giờ Việt Nam.
          </p>
        </div>
      </div>
      {!rule ? (
        <p>Đang tải lịch mặc định…</p>
      ) : (
        <form onSubmit={save}>
          <div className="form-grid">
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
            các kỳ đã lên lịch. Ngày 29–31 được lùi về ngày cuối tháng nếu tháng
            không có ngày đó.
          </p>
          <div className="actions end">
            <button className="button" disabled={busy}>
              <Save size={16} />
              {busy ? "Đang cập nhật lịch…" : "Lưu thời gian mặc định"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
