# Plan

Domain: [spec.md](spec.md). Design: [architecture.md](architecture.md). Each phase ends with something usable. Sizes: S under half a day, M about a day, L more.

## Status

Phases 0 to 6 are done and deployed at `manor.05152024.xyz`. **Phase 7 (hardening) is done locally and not yet deployed**: security headers, friendly error pages, an open-redirect fix, 30 browser tests, a tested backup script and a free-tier review. It needs no migration. Left for you: print a real label and scan it; set the R2 billing alert (dashboard); optionally try a photo on the live site.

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

## Phase 7: Hardening and deploy (M) - done locally
- **Browser tests** (`e2e/`, Playwright with the installed Chrome, two throwaway Workers): 14 prove every route, a POST and a forged token are refused without Access, with security headers still set; 16 walk one item from creation to deletion (big photo shrunk to WebP in the browser, QR scanned off the screen, floor plan counts follow put-out and storage, search, holidays, bulk, labels and print mode, edit, export, delete, 375 px layouts, 404 page). The same story in the dev server found two test mistakes but no app bugs.
- **Review found and fixed:** the bulk-action redirect could be turned into an open redirect (`/items/..//evil.example`); now the address is resolved and only `/items` is accepted. The error handler turned the CSRF check's 403 into a 500; deliberate HTTP errors now keep their status. All raw HTML and dynamic SQL was audited: nothing user-controlled reaches either.
- **Added:** security headers on every response (CSP with `default-src 'self'` and no framing, nosniff, same-origin referrer policy, permissions policy), `private, no-cache` on pages, a friendly 404 and a 500 page that hides details and logs them (`wrangler tail`).
- **Backups:** `scripts/backup.sh` (D1 SQL dump, read-only, git-ignored) tested by restoring it into a fresh database; Time Travel and the JSON export documented in operations.md.
- **Free-tier review** against real numbers in free-tier.md. Edge caching deliberately not built (reasons there).
- Not done, on purpose: a GitHub Action (you push to main and run the checks locally; say the word and I will add one that runs typecheck, unit and browser tests on every push).
- Deploy only when asked; apply migrations remotely before deploying code that needs them.

## Later / maybe
- Multiple photos, quantity, value, warranty. In-UI room editor. Share link for insurance or moving. Bulk import from a spreadsheet.
