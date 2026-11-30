import { Hono, type Context } from "hono";
import { isCode } from "../domain/code";
import { FLOORS } from "../domain/rooms";
import { parseItemForm, type FieldErrors, type ItemInput } from "../domain/schemas";
import type { Category, ItemDetail, Room } from "../domain/types";
import type { AppEnv } from "../env";
import { listCategories } from "../repo/categories";
import { PAGE_SIZE, createItem, deleteItem, getItem, listItems, updateItem } from "../repo/items";
import { listRooms } from "../repo/rooms";
import { Layout } from "./layout";

export const FLOOR_LABEL: Record<string, string> = { basement: "Basement", first: "First floor", second: "Second floor" };

interface FormValues {
  name: string;
  description: string;
  spot: string;
  roomId: number | null;
  categoryIds: number[];
}

const emptyValues: FormValues = { name: "", description: "", spot: "", roomId: null, categoryIds: [] };

function valuesFromItem(item: ItemDetail): FormValues {
  return {
    name: item.name,
    description: item.description ?? "",
    spot: item.spot ?? "",
    roomId: item.room_id,
    categoryIds: item.categories.map((c) => c.id),
  };
}

function valuesFromForm(fd: FormData): FormValues {
  const s = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  const room = Number(s("room_id"));
  return {
    name: s("name"),
    description: s("description"),
    spot: s("spot"),
    roomId: Number.isInteger(room) && room > 0 ? room : null,
    categoryIds: fd.getAll("category_id").map(Number).filter((n) => Number.isInteger(n) && n > 0),
  };
}

function ItemForm(props: {
  action: string;
  submit: string;
  cancel: string;
  values: FormValues;
  errors: FieldErrors;
  rooms: Room[];
  categories: Category[];
}) {
  const { values: v, errors: e } = props;
  return (
    <form method="post" action={props.action}>
      {e.form && <div class="err">{e.form}</div>}
      <label for="name">Name</label>
      <input type="text" id="name" name="name" value={v.name} required maxlength={120} />
      {e.name && <div class="err">{e.name}</div>}

      <label for="room_id">Room</label>
      <select id="room_id" name="room_id" required>
        <option value="">Choose a room…</option>
        {FLOORS.map((floor) => (
          <optgroup label={FLOOR_LABEL[floor]}>
            {props.rooms
              .filter((r) => r.floor === floor)
              .map((r) => (
                <option value={String(r.id)} selected={v.roomId === r.id}>
                  {r.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      {e.roomId && <div class="err">{e.roomId}</div>}

      <label for="spot">Spot (optional)</label>
      <input type="text" id="spot" name="spot" value={v.spot} maxlength={120} placeholder="top shelf, blue bin…" />
      {e.spot && <div class="err">{e.spot}</div>}

      <label>Categories</label>
      {props.categories.length === 0 ? (
        <p class="muted">
          No categories yet. <a href="/categories">Create some</a>.
        </p>
      ) : (
        <div class="chips">
          {props.categories.map((c) => (
            <label>
              <input type="checkbox" name="category_id" value={String(c.id)} checked={v.categoryIds.includes(c.id)} />
              {c.name}
              {c.kind === "holiday" ? " 🎄" : ""}
            </label>
          ))}
        </div>
      )}

      <label for="description">Notes</label>
      <textarea id="description" name="description" maxlength={2000}>
        {v.description}
      </textarea>
      {e.description && <div class="err">{e.description}</div>}

      <p class="row">
        <button class="btn" type="submit">
          {props.submit}
        </button>
        <a class="btn secondary" href={props.cancel}>
          Cancel
        </a>
      </p>
    </form>
  );
}

/** Rejects room or category ids that do not exist (D1 enforces foreign keys, but a friendly error is better than a 500). */
function checkRefs(input: ItemInput, rooms: Room[], categories: Category[]): FieldErrors {
  const errors: FieldErrors = {};
  if (!rooms.some((r) => r.id === input.roomId)) errors.roomId = "Pick a room";
  if (input.categoryIds.some((id) => !categories.some((c) => c.id === id))) errors.categoryIds = "Unknown category";
  return errors;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const notFound = (c: Context<AppEnv, any>) =>
  c.html(
    <Layout title="Not found">
      <h1>Not found</h1>
      <p><a href="/items">Back to items</a></p>
    </Layout>,
    404,
  );

export const items = new Hono<AppEnv>();

items.get("/items", async (c) => {
  const q = c.req.query();
  const url = new URL(c.req.url);
  const categoryIds = url.searchParams.getAll("category").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const sort = q.sort === "name" ? "name" : "updated";
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const room = q.room || undefined;
  const search = (q.q ?? "").trim().slice(0, 100) || undefined;

  const [result, rooms, categories] = await Promise.all([
    listItems(c.env.DB, { room, categoryIds, q: search, sort, page }),
    listRooms(c.env.DB),
    listCategories(c.env.DB),
  ]);

  const link = (p: number) => {
    const u = new URLSearchParams();
    if (room) u.set("room", room);
    for (const id of categoryIds) u.append("category", String(id));
    if (search) u.set("q", search);
    if (sort !== "updated") u.set("sort", sort);
    if (p > 1) u.set("page", String(p));
    const qs = u.toString();
    return qs ? `/items?${qs}` : "/items";
  };

  return c.html(
    <Layout title="Items">
      <h1>Items</h1>
      <form method="get" action="/items">
        <div class="row">
          <input type="search" name="q" value={search ?? ""} placeholder="Search name or notes" style="flex:1 1 12rem" />
          <select name="room" aria-label="Room">
            <option value="">All rooms</option>
            {FLOORS.map((floor) => (
              <optgroup label={FLOOR_LABEL[floor]}>
                {rooms
                  .filter((r) => r.floor === floor)
                  .map((r) => (
                    <option value={r.slug} selected={room === r.slug}>
                      {r.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <select name="sort" aria-label="Sort">
            <option value="updated" selected={sort === "updated"}>Recently updated</option>
            <option value="name" selected={sort === "name"}>Name</option>
          </select>
        </div>
        {categories.length > 0 && (
          <div class="chips" style="margin:.5rem 0">
            {categories.map((cat) => (
              <label>
                <input type="checkbox" name="category" value={String(cat.id)} checked={categoryIds.includes(cat.id)} />
                {cat.name}
              </label>
            ))}
          </div>
        )}
        <p><button class="btn" type="submit">Filter</button> <a class="btn secondary" href="/items">Clear</a></p>
      </form>

      {result.items.length === 0 ? (
        <p class="muted">No items found.</p>
      ) : (
        result.items.map((it) => (
          <a class="card" href={`/i/${it.code}`}>
            <strong>{it.name}</strong>
            <div class="muted">
              {FLOOR_LABEL[it.floor]} · {it.room_name}
              {it.spot ? ` · ${it.spot}` : ""}
            </div>
          </a>
        ))
      )}

      <p class="row">
        {result.page > 1 && <a class="btn secondary" href={link(result.page - 1)}>← Previous</a>}
        {result.hasNext && <a class="btn secondary" href={link(result.page + 1)}>Next →</a>}
        <span class="muted">Page {result.page} · {PAGE_SIZE} per page</span>
      </p>
    </Layout>,
  );
});

items.get("/new", async (c) => {
  const [rooms, categories] = await Promise.all([listRooms(c.env.DB), listCategories(c.env.DB)]);
  const room = c.req.query("room");
  const preset = rooms.find((r) => r.slug === room);
  return c.html(
    <Layout title="Add item">
      <h1>Add item</h1>
      <ItemForm
        action="/items"
        submit="Add item"
        cancel="/items"
        values={{ ...emptyValues, roomId: preset?.id ?? null }}
        errors={{}}
        rooms={rooms}
        categories={categories}
      />
    </Layout>,
  );
});

items.post("/items", async (c) => {
  const fd = await c.req.formData();
  const [rooms, categories] = await Promise.all([listRooms(c.env.DB), listCategories(c.env.DB)]);
  const parsed = parseItemForm(fd);
  const errors = parsed.ok ? checkRefs(parsed.value, rooms, categories) : parsed.errors;
  if (!parsed.ok || Object.keys(errors).length > 0) {
    return c.html(
      <Layout title="Add item">
        <h1>Add item</h1>
        <ItemForm action="/items" submit="Add item" cancel="/items" values={valuesFromForm(fd)} errors={errors} rooms={rooms} categories={categories} />
      </Layout>,
      422,
    );
  }
  const code = await createItem(c.env.DB, parsed.value, c.get("user"));
  return c.redirect(`/i/${code}`, 303);
});

items.get("/i/:code", async (c) => {
  const code = c.req.param("code");
  const item = isCode(code) ? await getItem(c.env.DB, code) : null;
  if (!item) return notFound(c);
  return c.html(
    <Layout title={item.name}>
      <h1>{item.name}</h1>
      <dl>
        <dt>Room</dt>
        <dd>
          {FLOOR_LABEL[item.floor]} · <a href={`/items?room=${item.room_slug}`}>{item.room_name}</a>{" "}
          <a class="chip" href={`/?room=${item.room_slug}`}>Show on floor plan</a>
        </dd>
        {item.spot && (<><dt>Spot</dt><dd>{item.spot}</dd></>)}
        <dt>Categories</dt>
        <dd>
          {item.categories.length === 0 ? <span class="muted">None</span> : (
            <span class="chips">
              {item.categories.map((cat) => (
                <a class="chip" href={`/items?category=${cat.id}`}>{cat.name}</a>
              ))}
            </span>
          )}
        </dd>
        <dt>Code</dt>
        <dd><code>{item.code}</code></dd>
        <dt>Updated</dt>
        <dd class="muted">{item.updated_at} UTC{item.updated_by ? ` by ${item.updated_by}` : ""}</dd>
      </dl>
      {item.description && (<><h2>Notes</h2><p class="pre">{item.description}</p></>)}
      <p class="row">
        <a class="btn" href={`/i/${item.code}/edit`}>Edit</a>
        <a class="btn secondary" href={`/i/${item.code}/delete`}>Delete</a>
      </p>
    </Layout>,
  );
});

items.get("/i/:code/edit", async (c) => {
  const code = c.req.param("code");
  const item = isCode(code) ? await getItem(c.env.DB, code) : null;
  if (!item) return notFound(c);
  const [rooms, categories] = await Promise.all([listRooms(c.env.DB), listCategories(c.env.DB)]);
  return c.html(
    <Layout title={`Edit ${item.name}`}>
      <h1>Edit item</h1>
      <ItemForm action={`/i/${code}`} submit="Save" cancel={`/i/${code}`} values={valuesFromItem(item)} errors={{}} rooms={rooms} categories={categories} />
    </Layout>,
  );
});

items.post("/i/:code", async (c) => {
  const code = c.req.param("code");
  if (!isCode(code)) return notFound(c);
  const fd = await c.req.formData();
  const [rooms, categories] = await Promise.all([listRooms(c.env.DB), listCategories(c.env.DB)]);
  const parsed = parseItemForm(fd);
  const errors = parsed.ok ? checkRefs(parsed.value, rooms, categories) : parsed.errors;
  if (!parsed.ok || Object.keys(errors).length > 0) {
    return c.html(
      <Layout title="Edit item">
        <h1>Edit item</h1>
        <ItemForm action={`/i/${code}`} submit="Save" cancel={`/i/${code}`} values={valuesFromForm(fd)} errors={errors} rooms={rooms} categories={categories} />
      </Layout>,
      422,
    );
  }
  const found = await updateItem(c.env.DB, code, parsed.value, c.get("user"));
  return found ? c.redirect(`/i/${code}`, 303) : notFound(c);
});

items.get("/i/:code/delete", async (c) => {
  const code = c.req.param("code");
  const item = isCode(code) ? await getItem(c.env.DB, code) : null;
  if (!item) return notFound(c);
  return c.html(
    <Layout title="Delete item">
      <h1>Delete “{item.name}”?</h1>
      <p>This cannot be undone. Its QR code (<code>{item.code}</code>) stops working and is never reused.</p>
      <form method="post" action={`/i/${code}/delete`} class="row">
        <button class="btn danger" type="submit">Delete item</button>
        <a class="btn secondary" href={`/i/${code}`}>Cancel</a>
      </form>
    </Layout>,
  );
});

items.post("/i/:code/delete", async (c) => {
  const code = c.req.param("code");
  if (!isCode(code)) return notFound(c);
  await deleteItem(c.env.DB, code);
  return c.redirect("/items", 303);
});

