import { z } from "zod";

export const MAX_POINTS = 200;
export const MAX_COUNT = 2_147_483_647;
export const MAX_PERSONNEL_DETAILS = 500;
export const MAX_REPORTER = 240;
export const campaignDay = z.iso.date("Ngày báo cáo không hợp lệ.");
const count = z.number().int().min(0).max(MAX_COUNT);
export const campaignTeams = [
  "Phường Quy Nhơn",
  "Phường Quy Nhơn Đông",
  "Phường Quy Nhơn Tây",
  "Phường Quy Nhơn Bắc",
  "Xã Tuy Phước",
] as const;

export const campaignInput = z
  .object({
    day: campaignDay,
    requestId: z.uuid(),
    team: z.string().trim().min(1, "Hãy chọn hoặc nhập tên tổ công tác.").max(120),
    target: count.nullable(),
    personnel: count.nullable(),
    personnelDetails: z.string().trim().max(MAX_PERSONNEL_DETAILS).optional(),
    reporter: z.string().trim().max(MAX_REPORTER).optional(),
    points: z.array(z.object({
      name: z.string().trim().min(1, "Hãy nhập tên từng điểm.").max(120),
      received: count,
    })).min(1, "Hãy nhập ít nhất một điểm.").max(MAX_POINTS),
  })
  .refine(({ points }) => {
    const names = points.map(({ name }) =>
      name.normalize("NFC").replace(/\s+/g, " ").toLocaleLowerCase("vi"),
    );
    return new Set(names).size === names.length;
  }, { message: "Tên các điểm trong cùng báo cáo phải khác nhau." });

export type CampaignPoint = z.infer<typeof campaignInput>["points"][number];
export type CampaignInput = z.infer<typeof campaignInput>;

export function totalReceived(points: CampaignPoint[]) {
  return points.reduce((total, point) => total + point.received, 0);
}

export function vietnamDay() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
