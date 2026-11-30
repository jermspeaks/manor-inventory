import type { Room } from "../domain/types";

export async function listRooms(db: D1Database): Promise<Room[]> {
  const { results } = await db
    .prepare("SELECT id, floor, slug, name, sort FROM rooms ORDER BY CASE floor WHEN 'first' THEN 1 WHEN 'second' THEN 2 ELSE 3 END, sort")
    .all<Room>();
  return results;
}

export type PlanView = "now" | "storage";

/**
 * Item count per room id. `now` counts each item in the room it is in right now (display place when out,
 * storage place otherwise); `storage` counts by storage place. One pass over items, so D1 reads stay small.
 */
export async function roomCounts(db: D1Database, view: PlanView): Promise<Map<number, number>> {
  const sql =
    view === "storage"
      ? "SELECT storage_room_id AS room_id, COUNT(*) AS n FROM items GROUP BY storage_room_id"
      : "SELECT CASE WHEN is_displayed = 1 THEN display_room_id ELSE storage_room_id END AS room_id, COUNT(*) AS n FROM items GROUP BY 1";
  const { results } = await db.prepare(sql).all<{ room_id: number; n: number }>();
  return new Map(results.map((r) => [r.room_id, r.n]));
}
