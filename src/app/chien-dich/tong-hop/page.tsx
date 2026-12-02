import type { Metadata } from "next";
import CampaignDashboard from "@/components/campaign-dashboard";
import CampaignAccess from "@/components/campaign-access";
import CampaignNavigation from "@/components/campaign-navigation";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/http";

export const metadata: Metadata = { title: "Tổng hợp chiến dịch 15 ngày đêm · Gia Lai" };

export default async function CampaignDashboardPage() {
  const user = await requireUser(true, true).catch((error: unknown) => {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null;
    throw error;
  });
  const mode = !user ? "login" : user.mustChangePassword ? "password" : "dashboard";
  return (
    <>
      <CampaignNavigation active="dashboard" />
      <main className="dashboard-page">
        <CampaignAccess key={mode} mode={mode} />
        {mode === "dashboard" && <CampaignDashboard />}
      </main>
    </>
  );
}
