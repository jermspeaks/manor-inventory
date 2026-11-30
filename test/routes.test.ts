import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";

const testEnv: Env = { ...(env as unknown as Env), ACCESS_JWT_OPTIONAL: "1" };

const get = (path: string) => app.request(path, {}, testEnv);
const post = (path: string, fields: Record<string, string | string[]>) => {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) body.append(k, x);
  return app.request(path, { method: "POST", body, headers: { Origin: "http://localhost" } }, testEnv);
};

const roomId = async (slug: string) =>
  (await testEnv.DB.prepare("SELECT id FROM rooms WHERE slug = ?").bind(slug).first<{ id: number }>())!.id;

async function makeCategory(name: string, kind = "general") {
  await post("/categories", { name, kind });
  return (await testEnv.DB.prepare("SELECT id FROM categories WHERE name = ?").bind(name).first<{ id: number }>())!.id;
}

async function makeItem(fields: Record<string, string | string[]>) {
  const res = await post("/items", fields);
  expect(res.status).toBe(303);
  return res.headers.get("location")!.replace("/i/", "");
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM item_categories"),
    testEnv.DB.prepare("DELETE FROM items"),
    testEnv.DB.prepare("DELETE FROM categories"),
  ]);
});

describe("items", () => {
  it("creates an item and shows it", async () => {
    const xmas = await makeCategory("Christmas", "holiday");
    const code = await makeItem({
      name: "Tree stand",
      storage_room_id: String(await roomId("basement")),
      storage_spot: "shelf 2",
      description: "Fits trees up to 9ft",
      category_id: String(xmas),
    });
    expect(code).toMatch(/^[2-9a-hj-km-np-z]{10}$/);

    const html = await (await get(`/i/${code}`)).text();
    expect(html).toContain("Tree stand");
    expect(html).toContain("shelf 2");
    expect(html).toContain("Fits trees up to 9ft");
    expect(html).toContain("Christmas");
    expect(html).toContain("Basement");
  });

  it("escapes user text", async () => {
    const code = await makeItem({ name: "<script>alert(1)</script>", storage_room_id: String(await roomId("basement")) });
    const html = await (await get(`/i/${code}`)).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("re-renders the form with errors and keeps input", async () => {
    const res = await post("/items", { name: "", storage_room_id: "", description: "keep me" });
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain("Name is required");
    expect(html).toContain("keep me");
  });

  it("rejects an unknown room instead of failing with a 500", async () => {
    const res = await post("/items", { name: "Ghost", storage_room_id: "99999" });
    expect(res.status).toBe(422);
  });

  it("edits an item, changing room and categories but not its code", async () => {
    const a = await makeCategory("Decor");
    const b = await makeCategory("Halloween", "holiday");
    const code = await makeItem({ name: "Pumpkin", storage_room_id: String(await roomId("basement")), category_id: String(a) });

    const res = await post(`/i/${code}`, { name: "Big pumpkin", storage_room_id: String(await roomId("second-main-closet")), category_id: String(b) });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/i/${code}`);

    const html = await (await get(`/i/${code}`)).text();
    expect(html).toContain("Big pumpkin");
    expect(html).toContain("Closet");
    expect(html).toContain("Halloween");
    expect(html).not.toContain("Decor");
  });

  it("deletes an item after the confirm page", async () => {
    const code = await makeItem({ name: "Old lamp", storage_room_id: String(await roomId("basement")) });
    expect(await (await get(`/i/${code}/delete`)).text()).toContain("Old lamp");
    expect((await post(`/i/${code}/delete`, {})).status).toBe(303);
    expect((await get(`/i/${code}`)).status).toBe(404);
  });

  it("returns 404 for malformed or unknown codes", async () => {
    expect((await get("/i/nope")).status).toBe(404);
    expect((await get("/i/2222222222")).status).toBe(404);
  });

  it("refuses cross-origin form posts", async () => {
    const res = await app.request(
      "/items",
      { method: "POST", body: new URLSearchParams({ name: "x", storage_room_id: "1" }), headers: { Origin: "https://evil.example" } },
      testEnv,
    );
    expect(res.status).toBe(403);
  });
});

describe("item list", () => {
  it("filters by room, category (all selected) and search text", async () => {
    const xmas = await makeCategory("Christmas", "holiday");
    const decor = await makeCategory("Decor");
    const base = await roomId("basement");
    const closet = await roomId("second-main-closet");
    await makeItem({ name: "Garland", storage_room_id: String(base), category_id: [String(xmas), String(decor)] });
    await makeItem({ name: "Stockings", storage_room_id: String(closet), category_id: String(xmas), description: "red felt" });
    await makeItem({ name: "Drill", storage_room_id: String(base) });

    const names = async (qs: string) => {
      const html = await (await get(`/items${qs}`)).text();
      return ["Garland", "Stockings", "Drill"].filter((n) => html.includes(`<strong>${n}</strong>`));
    };

    expect((await names("")).sort()).toEqual(["Drill", "Garland", "Stockings"]);
    expect(await names("?room=basement")).toEqual(["Garland", "Drill"]);
    expect(await names(`?category=${xmas}`)).toEqual(["Garland", "Stockings"]);
    expect(await names(`?category=${xmas}&category=${decor}`)).toEqual(["Garland"]);
    expect(await names("?q=felt")).toEqual(["Stockings"]);
    expect(await names("?q=%25")).toEqual([]); // a literal %, not a wildcard
  });

  it("paginates", async () => {
    const room = String(await roomId("basement"));
    await testEnv.DB.batch(
      Array.from({ length: 45 }, (_, i) =>
        testEnv.DB.prepare("INSERT INTO items (code, name, storage_room_id) VALUES (?, ?, ?)").bind(`pagetest${String(i).padStart(2, "0")}`, `Item ${String(i).padStart(2, "0")}`, Number(room)),
      ),
    );
    const p1 = await (await get("/items?sort=name")).text();
    expect(p1).toContain("Item 00");
    expect(p1).not.toContain("Item 44");
    expect(p1).toContain("Next");
    const p2 = await (await get("/items?sort=name&page=2")).text();
    expect(p2).toContain("Item 44");
    expect(p2).not.toContain("Item 00");
  });
});

describe("categories", () => {
  it("creates, renames and rejects duplicates case-insensitively", async () => {
    await makeCategory("Camping");
    const dup = await post("/categories", { name: "camping", kind: "general" });
    expect(dup.status).toBe(409);
    expect(await dup.text()).toContain("already exists");

    const id = await testEnv.DB.prepare("SELECT id FROM categories WHERE name = 'Camping'").first<{ id: number }>();
    expect((await post(`/categories/${id!.id}`, { name: "Camping gear", kind: "general" })).status).toBe(303);
    expect(await (await get("/categories")).text()).toContain("Camping gear");
  });

  it("deleting a category keeps its items and shows how many are affected", async () => {
    const cat = await makeCategory("Seasonal");
    const code = await makeItem({ name: "Fan", storage_room_id: String(await roomId("basement")), category_id: String(cat) });

    expect(await (await get(`/categories/${cat}/delete`)).text()).toContain("1 item is in this category");
    expect((await post(`/categories/${cat}/delete`, {})).status).toBe(303);

    const html = await (await get(`/i/${code}`)).text();
    expect(html).toContain("Fan");
    expect(html).not.toContain("Seasonal");
  });
});

describe("storage and display", () => {
  const put = async (extra: Record<string, string | string[]> = {}) =>
    makeItem({
      name: "Wreath",
      storage_room_id: String(await roomId("basement")),
      storage_spot: "blue bin",
      display_room_id: String(await roomId("first-foyer")),
      display_spot: "front door",
      ...extra,
    });

  it("stores and shows both places", async () => {
    const code = await put();
    const html = await (await get(`/i/${code}`)).text();
    expect(html).toContain("blue bin");
    expect(html).toContain("front door");
    expect(html).toContain("Foyer");
    expect(html).toContain("Put away"); // not out yet
    expect(html).toContain("Put out");
  });

  it("puts an item out and away", async () => {
    const code = await put();
    expect((await post(`/i/${code}/state`, { action: "out" })).status).toBe(303);
    let html = await (await get(`/i/${code}`)).text();
    expect(html).toContain("Out on display");
    expect(html).toContain('value="away"');

    await post(`/i/${code}/state`, { action: "away" });
    html = await (await get(`/i/${code}`)).text();
    expect(html).not.toContain("Out on display");
  });

  it("refuses to put out an item with no display place", async () => {
    const code = await makeItem({ name: "Drill", storage_room_id: String(await roomId("basement")) });
    expect((await post(`/i/${code}/state`, { action: "out" })).status).toBe(409);
  });

  it("filters by state and by which place", async () => {
    const out = await put({ name: "Out wreath", is_displayed: "1" });
    await put({ name: "Stored wreath" });
    const names = async (qs: string) => {
      const html = await (await get(`/items${qs}`)).text();
      return ["Out wreath", "Stored wreath"].filter((n) => html.includes(`<strong>${n}</strong>`));
    };
    expect(await names("?state=out")).toEqual(["Out wreath"]);
    expect(await names("?state=stored")).toEqual(["Stored wreath"]);
    // "now": the out wreath is in the foyer, the stored one is in the basement
    expect(await names("?room=first-foyer&at=now")).toEqual(["Out wreath"]);
    expect(await names("?room=basement&at=now")).toEqual(["Stored wreath"]);
    expect((await names("?room=basement&at=storage")).sort()).toEqual(["Out wreath", "Stored wreath"]);
    expect((await names("?room=first-foyer&at=display")).sort()).toEqual(["Out wreath", "Stored wreath"]);
    expect((await names("?room=first-foyer")).sort()).toEqual(["Out wreath", "Stored wreath"]); // any place
    expect(out).toBeTruthy();
  });

  it("bulk puts selected items away, skipping puts-out with no display place", async () => {
    const a = await put({ name: "A", is_displayed: "1" });
    const b = await put({ name: "B", is_displayed: "1" });
    const plain = await makeItem({ name: "Plain", storage_room_id: String(await roomId("basement")) });

    let res = await post("/items/bulk", { action: "away", code: [a, b], back: "/items?state=out" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/items?state=out&notice=away%3A2%3A0");
    expect(await (await get(`/i/${a}`)).text()).not.toContain("Out on display");

    res = await post("/items/bulk", { action: "out", code: [a, plain], back: "/items" });
    expect(res.headers.get("location")).toContain("notice=out%3A1%3A1");
    expect(await (await get("/items?notice=out:1:1")).text()).toContain("Put out 1 item. 1 skipped");
  });

  it("cannot be used as an open redirect", async () => {
    for (const back of [
      "/items/..//evil.example",
      "/items/../../evil.example",
      "//evil.example/items",
      "https://evil.example/items",
      "/items@evil.example",
      "/itemsevil",
      "\\\\evil.example",
      "/items/../categories",
      "javascript:alert(1)",
    ]) {
      const res = await post("/items/bulk", { action: "away", back });
      const location = res.headers.get("location")!;
      expect(location, `back=${back}`).toMatch(/^\/items\?notice=away%3A0%3A0$/);
    }
  });

  it("keeps the list's filters when going back", async () => {
    const res = await post("/items/bulk", { action: "away", back: "/items?room=basement&state=out&page=2" });
    expect(res.headers.get("location")).toBe("/items?room=basement&state=out&page=2&notice=away%3A0%3A0");
  });

  it("only redirects bulk actions back into the item list", async () => {
    const res = await post("/items/bulk", { action: "away", back: "https://evil.example/" });
    expect(res.headers.get("location")).toMatch(/^\/items\?/);
    const res2 = await post("/items/bulk", { action: "away", back: "//evil.example" });
    expect(res2.headers.get("location")).toMatch(/^\/items\?/);
  });

  it("puts a whole category away in one go", async () => {
    const xmas = await makeCategory("Christmas", "holiday");
    const out = await put({ name: "Wreath", category_id: String(xmas), is_displayed: "1" });
    await put({ name: "Lights", category_id: String(xmas), is_displayed: "1" });
    await put({ name: "Unrelated", is_displayed: "1" });

    expect(await (await get(`/categories/${xmas}/state?to=away`)).text()).toContain("2 of 2 items are out");
    const res = await post(`/categories/${xmas}/state`, { to: "away" });
    expect(res.headers.get("location")).toBe(`/items?category=${xmas}&notice=away:2:0`);

    expect(await (await get(`/i/${out}`)).text()).not.toContain("Out on display");
    expect(await (await get("/items?state=out")).text()).toContain("<strong>Unrelated</strong>");
  });

  it("puts a whole category out, reporting items with no display place", async () => {
    const xmas = await makeCategory("Xmas", "holiday");
    await put({ name: "Wreath", category_id: String(xmas) });
    await makeItem({ name: "Box", storage_room_id: String(await roomId("basement")), category_id: String(xmas) });
    const html = await (await get(`/categories/${xmas}/state?to=out`)).text();
    expect(html).toContain("1 item will be marked as out");
    expect(html).toContain("1 will be skipped");
    const res = await post(`/categories/${xmas}/state`, { to: "out" });
    expect(res.headers.get("location")).toBe(`/items?category=${xmas}&notice=out:1:1`);
  });

  it("counts rooms by where things are right now vs where they are stored", async () => {
    await put({ name: "Out", is_displayed: "1" });
    await put({ name: "In" });
    const count = async (view: string, slug: string) => {
      const html = await (await get(`/?${view}floor=${slug.startsWith("basement") ? "basement" : "first"}`)).text();
      return html;
    };
    const nowFirst = await count("", "first");
    expect(nowFirst).toContain('aria-label="Foyer, 1 item"');
    const storedBasement = await (await get("/?floor=basement&view=storage")).text();
    expect(storedBasement).toContain('aria-label="Basement, 2 items"');
    const nowBasement = await (await get("/?floor=basement")).text();
    expect(nowBasement).toContain('aria-label="Basement, 1 item"');
  });
});
