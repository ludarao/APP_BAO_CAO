import type { Metadata } from "next";
import Campaign from "@/components/campaign";

export const metadata: Metadata = {
  title: "Báo cáo chiến dịch 15 ngày đêm · PX03",
};

export default function CampaignPage() {
  return <Campaign />;
}
