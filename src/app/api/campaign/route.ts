import { NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit } from "@/lib/auth";
import { campaignInput, totalReceived } from "@/lib/campaign";
import { ApiError, body, endpoint } from "@/lib/http";

const result = z.object({
  ok: z.boolean(),
  id: z.string().optional(),
  error: z.string().optional(),
});

export const POST = endpoint(async (req) => {
  const input = campaignInput.parse(await body(req, 128 * 1024));
  const url = process.env.CAMPAIGN_SHEETS_WEB_APP_URL;
  if (!url || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url))
    throw new ApiError(503, "Biểu mẫu chưa kết nối Google Sheet. Hãy liên hệ người quản lý.");

  if (process.env.VERCEL) {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    await rateLimit(`campaign-public:${ip}`, 40, 60);
  }

  const failed = "Google Sheet chưa xác nhận đã lưu. Dữ liệu vẫn còn trên biểu mẫu, hãy thử gửi lại.";
  const saved = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(20000),
  }).then(async (response) =>
    response.ok ? result.safeParse(await response.json()) : null,
  ).catch(() => null);

  if (!saved?.success || !saved.data.ok || saved.data.id !== input.requestId)
    throw new ApiError(503, failed);
  return NextResponse.json({ id: input.requestId, received: totalReceived(input.points) });
});
