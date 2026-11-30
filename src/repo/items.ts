import { generateCode } from "../domain/code";
import type { ItemInput } from "../domain/schemas";
import type { Category, ItemDetail, ItemSummary } from "../domain/types";

export const PAGE_SIZE = 40;
/** D1 allows at most 100 bound parameters per statement. */
export const MAX_BULK = 80;

const isUnique = (e: unknown) => String(e).includes("UNIQUE constraint failed");

function categoryLinks(db: D1Database, code: string, categoryIds: number[]) {
  return categoryIds.map((cid) =>
    db.prepare("INSERT INTO item_categories (item_id, category_id) SELECT id, ? FROM items WHERE code = ?").bind(cid, code),
  );
}

/** Creates an item with a fresh immutable code and its category links atomically. Returns the code. */
export async function createItem(
  db: D1Database,
  input: ItemInput,
  user: string,
  opts: { code?: string; photoKey?: string | null } = {},
): Promise<string> {
  // A caller that already stored a photo under `opts.code` gets exactly one attempt.
  for (let attempt = 0; attempt < (opts.code ? 1 : 5); attempt++) {
    const code = opts.code ?? generateCode();
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO items (code, name, description, storage_room_id, storage_spot, display_room_id, display_spot, is_displayed, updated_by, photo_key)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(code, input.name, input.description, input.storageRoomId, input.storageSpot, input.displayRoomId, input.displaySpot, input.isDisplayed ? 1 : 0, user, opts.photoKey ?? null),
        ...categoryLinks(db, code, input.categoryIds),
      ]);
      return code;
    } catch (e) {
      if (!isUnique(e)) throw e; // a code collision: try another
    }
  }
  throw new Error("could not generate a unique item code");
}

/** `set: false` keeps the current photo; `set: true` replaces it with `key` (null removes it). */
export interface PhotoChange {
  set: boolean;
  key: string | null;
}

export async function getPhotoKey(db: D1Database, code: string): Promise<string | null> {
  const row = await db.prepare("SELECT photo_key FROM items WHERE code = ?").bind(code).first<{ photo_key: string | null }>();
  return row?.photo_key ?? null;
}

export async function updateItem(
  db: D1Database,
  code: string,
  input: ItemInput,
  user: string,
  photo: PhotoChange = { set: false, key: null },
): Promise<boolean> {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE items SET name = ?, description = ?, storage_room_id = ?, storage_spot = ?, display_room_id = ?, display_spot = ?,
                is_displayed = ?, updated_by = ?, photo_key = CASE WHEN ? = 1 THEN ? ELSE photo_key END, updated_at = datetime('now')
         WHERE code = ?`,
      )
      .bind(input.name, input.description, input.storageRoomId, input.storageSpot, input.displayRoomId, input.displaySpot, input.isDisplayed ? 1 : 0, user, photo.set ? 1 : 0, photo.key, code),
    db.prepare("DELETE FROM item_categories WHERE item_id = (SELECT id FROM items WHERE code = ?)").bind(code),
    ...categoryLinks(db, code, input.categoryIds),
  ]);
  return results[0].meta.changes > 0;
}

/** Deletes the item; its category links cascade. The code is never reused (random). */
export async function deleteItem(db: D1Database, code: string): Promise<boolean> {
  const r = await db.prepare("DELETE FROM items WHERE code = ?").bind(code).run();
  return r.meta.changes > 0;
}

const SUMMARY_COLUMNS = `i.code, i.name, i.updated_at, i.is_displayed, i.photo_key, i.storage_spot, i.display_spot,
  sr.name AS storage_room_name, sr.slug AS storage_room_slug, sr.floor AS storage_floor,
  dr.name AS display_room_name, dr.slug AS display_room_slug, dr.floor AS display_floor`;
const SUMMARY_FROM = `items i JOIN rooms sr ON sr.id = i.storage_room_id LEFT JOIN rooms dr ON dr.id = i.display_room_id`;

export async function getItem(db: D1Database, code: string): Promise<ItemDetail | null> {
  const row = await db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS}, i.description, i.storage_room_id, i.display_room_id, i.updated_by, i.created_at
       FROM ${SUMMARY_FROM} WHERE i.code = ?`,
    )
    .bind(code)
    .first<Omit<ItemDetail, "categories">>();
  if (!row) return null;
  const { results } = await db
    .prepare(
      `SELECT c.id, c.name, c.kind FROM item_categories ic JOIN categories c ON c.id = ic.category_id
       WHERE ic.item_id = (SELECT id FROM items WHERE code = ?) ORDER BY c.name COLLATE NOCASE`,
    )
    .bind(code)
    .all<Category>();
  return { ...row, categories: results };
}

/** Which place a room filter looks at. `any` matches either place. */
export type RoomMatch = "now" | "storage" | "display" | "any";

export interface ItemFilters {
  room?: string;
  at?: RoomMatch;
  /** `out` = currently displayed, `stored` = not displayed. */
  state?: "out" | "stored";
  categoryIds?: number[];
  q?: string;
  sort?: "updated" | "name" | "created";
  page?: number;
}

export interface ItemPage {
  items: ItemSummary[];
  page: number;
  hasNext: boolean;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export const MAX_SEARCH_TERMS = 4;

/** Splits search text into at most four words. */
export function searchTerms(q: string | undefined): string[] {
  return (q ?? "").split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_TERMS);
}

/** Filtered, paginated list. Fetches one extra row to learn whether a next page exists. */
export async function listItems(db: D1Database, f: ItemFilters): Promise<ItemPage> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (f.room) {
    switch (f.at ?? "any") {
      case "storage":
        where.push("sr.slug = ?");
        params.push(f.room);
        break;
      case "display":
        where.push("dr.slug = ?");
        params.push(f.room);
        break;
      case "now":
        where.push("CASE WHEN i.is_displayed = 1 THEN dr.slug ELSE sr.slug END = ?");
        params.push(f.room);
        break;
      default:
        where.push("(sr.slug = ? OR dr.slug = ?)");
        params.push(f.room, f.room);
    }
  }
  if (f.state) where.push(f.state === "out" ? "i.is_displayed = 1" : "i.is_displayed = 0");
  if (f.categoryIds?.length) {
    // The item must have every selected category.
    where.push(
      `(SELECT COUNT(*) FROM item_categories ic WHERE ic.item_id = i.id AND ic.category_id IN (${f.categoryIds.map(() => "?").join(",")})) = ?`,
    );
    params.push(...f.categoryIds, f.categoryIds.length);
  }
  // Every word must match somewhere: the name, notes, either spot, either room name, or a category name.
  // At most 4 words, so the bound parameters stay far below D1's limit of 100.
  for (const term of searchTerms(f.q)) {
    const like = `%${escapeLike(term)}%`;
    where.push(
      `(i.name LIKE ? ESCAPE '\\' OR i.description LIKE ? ESCAPE '\\' OR i.storage_spot LIKE ? ESCAPE '\\' OR i.display_spot LIKE ? ESCAPE '\\'
        OR sr.name LIKE ? ESCAPE '\\' OR dr.name LIKE ? ESCAPE '\\'
        OR EXISTS (SELECT 1 FROM item_categories ic JOIN categories c ON c.id = ic.category_id WHERE ic.item_id = i.id AND c.name LIKE ? ESCAPE '\\'))`,
    );
    params.push(like, like, like, like, like, like, like);
  }

  const order =
    f.sort === "name" ? "i.name COLLATE NOCASE, i.id" : f.sort === "created" ? "i.created_at DESC, i.id DESC" : "i.updated_at DESC, i.id DESC";
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const sql = `SELECT ${SUMMARY_COLUMNS} FROM ${SUMMARY_FROM}
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY ${order} LIMIT ? OFFSET ?`;

  const { results } = await db
    .prepare(sql)
    .bind(...params, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE)
    .all<ItemSummary>();
  return { items: results.slice(0, PAGE_SIZE), page, hasNext: results.length > PAGE_SIZE };
}

/** The given items, by name, for printing labels. At most MAX_BULK (D1's 100-parameter limit). */
export async function getItemsByCodes(db: D1Database, codes: string[]): Promise<ItemSummary[]> {
  const unique = [...new Set(codes)].slice(0, MAX_BULK);
  if (unique.length === 0) return [];
  const { results } = await db
    .prepare(`SELECT ${SUMMARY_COLUMNS} FROM ${SUMMARY_FROM} WHERE i.code IN (${unique.map(() => "?").join(",")}) ORDER BY i.name COLLATE NOCASE, i.id`)
    .bind(...unique)
    .all<ItemSummary>();
  return results;
}

export interface BulkResult {
  /** Items whose state now matches the request. */
  changed: number;
  /** Items that could not be put out because they have no display place. */
  skipped: number;
}

/**
 * Puts the given items out (displayed) or away (stored). Putting out needs a display place;
 * items without one are skipped and counted.
 */
export async function setDisplayed(db: D1Database, codes: string[], displayed: boolean, user: string): Promise<BulkResult> {
  const unique = [...new Set(codes)].slice(0, MAX_BULK);
  if (unique.length === 0) return { changed: 0, skipped: 0 };
  const r = await db
    .prepare(
      `UPDATE items SET is_displayed = ?, updated_by = ?, updated_at = datetime('now')
       WHERE code IN (${unique.map(() => "?").join(",")}) AND (? = 0 OR display_room_id IS NOT NULL)`,
    )
    .bind(displayed ? 1 : 0, user, ...unique, displayed ? 1 : 0)
    .run();
  return { changed: r.meta.changes, skipped: unique.length - r.meta.changes };
}

const IN_CATEGORY = "id IN (SELECT item_id FROM item_categories WHERE category_id = ?)";

/** Same as setDisplayed, for every item in a category (for example, all Christmas items). */
export async function setDisplayedByCategory(db: D1Database, categoryId: number, displayed: boolean, user: string): Promise<BulkResult> {
  const total = await db.prepare(`SELECT COUNT(*) AS n FROM items WHERE ${IN_CATEGORY}`).bind(categoryId).first<{ n: number }>();
  const r = await db
    .prepare(
      `UPDATE items SET is_displayed = ?, updated_by = ?, updated_at = datetime('now')
       WHERE ${IN_CATEGORY} AND (? = 0 OR display_room_id IS NOT NULL)`,
    )
    .bind(displayed ? 1 : 0, user, categoryId, displayed ? 1 : 0)
    .run();
  return { changed: r.meta.changes, skipped: (total?.n ?? 0) - r.meta.changes };
}

export interface CategoryState {
  total: number;
  out: number;
  /** Not out, and have a display place, so they can be put out. */
  readyToPutOut: number;
  /** Not out and no display place. */
  noDisplayPlace: number;
}

export async function categoryState(db: D1Database, categoryId: number): Promise<CategoryState> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(is_displayed = 1), 0) AS out,
              COALESCE(SUM(is_displayed = 0 AND display_room_id IS NOT NULL), 0) AS readyToPutOut,
              COALESCE(SUM(is_displayed = 0 AND display_room_id IS NULL), 0) AS noDisplayPlace
       FROM items WHERE ${IN_CATEGORY}`,
    )
    .bind(categoryId)
    .first<CategoryState>();
  return row ?? { total: 0, out: 0, readyToPutOut: 0, noDisplayPlace: 0 };
}
