# Plan

Domain rules: `spec.md`. Design: `architecture.md`. Each phase ends with something usable. Sizes: S under half a day, M about a day, L more.

## Phase 0: Decisions (S)
- Answer the open questions in `spec.md` (access model, rooms, single category, floor plan, domain).
- Create Cloudflare resources: D1 database, private R2 bucket, Access application. Record names in `docs/operations.md`.

## Phase 1: Skeleton (M)
- Cargo workspace (`core`, `worker`), `rust-toolchain.toml`, `.gitignore`, `.env.example`, `wrangler.toml` (custom domain only).
- Migration `0001_init.sql` (tables in `architecture.md`).
- `core`: `Floor`, `Code` (generation + validation), `NewItem` validation, unit tests.
- Worker: health route, D1 binding, Access JWT verification (fail closed), local dev via `.dev.vars`.

## Phase 2: Items without photos (M)
- Create, view (`/i/:code`), edit, delete, list with floor/category filters and pagination.
- Categories CRUD with the "refuse delete when in use" rule.
- Basic mobile-first maud layout, light/dark.

## Phase 3: Photos (M)
- Browser WebP conversion (resize to 1600 px, quality 0.8).
- Upload endpoint: magic-byte and size checks, R2 write, rollback on D1 failure, replace and delete cleanup.
- `/photos/:key` with long cache.

## Phase 4: QR and labels (M)
- `qrcode` SVG endpoint, QR on the item page, printable label, print sheet for a filtered list.
- Test: decode the generated SVG/PNG round-trip in a unit test; scan a real printed label on a phone.

## Phase 5: Search, floor view, export (M)
- Search by name and description (`LIKE`, fine at this size), sort options.
- `/floors` grouped by spot. `/export.json`.

## Phase 6: Hardening and deploy (M)
- Playwright e2e against `wrangler dev` (throwaway D1/R2): CRUD, photo upload, access fail-closed.
- Edge caching with purge on write. `docs/free-tier.md` and `docs/operations.md` (backups, Time Travel).
- Billing alert on R2. Deploy only when asked; apply migrations remotely before deploying code that needs them.

## Later / maybe
- Rooms as entities and a drawn floor plan.
- Multiple photos, quantity, value, warranty.
- Read-only share link for insurance or moving.
- CLI bulk import from a spreadsheet.
