import type { Room } from "../domain/types";

export async function listRooms(db: D1Database): Promise<Room[]> {
  const { results } = await db
    .prepare("SELECT id, floor, slug, name, sort FROM rooms ORDER BY CASE floor WHEN 'first' THEN 1 WHEN 'second' THEN 2 ELSE 3 END, sort")
    .all<Room>();
  return results;
}
