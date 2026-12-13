import { describe, expect, it } from "vitest";
import { decideAccess, ipAllowed, readAccessConfig } from "../src/lib/access";

const b64 = (s: string) => Buffer.from(s).toString("base64");

describe("access control", () => {
  it("is off when nothing is configured", () => {
    expect(decideAccess(readAccessConfig({}), "1.2.3.4", null)).toBe("allow");
  });
  it("matches exact IPs and IPv4 CIDR ranges", () => {
    const list = ["203.0.113.10", "198.51.100.0/24", "2001:db8::1"];
    expect(ipAllowed("203.0.113.10", list)).toBe(true);
    expect(ipAllowed("::ffff:203.0.113.10", list)).toBe(true);
    expect(ipAllowed("198.51.100.77", list)).toBe(true);
    expect(ipAllowed("198.51.101.1", list)).toBe(false);
    expect(ipAllowed("2001:DB8::1", list)).toBe(true);
    expect(ipAllowed("", list)).toBe(false);
  });
  it("denies IPs outside the list when no shared password is set", () => {
    const c = readAccessConfig({ ACCESS_ALLOWED_IPS: "10.0.0.0/8" });
    expect(decideAccess(c, "10.1.2.3", null)).toBe("allow");
    expect(decideAccess(c, "8.8.8.8", null)).toBe("deny");
  });
  it("asks for the shared password and accepts only the right one", () => {
    const c = readAccessConfig({
      ACCESS_ALLOWED_IPS: "10.0.0.0/8",
      ACCESS_BASIC_USER: "noibo",
      ACCESS_BASIC_PASSWORD: "mat-khau:dai",
    });
    expect(decideAccess(c, "8.8.8.8", null)).toBe("challenge");
    expect(decideAccess(c, "8.8.8.8", `Basic ${b64("noibo:sai")}`)).toBe("challenge");
    expect(decideAccess(c, "8.8.8.8", `Basic ${b64("noibo:mat-khau:dai")}`)).toBe("allow");
    expect(decideAccess(c, "8.8.8.8", "Basic !!!")).toBe("challenge");
  });
});
