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
| QR | `qrcode` (npm) generating SVG strings | Pure JS, no canvas; cheap, and cached at the edge |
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
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,    -- QR id, immutable
  name        TEXT NOT NULL,
  description TEXT,
  room_id     INTEGER NOT NULL REFERENCES rooms(id),
  spot        TEXT,
  photo_key   TEXT,
  updated_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE item_categories (
  item_id     INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, category_id)
);

CREATE INDEX items_room_updated ON items (room_id, updated_at DESC);
CREATE INDEX items_updated      ON items (updated_at DESC);
CREATE INDEX item_categories_cat ON item_categories (category_id, item_id);
```

Floor is not stored on items; it is derived through the room. Room counts for the plan come from one `GROUP BY room_id` query. The seed migration inserts the rooms from `spec.md`. D1 enforces foreign keys, so `ON DELETE CASCADE` works; room delete is refused in app code when items exist.

## Floor plan

Each floor has an SVG whose room shapes carry `id="room-<slug>"`. The server inlines the SVG into the page and adds per-room item counts as `data-count` attributes and a CSS class for empty rooms. A small client script makes shapes tappable (navigates to `/?room=<slug>`) and highlights `?room=` on load. Labels are SVG `<text>` elements. The first floor is traced from the owner's drawing (about 25 ft by 50 ft, portrait), including its two separate staircases; the second floor is a first guess from the room list; the basement is a single rectangle. All three share one viewBox. `src/domain/rooms.ts` is the source of truth for room slugs, and a test keeps it, the SVGs and the seed migration in agreement.

## Routes

| Route | Purpose |
|---|---|
| `GET /` | Floor plan home (tabs by floor); `?floor=` selects a tab |
| `GET /items` | List with filters: `room`, `category` (repeatable), `q`, `sort`, `page` |
| `GET /i/:code` | Item page (QR landing) |
| `GET /i/:code/qr.svg` | QR code encoding `https://<host>/i/:code` |
| `GET /i/:code/label` | Printable label; `GET /labels?...` print sheet |
| `GET /new`, `POST /items` | Create (multipart: fields plus WebP blob) |
| `GET /i/:code/edit`, `POST /i/:code` | Edit |
| `POST /i/:code/delete` | Delete item and photo |
| `GET/POST /categories` | List, create, rename, delete |
| `GET /photos/:key` | Photo from R2 with long cache |
| `GET /export.json` | Backup |

Items are addressed by `code`, so the QR URL is the canonical URL.

## Key flows

**Add item with photo.** The form's file input draws the image to a canvas (at most 1600 px), calls `toBlob('image/webp', 0.8)` and posts the blob. The Worker checks content type, `RIFF....WEBP` magic bytes and the 300 KB cap, writes to R2 as `items/<code>-<rand>.webp`, then inserts the item and its category links in one `db.batch`. If the batch fails, the R2 object is deleted.

**Scan a label.** The phone camera opens `/i/<code>`. Access either has a session or prompts once; the Worker verifies the JWT and renders the item with a link to its room on the plan.

**Replace photo.** New key, update row, delete the old object. A new key avoids stale edge caches.

## Cloudflare resources

- Worker `manor-inventory`, custom domain `manor.05152024.xyz` only (`workers_dev: false`, `preview_urls: false`).
- D1 database `manor-inventory`; R2 bucket `manor-inventory-photos`, **private**, served through the Worker so Access protects photos.
- Access application covering the whole hostname; allow policy listing two emails.
- Secrets/vars: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` (vars); no third-party API keys needed.

## Free-tier guardrails

Never upgrade to Workers Paid. Paginate and index every list; D1 bills rows scanned. Cache photos (`Cache-Control: private, max-age` plus Cache API) so repeat views are not R2 reads. Cap photo size server-side. Two users make request limits irrelevant; R2 is the only billable resource (at ~150 KB a photo, 2,000 items is about 300 MB of the 10 GB), so set a billing alert. The Worker CPU limit (10 ms) is why QR generation must stay small (SVG of a short URL is fine) and images are never encoded server-side.

## Decisions and trade-offs

- **TypeScript and Hono** for fast iteration on a UI-heavy app; Rust's advantages in catalogged (shared types with a CLI) do not apply here.
- **Random code in QR, not slug.** Labels are physical and permanent.
- **Photos through the Worker, private bucket.** One Worker request per uncached photo, in exchange for privacy.
- **Rooms in D1, geometry in SVG.** Counts and CRUD are data; shapes are art. They join on `slug`. The cost is that a new room needs an SVG edit plus a migration, acceptable for a house.
- **Many-to-many categories** instead of a single category; holiday is a `kind`, not a separate concept.
