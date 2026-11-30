import type { CategoryInput } from "../domain/schemas";
import type { Category, CategoryWithCount } from "../domain/types";

const isUnique = (e: unknown) => String(e).includes("UNIQUE constraint failed");

export async function listCategories(db: D1Database): Promise<CategoryWithCount[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.name, c.kind, COUNT(ic.item_id) AS item_count
       FROM categories c LEFT JOIN item_categories ic ON ic.category_id = c.id
       GROUP BY c.id ORDER BY c.name COLLATE NOCASE`,
    )
    .all<CategoryWithCount>();
  return results;
}

export async function getCategory(db: D1Database, id: number): Promise<CategoryWithCount | null> {
  return db
    .prepare(
      `SELECT c.id, c.name, c.kind, COUNT(ic.item_id) AS item_count
       FROM categories c LEFT JOIN item_categories ic ON ic.category_id = c.id
       WHERE c.id = ? GROUP BY c.id`,
    )
    .bind(id)
    .first<CategoryWithCount>();
}

export type SaveResult = { ok: true } | { ok: false; error: "duplicate" | "not_found" };

export async function createCategory(db: D1Database, input: CategoryInput): Promise<SaveResult> {
  try {
    await db.prepare("INSERT INTO categories (name, kind) VALUES (?, ?)").bind(input.name, input.kind).run();
    return { ok: true };
  } catch (e) {
    if (isUnique(e)) return { ok: false, error: "duplicate" };
    throw e;
  }
}

export async function updateCategory(db: D1Database, id: number, input: CategoryInput): Promise<SaveResult> {
  try {
    const r = await db.prepare("UPDATE categories SET name = ?, kind = ? WHERE id = ?").bind(input.name, input.kind, id).run();
    return r.meta.changes > 0 ? { ok: true } : { ok: false, error: "not_found" };
  } catch (e) {
    if (isUnique(e)) return { ok: false, error: "duplicate" };
    throw e;
  }
}

/** Deletes the category and detaches it from its items; the items are kept. */
export async function deleteCategory(db: D1Database, id: number): Promise<boolean> {
  const [, r] = await db.batch([
    db.prepare("DELETE FROM item_categories WHERE category_id = ?").bind(id),
    db.prepare("DELETE FROM categories WHERE id = ?").bind(id),
  ]);
  return r.meta.changes > 0;
}

export type { Category };
