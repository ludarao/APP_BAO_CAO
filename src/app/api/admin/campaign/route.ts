import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { campaignDay } from "@/lib/campaign";
import { campaignComparisonInput, campaignDashboardRows, campaignReferenceReports, campaignSheetData } from "@/lib/campaign-dashboard";
import { callCampaignSheets, campaignSheetsUrl } from "@/lib/campaign-sheets";
import { ApiError, body, endpoint } from "@/lib/http";

async function dashboardRequest(payload: object) {
  const url = campaignSheetsUrl();
  const token = process.env.CAMPAIGN_DASHBOARD_TOKEN;
  if (!url || !token)
    throw new ApiError(503, "Bảng tổng hợp chưa kết nối Google Sheet.");
  return callCampaignSheets(url, { ...payload, token });
}

export const GET = endpoint(async (req) => {
  await requireUser(true);
  const day = campaignDay.parse(new URL(req.url).searchParams.get("day"));
  const result = campaignSheetData.safeParse(await dashboardRequest({ action: "dashboard-read", day }));
  if (!result.success)
    throw new ApiError(503, "Chưa tải được số liệu Google Sheet. Hãy thử làm mới.");
  const reference = campaignReferenceReports.parse(JSON.parse(process.env.CAMPAIGN_REFERENCE_REPORTS || "{}"));
  return NextResponse.json({ day, rows: campaignDashboardRows(result.data, day, reference) });
});

export const PATCH = endpoint(async (req) => {
  await requireUser(true);
  const input = campaignComparisonInput.parse(await body(req, 4096));
  const result = await dashboardRequest({ action: "dashboard-save", ...input });
  if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true)
    throw new ApiError(503, "Google Sheet chưa xác nhận lưu số liệu. Hãy thử lại.");
  return NextResponse.json({ ok: true });
});
