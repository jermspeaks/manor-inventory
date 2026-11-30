# Manor Inventory: Agent Guide

Private house inventory for two users. Items have a name, description, one WebP photo, a room (on a drawn floor plan), any number of categories (holidays are categories), and a system-generated QR code. Floors: basement, first, second. Deployed at `manor.05152024.xyz` behind Cloudflare Access, free tier only.

Read first: `spec.md` (domain and rules), `architecture.md` (design), `plan.md` (roadmap). The sibling project `~/projects/catalogged` (Rust) is the model for the operating approach: Access JWT check, cache purging, e2e setup, wrangler config.

## Stack

TypeScript, Cloudflare Workers, Hono with `hono/jsx` SSR, D1, R2, zod, `qrcode`, `jose`, Vitest, Playwright. Browser converts photos to WebP.

## Layout

- `src/domain`: pure types and rules; no Cloudflare imports.
- `src/repo`: the only code that touches D1 and R2.
- `src/web`: routes, middleware, views, client scripts.
- `src/floorplans`: SVGs; room shapes use `id="room-<slug>"`, matching `rooms.slug`.
- `migrations/`: numbered, append-only.

## Commands (once scaffolded)

```sh
npm test                                   # vitest (workers pool)
npx tsc --noEmit
npx wrangler dev                           # needs .dev.vars
npx wrangler d1 migrations apply manor-inventory --local
npm run e2e                                # Playwright against local wrangler dev
```

## Rules

- **Free tier is a hard constraint.** Never suggest Workers Paid. Paginate and index list queries. No image encoding in the Worker (10 ms CPU); the browser does WebP, the Worker only validates magic bytes and the size cap.
- **Private.** All routes sit behind Cloudflare Access and the Worker verifies the JWT; fail closed when config is missing. Photos live in a private R2 bucket and are served through the Worker. Two users, equal rights.
- **QR codes encode `/i/<code>`.** The code is random and immutable, never derived from the name and never reused.
- Use domain terms from `spec.md`: Item, Floor, Room, Spot, Category, Code, Photo, Floor plan.
- Every room slug must exist in both the seed migration and a floor SVG; a test enforces it.
- Schema changes: new migration, apply remotely before deploying code that needs it. Never edit an applied migration.
- Check current library docs (Context7) before using Hono, Wrangler or Workers APIs.
- **Do not deploy or touch production secrets unless asked.** Changes go in a PR first.
- Git: this directory is its own repo; run git commands here.
