import { Hono } from "hono";
import type { AppEnv } from "../env";
import { holidayOverview, type RoomTally } from "../repo/holidays";
import { Layout } from "./layout";

const FLOOR_SHORT: Record<string, string> = { basement: "basement", first: "1st floor", second: "2nd floor" };

function Rooms(props: { rooms: RoomTally[]; categoryId: number; at: "storage" | "display"; state: "out" | "stored" }) {
  return (
    <span class="chips">
      {props.rooms.map((r) => (
        <a class="chip" href={`/items?category=${props.categoryId}&room=${r.slug}&at=${props.at}&state=${props.state}`}>
          {r.name} ({FLOOR_SHORT[r.floor]}) · {r.count}
        </a>
      ))}
    </span>
  );
}

export const holidays = new Hono<AppEnv>();

/** Everything for each holiday: how much is out, how much is put away, where it all is, and one-tap bulk actions. */
holidays.get("/holidays", async (c) => {
  const list = await holidayOverview(c.env.DB);
  return c.html(
    <Layout title="Holidays">
      <h1>Holidays</h1>
      {list.length === 0 ? (
        <p class="muted">
          No holiday categories yet. On <a href="/categories">Categories</a>, add one (for example "Christmas") with the kind set to Holiday.
        </p>
      ) : (
        list.map((h) => (
          <section class="card" style="display:block">
            <h2 style="margin:.1rem 0">{h.name}</h2>
            <p class="muted" style="margin:.1rem 0 .5rem">
              {h.total} item{h.total === 1 ? "" : "s"} · {h.out} out · {h.total - h.out} put away
              {h.noDisplayPlace > 0 && ` · ${h.noDisplayPlace} with no display place`}
            </p>
            {h.out > 0 && (
              <p>
                <strong>Out now:</strong> <Rooms rooms={h.outIn} categoryId={h.id} at="display" state="out" />
              </p>
            )}
            {h.total - h.out > 0 && (
              <p>
                <strong>Stored:</strong> <Rooms rooms={h.storedIn} categoryId={h.id} at="storage" state="stored" />
              </p>
            )}
            <p class="row">
              <a class="btn secondary" href={`/items?category=${h.id}`}>View all</a>
              {h.readyToPutOut > 0 && <a class="btn" href={`/categories/${h.id}/state?to=out`}>Put out ({h.readyToPutOut})</a>}
              {h.out > 0 && <a class="btn" href={`/categories/${h.id}/state?to=away`}>Put away ({h.out})</a>}
            </p>
          </section>
        ))
      )}
    </Layout>,
  );
});
