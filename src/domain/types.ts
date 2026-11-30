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
  spot: string | null;
  room_name: string;
  room_slug: string;
  floor: Floor;
  updated_at: string;
}

export interface ItemDetail extends ItemSummary {
  description: string | null;
  room_id: number;
  updated_by: string | null;
  created_at: string;
  categories: Category[];
}
