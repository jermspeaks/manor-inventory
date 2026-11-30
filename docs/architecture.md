# Architecture

TypeScript on Cloudflare Workers: server-rendered HTML, D1 for data, R2 for photos, Cloudflare Access for auth. It keeps catalogged's operating model (Access plus in-Worker JWT check, edge caching, e2e against `wrangler dev`) but swaps Rust for TypeScript. Domain rules live in [spec.md](spec.md).

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime | Cloudflare Worker (TypeScript) | Free plan, custom domain only |
| Framework | Hono | Routing, middleware, and `hono/jsx` for server-side rendering |
| Rendering | SSR via `hono/jsx`, small vanilla client scripts | No hydrating framework. Client JS only for WebP conversion and floor-plan interaction |
| Data | D1 (SQLite) | Plain prepared statements via a thin repository layer; migrations with `wrangler d1 migrations` |
| Validation | `zod` | One schema per command, shared by form parsing and tests |
| Images | R2, WebP only | Browser converts via canvas `toBlob('image/webp')`; the Worker validates magic bytes and size, never encodes |
| QR | `qrcode` (npm) used only for its module matrix (`QRCode.create`); our own renderer (`src/domain/qr.ts`) draws a black-on-white SVG | About 0.4 ms per code. Pure JS, bundles for Workers (68 KiB with Hono excluded) |
| Floor plans | Hand-authored SVG per floor, bundled as text modules | Each room is a `<path>` or `<rect>` with `id="room-<slug>"` |
| Auth | Cloudflare Access plus JWT verification in the Worker (`jose`) | Fails closed unless `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set |
| Tests | Vitest with `@cloudflare/vitest-plugin` (the renamed pool package); Playwright for e2e | |
| Styling | Plain CSS variables, light/dark, palette from [colors.md](colors.md) (Pink Mist, Soft Linen, Sand, Wine Plum, Olive Leaf) | No build-time CSS framework needed |

Confirm library APIs against current docs (Context7) when scaffolding; versions are not pinned here.

## Layout

```
src/
  env.ts        Env bindings type
  domain/       pure types and rules: Item, Room, Category, Floor, Code, zod schemas. No Cloudflare imports
  repo/         D1 and R2 adapters: items, rooms, categories, photos
  web/          Hono routes, middleware (access, cache), JSX views, client scripts
  floorplans/   basement.svg, first.svg, second.svg
  index.tsx     Worker entry
migrations/     numbered, append-only SQL
test/           unit and worker-pool tests
e2e/            Playwright
wrangler.jsonc
docs/           spec, architecture, plan, free-tier, operations, colors
```

`domain/` knows nothing about Cloudflare, so it is testable in plain Vitest. `repo/` is the only place that touches `env.DB` and `env.PHOTOS`.

## Data model

```sql
CREATE TABLE rooms (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  floor TEXT NOT NULL CHECK (floor IN ('basement','first','second')),
  slug  TEXT NOT NULL UNIQUE,         -- matches id="room-<slug>" in the floor's SVG
  name  TEXT NOT NULL,
  sort  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE categories (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  kind TEXT NOT NULL DEFAULT 'general' CHECK (kind IN ('general','holiday'))
);

CREATE TABLE items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  code            TEXT NOT NULL UNIQUE,    -- QR id, immutable
  name            TEXT NOT NULL,
  description     TEXT,
  storage_room_id INTEGER NOT NULL REFERENCES rooms(id),   -- where it lives
  storage_spot    TEXT,
  display_room_id INTEGER REFERENCES rooms(id),            -- where it is shown (optional)
  display_spot    TEXT,
  is_displayed    INTEGER NOT NULL DEFAULT 0 CHECK (is_displayed IN (0,1)),  -- 1 = out now; needs display_room_id (app rule)
  photo_key       TEXT,
  updated_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE item_categories (
  item_id     INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, category_id)
);

CREATE INDEX items_room_updated   ON items (storage_room_id, updated_at DESC);
CREATE INDEX items_display_room   ON items (display_room_id, updated_at DESC);
CREATE INDEX items_displayed      ON items (is_displayed, updated_at DESC);
CREATE INDEX items_updated        ON items (updated_at DESC);
CREATE INDEX item_categories_cat  ON item_categories (category_id, item_id);
```

Migration `0001` created the first version (single `room_id` and `spot`); `0002` redrew the second floor, added the five outdoor rooms, renamed the two columns to `storage_*` and added the display columns. Floor is not stored on items; it is derived through the room.

**Right now** is `CASE WHEN is_displayed = 1 THEN display_room_id ELSE storage_room_id END`. Room counts for the plan come from one `GROUP BY` pass over `items` (not a join per room), so a home page load reads about one row per item and stays far inside D1's free read budget. The seed migration inserts the rooms from `spec.md`, and a test checks the database after all migrations equals `src/domain/rooms.ts`. D1 enforces foreign keys; room delete is refused in app code when items exist. D1 allows at most 100 bound parameters per statement, so bulk actions cap at 80 items per request and category bulk actions use a subquery instead of a code list.

## Floor plan

Each floor has an SVG whose room shapes carry `id="room-<slug>"`. The server inlines the SVG into the page and adds per-room item counts as `data-count` attributes and a CSS class for empty rooms. A small client script makes shapes tappable (navigates to `/?room=<slug>`) and highlights `?room=` on load. Labels are SVG `<text>` elements. The first floor is traced from the owner's drawing (about 25 ft by 50 ft, portrait), including its two separate staircases; the second floor is traced from the owner's sketch (scaled to the same width); the basement is a single rectangle; the outdoor rooms (Front Yard, Stairs to House, Garage, Back Porch, Backyard) are two rows of boxes below the first floor. Each floor has its own viewBox height but the same width, so text sizes match. Room shapes can be any SVG element (`rect`, `polygon`) because the server only needs a `<text x y>` label per room group. `src/domain/rooms.ts` is the source of truth for room slugs, and a test keeps it, the SVGs and the seed migration in agreement.

## Routes

| Route | Purpose |
|---|---|
| `GET /` | Floor plan home (tabs by floor); `?floor=`, `?view=now\|storage`, `?room=` highlights a room |
| `GET /items` | List with filters: `room` with `at=now\|storage\|display\|any`, `state=out\|stored`, `category` (repeatable), `q`, `sort`, `page`, `notice` |
| `POST /items/bulk` | Put selected items away or out (`action`, repeated `code`, `back`) |
| `POST /i/:code/state` | Put one item out or away |
| `GET/POST /categories/:id/state` | Confirm and apply put-all-away or put-all-out for a category |
| `GET /i/:code` | Item page (QR landing) |
| `GET /i/:code/qr.svg` | QR code encoding `https://<host>/i/:code` |
| `GET /i/:code/label` | Printable label (`?size=sm\|md\|lg`) |
| `GET /labels` | Print sheet for the list's filters (same as `/items`, paginated) or for `code=` (repeated, up to 80) |
| `GET /new`, `POST /items` | Create (multipart: fields plus WebP blob) |
| `GET /i/:code/edit`, `POST /i/:code` | Edit |
| `POST /i/:code/delete` | Delete item and photo |
| `GET/POST /categories` | List, create, rename, delete |
| `GET /photos/:name` | Photo or thumbnail from R2 with long cache |
| `GET /holidays` | Overview of each holiday category: counts, where out, where stored, bulk actions |
| `GET /export.json` | Backup: items, categories, rooms (JSON download) |

Items are addressed by `code`, so the QR URL is the canonical URL.

## Key flows

**Add item with photo.** When a photo is chosen, `photoClient.ts` (inline script on the form) decodes it with `createImageBitmap`, draws it to a canvas at most 1600 px on the long edge and calls `toBlob('image/webp', q)`, stepping quality (0.8 down to 0.5) and size (1600, 1200, 900 px) until it is at most 280 KB. It also makes a 240 px thumbnail at quality 0.7 (about 8 KB). Both replace the form's file inputs (`photo`, `thumb`) using `DataTransfer`, so the form posts as a normal `multipart/form-data` form. The Worker validates the item first, then both files (size checked before reading the bytes, then `RIFF....WEBP` magic bytes; caps 300 KB and 40 KB), and only then writes R2 objects `items/<code>-<rand8>.webp` and `items/<code>-<rand8>-t.webp` and inserts the row with `photo_key` (the name without the `items/` prefix; the thumbnail key is derived by `thumbKey()`). If the insert fails the objects are deleted, so a rejected form never leaves orphan files. A browser that cannot encode WebP shows a message and no file is sent; without JavaScript the server rejects the upload with a clear error.

**Scan a label.** The phone camera opens `/i/<code>`. Access either has a session or prompts once; the Worker verifies the JWT and renders the item with a link to its room on the plan.

**Print labels.** Each label is an `<img>` pointing at `/i/:code/qr.svg`, not an inline SVG: generating a code costs about 0.4 ms of CPU, so 40 inline codes would pass the free plan's 10 ms limit, while 40 separate image requests each stay tiny and the browser caches them. The QR encodes `https://<host>/i/<code>`, where the origin is taken from the request but forced to https for any real host (a printed label cannot be reprinted; only localhost keeps http). Labels are black on white in every theme (scanners need contrast), sized in inches (small 1.75, medium 2.5, large 3.5), and the Print button waits for the images to load. `@media print` hides the header and toolbar. Selecting items in the list and choosing "Print labels for selected" is a plain GET to `/labels` with the checked `code` values.

**Search.** `listItems` splits the text into at most four words; every word must match at least one of: item name, notes, storage spot, display spot, storage room name, display room name, or a category name (`LIKE` with `%`/`_` escaped; a table scan, which is fine for about 2,000 items and bills about that many rows). Bound parameters stay near 55 even with every filter on (category filter capped at 20, search at 4 words), well under D1's limit of 100.

**Export.** `/export.json` builds each chunk of 400 items as one JSON string inside SQLite (`json_object`, `json_group_array`), strips the brackets and joins the chunks as text, so the Worker never parses or re-serialises the items (2,000 items would otherwise cost several ms of the 10 ms CPU budget). Chunks continue from the last item id, so none are skipped or repeated.

**Put a category away.** On Categories, "Put all away" opens a confirm page that counts the items that are out; the POST runs one `UPDATE` over the category's items and redirects to the item list with a notice. "Put all out" does the same but only for items that have a display place and reports the rest as skipped.

**Replace or remove photo.** A new upload gets a new key, the row is updated to point at it, and only then are the old objects deleted (a failure in between leaves the old photo intact). "Remove the current photo" clears `photo_key` and deletes both objects. Deleting an item deletes its objects. Because every upload has a unique key, a photo response is immutable.

**View photo.** `GET /photos/:name` accepts only names matching `<code>-<rand8>(-t)?.webp` (no path tricks), reads the private bucket and responds with `Content-Type: image/webp`, an `ETag` (honouring `If-None-Match` with a 304) and `Cache-Control: private, max-age=31536000, immutable`. Browser caching is the only cache: two users on a few devices make the Cache API unnecessary.

## Cloudflare resources

- Worker `manor-inventory`, custom domain `manor.05152024.xyz` only (`workers_dev: false`, `preview_urls: false`).
- D1 database `manor-inventory`; R2 bucket `manor-inventory-photos`, **private**, served through the Worker so Access protects photos.
- Access application covering the whole hostname; allow policy listing two emails.
- Secrets/vars: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` (vars); no third-party API keys needed.

## Hardening

- **Headers** (middleware in `src/index.tsx`, set on every response including the Access refusals): `Content-Security-Policy` (`default-src 'self'`, images from self/blob/data, no framing, no plugins, `base-uri 'none'`; scripts need `'unsafe-inline'` because they are small constants in the pages), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, a locked-down `Permissions-Policy`. Pages get `Cache-Control: private, no-cache`; photos and QR images set their own long cache. `form-action` is deliberately not restricted so an expired Access session can redirect a form post to the login page.
- **Errors:** `app.notFound` and `app.onError` render pages in the normal layout. Unexpected errors show no detail and are logged; `HTTPException`s (the CSRF 403) keep their status.
- **Redirects:** the only redirect built from user input (the bulk action's return address) is resolved with `URL` and accepted only if it is exactly `/items`.
- **Untrusted input:** all SQL uses bound parameters (dynamic parts are fixed strings or `?` lists); all text is escaped by `hono/jsx`; the few `dangerouslySetInnerHTML` uses are constants or our own SVGs with room names escaped; uploads are checked for size and WebP magic bytes before storage and are only ever served as `image/webp` with `nosniff`.
- **Tests:** `test/hardening.test.ts` (headers, error pages), `test/routes.test.ts` (open redirect, CSRF), `e2e/tests/access.spec.ts` (everything refused without a token).

## Free-tier guardrails

Never upgrade to Workers Paid. Paginate and index every list; D1 bills rows scanned. Cache photos (`Cache-Control: private, max-age` plus Cache API) so repeat views are not R2 reads. Cap photo size server-side. Two users make request limits irrelevant; R2 is the only billable resource (at about 150 KB a photo plus an 8 KB thumbnail, 2,000 items is about 320 MB of the 10 GB), so set a billing alert. The Worker CPU limit (10 ms) is why QR generation must stay small (SVG of a short URL is fine) and images are never encoded server-side.

## Decisions and trade-offs

- **TypeScript and Hono** for fast iteration on a UI-heavy app; Rust's advantages in catalogged (shared types with a CLI) do not apply here.
- **Random code in QR, not slug.** Labels are physical and permanent.
- **Photos through the Worker, private bucket.** One Worker request per uncached photo, in exchange for privacy.
- **Rooms in D1, geometry in SVG.** Counts and CRUD are data; shapes are art. They join on `slug`. The cost is that a new room needs an SVG edit plus a migration, acceptable for a house.
- **Many-to-many categories** instead of a single category; holiday is a `kind`, not a separate concept.
