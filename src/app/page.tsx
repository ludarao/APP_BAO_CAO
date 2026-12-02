import Campaign from "@/components/campaign";
import CampaignNavigation from "@/components/campaign-navigation";

export default function Page() {
  return (
    <>
      <CampaignNavigation active="report" />
      <Campaign />
    </>
  );
}
