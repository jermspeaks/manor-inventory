# manor-inventory

Private house inventory with QR labels and a drawn floor plan, on the Cloudflare free tier. See `docs/` (`spec.md`, `architecture.md`, `plan.md`, `operations.md`) and `AGENTS.md`.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run migrate:local && npm run dev
npm test
```
