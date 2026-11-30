import type { ItemFilters, RoomMatch } from "../repo/items";

/** Caps the category filter so the query stays under D1's 100 bound parameters. */
export const MAX_CATEGORY_FILTERS = 20;

export interface ParsedFilters extends Required<Pick<ItemFilters, "categoryIds" | "sort" | "page" | "at">> {
  /** All query parameters (last value wins), for things like `notice`. */
  q: Record<string, string>;
  room?: string;
  state?: "out" | "stored";
  /** The trimmed search text. */
  search?: string;
}

/** Reads the item-list filters from a URL. Shared by the item list and the label sheet so they always agree. */
export function parseItemFilters(rawUrl: string): ParsedFilters {
  const url = new URL(rawUrl);
  const q = Object.fromEntries(url.searchParams) as Record<string, string>;
  return {
    q,
    categoryIds: url.searchParams.getAll("category").map(Number).filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, MAX_CATEGORY_FILTERS),
    sort: q.sort === "name" ? "name" : q.sort === "created" ? "created" : "updated",
    page: Math.max(1, Math.floor(Number(q.page) || 1)),
    room: q.room || undefined,
    at: (["now", "storage", "display", "any"] as const).find((v): v is RoomMatch => v === q.at) ?? "any",
    state: q.state === "out" || q.state === "stored" ? q.state : undefined,
    search: (q.q ?? "").trim().slice(0, 100) || undefined,
  };
}
