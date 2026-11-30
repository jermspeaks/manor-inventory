# Manor Inventory: Spec

A private house inventory for two people. Every item has a name, photo, notes, a system-generated QR code, a **storage place** (where it lives), an optional **display place** (where it is shown, for decorations and anything else that goes out), a state (put away or out on display), and any number of categories (holidays are categories). The house is shown as a drawn floor plan you can tap to see what is in each room. Deployed to Cloudflare on the free tier at `manor.05152024.xyz`.

Status: v0.6 (2026-11-29). Everything in the feature list below is built; what remains is hardening and deployment checks (see [plan.md](plan.md)).

## Domain (ubiquitous language)

| Term | Meaning |
|---|---|
| **Item** | A thing we own and want to find again. The aggregate root. |
| **Floor** | One of three fixed levels: `basement`, `first`, `second`. A value, not an editable entity. |
| **Room** | A named area on a floor, drawn on that floor's plan. Real entity. Includes closets, stairs and outdoor areas (yards, porch, garage). |
| **Spot** | Optional free text inside a room ("top shelf", "blue bin", "north wall", "mantel"). Walls, shelves and the like are spots, not rooms. |
| **Storage place** | Room plus spot where an item lives when it is not in use. Every item has one. |
| **Display place** | Room plus spot where an item is shown (a wreath on the front door, a sign on a wall, lights outdoors). Optional, allowed for any item. |
| **Out / put away** | Whether the item is on display right now (`out`) or in storage (`put away`). An item can only be out if it has a display place. |
| **Category** | A named group. A holiday ("Christmas") is just a category. An item can have many. |
| **Code** | The item's public QR identifier: short, random, permanent, unrelated to the name. |
| **Photo** | One WebP image per item, converted in the browser before upload. |
| **Floor plan** | The drawn SVG of a floor, whose rooms are clickable and map to Room records. |

One bounded context: **Inventory**.

### Rooms (current house)

| Floor | Rooms |
|---|---|
| Basement | one room: Basement (the whole floor) |
| First | Foyer, Living Room, Tea Room, Dining Room, Kitchen, Hallway, Bedroom, Restroom, Stairs to Second Floor, Stairs to Basement (about 25 ft by 50 ft), plus the outdoor areas Front Yard, Stairs to House, Garage, Back Porch and Backyard, drawn as a strip below the plan (ground level, so they live on this floor) |
| Second | Main Bedroom, Guest Bedroom, Bathroom, Main Bedroom Closet, Guest Bedroom Closet, Hallway Closet, Hallway, Stairs to First Floor (about 25 ft by 40 ft) |

Stairwells are rooms too, so things stored on or under the stairs have a place. Rooms are seeded by migration and tied to shapes in the floor's SVG by `slug`. Renaming a room is a migration; adding or reshaping one is a small SVG-plus-migration change (the house rarely changes). The second-floor sketch draws the staircase as two flights; they are one staircase between floors (the enclosed upper flight starts on the first floor and rises to a mid level), so it is a single room, "Stairs to First Floor", on the second floor.

### Aggregates and rules

**Item** (root)
- `name` (required, 1 to 120 chars), `description` (optional plain-text notes), many categories, `photo_key` (optional), `code` (system-generated, immutable).
- **Storage place** (`storage_room`, `storage_spot`): room required, spot optional.
- **Display place** (`display_room`, `display_spot`): both optional, but a display spot needs a display room.
- **State** (`is_displayed`): `out` is only allowed when a display place is set. Putting an item out never changes its storage place, so it always knows where to go back to.
- Where an item is **right now** is its display room when it is out, otherwise its storage room.
- The QR code encodes `https://manor.05152024.xyz/i/<code>` (so labels depend on that domain staying; see operations.md). The code never changes when the item is renamed, moved or put out, so printed labels stay valid. Codes are never reused.
- At most one photo, stored as a WebP plus a small thumbnail (used in lists). Replacing or removing it deletes the old objects; deleting the item deletes them too.

**Category**
- `name` (required, unique, case-insensitive), `kind` of `general` or `holiday` (used for grouping in the UI).
- Deleting a category removes it from its items (items are kept) after a confirm that shows how many are affected.
- A category is also a **group for bulk actions**: put every item in it away, or out, in one step.

**Room**
- Belongs to one floor. Cannot be deleted while it has items (storage or display).

## Features

1. **Floor plan (home screen)**: tabs for Basement, First, Second, and a toggle between **Right now** (items counted in the room they are in at the moment) and **Storage** (counted by storage place). Each room shows an item count; tapping a room lists its items.
2. **Browse**: list items filtered by room (stored there, displayed there, right now, or either), state (out or put away), category (multi-select, all must match), with search over name, notes, spots, room names and category names (every word must match) and sort by recently updated, recently added or name. Each row shows Out or Stored and its current place.
3. **Item page** (`/i/<code>`): photo, name, state, storage place, display place (each linking to the floor plan with the room highlighted), categories, description, QR, and a Put out / Put away button.
4. **Add, edit, delete** items. The form has a "Where it is stored" section, a "Where it is displayed" section with an "out right now" checkbox, categories and notes. The browser converts the photo to WebP before upload.
5. **Bulk put away / put out**: tick items in any list (or tick "select all") and put them away or out together, or put a whole category away or out from the Categories page (for example, everything Christmas after the holiday). Putting out skips, and reports, items that have no display place.
6. **Categories and holidays**: create, rename, delete, bulk put away/out. A Holidays page shows each holiday category with how many items are out and where, how many are put away and where they are stored, and one-tap Put out / Put away ("everything for Christmas, and where it is").
7. **QR labels**: the system generates an SVG QR code for every item (shown on the item page, downloadable). A printable label (QR, name, where it is stored, code in text) for one item in three sizes, and a print sheet for the current list, a page of it, or the items you ticked. A scanned label opens the item page, where Put out / Put away is one tap.
8. **Export**: `/export.json` downloads all items, categories and rooms as JSON for backup (photos are referenced by key; they stay in R2).

Out of scope for v1: multiple photos, quantities, purchase value or warranty, per-user permissions, in-app QR scanning (the phone camera is enough), editing floor-plan geometry in the UI, a history of when items went in and out.

## Access and users

Private. Everything, including `/i/<code>`, sits behind Cloudflare Access (Zero Trust) on the owner's domain, with an allow policy for exactly two emails: the owner and their wife. Both have equal rights. The Worker verifies the Access JWT itself and fails closed. Items record the email that last changed them (`updated_by`), purely informational.

## Non-functional requirements

- **Cost:** $0. Stay inside Cloudflare's free tier; never upgrade to Workers Paid.
- **Images:** WebP only, converted on the device. At most 1600 px on the long edge, quality about 0.8, shrunk further if needed; hard cap 300 KB for the photo and 40 KB for the 240 px thumbnail, enforced by the upload endpoint.
- **Scale:** a house: up to about 2,000 items, two users.
- **Mobile first** (see [design.md](design.md)): the main use is a phone, standing in a closet or the basement. Dark mode must be blue-light friendly.
- **Offline:** not required.

## Decisions log

- 2026-11-29: Private behind Cloudflare Access; two users. Rooms are entities. Items can have many categories. The home screen is a drawn floor plan. Both first-floor staircases are separate rooms from the hallway (upper flight goes to the second floor, lower to the basement). The Tea Room is its own region. Domain `manor.05152024.xyz`. TypeScript.
- 2026-11-29: Second floor redrawn from the owner's sketch. Rooms are the owner's labels, with "Master Bedroom" kept as "Main Bedroom" (a rename if you prefer the sketch's word).
- 2026-11-29: Storage vs decoration (see [Discovery.md](Discovery.md)): two places per item, stored and displayed, as two room-and-spot pairs rather than a general locations table. Display allowed for any item. The item records whether it is out right now. Decorations can go outdoors (outdoor rooms) and on walls (a spot, not a room). Bulk put away/out by selection and by category.

## Open questions

1. Should the plan show item counts only, or small thumbnails too? Assumed counts; thumbnails appear in room lists.
2. The outdoor areas and the garage sit on the first-floor tab. If you would like them on their own "Outdoors" tab (or the garage on the basement level), say so; it needs a new floor value and a migration.
4. What will you print labels on (plain paper cut out, sticker sheets such as Avery, or a label printer)? Today labels are a cut-out grid in three sizes; a specific sheet or label-printer size can be added once you know.
