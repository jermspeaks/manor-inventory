import { Hono } from "hono";
import { csrf } from "hono/csrf";
import type { AppEnv } from "./env";
import { requireAccess } from "./web/access";
import { categories } from "./web/categories";
import { items } from "./web/items";
import { Layout } from "./web/layout";

const app = new Hono<AppEnv>();

app.use("*", requireAccess);
// State-changing form posts must come from our own origin.
app.use("*", csrf());

app.get("/healthz", async (c) => {
  const row = await c.env.DB.prepare("SELECT COUNT(*) AS rooms FROM rooms").first<{ rooms: number }>();
  return c.json({ ok: true, rooms: row?.rooms ?? 0 });
});

app.get("/", (c) =>
  c.html(
    <Layout title="Home">
      <p>Signed in as {c.get("user")}. The floor plan arrives in a later phase.</p>
      <p>
        <a class="btn" href="/items">Browse items</a> <a class="btn secondary" href="/new">Add item</a>
      </p>
    </Layout>,
  ),
);

app.route("/", items);
app.route("/", categories);

export default app;
