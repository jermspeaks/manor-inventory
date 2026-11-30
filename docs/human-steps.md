# Steps only a human can do

Things I can't do for you (they need your account, your phone or your printer). Tick them off as you go.

## Before relying on the app

- [ ] **Set an R2 billing alert.** Cloudflare dashboard, Billing, Notifications: add a low usage/spend alert so a runaway bucket can't surprise you. (Photos are the only thing that can grow.)
- [ ] **Print one label and scan it with your phone.** Open `https://manor.05152024.xyz/labels`, pick an item, print. Scan the QR with your phone camera; it should open the item page (you will pass Access first). Check the size works for where you will stick it.
- [ ] **Upload a photo on the live site.** Add or edit an item and attach a big phone photo. This path has never run in production. Check the thumbnail shows in the list and the full photo on the item page.
- [ ] **Check your wife's login.** Have her sign in at `https://manor.05152024.xyz` with her email and open an item.

## Decisions for you

- [ ] **What to print labels on:** plain paper, sticker sheets or a label printer. This decides label size.
- [ ] **Floor plan counts vs thumbnails:** keep counts only, or show photo thumbnails per room?
- [ ] **Outdoor rooms:** keep them on the first-floor tab, or give them their own tab (garage on the basement level)?
- [ ] **CI:** do you want a GitHub Action running typecheck, unit tests and e2e on every push? (Not built.)

## Optional, ongoing

- [ ] **Second copy of photos.** Photos are not in the SQL dump. Cloudflare stores them redundantly; `docs/operations.md` describes an optional second copy with `rclone`. It needs an R2 API token that only you should create.
- [ ] **Run `./scripts/backup.sh` now and then** (monthly is plenty) and keep the file somewhere other than this laptop. Also use the JSON export in the footer.
- [ ] **Flush DNS if the site does not load locally** (Cloudflare serves it fine): `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`.
