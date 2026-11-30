import { Hono } from "hono";
import type { AppEnv } from "../env";

/** Rows per query. Each chunk is built as JSON text inside SQLite and stitched together as text, never parsed in the Worker. */
const CHUNK = 400;

const ITEM_JSON = `json_object(
  'code', i.code,
  'name', i.name,
  'description', i.description,
  'storage', json_object('room', sr.slug, 'roomName', sr.name, 'floor', sr.floor, 'spot', i.storage_spot),
  'display', CASE WHEN dr.id IS NULL THEN NULL ELSE json_object('room', dr.slug, 'roomName', dr.name, 'floor', dr.floor, 'spot', i.display_spot) END,
  'isDisplayed', CASE WHEN i.is_displayed = 1 THEN json('true') ELSE json('false') END,
  'categories', json((SELECT json_group_array(name) FROM (
      SELECT c.name FROM item_categories ic JOIN categories c ON c.id = ic.category_id
      WHERE ic.item_id = i.id ORDER BY c.name COLLATE NOCASE))),
  'photo', i.photo_key,
  'updatedBy', i.updated_by,
  'createdAt', i.created_at,
  'updatedAt', i.updated_at)`;

export const exporter = new Hono<AppEnv>();

/**
 * A full backup as JSON: items (with places, state, categories, photo key), categories and rooms.
 * Photos themselves live in R2 and are referenced by key. Built as text inside D1 (json_group_array) and
 * stitched together, so even a couple of thousand items cost almost no Worker CPU.
 */
exporter.get("/export.json", async (c) => {
  const db = c.env.DB;
  const rooms = await db
    .prepare("SELECT json_group_array(json_object('slug', slug, 'name', name, 'floor', floor)) AS j FROM (SELECT slug, name, floor FROM rooms ORDER BY id)")
    .first<{ j: string }>();
  const categories = await db
    .prepare("SELECT json_group_array(json_object('name', name, 'kind', kind)) AS j FROM (SELECT name, kind FROM categories ORDER BY name COLLATE NOCASE)")
    .first<{ j: string }>();

  const chunks: string[] = [];
  let after = 0;
  for (;;) {
    const row = await db
      .prepare(
        `SELECT json_group_array(${ITEM_JSON}) AS j, COUNT(*) AS n, MAX(i.id) AS last
         FROM (SELECT * FROM items WHERE id > ? ORDER BY id LIMIT ?) i
         JOIN rooms sr ON sr.id = i.storage_room_id LEFT JOIN rooms dr ON dr.id = i.display_room_id`,
      )
      .bind(after, CHUNK)
      .first<{ j: string; n: number; last: number | null }>();
    if (!row || row.n === 0 || row.last === null) break;
    chunks.push(row.j.slice(1, -1)); // drop the surrounding [ ]
    after = row.last;
    if (row.n < CHUNK) break;
  }

  const body =
    `{"version":1,"exportedAt":${JSON.stringify(new Date().toISOString())},"rooms":${rooms?.j ?? "[]"},"categories":${categories?.j ?? "[]"},` +
    `"items":[${chunks.join(",")}]}`;
  const day = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="manor-inventory-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
