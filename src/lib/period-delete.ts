import { formatDay } from "./forms";

/** Mã ghi nhớ một kỳ đã xóa: mã tự động nếu có, nếu không thì loại + khoảng số liệu. */
export function deletedPeriodKey(p: { kind: string; startAt: Date; endAt: Date; autoKey: string | null }) {
  return p.autoKey ?? `${p.kind}:${formatDay(p.startAt)}–${formatDay(p.endAt)}`;
}

type Tombstone = { kind: string; startDay: string; endDay: string; autoKey: string | null };
/** Lịch tự động bỏ qua kỳ dự kiến trùng mã tự động hoặc trùng loại và khoảng số liệu với kỳ đã xóa. */
export function wasDeleted(
  plan: { kind: string; startAt: Date; endAt: Date; autoKey: string },
  deleted: Tombstone[],
) {
  const start = formatDay(plan.startAt), end = formatDay(plan.endAt);
  return deleted.some(
    (d) =>
      d.autoKey === plan.autoKey ||
      (d.kind === plan.kind && d.startDay === start && d.endDay === end),
  );
}

/** Kỳ đã có báo cáo: admin phải gõ "XÓA" (chấp nhận "xoa", không phân biệt hoa thường). */
export const DELETE_WORD = "XÓA";
export function confirmsDelete(text: string | undefined) {
  return (
    (text ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/gi, "d")
      .trim()
      .toUpperCase() === "XOA"
  );
}
