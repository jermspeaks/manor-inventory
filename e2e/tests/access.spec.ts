import { expect, test } from "@playwright/test";
import { CLOSED } from "../playwright.config";

// The Worker is running with the Access check on and no Cloudflare Access token, like a request that
// skipped Access. Everything must be refused, and nothing may leak.
test.describe("fails closed without a Cloudflare Access token", () => {
  for (const path of ["/", "/items", "/new", "/categories", "/holidays", "/healthz", "/export.json", "/labels", "/i/2345678abc", "/i/2345678abc/qr.svg", "/photos/2345678abc-abcdefgh.webp"]) {
    test(`GET ${path} is 401`, async ({ request }) => {
      const res = await request.get(CLOSED + path, { maxRedirects: 0 });
      expect(res.status()).toBe(401);
      const body = await res.text();
      expect(body).not.toContain("<html");
      expect(body).not.toContain("Manor");
    });
  }

  test("a forged token is refused", async ({ request }) => {
    const res = await request.get(CLOSED + "/items", { headers: { "Cf-Access-Jwt-Assertion": "aaa.bbb.ccc" } });
    expect(res.status()).toBe(401);
  });

  test("a POST is refused too, so nothing can be written", async ({ request }) => {
    const res = await request.post(CLOSED + "/items", { form: { name: "x", storage_room_id: "1" }, headers: { Origin: CLOSED } });
    expect(res.status()).toBe(401);
  });

  test("security headers are present even on a refusal", async ({ request }) => {
    const res = await request.get(CLOSED + "/");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  });
});
