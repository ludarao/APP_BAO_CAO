import type { Metadata } from "next";
import Portal from "@/components/portal";

export const metadata: Metadata = { title: "Tổng hợp chiến dịch 15 ngày đêm · PX03" };

export default function CampaignDashboardPage() {
  return <Portal initialTab="campaign-dashboard" />;
}
