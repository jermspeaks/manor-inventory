import type { Room } from "../domain/types";

export async function listRooms(db: D1Database): Promise<Room[]> {
  const { results } = await db
    .prepare("SELECT id, floor, slug, name, sort FROM rooms ORDER BY CASE floor WHEN 'first' THEN 1 WHEN 'second' THEN 2 ELSE 3 END, sort")
    .all<Room>();
  return results;
}

export interface RoomWithCount extends Room {
  item_count: number;
}

export async function listRoomsWithCounts(db: D1Database): Promise<RoomWithCount[]> {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.floor, r.slug, r.name, r.sort, COUNT(i.id) AS item_count
       FROM rooms r LEFT JOIN items i ON i.room_id = r.id
       GROUP BY r.id ORDER BY CASE r.floor WHEN 'first' THEN 1 WHEN 'second' THEN 2 ELSE 3 END, r.sort`,
    )
    .all<RoomWithCount>();
  return results;
}
