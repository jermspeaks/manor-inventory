import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "./env";
import { requireAccess } from "./web/access";
import { categories } from "./web/categories";
import { FLOORS, type Floor } from "./domain/rooms";
import { listRooms, roomCounts, type PlanView } from "./repo/rooms";
import { FLOORPLANS, renderFloorplan } from "./web/floorplan";
import { FLOOR_LABEL, items } from "./web/items";
import { exporter } from "./web/export";
import { holidays } from "./web/holidays";
import { labels } from "./web/labels";
import { photos } from "./web/photos";
import { Layout } from "./web/layout";

const app = new Hono<AppEnv>();

// Security headers on every response, including the 401/503 from the Access check.
app.use("*", async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "same-origin");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  // Nothing loads from, or posts data to, anywhere but this site. Inline scripts are our own small constants
  // (and one `onchange`), so 'unsafe-inline' is needed for scripts; the other directives still matter.
  h.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; " +
      "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
  // Pages are private and change often; photos and QR images set their own long cache headers.
  if (!h.has("Cache-Control")) h.set("Cache-Control", "private, no-cache");
});

app.use("*", requireAccess);
// State-changing form posts must come from our own origin.
app.use("*", csrf());

app.get("/healthz", async (c) => {
  const row = await c.env.DB.prepare("SELECT COUNT(*) AS rooms FROM rooms").first<{ rooms: number }>();
  return c.json({ ok: true, rooms: row?.rooms ?? 0 });
});

app.get("/", async (c) => {
  const view: PlanView = c.req.query("view") === "storage" ? "storage" : "now";
  const [roomList, counts] = await Promise.all([listRooms(c.env.DB), roomCounts(c.env.DB, view)]);
  const rooms = roomList.map((r) => ({ ...r, item_count: counts.get(r.id) ?? 0 }));
  const requested = c.req.query("floor");
  const highlight = c.req.query("room") || undefined;
  // A highlighted room picks its own floor, so a link from an item page lands on the right tab.
  const highlighted = rooms.find((r) => r.slug === highlight);
  const floor: Floor = highlighted
    ? highlighted.floor
    : FLOORS.includes(requested as Floor)
      ? (requested as Floor)
      : "first";
  const onFloor = rooms.filter((r) => r.floor === floor);
  const total = onFloor.reduce((n, r) => n + r.item_count, 0);
  const plan = renderFloorplan(
    FLOORPLANS[floor],
    onFloor.map((r) => ({ slug: r.slug, name: r.name, count: r.item_count })),
    highlighted?.slug,
    `at=${view}`,
  );
  const viewQuery = view === "storage" ? "&view=storage" : "";
  return c.html(
    <Layout title="Floor plan">
      <nav class="tabs" aria-label="Floor">
        {FLOORS.map((f) => (
          <a href={`/?floor=${f}${viewQuery}`} aria-current={f === floor ? "page" : undefined}>
            {FLOOR_LABEL[f]}
          </a>
        ))}
      </nav>
      <nav class="views" aria-label="What to count">
        <a href={`/?floor=${floor}`} aria-current={view === "now" ? "true" : undefined}>Right now</a>
        <a href={`/?floor=${floor}&view=storage`} aria-current={view === "storage" ? "true" : undefined}>Storage</a>
      </nav>
      <div dangerouslySetInnerHTML={{ __html: plan }} />
      <p class="muted" style="text-align:center">
        {total} item{total === 1 ? "" : "s"} {view === "now" ? "here right now" : "stored on this floor"} · tap a room to see them
      </p>
      <p class="row" style="justify-content:center">
        <a class="btn" href="/items">All items</a>
        <a class="btn secondary" href={highlighted ? `/new?room=${highlighted.slug}` : "/new"}>
          {highlighted ? `Add to ${highlighted.name}` : "Add item"}
        </a>
      </p>
    </Layout>,
  );
});

app.route("/", items);
app.route("/", categories);
app.route("/", photos);
app.route("/", labels);
app.route("/", holidays);
app.route("/", exporter);

app.notFound((c) =>
  c.html(
    <Layout title="Not found">
      <h1>Not found</h1>
      <p>There is nothing at this address.</p>
      <p><a class="btn" href="/">Back to the floor plan</a></p>
    </Layout>,
    404,
  ),
);

// Never show the visitor a stack trace or database message; log it for `wrangler tail` instead.
app.onError((err, c) => {
  // Deliberate refusals (the CSRF check's 403) keep their own status; only unexpected failures become a 500 page.
  if (err instanceof HTTPException) return err.getResponse();
  console.error("unhandled error", c.req.method, new URL(c.req.url).pathname, err);
  return c.html(
    <Layout title="Something went wrong">
      <h1>Something went wrong</h1>
      <p>The request failed. Please try again; if it keeps happening, tell the owner.</p>
      <p><a class="btn" href="/">Back to the floor plan</a></p>
    </Layout>,
    500,
  );
});

export default app;
