import type { Metadata, Viewport } from "next";
import { APP_NAME } from "@/lib/branding";
import "./globals.css";
export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_NAME,
  robots: { index: false, follow: false, nocache: true },
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
