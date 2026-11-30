# Architecture

Same shape as [catalogged](~/projects/catalogged) (Rust Worker, D1, R2, SSR, Cloudflare Access), adapted for a private inventory. Domain rules live in `spec.md`.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime | Cloudflare Worker in Rust (`workers-rs` + `axum`) | Compiled to WASM with `worker-build` |
| Rendering | `maud` SSR, small vanilla JS | No hydrating framework. HTMX optional for forms |
| Data | D1 (SQLite) | `items`, `categories` |
| Images | R2, WebP only | Converted in the browser (canvas `toBlob('image/webp')`); Worker never encodes |
| QR | `qrcode` crate in `crates/core`, SVG output | Pure Rust, tiny CPU cost, cached at the edge |
| Auth | Cloudflare Access on everything, plus JWT verification in the Worker | Fail closed unless `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set |
| Caching | Item pages and QR SVGs: Cache API, purged on write | Photos: long `Cache-Control` |

## Workspace layout

```
crates/core     domain types and rules, no runtime deps: Item, Category, Floor, Code, validation, QR rendering, access claims
crates/worker   axum app: routes, D1 and R2 adapters, maud views. wrangler.toml lives here
crates/cli      optional: bulk import/export against the admin API (later)
migrations/     numbered, append-only D1 migrations
e2e/            Playwright tests against `wrangler dev` with throwaway D1/R2
docs/           free-tier.md, operations.md
```

The domain layer (`core`) knows nothing about Cloudflare. The worker translates HTTP and D1 rows to and from core types. Enum string values (`basement`, `first`, `second`) match the CHECK constraints in `migrations/`.

## Data model

```sql
CREATE TABLE categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  kind       TEXT NOT NULL DEFAULT 'general' CHECK (kind IN ('general','holiday')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,          -- QR id, immutable
  name        TEXT NOT NULL,
  description TEXT,
  floor       TEXT NOT NULL CHECK (floor IN ('basement','first','second')),
  spot        TEXT,
  category_id INTEGER REFERENCES categories(id),
  photo_key   TEXT,                          -- R2 object key
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX items_floor_updated    ON items (floor, updated_at DESC);
CREATE INDEX items_category_updated ON items (category_id, updated_at DESC);
CREATE INDEX items_updated          ON items (updated_at DESC);
```

Retired codes: deletion removes the row, but codes are 10 random characters from a 32-char alphabet (about 50 bits), so reuse is not a practical concern and no tombstone table is needed.

## Routes

| Route | Purpose |
|---|---|
| `GET /` | Item list with filters (`floor`, `category`, `q`, `sort`, `page`) |
| `GET /floors` | Floor view: items by floor, grouped by spot |
| `GET /i/:code` | Item page (QR landing) |
| `GET /i/:code/qr.svg` | QR code, encodes `https://<host>/i/:code` |
| `GET /i/:code/label` | Printable label |
| `GET /new`, `POST /items` | Create (multipart: fields + WebP photo) |
| `GET /i/:code/edit`, `POST /i/:code` | Edit |
| `POST /i/:code/delete` | Delete item and photo |
| `GET/POST /categories` | List, create, rename, delete |
| `GET /photos/:key` | Photo from R2, long cache |
| `GET /export.json` | Backup |

Items are addressed by `code` in URLs, not by numeric id, so the QR URL is the canonical URL.

## Key flows

**Add item with photo.** The form's file input hands the image to a canvas, which resizes to at most 1600 px and calls `toBlob('image/webp', 0.8)`. The form posts the WebP blob. The Worker checks content type, magic bytes (`RIFF....WEBP`) and size cap, writes it to R2 under `items/<code>.webp`, then inserts the row. If the D1 insert fails, the R2 object is deleted.

**Scan a label.** Phone camera reads the URL, opens `/i/<code>`. Access has an active session (or prompts once), the Worker verifies the JWT, loads the item by `code`, renders the page.

**Replace photo.** New key `items/<code>-<rand>.webp`, update the row, delete the old object. A fresh key avoids stale edge caches.

## Cloudflare resources

- Worker `manor-inventory` with custom domain only (`workers_dev = false`, `preview_urls = false`).
- D1 database `manor-inventory`, migrations dir `../../migrations`.
- R2 bucket `manor-inventory-photos`, **private**, served through the Worker (`/photos/:key`) so Access protects photos too. (catalogged uses a public bucket; that is wrong here because the inventory is private.)
- Access application covering the whole hostname, with a one-user allow policy.

## Free-tier guardrails

Same rules as catalogged: never upgrade to Workers Paid; paginate and index every list; WebP cap enforced server-side; Cache API in front of D1 and R2; no image encoding in the Worker. At about 150 KB a photo, 2,000 items is about 300 MB of the 10 GB R2 allowance. Single user, so request volume is far below limits. R2 is the only billable resource; set a billing alert.

## Decisions and trade-offs

- **Rust again** for consistency with catalogged and shared know-how. Cost: slower builds and WASM-only worker target. Alternative (TypeScript Worker with Hono) would be faster to iterate; revisit if Rust slows the UI work.
- **Random code in QR, not the slug.** Labels are physical and permanent; names change.
- **Photos through the Worker, not a public bucket.** Costs a Worker request per uncached photo but keeps the house private.
- **Floors are an enum.** Three floors are fixed; an entity would add CRUD for no value. If Rooms are added later, they become a table with a `floor` column and `items.room_id`.
