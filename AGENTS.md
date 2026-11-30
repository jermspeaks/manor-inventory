# Manor Inventory: Agent Guide

Private house inventory for two users. Items have a name, description, one WebP photo, a storage place and an optional display place (each a room on a drawn floor plan plus a spot), whether they are out on display right now, any number of categories (holidays are categories), and a system-generated QR code. Floors: basement, first, second. Deployed at `manor.05152024.xyz` behind Cloudflare Access, free tier only.

Read first: `docs/spec.md` (domain and rules), `docs/architecture.md` (design), `docs/plan.md` (roadmap). Also `docs/free-tier.md`, `docs/operations.md` (Cloudflare setup, not yet run) `docs/colors.md` (the palette) and `docs/design.md` (UI guidance: mobile first, blue-light-friendly dark mode, so keep dark colors warm). The sibling project `~/projects/catalogged` (Rust) is the model for the operating approach: Access JWT check, cache purging, e2e setup, wrangler config.

**Owner's notes:** ideas and wanted features go in `docs/Discovery.md`; bugs go in `docs/issues.md`. Read both at the start of a session, and when the owner reports something, record it there rather than building it unasked. Discovery entries often hint at domain changes (for example, storage space vs decoration space), so raise them before the next phase touches that area.

## Stack

TypeScript, Cloudflare Workers, Hono with `hono/jsx` SSR, D1, R2, zod, `qrcode`, `jose`, Vitest, Playwright. Browser converts photos to WebP.

## Layout

- `src/domain`: pure types and rules; no Cloudflare imports. `rooms.ts` is the source of truth for room slugs.
- `src/repo`: the only code that touches D1 and R2.
- `src/web`: routes, middleware, views, client scripts.
- `src/floorplans`: SVGs; room shapes use `id="room-<slug>"`, matching `rooms.slug`.
- `migrations/`: numbered, append-only.
- `test/`: Vitest in the Workers runtime (`@cloudflare/vitest-plugin`). Migrations are applied before tests.

## Commands

```sh
npm test                # vitest in the Workers runtime
npm run typecheck       # tsc --noEmit (run `npm run types` after changing wrangler.jsonc)
cp .dev.vars.example .dev.vars && npm run migrate:local && npm run dev
```

`npm run e2e:install` once, then `npm run e2e`: 30 Playwright tests in the installed Chrome against two throwaway local Workers (needs Google Chrome; never touches production). `./scripts/backup.sh` dumps the production database to `backups/` (git-ignored).

## Rules

- **Free tier is a hard constraint.** Never suggest Workers Paid. Paginate and index list queries. No image encoding in the Worker (10 ms CPU); the browser does WebP (`src/web/photoClient.ts`), the Worker only validates magic bytes and size caps (`src/web/photoUpload.ts`).
- **Private.** All routes sit behind Cloudflare Access and the Worker verifies the JWT; fail closed when config is missing. Photos live in a private R2 bucket and are served through the Worker. Two users, equal rights.
- **Photos:** each upload gets a new unique key (never overwrite), the row is updated before old objects are deleted, and nothing is written to R2 until the whole form validates. The thumbnail key is derived with `thumbKey()`; `/photos/:name` only accepts names matching `isPhotoName`.
- **QR codes and labels:** never render many QR codes inside one request (about 0.4 ms CPU each; the free plan allows 10 ms): use one cacheable `/i/:code/qr.svg` image per label. Labels are always black on white and use https for any real host (`publicOrigin`). Changing the QR format or host breaks labels people have already printed.
- **QR codes encode `/i/<code>`.** The code is random and immutable, never derived from the name and never reused.
- Use domain terms from `docs/spec.md`: Item, Floor, Room, Spot, Storage place, Display place, Out / put away, Category, Code, Photo, Floor plan.
- An item can only be out (`is_displayed = 1`) if it has a display room; putting out never changes the storage place. Bulk actions respect this and report skipped items.
- Every change must keep `npm run typecheck`, `npm test` and `npm run e2e` green. Redirects built from user input must be resolved with `URL` and checked against an exact allowed path. Unexpected errors must never show details to the visitor.
- Search and export: keep search to four words and category filters to 20 (parameter budget), and keep the export built as text in SQL, not parsed in JavaScript (CPU budget).
- D1 allows 100 bound parameters per statement: cap bulk code lists (`MAX_BULK`) and use subqueries for whole-category actions. Count rooms with one `GROUP BY` over items, not a join per room.
- Every room slug must exist in `src/domain/rooms.ts`, the seed migration and a floor SVG; `test/rooms.test.ts` enforces it. Before the first deploy the seed in `0001_init.sql` may be edited; after that, use a new migration.
- Schema changes: new migration, apply remotely before deploying code that needs it. Never edit an applied migration.
- Check current library docs (Context7) before using Hono, Wrangler or Workers APIs.
- **Do not deploy or touch production secrets unless asked.** Changes go in a PR first.
- Git: this directory is its own repo; run git commands here.
