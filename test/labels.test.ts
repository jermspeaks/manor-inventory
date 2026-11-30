import { env } from "cloudflare:workers";
import jsQR from "jsqr";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";

const testEnv: Env = { ...(env as unknown as Env), ACCESS_JWT_OPTIONAL: "1" };
const get = (path: string) => app.request(path, {}, testEnv);

const roomId = async (slug: string) =>
  (await testEnv.DB.prepare("SELECT id FROM rooms WHERE slug = ?").bind(slug).first<{ id: number }>())!.id;

async function addItem(code: string, name: string, room = "basement", spot: string | null = null) {
  await testEnv.DB.prepare("INSERT INTO items (code, name, storage_room_id, storage_spot) VALUES (?, ?, ?, ?)")
    .bind(code, name, await roomId(room), spot)
    .run();
}

/** Decodes an SVG made of "M x y h w v1 h-w z" runs with an independent QR reader. */
function decode(svg: string, scale = 6): string | null {
  const size = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)![1]);
  const px = size * scale;
  const rgba = new Uint8ClampedArray(px * px * 4).fill(255);
  for (const m of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const [x, y, w] = [Number(m[1]), Number(m[2]), Number(m[3])];
    for (let yy = y * scale; yy < (y + 1) * scale; yy++)
      for (let xx = x * scale; xx < (x + w) * scale; xx++) {
        const i = (yy * px + xx) * 4;
        rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
      }
  }
  return jsQR(rgba, px, px)?.data ?? null;
}

beforeEach(async () => {
  await testEnv.DB.batch([testEnv.DB.prepare("DELETE FROM item_categories"), testEnv.DB.prepare("DELETE FROM items")]);
});

describe("QR image", () => {
  it("encodes the item's permanent URL on the serving host, as a cacheable SVG", async () => {
    const res = await get("/i/2345678abc/qr.svg");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(decode(await res.text())).toBe("http://localhost/i/2345678abc");
  });

  it("follows the host it is served from (so labels print the real domain)", async () => {
    const res = await app.request("https://manor.05152024.xyz/i/2345678abc/qr.svg", {}, testEnv);
    expect(decode(await res.text())).toBe("https://manor.05152024.xyz/i/2345678abc");
  });

  it("never prints an http address for a real host, even if the request arrived over http", async () => {
    const res = await app.request("http://manor.05152024.xyz/i/2345678abc/qr.svg", {}, testEnv);
    expect(decode(await res.text())).toBe("https://manor.05152024.xyz/i/2345678abc");
  });

  it("404s for a malformed code", async () => {
    expect((await get("/i/nope/qr.svg")).status).toBe(404);
    expect((await get("/i/ABCDEFGHJK/qr.svg")).status).toBe(404);
  });

  it("requires Access", async () => {
    const res = await app.request("/i/2345678abc/qr.svg", {}, { ...testEnv, ACCESS_JWT_OPTIONAL: "", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" });
    expect(res.status).toBe(503);
  });
});

describe("item page", () => {
  it("shows the QR code and links to the label and the download", async () => {
    await addItem("2345678abc", "Wreath");
    const html = await (await get("/i/2345678abc")).text();
    expect(html).toContain('src="/i/2345678abc/qr.svg"');
    expect(html).toContain('href="/i/2345678abc/label"');
    expect(html).toContain('download="2345678abc.svg"');
  });
});

describe("single label", () => {
  it("shows name, where it is stored and the code", async () => {
    await addItem("2345678abc", "Wreath", "basement", "blue bin");
    const html = await (await get("/i/2345678abc/label")).text();
    expect(html).toContain("<strong>Wreath</strong>");
    expect(html).toContain("Basement · Basement · blue bin");
    expect(html).toContain("<code>2345678abc</code>");
    expect(html).toContain('class="label md"');
  });

  it("honours the size and ignores unknown sizes", async () => {
    await addItem("2345678abc", "Wreath");
    expect(await (await get("/i/2345678abc/label?size=lg")).text()).toContain('class="label lg"');
    expect(await (await get("/i/2345678abc/label?size=huge")).text()).toContain('class="label md"');
  });

  it("404s for an unknown item", async () => {
    expect((await get("/i/2345678abc/label")).status).toBe(404);
    expect((await get("/i/nope/label")).status).toBe(404);
  });

  it("escapes the name", async () => {
    await addItem("2345678abc", "<b>bold</b>");
    const html = await (await get("/i/2345678abc/label")).text();
    expect(html).not.toContain("<b>bold</b>");
    expect(html).toContain("&lt;b&gt;");
  });
});

describe("label sheet", () => {
  beforeEach(async () => {
    await addItem("2222222aaa", "Garland", "basement");
    await addItem("3333333bbb", "Stockings", "second-main-closet", "top shelf");
    await addItem("4444444ccc", "Drill", "basement");
  });

  const names = (html: string) => ["Garland", "Stockings", "Drill"].filter((n) => html.includes(`<strong>${n}</strong>`));

  it("prints every item for an unfiltered list", async () => {
    const html = await (await get("/labels")).text();
    expect(names(html).sort()).toEqual(["Drill", "Garland", "Stockings"]);
    expect(html).toContain('src="/i/2222222aaa/qr.svg"');
  });

  it("uses the same filters as the item list", async () => {
    expect(names(await (await get("/labels?room=basement&at=storage")).text()).sort()).toEqual(["Drill", "Garland"]);
    expect(names(await (await get("/labels?q=stock")).text())).toEqual(["Stockings"]);
  });

  it("prints exactly the selected items, ignoring filters and bad codes", async () => {
    const html = await (await get("/labels?code=2222222aaa&code=4444444ccc&code=nope&room=second-main-closet")).text();
    expect(names(html).sort()).toEqual(["Drill", "Garland"]);
    expect(html).toContain("2 labels for the selected items");
  });

  it("drops the list form's back parameter from the sheet", async () => {
    const html = await (await get("/labels?back=%2Fitems&code=2222222aaa")).text();
    expect(html).not.toContain('name="back"');
  });

  it("applies the size to every label and keeps the filters when it changes", async () => {
    const html = await (await get("/labels?room=basement&size=sm")).text();
    expect(html.match(/class="label sm"/g)).toHaveLength(2);
    expect(html).toContain('name="room" value="basement"');
  });

  it("says so when there is nothing to print", async () => {
    expect(await (await get("/labels?q=zzzz")).text()).toContain("No items to print");
  });

  it("paginates like the list", async () => {
    await testEnv.DB.batch(
      Array.from({ length: 41 }, (_, i) =>
        testEnv.DB.prepare("INSERT INTO items (code, name, storage_room_id) VALUES (?, ?, 1)").bind(`pagelabel${String(i).padStart(2, "0")}`, `Lab ${String(i).padStart(2, "0")}`),
      ),
    );
    const p1 = await (await get("/labels?sort=name&q=Lab")).text();
    expect(p1.match(/class="label md"/g)).toHaveLength(40);
    expect(p1).toContain("Next page");
    const p2 = await (await get("/labels?sort=name&q=Lab&page=2")).text();
    expect(p2.match(/class="label md"/g)).toHaveLength(1);
    expect(p2).toContain("Previous page");
  });
});

describe("item list links", () => {
  it("offers labels for the page and for the selection", async () => {
    await addItem("2222222aaa", "Garland");
    const html = await (await get("/items?room=basement&at=storage")).text();
    expect(html).toContain('href="/labels?room=basement&amp;at=storage"');
    expect(html).toContain('formaction="/labels"');
    expect(html).toContain("Print labels for selected");
  });
});
