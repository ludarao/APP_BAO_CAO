import Link from "next/link";
import { BarChart3, ClipboardList } from "lucide-react";

export default function CampaignNavigation({ active }: { active: "report" | "dashboard" }) {
  return (
    <header className="campaign-nav">
      <div className="campaign-nav-inner">
        <span className="campaign-brand">Chiến dịch 15 ngày đêm</span>
        <nav aria-label="Chiến dịch 15 ngày đêm">
          <Link href="/" aria-current={active === "report" ? "page" : undefined}>
            <ClipboardList aria-hidden size={17} /> Gửi báo cáo
          </Link>
          <Link href="/chien-dich/tong-hop" aria-current={active === "dashboard" ? "page" : undefined}>
            <BarChart3 aria-hidden size={17} /> Dashboard tổng hợp
          </Link>
        </nav>
      </div>
    </header>
  );
}
