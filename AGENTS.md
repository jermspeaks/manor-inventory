# Manor Inventory: Agent Guide

Private house inventory (3 floors: basement, first, second). Items have a name, description, photo (WebP), floor/spot, an optional category (holidays are categories), and a system-generated QR code. Cloudflare free tier only.

Read first: `spec.md` (domain and rules), `architecture.md` (design), `plan.md` (roadmap). Modeled on `~/projects/catalogged`; look there for working examples (Access JWT check, cache purging, e2e setup, wrangler config).

## Stack

Rust Worker (`workers-rs` + `axum`), `maud` SSR, D1, R2, Cloudflare Access. Browser converts photos to WebP. QR via the `qrcode` crate (SVG).

## Layout

- `crates/core`: domain types and rules. No Worker or runtime deps. Enum strings must match migration CHECK constraints.
- `crates/worker`: axum routes, D1/R2 adapters, views. D1 futures are not `Send`: use `#[worker::send]`.
- `migrations/`: numbered, append-only. Never edit an applied migration.
- `e2e/`: Playwright against local `wrangler dev`.

## Commands (once scaffolded)

```sh
cargo test -p manor-core
cargo check -p manor-worker --target wasm32-unknown-unknown
cd crates/worker && wrangler dev
cd crates/worker && wrangler d1 migrations apply manor-inventory --local
cd e2e && npm test
```

## Rules

- **Free tier is a hard constraint.** Never suggest Workers Paid. Paginate and index list queries. No image encoding in the Worker (10 ms CPU limit); the browser does WebP, the Worker only validates (magic bytes, size cap).
- **Private by default.** All routes sit behind Cloudflare Access and the Worker verifies the JWT; fail closed if config is missing. Photos live in a private R2 bucket served through the Worker.
- **QR codes encode `/i/<code>`.** The code is random, immutable and never derived from the name. Never change how codes are generated or reuse them.
- Use domain terms from `spec.md` (Item, Floor, Location, Category, Code, Photo).
- Schema changes: new migration, apply remotely before deploying code that needs it.
- **Do not deploy or touch production secrets unless asked.** Changes go in a PR first.
- Git: this directory is its own repo; run git commands here.
