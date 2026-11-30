# Plan

Domain: [spec.md](spec.md). Design: [architecture.md](architecture.md). Each phase ends with something usable. Sizes: S under half a day, M about a day, L more.

## Status

Phases 0 to 5 are done and deployed at `manor.05152024.xyz` (items, categories, floor plans, storage and display places, bulk put-away, photos, QR codes and labels). **Phase 6 (search, holidays, export) is built and tested locally, not yet deployed.** It needs no migration. Left for you: print a real label and scan it (Phase 5). Next: Phase 7 (hardening: end-to-end tests, review, backups).

## Phase 0: Decisions and cloud setup (S)
- Resolve the remaining open questions in the spec (which staircase is which, second-floor sketch).
- Create D1 database, private R2 bucket, Worker route for `manor.05152024.xyz`, and an Access application with a two-email allow policy. Steps are in `operations.md`.

## Phase 1: Skeleton (M) - done
- `package.json`, TypeScript, Hono, `wrangler.jsonc` (custom domain only), Vitest with the Workers pool, `.gitignore`, `.dev.vars.example`.
- Migration `0001_init.sql`: tables plus the room seed.
- Access JWT middleware (fail closed; dev bypass flag), health route, base layout (mobile first, light/dark).

## Phase 2: Domain and items without photos (M)
- `domain/`: `Floor`, `Code` generator (10 chars, unambiguous alphabet) and zod schemas, with unit tests.
- `repo/`: items, rooms, categories. Create, view `/i/:code`, edit, delete, list with room and category filters and pagination.
- Categories CRUD with many-to-many assignment; delete confirm shows affected count.

## Phase 3: Floor plans (M to L) - done
- Floor-plan SVGs already exist (`first.svg` traced, `second.svg` a guess, `basement.svg`); refine with the owner's second-floor sketch.
- Home page tabs, inlined SVG with room counts, tap to list a room's items, highlight on the item page.
- Test: every seeded room slug has a matching SVG id and vice versa.

## Phase 3b: Storage and display (M) - done locally
- Migration `0002`: second-floor rooms, outdoor rooms, `storage_*` and `display_*` columns, `is_displayed`.
- Item form with two places and an out checkbox; item page with both places and a Put out / Put away button.
- Plan toggle Right now / Storage; list filters for which place and state; bulk put away/out by selection and by category.
- Rehearsed the migration on a local database holding a real item (kept its data and moved with its renamed room).

## Phase 4: Photos (M) - done locally
- Browser WebP conversion (up to 1600 px, quality stepped down to fit 280 KB) plus a 240 px thumbnail, with a clear message when the browser cannot encode WebP. Verified in headless Chrome: a 12 MB noisy test image became a 1600 by 1200 WebP of 253 KB and an 8 KB thumbnail.
- Upload validation (size, then magic bytes), R2 write after everything else validates, rollback on failure, replace/remove/delete cleanup; `/photos/:name` with immutable caching; thumbnails in the item list.

## Phase 5: QR and labels (M) - done locally
- QR SVG endpoint, QR on the item page, printable label, print sheet for a filtered list.
- Tests decode the generated QR with an independent reader (jsQR). In headless Chrome the QR was read back from rendered pixels at all three label sizes, from the item page and from a selection sheet, and print mode hides the header and toolbar.
- **Still to do by hand:** print a label on real paper and scan it with your phone.

## Phase 6: Search, holiday view, export (S) - done locally
- Search matches name, notes, both spots, both room names and category names; each word (up to four) narrows the results. New "Recently added" sort. The label sheet uses the same search.
- `/holidays`: per holiday category, how many items, how many are out, where they are out now and where the rest are stored (each a link into the filtered list), and one-tap Put out / Put away.
- `/export.json`: a full backup (items with places, state, categories and photo key, plus categories and rooms), linked from every page footer. Built as JSON text inside D1 in chunks of 400 and stitched together, so it costs almost no Worker CPU. Verified across chunk boundaries with 1,000 items.

## Phase 7: Hardening and deploy (M)
- Playwright e2e against `wrangler dev` with throwaway D1/R2: item CRUD, photo upload, floor plan navigation, access fails closed.
- Review `free-tier.md` and `operations.md` against real usage (backups, D1 Time Travel). R2 billing alert.
- Deploy only when asked; apply migrations remotely before deploying code that needs them.

## Later / maybe
- Multiple photos, quantity, value, warranty. In-UI room editor. Share link for insurance or moving. Bulk import from a spreadsheet.
