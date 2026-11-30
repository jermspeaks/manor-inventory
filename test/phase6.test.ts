import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";
import { searchTerms } from "../src/repo/items";

const testEnv: Env = { ...(env as unknown as Env), ACCESS_JWT_OPTIONAL: "1" };
const get = (path: string, e: Env = testEnv) => app.request(path, {}, e);
const post = (path: string, fields: Record<string, string>) =>
  app.request(path, { method: "POST", body: new URLSearchParams(fields), headers: { Origin: "http://localhost" } }, testEnv);

const roomId = async (slug: string) =>
  (await testEnv.DB.prepare("SELECT id FROM rooms WHERE slug = ?").bind(slug).first<{ id: number }>())!.id;

interface NewItem {
  code: string;
  name: string;
  room?: string;
  spot?: string;
  display?: string;
  displaySpot?: string;
  out?: boolean;
  description?: string;
  categories?: number[];
  created?: string;
}
async function addItem(i: NewItem) {
  const res = await testEnv.DB.prepare(
    `INSERT INTO items (code, name, description, storage_room_id, storage_spot, display_room_id, display_spot, is_displayed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
  )
    .bind(i.code, i.name, i.description ?? null, await roomId(i.room ?? "basement"), i.spot ?? null, i.display ? await roomId(i.display) : null, i.displaySpot ?? null, i.out ? 1 : 0, i.created ?? null)
    .run();
  for (const c of i.categories ?? [])
    await testEnv.DB.prepare("INSERT INTO item_categories (item_id, category_id) VALUES (?, ?)").bind(res.meta.last_row_id, c).run();
}
async function addCategory(name: string, kind = "general") {
  await post("/categories", { name, kind });
  return (await testEnv.DB.prepare("SELECT id FROM categories WHERE name = ?").bind(name).first<{ id: number }>())!.id;
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM item_categories"),
    testEnv.DB.prepare("DELETE FROM items"),
    testEnv.DB.prepare("DELETE FROM categories"),
  ]);
});

describe("search", () => {
  const names = async (qs: string, all = ["Garland", "Stockings", "Drill", "Sign"]) => {
    const html = await (await get(`/items${qs}`)).text();
    return all.filter((n) => html.includes(`<strong>${n}</strong>`)).sort();
  };

  beforeEach(async () => {
    const xmas = await addCategory("Christmas", "holiday");
    await addItem({ code: "2222222aaa", name: "Garland", spot: "blue bin", categories: [xmas], description: "pine and ribbon" });
    await addItem({ code: "3333333bbb", name: "Stockings", room: "second-main-closet", display: "first-living-room", displaySpot: "mantel", categories: [xmas] });
    await addItem({ code: "4444444ccc", name: "Drill", spot: "toolbox" });
    await addItem({ code: "5555555ddd", name: "Sign", room: "first-garage", categories: [] });
  });

  it("matches notes, spots, room names and category names", async () => {
    expect(await names("?q=ribbon")).toEqual(["Garland"]); // notes
    expect(await names("?q=toolbox")).toEqual(["Drill"]); // storage spot
    expect(await names("?q=mantel")).toEqual(["Stockings"]); // display spot
    expect(await names("?q=closet")).toEqual(["Stockings"]); // storage room name
    expect(await names("?q=living")).toEqual(["Stockings"]); // display room name
    expect(await names("?q=christmas")).toEqual(["Garland", "Stockings"]); // category name
    expect(await names("?q=garage")).toEqual(["Sign"]);
  });

  it("makes every word narrow the results", async () => {
    expect(await names("?q=christmas+bin")).toEqual(["Garland"]);
    expect(await names("?q=christmas+toolbox")).toEqual([]);
    expect(await names("?q=%20%20christmas%20%20")).toEqual(["Garland", "Stockings"]); // stray spaces
  });

  it("treats % and _ literally and survives odd input", async () => {
    expect(await names("?q=%25")).toEqual([]);
    expect(await names("?q=_")).toEqual([]);
    expect((await get("/items?q=%27%3B+DROP+TABLE+items%3B--")).status).toBe(200);
  });

  it("limits the number of search words and category filters so queries stay valid", async () => {
    expect(searchTerms("a b c d e f g")).toEqual(["a", "b", "c", "d"]);
    const manyCats = Array.from({ length: 60 }, (_, i) => `category=${i + 1}`).join("&");
    expect((await get(`/items?q=a+b+c+d+e+f&${manyCats}&room=basement&at=now&state=out`)).status).toBe(200);
    expect((await get(`/labels?q=a+b+c+d+e+f&${manyCats}`)).status).toBe(200);
  });

  it("sorts by recently added", async () => {
    await testEnv.DB.prepare("UPDATE items SET created_at = '2020-01-01 00:00:00' WHERE code = '4444444ccc'").run();
    await testEnv.DB.prepare("UPDATE items SET created_at = '2024-06-01 00:00:00' WHERE code = '2222222aaa'").run();
    await testEnv.DB.prepare("UPDATE items SET created_at = '2023-01-01 00:00:00' WHERE code = '3333333bbb'").run();
    await testEnv.DB.prepare("UPDATE items SET created_at = '2021-01-01 00:00:00' WHERE code = '5555555ddd'").run();
    const html = await (await get("/items?sort=created")).text();
    const order = ["Garland", "Stockings", "Sign", "Drill"].map((n) => html.indexOf(`<strong>${n}</strong>`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(html).toContain('<option value="created" selected');
  });

  it("applies the same search to the label sheet", async () => {
    const html = await (await get("/labels?q=christmas")).text();
    expect(html).toContain("<strong>Garland</strong>");
    expect(html).not.toContain("<strong>Drill</strong>");
  });
});

describe("holidays page", () => {
  it("explains how to add a holiday when there are none", async () => {
    await addCategory("Camping"); // general, not a holiday
    const html = await (await get("/holidays")).text();
    expect(html).toContain("No holiday categories yet");
    expect(html).not.toContain("Camping");
  });

  it("summarises each holiday: counts, where it is out, where it is stored, and the bulk actions", async () => {
    const xmas = await addCategory("Christmas", "holiday");
    const hall = await addCategory("Halloween", "holiday");
    await addItem({ code: "2222222aaa", name: "Wreath", room: "basement", display: "first-foyer", out: true, categories: [xmas] });
    await addItem({ code: "3333333bbb", name: "Tree", room: "basement", display: "first-living-room", out: true, categories: [xmas] });
    await addItem({ code: "4444444ccc", name: "Lights", room: "second-main-closet", display: "first-front-yard", categories: [xmas] });
    await addItem({ code: "5555555ddd", name: "Box", room: "basement", categories: [xmas] }); // no display place
    await addItem({ code: "6666666eee", name: "Pumpkin", room: "basement", categories: [hall] });

    const html = await (await get("/holidays")).text();
    expect(html).toContain("<h2");
    expect(html).toContain("4 items · 2 out · 2 put away · 1 with no display place");
    expect(html).toContain("1 item · 0 out · 1 put away");
    // where it is out now, and where it is stored (links into the list with the right filters)
    expect(html).toContain(`href="/items?category=${xmas}&amp;room=first-foyer&amp;at=display&amp;state=out"`);
    expect(html).toContain("Foyer (1st floor) · 1");
    expect(html).toContain(`href="/items?category=${xmas}&amp;room=basement&amp;at=storage&amp;state=stored"`);
    expect(html).toContain("Basement (basement) · 1");
    expect(html).toContain("Main Bedroom Closet (2nd floor) · 1");
    // bulk actions: put out only counts what can go out (just Lights); put away counts what is out
    expect(html).toContain(`href="/categories/${xmas}/state?to=out">Put out (1)`);
    expect(html).toContain(`href="/categories/${xmas}/state?to=away">Put away (2)`);
    // Halloween has nothing out, so no put-away button for it
    expect(html).not.toContain(`/categories/${hall}/state?to=away`);
  });

  it("the links it offers return exactly those items", async () => {
    const xmas = await addCategory("Christmas", "holiday");
    await addItem({ code: "2222222aaa", name: "Wreath", room: "basement", display: "first-foyer", out: true, categories: [xmas] });
    await addItem({ code: "4444444ccc", name: "Lights", room: "basement", display: "first-foyer", categories: [xmas] });
    const out = await (await get(`/items?category=${xmas}&room=first-foyer&at=display&state=out`)).text();
    expect(out).toContain("<strong>Wreath</strong>");
    expect(out).not.toContain("<strong>Lights</strong>");
    const stored = await (await get(`/items?category=${xmas}&room=basement&at=storage&state=stored`)).text();
    expect(stored).toContain("<strong>Lights</strong>");
    expect(stored).not.toContain("<strong>Wreath</strong>");
  });

  it("is in the navigation", async () => {
    expect(await (await get("/")).text()).toContain('href="/holidays"');
  });
});

describe("export", () => {
  it("downloads a complete, valid JSON backup", async () => {
    const xmas = await addCategory("Christmas", "holiday");
    const decor = await addCategory("Décor, \"quoted\"");
    await addItem({
      code: "2222222aaa", name: 'Wreath "big"', description: "line1\nline2 <b>", spot: "blue bin", room: "basement",
      display: "first-foyer", displaySpot: "front door", out: true, categories: [decor, xmas],
    });
    await testEnv.DB.prepare("UPDATE items SET photo_key = '2222222aaa-abcdefgh.webp', updated_by = 'me@example.com' WHERE code = '2222222aaa'").run();
    await addItem({ code: "3333333bbb", name: "Plain" });

    const res = await get("/export.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="manor-inventory-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const data = JSON.parse(await res.text());
    expect(data.version).toBe(1);
    expect(new Date(data.exportedAt).getTime()).toBeGreaterThan(0);
    expect(data.rooms).toHaveLength(24);
    expect(data.rooms[0]).toEqual({ slug: expect.any(String), name: expect.any(String), floor: expect.any(String) });
    expect(data.categories).toEqual([{ name: "Christmas", kind: "holiday" }, { name: 'Décor, "quoted"', kind: "general" }]);
    expect(data.items).toHaveLength(2);

    const wreath = data.items.find((i: { code: string }) => i.code === "2222222aaa");
    expect(wreath).toMatchObject({
      name: 'Wreath "big"',
      description: "line1\nline2 <b>",
      storage: { room: "basement", roomName: "Basement", floor: "basement", spot: "blue bin" },
      display: { room: "first-foyer", roomName: "Foyer", floor: "first", spot: "front door" },
      isDisplayed: true,
      categories: ['Christmas', 'Décor, "quoted"'],
      photo: "2222222aaa-abcdefgh.webp",
      updatedBy: "me@example.com",
    });
    const plain = data.items.find((i: { code: string }) => i.code === "3333333bbb");
    expect(plain).toMatchObject({ display: null, isDisplayed: false, categories: [], photo: null });
  });

  it("exports an empty inventory as valid JSON", async () => {
    const data = JSON.parse(await (await get("/export.json")).text());
    expect(data.items).toEqual([]);
    expect(data.categories).toEqual([]);
  });

  it("includes every item across chunk boundaries, once, in order", async () => {
    // 1000 rows span three chunks of 400
    await testEnv.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
       INSERT INTO items (code, name, storage_room_id) SELECT printf('bulk%06d', i), printf('Bulk %04d', i), 1 FROM n`,
    ).run();
    const data = JSON.parse(await (await get("/export.json")).text());
    expect(data.items).toHaveLength(1000);
    const codes: string[] = data.items.map((i: { code: string }) => i.code);
    expect(new Set(codes).size).toBe(1000);
    expect(codes[0]).toBe("bulk000001");
    expect(codes[999]).toBe("bulk001000");
  });

  it("requires Access", async () => {
    const res = await get("/export.json", { ...testEnv, ACCESS_JWT_OPTIONAL: "", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" });
    expect(res.status).toBe(503);
  });

  it("is linked from every page", async () => {
    expect(await (await get("/")).text()).toContain('href="/export.json"');
  });
});
