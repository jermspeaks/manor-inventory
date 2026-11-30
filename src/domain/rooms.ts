export const FLOORS = ["basement", "first", "second"] as const;
export type Floor = (typeof FLOORS)[number];

export interface RoomSeed {
  floor: Floor;
  /** Matches id="room-<slug>" in the floor's SVG and rooms.slug in D1. */
  slug: string;
  name: string;
  sort: number;
}

/** The current house. Keep in sync with the migrations (0001 seed plus later changes) and src/floorplans/*.svg; tests enforce it. */
export const ROOM_SEEDS: readonly RoomSeed[] = [
  { floor: "basement", slug: "basement", name: "Basement", sort: 1 },

  { floor: "first", slug: "first-foyer", name: "Foyer", sort: 1 },
  { floor: "first", slug: "first-living-room", name: "Living Room", sort: 2 },
  { floor: "first", slug: "first-tea-room", name: "Tea Room", sort: 3 },
  { floor: "first", slug: "first-dining-room", name: "Dining Room", sort: 4 },
  { floor: "first", slug: "first-kitchen", name: "Kitchen", sort: 5 },
  { floor: "first", slug: "first-hallway", name: "Hallway", sort: 6 },
  { floor: "first", slug: "first-bedroom", name: "Bedroom", sort: 7 },
  { floor: "first", slug: "first-restroom", name: "Restroom", sort: 8 },
  { floor: "first", slug: "first-stairs-to-second", name: "Stairs to Second Floor", sort: 9 },
  { floor: "first", slug: "first-stairs-to-basement", name: "Stairs to Basement", sort: 10 },
  { floor: "first", slug: "first-front-yard", name: "Front Yard", sort: 11 },
  { floor: "first", slug: "first-house-stairs", name: "Stairs to House", sort: 12 },
  { floor: "first", slug: "first-garage", name: "Garage", sort: 13 },
  { floor: "first", slug: "first-back-porch", name: "Back Porch", sort: 14 },
  { floor: "first", slug: "first-backyard", name: "Backyard", sort: 15 },

  { floor: "second", slug: "second-main-bedroom", name: "Main Bedroom", sort: 1 },
  { floor: "second", slug: "second-guest-bedroom", name: "Guest Bedroom", sort: 2 },
  { floor: "second", slug: "second-bathroom", name: "Bathroom", sort: 3 },
  { floor: "second", slug: "second-main-closet", name: "Main Bedroom Closet", sort: 4 },
  { floor: "second", slug: "second-guest-closet", name: "Guest Bedroom Closet", sort: 5 },
  { floor: "second", slug: "second-hall-closet", name: "Hallway Closet", sort: 6 },
  { floor: "second", slug: "second-hallway", name: "Hallway", sort: 7 },
  { floor: "second", slug: "second-stairs", name: "Stairs to First Floor", sort: 8 },
];
