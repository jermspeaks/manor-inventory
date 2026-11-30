import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { FLOORS, ROOM_SEEDS } from "../src/domain/rooms";

const svgs = import.meta.glob("../src/floorplans/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const migrations = import.meta.glob("../migrations/*.sql", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const svgIds = (floor: string) => {
  const key = Object.keys(svgs).find((k) => k.endsWith(`/${floor}.svg`));
  expect(key, `missing ${floor}.svg`).toBeTruthy();
  return [...svgs[key!].matchAll(/id="room-([a-z0-9-]+)"/g)].map((m) => m[1]).sort();
};

describe("room seeds", () => {
  it("have unique slugs", () => {
    const slugs = ROOM_SEEDS.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  for (const floor of FLOORS) {
    it(`match the ${floor} floor plan SVG exactly`, () => {
      const expected = ROOM_SEEDS.filter((r) => r.floor === floor).map((r) => r.slug).sort();
      expect(svgIds(floor)).toEqual(expected);
    });
  }

  it("are all inserted by the migrations", () => {
    const sql = Object.values(migrations).join("\n");
    for (const r of ROOM_SEEDS) expect(sql).toContain(`'${r.slug}'`);
  });

  it("match the database after every migration has been applied", async () => {
    const { results } = await (env as unknown as { DB: D1Database }).DB
      .prepare("SELECT floor, slug, name, sort FROM rooms ORDER BY slug")
      .all<{ floor: string; slug: string; name: string; sort: number }>();
    const expected = [...ROOM_SEEDS].sort((a, b) => a.slug.localeCompare(b.slug));
    expect(results).toEqual(expected);
  });
});
