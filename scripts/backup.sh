#!/usr/bin/env bash
# Backs up the production database to backups/ (git-ignored: it contains your inventory).
#   ./scripts/backup.sh
# Needs `wrangler login`. Reads only; changes nothing in Cloudflare.
#
# What it saves:
#   - a full SQL dump of the D1 database (schema + data), restorable with `wrangler d1 execute ... --file`
# What it does NOT save: the photos. They live in the private R2 bucket (stored redundantly by Cloudflare) and the
# dump lists every photo key. To copy the photos too, see "Photos" in docs/operations.md.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
stamp="$(date +%Y-%m-%d_%H%M%S)"
out="backups/manor-inventory-${stamp}.sql"
npx wrangler d1 export manor-inventory --remote --output "$out"
echo "Saved $out ($(wc -c < "$out" | tr -d ' ') bytes, $(grep -c '^INSERT INTO' "$out" || true) rows)"
# Keep the 30 newest dumps.
ls -1t backups/manor-inventory-*.sql 2>/dev/null | tail -n +31 | xargs -I{} rm -- {} 2>/dev/null || true
