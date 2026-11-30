import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";

const testEnv: Env = { ...(env as unknown as Env), ACCESS_JWT_OPTIONAL: "1" };
const closed: Env = { ...testEnv, ACCESS_JWT_OPTIONAL: "", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" };

describe("security headers", () => {
  const paths = ["/", "/items", "/healthz", "/i/2345678abc/qr.svg", "/export.json", "/holidays", "/does-not-exist"];

  for (const path of paths) {
    it(`are set on ${path}`, async () => {
      const res = await app.request(path, {}, testEnv);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("x-frame-options")).toBe("DENY");
      expect(res.headers.get("referrer-policy")).toBe("same-origin");
      const csp = res.headers.get("content-security-policy")!;
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
    });
  }

  it("are set even when Access refuses the request", async () => {
    const res = await app.request("/", {}, closed);
    expect(res.status).toBe(503);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("do not allow loading anything from another origin", async () => {
    const csp = (await app.request("/", {}, testEnv)).headers.get("content-security-policy")!;
    expect(csp).not.toMatch(/https?:\/\//);
    expect(csp).not.toContain("*");
  });

  it("keep pages out of shared caches but let photos and QR images cache for a year", async () => {
    expect((await app.request("/items", {}, testEnv)).headers.get("cache-control")).toBe("private, no-cache");
    expect((await app.request("/i/2345678abc/qr.svg", {}, testEnv)).headers.get("cache-control")).toContain("immutable");
    expect((await app.request("/export.json", {}, testEnv)).headers.get("cache-control")).toBe("no-store");
  });
});

describe("error pages", () => {
  it("shows a friendly 404 inside the app layout", async () => {
    const res = await app.request("/nope/nothing", {}, testEnv);
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain("Not found");
    expect(html).toContain('href="/items"'); // normal navigation is there
  });

  it("hides internal details on a server error and logs them instead", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { ...testEnv, DB: { prepare: () => { throw new Error("secret database detail D1_ERROR"); } } } as unknown as Env;
    const res = await app.request("/items", {}, broken);
    expect(res.status).toBe(500);
    const html = await res.text();
    expect(html).toContain("Something went wrong");
    expect(html).not.toContain("secret database detail");
    expect(html).not.toContain("D1_ERROR");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
