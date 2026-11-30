import type { Floor } from "../domain/rooms";

export interface RoomTally {
  slug: string;
  name: string;
  floor: Floor;
  count: number;
}

export interface HolidayOverview {
  id: number;
  name: string;
  total: number;
  out: number;
  /** Put away and have a display place, so they can be put out. */
  readyToPutOut: number;
  /** Put away with no display place. */
  noDisplayPlace: number;
  /** Where the items that are out are displayed right now. */
  outIn: RoomTally[];
  /** Where the items that are put away are stored. */
  storedIn: RoomTally[];
}

const FLOOR_ORDER = "CASE r.floor WHEN 'first' THEN 1 WHEN 'second' THEN 2 ELSE 3 END, r.sort";

/**
 * Everything for each holiday category: how many items, how many are out, and in which rooms they are.
 * Three queries however many holidays there are.
 */
export async function holidayOverview(db: D1Database): Promise<HolidayOverview[]> {
  const [cats, stored, out] = await db.batch([
    db.prepare(
      `SELECT c.id, c.name, COUNT(i.id) AS total,
              COALESCE(SUM(i.is_displayed = 1), 0) AS out,
              COALESCE(SUM(i.is_displayed = 0 AND i.display_room_id IS NOT NULL), 0) AS readyToPutOut,
              COALESCE(SUM(i.is_displayed = 0 AND i.display_room_id IS NULL), 0) AS noDisplayPlace
       FROM categories c
       LEFT JOIN item_categories ic ON ic.category_id = c.id
       LEFT JOIN items i ON i.id = ic.item_id
       WHERE c.kind = 'holiday' GROUP BY c.id ORDER BY c.name COLLATE NOCASE`,
    ),
    db.prepare(
      `SELECT ic.category_id, r.slug, r.name, r.floor, COUNT(*) AS count
       FROM item_categories ic
       JOIN categories c ON c.id = ic.category_id AND c.kind = 'holiday'
       JOIN items i ON i.id = ic.item_id AND i.is_displayed = 0
       JOIN rooms r ON r.id = i.storage_room_id
       GROUP BY ic.category_id, r.id ORDER BY ${FLOOR_ORDER}`,
    ),
    db.prepare(
      `SELECT ic.category_id, r.slug, r.name, r.floor, COUNT(*) AS count
       FROM item_categories ic
       JOIN categories c ON c.id = ic.category_id AND c.kind = 'holiday'
       JOIN items i ON i.id = ic.item_id AND i.is_displayed = 1
       JOIN rooms r ON r.id = i.display_room_id
       GROUP BY ic.category_id, r.id ORDER BY ${FLOOR_ORDER}`,
    ),
  ]);

  type Tally = RoomTally & { category_id: number };
  const group = (rows: Tally[]) => {
    const m = new Map<number, RoomTally[]>();
    for (const { category_id, ...rest } of rows) m.set(category_id, [...(m.get(category_id) ?? []), rest]);
    return m;
  };
  const storedBy = group(stored.results as Tally[]);
  const outBy = group(out.results as Tally[]);

  return (cats.results as Omit<HolidayOverview, "outIn" | "storedIn">[]).map((c) => ({
    ...c,
    outIn: outBy.get(c.id) ?? [],
    storedIn: storedBy.get(c.id) ?? [],
  }));
}
