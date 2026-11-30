# Free-tier budget

Hard rule: stay inside Cloudflare's free tier. Limits are as published (checked for catalogged on 2026-11-22); re-verify before relying on them.

| Resource | Free limit | At the limit |
|---|---|---|
| Worker requests | 100,000 / day | Requests fail, no charge, while on the Workers Free plan |
| Worker CPU | 10 ms / request | Request fails. Never encode images in the Worker |
| D1 rows read / written | 5 million / 100,000 per day | Queries fail, no charge |
| D1 storage | 5 GB | Writes fail |
| R2 storage | 10 GB-month | **Billed** beyond this |
| R2 Class A / B ops | 1 million / 10 million per month | **Billed** beyond this |
| R2 egress | free | n/a |

R2 is the only place a bill can appear. Two users make request limits irrelevant.

## Rules

1. Never subscribe to Workers Paid.
2. Photos: WebP only, hard caps enforced by the upload endpoint: 300 KB for the photo and 40 KB for its thumbnail (typically 100 to 250 KB and 8 KB; 2,000 items is about 320 MB). The browser does the shrinking; the Worker only validates.
3. Photos and thumbnails are immutable (a new key per upload) and cached by the browser for a year, so repeat views are not R2 reads. The item list loads small thumbnails, never full photos.
4. Paginate and `LIMIT` every list; index every filter. D1 bills rows scanned.
5. Do not re-upload photos in loops (each write is a Class A op).
6. Set an R2 billing alert (see operations.md).
7. QR codes cost about 0.4 ms of CPU each, so label sheets load each code as its own cacheable image (`/i/:code/qr.svg`, immutable) and never generate many codes in one request.

## Measured use (2026-11-29, first days of real use)

| Resource | Used | Free limit | Share |
|---|---|---|---|
| D1 rows read, last 24 h | 1,867 | 5,000,000 / day | 0.04% |
| D1 rows written, last 24 h | 135 | 100,000 / day | 0.14% |
| D1 storage | 77.8 kB | 5 GB | 0.002% |
| R2 storage | 0 B (no photos uploaded yet) | 10 GB | 0% |

Worker request counts are only in the dashboard (Workers > manor-inventory > Metrics); two users cannot get near 100,000 a day.

**Projection at about 2,000 items.** A floor-plan view reads about one row per item (one `GROUP BY` pass), the item list about 40 rows plus joins, search and the label sheet up to a scan of the items (about 2,000 rows), and the export about 2,000. Even 200 of the heaviest views a day would read under 1 million rows, a fifth of the daily allowance. Photos at about 150 KB plus an 8 KB thumbnail put 2,000 items at roughly 320 MB of the 10 GB.

**Decision: no edge caching.** catalogged caches public pages with the Cache API because strangers visit it. Here two logged-in people use private, frequently changing pages, so caching would add stale views and purge logic to save reads that are already 0.04% of the allowance. Revisit only if the numbers above grow by 100 times. Photos and QR images are already cached by the browser (immutable keys).
