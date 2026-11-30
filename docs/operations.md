# Operations

Done on 2026-11-29 (steps 1 to 5); kept as the record and for rebuilding. Deploys and production secrets are only done when the owner asks.

## One-time Cloudflare setup

1. `npx wrangler login`
2. `npx wrangler d1 create manor-inventory`, then paste the printed `database_id` into `wrangler.jsonc`.
3. `npx wrangler r2 bucket create manor-inventory-photos` (keep it private: no public domain).
4. Zero Trust dashboard: add a self-hosted Access application for `manor.05152024.xyz` with an Allow policy listing exactly two emails (owner, wife). Copy the team domain and the application's AUD tag into `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in `wrangler.jsonc`.
5. `npx wrangler d1 migrations apply manor-inventory --remote`, then `npx wrangler deploy`. The custom-domain route in `wrangler.jsonc` creates the DNS record, since `05152024.xyz` is on this Cloudflare account.
6. Billing: set a low usage alert on R2. Never subscribe to Workers Paid.

## Local development

```sh
cp .dev.vars.example .dev.vars
npm run migrate:local
npm run dev
```

## Backups

`/export.json` (later phase) plus D1 Time Travel (`npx wrangler d1 time-travel info manor-inventory`). Photos live in R2 and are not versioned; the export lists their keys.

## Printed labels and the domain

Every QR label encodes `https://manor.05152024.xyz/i/<code>`. Item codes never change, but the host is baked into each printed label. If the domain ever has to change, keep `manor.05152024.xyz` working (a redirect to the new host that preserves the path) for as long as old labels are in use. Reprinting is the only other fix.
