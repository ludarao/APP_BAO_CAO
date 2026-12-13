// Giới hạn truy cập toàn site, chạy trong src/proxy.ts trước mọi trang và API.
// Bật bằng biến môi trường (để trống thì tắt):
//   ACCESS_ALLOWED_IPS  danh sách IP hoặc dải IPv4 dạng CIDR, cách nhau bằng dấu phẩy,
//                       ví dụ "203.0.113.10, 198.51.100.0/24"
//   ACCESS_BASIC_USER / ACCESS_BASIC_PASSWORD  lớp mật khẩu chung (Basic Auth) cho
//                       người truy cập từ ngoài danh sách IP, ví dụ qua 4G.
// Khi bật một trong hai: chỉ cho qua nếu IP nằm trong danh sách HOẶC nhập đúng mật khẩu chung.

export type AccessConfig = {
  allowed: string[];
  basicUser: string;
  basicPassword: string;
};

export function readAccessConfig(env: Record<string, string | undefined>): AccessConfig {
  return {
    allowed: (env.ACCESS_ALLOWED_IPS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    basicUser: env.ACCESS_BASIC_USER || "",
    basicPassword: env.ACCESS_BASIC_PASSWORD || "",
  };
}

export function accessEnabled(c: AccessConfig) {
  return c.allowed.length > 0 || Boolean(c.basicUser && c.basicPassword);
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

function normalizeIp(ip: string) {
  const s = ip.trim().toLowerCase();
  // IPv4 viết dạng IPv6 (::ffff:1.2.3.4)
  return s.startsWith("::ffff:") && s.includes(".") ? s.slice(7) : s;
}

export function ipAllowed(ip: string, allowed: string[]) {
  const addr = normalizeIp(ip);
  if (!addr) return false;
  const a4 = ipv4ToInt(addr);
  for (const rule of allowed) {
    const r = rule.trim().toLowerCase();
    if (!r) continue;
    if (r.includes("/")) {
      const [base, bitsText] = r.split("/");
      const b4 = ipv4ToInt(base);
      const bits = Number(bitsText);
      if (a4 === null || b4 === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      if (((a4 & mask) >>> 0) === ((b4 & mask) >>> 0)) return true;
    } else if (normalizeIp(r) === addr) {
      return true;
    }
  }
  return false;
}

function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function basicAuthOk(header: string | null, c: AccessConfig) {
  if (!c.basicUser || !c.basicPassword || !header?.startsWith("Basic ")) return false;
  let decoded = "";
  try {
    decoded = atob(header.slice(6).trim());
  } catch {
    return false;
  }
  const i = decoded.indexOf(":");
  if (i < 0) return false;
  const user = decoded.slice(0, i);
  const pass = decoded.slice(i + 1);
  return safeEqual(user, c.basicUser) && safeEqual(pass, c.basicPassword);
}

// IP người dùng: trên Vercel, x-real-ip / x-forwarded-for do Vercel ghi đè nên tin được.
export function clientIp(headers: Headers) {
  return (
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    ""
  );
}

export type AccessDecision = "allow" | "challenge" | "deny";

export function decideAccess(
  c: AccessConfig,
  ip: string,
  authorization: string | null,
): AccessDecision {
  if (!accessEnabled(c)) return "allow";
  if (c.allowed.length && ipAllowed(ip, c.allowed)) return "allow";
  if (basicAuthOk(authorization, c)) return "allow";
  return c.basicUser && c.basicPassword ? "challenge" : "deny";
}
