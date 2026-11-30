# Plan

Domain: [spec.md](spec.md). Design: [architecture.md](architecture.md). Each phase ends with something usable. Sizes: S under half a day, M about a day, L more.

## Status

Phases 0 and 1 are done (2026-11-29). The D1 database, private R2 bucket, Access application and Worker are created and deployed at `manor.05152024.xyz` (Access answers with a login redirect; the remote database has the 16 seeded rooms). Floor-plan SVGs and the room seed exist early (first floor traced, second floor guessed); Phase 3 wires them into the UI. Phase 2 (items and categories) is deployed. Phase 3 (floor plan home screen) is built locally and not yet deployed. Next: Phase 4 (photos), after deciding how Discovery.md's storage vs decoration split affects the model.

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
- Review `free-tier.md` and `operations.md` against real usage (backups, D1 Time Travel). R2 billing alert.
- Deploy only when asked; apply migrations remotely before deploying code that needs them.

## Later / maybe
- Multiple photos, quantity, value, warranty. In-UI room editor. Share link for insurance or moving. Bulk import from a spreadsheet.
