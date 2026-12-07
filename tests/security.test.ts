import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { proxy } from "@/proxy";
import { blockedReason } from "@/lib/security";

const req = (method: string, host: string | null, origin?: string) => ({ method, host, origin: origin ?? null });

describe("blockedReason", () => {
  it("allows the app's own local addresses on any port", () => {
    for (const host of ["127.0.0.1:3000", "localhost:3000", "[::1]:3000", "localhost:3001", "127.0.0.1"]) {
      expect(blockedReason(req("GET", host))).toBeNull();
    }
  });

  it("blocks other host names, which is how DNS rebinding reaches a local app", () => {
    expect(blockedReason(req("GET", "evil.example:3000"))).toMatch(/host/i);
    expect(blockedReason(req("GET", "127.0.0.1.evil.example"))).toMatch(/host/i);
    expect(blockedReason(req("GET", null))).toMatch(/host/i);
  });

  it("allows changes from the app's own pages and from local tools that send no Origin", () => {
    expect(blockedReason(req("POST", "127.0.0.1:3000", "http://127.0.0.1:3000"))).toBeNull();
    expect(blockedReason(req("PATCH", "LOCALHOST:3000", "http://localhost:3000"))).toBeNull();
    expect(blockedReason(req("PUT", "127.0.0.1:3000"))).toBeNull(); // curl
  });

  it("blocks changes sent from another website", () => {
    expect(blockedReason(req("POST", "127.0.0.1:3000", "https://evil.example"))).toMatch(/origin/i);
    expect(blockedReason(req("DELETE", "127.0.0.1:3000", "null"))).toMatch(/origin/i); // sandboxed iframe
  });

  it("blocks changes from another local app, which shares the host name but not the port", () => {
    expect(blockedReason(req("PUT", "127.0.0.1:3000", "http://localhost:5173"))).toMatch(/origin/i);
    expect(blockedReason(req("POST", "127.0.0.1:3000", "http://127.0.0.1:5173"))).toMatch(/origin/i);
    expect(blockedReason(req("PATCH", "127.0.0.1:3000", "http://localhost:3000"))).toMatch(/origin/i);
  });

  it("lets cross-site reads through to the host check only (browsers can't read the response anyway)", () => {
    expect(blockedReason(req("GET", "127.0.0.1:3000", "https://evil.example"))).toBeNull();
  });
});

describe("proxy", () => {
  it("answers a forged resume upload with 403", () => {
    const res = proxy(
      new NextRequest("http://127.0.0.1:3000/api/resume", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", origin: "https://evil.example" },
      }),
    );
    expect(res.status).toBe(403);
  });

  it("passes the app's own requests through", () => {
    const res = proxy(
      new NextRequest("http://127.0.0.1:3000/api/profile", { headers: { host: "127.0.0.1:3000" } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("security headers", () => {
  it("forbids framing the app and MIME sniffing on every route", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    const h = Object.fromEntries(all.headers.map((x) => [x.key, x.value]));
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Content-Security-Policy"]).toBe("frame-ancestors 'none'");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
  });
});
