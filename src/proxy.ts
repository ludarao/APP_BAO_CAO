import { NextResponse, type NextRequest } from "next/server";
import { clientIp, decideAccess, readAccessConfig } from "@/lib/access";

export function proxy(req: NextRequest) {
  const decision = decideAccess(
    readAccessConfig(process.env),
    clientIp(req.headers),
    req.headers.get("authorization"),
  );
  if (decision === "allow") return NextResponse.next();
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Type": "text/plain; charset=utf-8",
  };
  if (decision === "challenge") {
    headers["WWW-Authenticate"] = 'Basic realm="Noi bo", charset="UTF-8"';
    return new NextResponse("Cần đăng nhập để truy cập.", { status: 401, headers });
  }
  return new NextResponse("Không có quyền truy cập.", { status: 403, headers });
}

export const config = {
  // Cron hằng ngày của Vercel gọi từ IP của Vercel; route này tự kiểm tra CRON_SECRET.
  matcher: ["/((?!api/maintenance).*)"],
};
