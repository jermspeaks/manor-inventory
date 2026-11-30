import { generateCode } from "../domain/code";
import type { ItemInput } from "../domain/schemas";
import type { Category, ItemDetail, ItemSummary } from "../domain/types";

export const PAGE_SIZE = 40;

const isUnique = (e: unknown) => String(e).includes("UNIQUE constraint failed");

function categoryLinks(db: D1Database, code: string, categoryIds: number[]) {
  return categoryIds.map((cid) =>
    db.prepare("INSERT INTO item_categories (item_id, category_id) SELECT id, ? FROM items WHERE code = ?").bind(cid, code),
  );
}

/** Creates an item with a fresh immutable code and its category links atomically. Returns the code. */
export async function createItem(db: D1Database, input: ItemInput, user: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    try {
      await db.batch([
        db
          .prepare("INSERT INTO items (code, name, description, room_id, spot, updated_by) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(code, input.name, input.description, input.roomId, input.spot, user),
        ...categoryLinks(db, code, input.categoryIds),
      ]);
      return code;
    } catch (e) {
      if (!isUnique(e)) throw e; // a code collision: try another
    }
  }
  throw new Error("could not generate a unique item code");
}

export async function updateItem(db: D1Database, code: string, input: ItemInput, user: string): Promise<boolean> {
  const results = await db.batch([
    db
      .prepare("UPDATE items SET name = ?, description = ?, room_id = ?, spot = ?, updated_by = ?, updated_at = datetime('now') WHERE code = ?")
      .bind(input.name, input.description, input.roomId, input.spot, user, code),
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

export async function getItem(db: D1Database, code: string): Promise<ItemDetail | null> {
  const row = await db
    .prepare(
      `SELECT i.code, i.name, i.description, i.spot, i.room_id, i.updated_by, i.created_at, i.updated_at,
              r.name AS room_name, r.slug AS room_slug, r.floor
       FROM items i JOIN rooms r ON r.id = i.room_id WHERE i.code = ?`,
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

export interface ItemFilters {
  room?: string;
  categoryIds?: number[];
  q?: string;
  sort?: "updated" | "name";
  page?: number;
}

export interface ItemPage {
  items: ItemSummary[];
  page: number;
  hasNext: boolean;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Filtered, paginated list. Fetches one extra row to learn whether a next page exists. */
export async function listItems(db: D1Database, f: ItemFilters): Promise<ItemPage> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (f.room) {
    where.push("r.slug = ?");
    params.push(f.room);
  }
  if (f.categoryIds?.length) {
    // The item must have every selected category.
    where.push(
      `(SELECT COUNT(*) FROM item_categories ic WHERE ic.item_id = i.id AND ic.category_id IN (${f.categoryIds.map(() => "?").join(",")})) = ?`,
    );
    params.push(...f.categoryIds, f.categoryIds.length);
  }
  if (f.q) {
    where.push("(i.name LIKE ? ESCAPE '\\' OR i.description LIKE ? ESCAPE '\\')");
    const like = `%${escapeLike(f.q)}%`;
    params.push(like, like);
  }

  const order = f.sort === "name" ? "i.name COLLATE NOCASE, i.id" : "i.updated_at DESC, i.id DESC";
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const sql = `SELECT i.code, i.name, i.spot, i.updated_at, r.name AS room_name, r.slug AS room_slug, r.floor
    FROM items i JOIN rooms r ON r.id = i.room_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY ${order} LIMIT ? OFFSET ?`;

  const { results } = await db
    .prepare(sql)
    .bind(...params, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE)
    .all<ItemSummary>();
  return { items: results.slice(0, PAGE_SIZE), page, hasNext: results.length > PAGE_SIZE };
}
