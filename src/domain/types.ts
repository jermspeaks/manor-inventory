import type { Floor } from "./rooms";

export type CategoryKind = "general" | "holiday";

export interface Room {
  id: number;
  floor: Floor;
  slug: string;
  name: string;
  sort: number;
}

export interface Category {
  id: number;
  name: string;
  kind: CategoryKind;
}

export interface CategoryWithCount extends Category {
  item_count: number;
}

export interface ItemSummary {
  code: string;
  name: string;
  updated_at: string;
  /** 1 when the item is out on display right now (requires a display room). */
  is_displayed: number;
  /** Object name of the photo (its thumbnail is `thumbKey(photo_key)`), or null. */
  photo_key: string | null;
  storage_room_name: string;
  storage_room_slug: string;
  storage_floor: Floor;
  storage_spot: string | null;
  display_room_name: string | null;
  display_room_slug: string | null;
  display_floor: Floor | null;
  display_spot: string | null;
}

export interface ItemDetail extends ItemSummary {
  description: string | null;
  storage_room_id: number;
  display_room_id: number | null;
  updated_by: string | null;
  created_at: string;
  categories: Category[];
}

/** Where an item is right now: its display place when out, otherwise its storage place. */
export function currentPlace(i: ItemSummary): { room: string; slug: string; floor: Floor; spot: string | null; out: boolean } {
  return i.is_displayed === 1 && i.display_room_slug
    ? { room: i.display_room_name!, slug: i.display_room_slug, floor: i.display_floor!, spot: i.display_spot, out: true }
    : { room: i.storage_room_name, slug: i.storage_room_slug, floor: i.storage_floor, spot: i.storage_spot, out: false };
}
