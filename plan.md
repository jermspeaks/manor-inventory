# Plan

Domain: `spec.md`. Design: `architecture.md`. Each phase ends with something usable. Sizes: S under half a day, M about a day, L more.

## Phase 0: Decisions and cloud setup (S)
- Resolve the remaining open questions in `spec.md` (second-floor sketch, hallway/stairs, tea room).
- Create D1 database, private R2 bucket, Worker route for `manor.05152024.xyz`, and an Access application with a two-email allow policy. Record names in `docs/operations.md`.

## Phase 1: Skeleton (M)
- `package.json`, TypeScript, Hono, `wrangler.jsonc` (custom domain only), Vitest with the Workers pool, `.gitignore`, `.dev.vars.example`.
- Migration `0001_init.sql`: tables plus the room seed.
- Access JWT middleware (fail closed; dev bypass flag), health route, base layout (mobile first, light/dark).

## Phase 2: Domain and items without photos (M)
- `domain/`: `Floor`, `Code` generator (10 chars, unambiguous alphabet) and zod schemas, with unit tests.
- `repo/`: items, rooms, categories. Create, view `/i/:code`, edit, delete, list with room and category filters and pagination.
- Categories CRUD with many-to-many assignment; delete confirm shows affected count.

## Phase 3: Floor plans (M to L)
- Trace the first floor into `first.svg` from the provided drawing; draw `second.svg` and `basement.svg`.
- Home page tabs, inlined SVG with room counts, tap to list a room's items, highlight on the item page.
- Test: every seeded room slug has a matching SVG id and vice versa.

## Phase 4: Photos (M)
- Browser WebP conversion (resize to 1600 px, quality 0.8) with a graceful fallback message when `toBlob` WebP is unsupported.
- Upload endpoint: magic-byte and size checks, R2 write, rollback on failure, replace and delete cleanup; `/photos/:key` with cache.

## Phase 5: QR and labels (M)
- QR SVG endpoint, QR on the item page, printable label, print sheet for a filtered list.
- Test: decode the generated QR in a unit test; scan a real printed label on a phone.

## Phase 6: Search, holiday view, export (S)
- Search by name and description (`LIKE` is fine at this size), sort options, holiday category filter, `/export.json`.

## Phase 7: Hardening and deploy (M)
- Playwright e2e against `wrangler dev` with throwaway D1/R2: item CRUD, photo upload, floor plan navigation, access fails closed.
- `docs/free-tier.md` and `docs/operations.md` (backups, D1 Time Travel). R2 billing alert.
- Deploy only when asked; apply migrations remotely before deploying code that needs them.

## Later / maybe
- Multiple photos, quantity, value, warranty. In-UI room editor. Share link for insurance or moving. Bulk import from a spreadsheet.
