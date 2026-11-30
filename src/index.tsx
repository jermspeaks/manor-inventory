import { Hono } from "hono";
import type { AppEnv } from "./env";
import { requireAccess } from "./web/access";
import { Layout } from "./web/layout";

const app = new Hono<AppEnv>();

app.use("*", requireAccess);

app.get("/healthz", async (c) => {
  const row = await c.env.DB.prepare("SELECT COUNT(*) AS rooms FROM rooms").first<{ rooms: number }>();
  return c.json({ ok: true, rooms: row?.rooms ?? 0 });
});

app.get("/", (c) =>
  c.html(
    Layout({
      title: "Home",
      children: <p>Signed in as {c.get("user")}. The floor plan arrives in a later phase.</p>,
    }),
  ),
);

export default app;
