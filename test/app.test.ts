import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";

// Do not inherit ACCESS_JWT_OPTIONAL from a local .dev.vars: these tests are about the real checks.
const base: Env = { ...(env as unknown as Env), ACCESS_JWT_OPTIONAL: "" };
const dev: Env = { ...base, ACCESS_JWT_OPTIONAL: "1" };

describe("access", () => {
  it("fails closed when Access is not configured", async () => {
    const res = await app.request("/", {}, { ...base, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" });
    expect(res.status).toBe(503);
  });

  it("rejects a request with no JWT when configured", async () => {
    const res = await app.request(
      "/",
      {},
      { ...base, ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com", ACCESS_AUD: "aud" },
    );
    expect(res.status).toBe(401);
  });

  it("rejects a garbage JWT without fetching keys successfully", async () => {
    const res = await app.request(
      "/",
      { headers: { "Cf-Access-Jwt-Assertion": "not.a.jwt" } },
      { ...base, ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com", ACCESS_AUD: "aud" },
    );
    expect(res.status).toBe(401);
  });

  it("allows the dev bypass", async () => {
    const res = await app.request("/", {}, dev);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("First floor");
  });
});

describe("health", () => {
  it("reports the seeded rooms", async () => {
    const res = await app.request("/healthz", {}, dev);
    expect(await res.json()).toEqual({ ok: true, rooms: 24 });
  });
});
