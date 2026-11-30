import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";
import { FLOORS, ROOM_SEEDS } from "../src/domain/rooms";
import { FLOORPLANS, renderFloorplan } from "../src/web/floorplan";

const testEnv: Env = { ...(env as unknown as Env), ACCESS_JWT_OPTIONAL: "1" };
const get = (path: string) => app.request(path, {}, testEnv);

describe("renderFloorplan", () => {
  const svg = `<svg><g class="room" id="room-a"><rect x="0" y="0" width="10" height="10"/><text x="5" y="5">A</text></g><g class="room" id="room-b"><path d="M0 0"/><text x="50" y="60">B</text></g></svg>`;

  it("links each room, adds counts and has/empty classes", () => {
    const out = renderFloorplan(svg, [
      { slug: "a", name: "Room A", count: 1 },
      { slug: "b", name: "Room B", count: 0 },
    ]);
    expect(out).toContain('<a class="room has" id="room-a" href="/items?room=a" aria-label="Room A, 1 item">');
    expect(out).toContain('<a class="room empty" id="room-b" href="/items?room=b" aria-label="Room B, 0 items">');
    expect(out).toContain('<text class="count" x="5" y="31">1 item</text>');
    expect(out).toContain('<text class="count" x="50" y="86">0 items</text>');
  });

  it("marks the highlighted room and leaves unknown rooms alone", () => {
    const out = renderFloorplan(svg, [{ slug: "a", name: "Room A", count: 0 }], "a");
    expect(out).toContain('class="room empty hl"');
    expect(out).toContain('<g class="room" id="room-b">');
  });

  it("works for every real floor and every seeded room", () => {
    for (const floor of FLOORS) {
      const rooms = ROOM_SEEDS.filter((r) => r.floor === floor).map((r) => ({ slug: r.slug, name: r.name, count: 2 }));
      const out = renderFloorplan(FLOORPLANS[floor], rooms);
      for (const r of rooms) expect(out).toContain(`href="/items?room=${r.slug}"`);
      expect(out).not.toContain('<g class="room"');
    }
  });
});

describe("home page", () => {
  beforeEach(async () => {
    await testEnv.DB.batch([testEnv.DB.prepare("DELETE FROM item_categories"), testEnv.DB.prepare("DELETE FROM items")]);
  });

  it("defaults to the first floor and has a tab per floor", async () => {
    const html = await (await get("/")).text();
    expect(html).toContain('href="/?floor=basement"');
    expect(html).toContain('href="/?floor=second"');
    expect(html).toContain('aria-current="page">First floor');
    expect(html).toContain('id="room-first-kitchen"');
    expect(html).not.toContain('id="room-second-main-closet"');
  });

  it("falls back to the first floor for an unknown floor", async () => {
    expect(await (await get("/?floor=attic")).text()).toContain('id="room-first-kitchen"');
  });

  it("shows item counts per room", async () => {
    const room = await testEnv.DB.prepare("SELECT id FROM rooms WHERE slug = 'second-main-closet'").first<{ id: number }>();
    await testEnv.DB.batch([
      testEnv.DB.prepare("INSERT INTO items (code, name, storage_room_id) VALUES ('plantest01', 'Coat', ?)").bind(room!.id),
      testEnv.DB.prepare("INSERT INTO items (code, name, storage_room_id) VALUES ('plantest02', 'Hat', ?)").bind(room!.id),
    ]);
    const html = await (await get("/?floor=second")).text();
    expect(html).toContain("2 items</text>");
    expect(html).toContain("2 items here right now");
    expect(html).toContain('class="room has"');
  });

  it("highlights a room and switches to its floor", async () => {
    const html = await (await get("/?room=second-main-closet")).text();
    expect(html).toContain('aria-current="page">Second floor');
    expect(html).toMatch(/class="room (has|empty) hl" id="room-second-main-closet"/);
    expect(html).toContain("/new?room=second-main-closet");
  });

  it("links an item page back to its room on the plan", async () => {
    const room = await testEnv.DB.prepare("SELECT id FROM rooms WHERE slug = 'basement'").first<{ id: number }>();
    await testEnv.DB.prepare("INSERT INTO items (code, name, storage_room_id) VALUES ('2345678abc', 'Box', ?)").bind(room!.id).run();
    expect(await (await get("/i/2345678abc")).text()).toContain('href="/?room=basement&amp;view=storage"');
  });

  it("preselects the room on the add form", async () => {
    const html = await (await get("/new?room=first-kitchen")).text();
    expect(html).toMatch(/<option value="\d+" selected[^>]*>Kitchen<\/option>/);
  });
});
