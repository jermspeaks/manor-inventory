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

Three layers, from easiest to most complete:

1. **D1 Time Travel** (built in, free): restore the database to any point in the last 30 days.
   `npx wrangler d1 time-travel info manor-inventory` shows the current bookmark; restore with
   `npx wrangler d1 time-travel restore manor-inventory --timestamp=<unix seconds or ISO time>`. Use this first for "I just deleted something".
2. **A SQL dump on your computer**: `./scripts/backup.sh` saves `backups/manor-inventory-<date>.sql` (schema and data, read-only against Cloudflare, keeps the 30 newest, git-ignored because it holds your inventory). Run it now and then, for example monthly or before a big change. The restore was tested: the dump rebuilt all 24 rooms, the item and the category in a fresh database.
3. **The JSON export** (`/export.json`, linked in every page footer): a readable copy of every item, its places and categories, and its photo key. Handy to look at or move data elsewhere; the SQL dump is the one to restore from.

**Restoring from a dump** into a new database: `npx wrangler d1 create manor-inventory-restore`, `npx wrangler d1 execute manor-inventory-restore --remote --file backups/<file>.sql`, point `database_id` and `database_name` in `wrangler.jsonc` at it, `npx wrangler deploy`. (Restoring over the live database needs its tables dropped first, which is why Time Travel is the safer route for recent mistakes.)

**Photos** are not in the dump. They live in the private R2 bucket, which Cloudflare stores redundantly, and the dump records every photo's key, so the data and its photos can always be matched. The risk is deleting them yourself, and the app only deletes an item's own photo when you delete or change that item. If you want a second copy of the photos, create an R2 API token (R2 > Manage API tokens, read-only) and sync with `rclone` (an S3-compatible remote pointing at the account's R2 endpoint): `rclone sync r2:manor-inventory-photos ~/Backups/manor-photos`. This is optional and not set up; it needs a token that only you should create.

## Checking on it

- **Errors**: unexpected failures show visitors a plain "Something went wrong" page and are logged with the request path. Watch them live with `npx wrangler tail manor-inventory` (the dashboard under Workers > manor-inventory > Logs shows recent ones too).
- **Database use**: `npx wrangler d1 info manor-inventory` prints the size and rows read and written in the last 24 hours (see free-tier.md for the limits).
- **Bucket use**: `npx wrangler r2 bucket info manor-inventory-photos` prints the object count and size.

## Local checks before a deploy

```sh
npm run typecheck && npm test        # 120 unit and integration tests in the Workers runtime
npm run e2e:install && npm run e2e   # 30 browser tests in real Chrome (first time install; needs Google Chrome)
```

The browser tests start two throwaway copies of the Worker (one with Access bypassed for the user flows, one with Access on and no token to prove it refuses everything), each with its own temporary database and bucket under `e2e/.state/`, wiped every run. They never touch production.

## Printed labels and the domain

Every QR label encodes `https://manor.05152024.xyz/i/<code>`. Item codes never change, but the host is baked into each printed label. If the domain ever has to change, keep `manor.05152024.xyz` working (a redirect to the new host that preserves the path) for as long as old labels are in use. Reprinting is the only other fix.
