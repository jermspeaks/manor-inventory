import { Hono, type Context } from "hono";
import { generateCode, isCode } from "../domain/code";
import { newPhotoKey, thumbKey } from "../domain/photo";
import { FLOORS } from "../domain/rooms";
import { parseItemForm, type FieldErrors, type ItemInput } from "../domain/schemas";
import { currentPlace, type Category, type ItemDetail, type Room } from "../domain/types";
import type { AppEnv } from "../env";
import { listCategories } from "../repo/categories";
import {
  MAX_BULK,
  PAGE_SIZE,
  createItem,
  deleteItem,
  getItem,
  getPhotoKey,
  listItems,
  setDisplayed,
  updateItem,
} from "../repo/items";
import { deletePhotos, putPhotos } from "../repo/photos";
import { listRooms } from "../repo/rooms";
import { parseItemFilters } from "./filters";
import { Layout } from "./layout";
import { photoClientScript } from "./photoClient";
import { readPhotoUpload } from "./photoUpload";

export const FLOOR_LABEL: Record<string, string> = { basement: "Basement", first: "First floor", second: "Second floor" };

interface FormValues {
  name: string;
  description: string;
  storageRoomId: number | null;
  storageSpot: string;
  displayRoomId: number | null;
  displaySpot: string;
  isDisplayed: boolean;
  categoryIds: number[];
}

const emptyValues: FormValues = {
  name: "",
  description: "",
  storageRoomId: null,
  storageSpot: "",
  displayRoomId: null,
  displaySpot: "",
  isDisplayed: false,
  categoryIds: [],
};

function valuesFromItem(item: ItemDetail): FormValues {
  return {
    name: item.name,
    description: item.description ?? "",
    storageRoomId: item.storage_room_id,
    storageSpot: item.storage_spot ?? "",
    displayRoomId: item.display_room_id,
    displaySpot: item.display_spot ?? "",
    isDisplayed: item.is_displayed === 1,
    categoryIds: item.categories.map((c) => c.id),
  };
}

const positiveInt = (v: unknown) => {
  const n = Number(v);
  return typeof v === "string" && Number.isInteger(n) && n > 0 ? n : null;
};

function valuesFromForm(fd: FormData): FormValues {
  const s = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  return {
    name: s("name"),
    description: s("description"),
    storageRoomId: positiveInt(fd.get("storage_room_id")),
    storageSpot: s("storage_spot"),
    displayRoomId: positiveInt(fd.get("display_room_id")),
    displaySpot: s("display_spot"),
    isDisplayed: s("is_displayed") === "1",
    categoryIds: fd.getAll("category_id").map(Number).filter((n) => Number.isInteger(n) && n > 0),
  };
}

function RoomSelect(props: { id: string; rooms: Room[]; selected: number | null; blank: string; required?: boolean; bySlug?: string }) {
  return (
    <select id={props.id} name={props.id} required={props.required}>
      <option value="">{props.blank}</option>
      {FLOORS.map((floor) => (
        <optgroup label={FLOOR_LABEL[floor]}>
          {props.rooms
            .filter((r) => r.floor === floor)
            .map((r) => (
              <option value={props.bySlug ? r.slug : String(r.id)} selected={props.selected === r.id}>
                {r.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

function ItemForm(props: {
  action: string;
  submit: string;
  cancel: string;
  values: FormValues;
  errors: FieldErrors;
  rooms: Room[];
  categories: Category[];
  /** The item's current photo, when editing. */
  photoKey?: string | null;
}) {
  const { values: v, errors: e } = props;
  return (
    <form method="post" action={props.action} enctype="multipart/form-data">
      {e.form && <div class="err">{e.form}</div>}
      <label for="name">Name</label>
      <input type="text" id="name" name="name" value={v.name} required maxlength={120} />
      {e.name && <div class="err">{e.name}</div>}

      <fieldset>
        <legend>Photo (optional)</legend>
        {props.photoKey && <img class="photo" src={`/photos/${props.photoKey}`} alt="Current photo" />}
        <input type="file" id="photo-input" name="photo" accept="image/*" />
        <input type="file" id="thumb-input" name="thumb" hidden />
        <img id="photo-preview" class="photo" alt="New photo preview" hidden />
        <p id="photo-status" class="muted">Photos are shrunk to WebP on this device before upload.</p>
        {e.photo && <div class="err">{e.photo}</div>}
        {props.photoKey && (
          <label class="check">
            <input type="checkbox" name="remove_photo" value="1" /> Remove the current photo
          </label>
        )}
      </fieldset>

      <fieldset>
        <legend>Where it is stored</legend>
        <label for="storage_room_id">Room</label>
        <RoomSelect id="storage_room_id" rooms={props.rooms} selected={v.storageRoomId} blank="Choose a room…" required />
        {e.storageRoomId && <div class="err">{e.storageRoomId}</div>}
        <label for="storage_spot">Spot (optional)</label>
        <input type="text" id="storage_spot" name="storage_spot" value={v.storageSpot} maxlength={120} placeholder="top shelf, blue bin…" />
        {e.storageSpot && <div class="err">{e.storageSpot}</div>}
      </fieldset>

      <fieldset>
        <legend>Where it is displayed (optional)</legend>
        <label for="display_room_id">Room</label>
        <RoomSelect id="display_room_id" rooms={props.rooms} selected={v.displayRoomId} blank="Not displayed anywhere" />
        {e.displayRoomId && <div class="err">{e.displayRoomId}</div>}
        <label for="display_spot">Spot (optional)</label>
        <input type="text" id="display_spot" name="display_spot" value={v.displaySpot} maxlength={120} placeholder="mantel, front door, north wall…" />
        {e.displaySpot && <div class="err">{e.displaySpot}</div>}
        <label class="check">
          <input type="checkbox" name="is_displayed" value="1" checked={v.isDisplayed} />
          It is out on display right now
        </label>
      </fieldset>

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
      {e.categoryIds && <div class="err">{e.categoryIds}</div>}

      <label for="description">Notes</label>
      <textarea id="description" name="description" maxlength={2000}>
        {v.description}
      </textarea>
      {e.description && <div class="err">{e.description}</div>}

      <p class="row">
        <button class="btn" type="submit" id="item-submit">
          {props.submit}
        </button>
        <a class="btn secondary" href={props.cancel}>
          Cancel
        </a>
      </p>
      <script dangerouslySetInnerHTML={{ __html: photoClientScript }} />
    </form>
  );
}

/** Rejects room or category ids that do not exist (D1 enforces foreign keys, but a friendly error beats a 500). */
function checkRefs(input: ItemInput, rooms: Room[], categories: Category[]): FieldErrors {
  const errors: FieldErrors = {};
  if (!rooms.some((r) => r.id === input.storageRoomId)) errors.storageRoomId = "Pick where it is stored";
  if (input.displayRoomId !== null && !rooms.some((r) => r.id === input.displayRoomId)) errors.displayRoomId = "Unknown room";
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

/** "away:5:1" -> a sentence. Only numbers are read from the URL, never text. */
function noticeText(raw: string | undefined): string | null {
  const m = /^(out|away):(\d{1,3}):(\d{1,3})$/.exec(raw ?? "");
  if (!m) return null;
  const [, action, changed, skipped] = m;
  const n = Number(changed);
  const base = `${action === "out" ? "Put out" : "Put away"} ${n} item${n === 1 ? "" : "s"}.`;
  return Number(skipped) > 0 ? `${base} ${skipped} skipped: no display place set.` : base;
}

export const items = new Hono<AppEnv>();

items.get("/items", async (c) => {
  const { q, categoryIds, sort, page, room, at, state, search } = parseItemFilters(c.req.url);

  const [result, rooms, categories] = await Promise.all([
    listItems(c.env.DB, { room, at, state, categoryIds, q: search, sort, page }),
    listRooms(c.env.DB),
    listCategories(c.env.DB),
  ]);

  const query = (p: number) => {
    const u = new URLSearchParams();
    if (room) u.set("room", room);
    if (room && at !== "any") u.set("at", at);
    if (state) u.set("state", state);
    for (const id of categoryIds) u.append("category", String(id));
    if (search) u.set("q", search);
    if (sort !== "updated") u.set("sort", sort);
    if (p > 1) u.set("page", String(p));
    return u.toString();
  };
  const link = (p: number) => (query(p) ? `/items?${query(p)}` : "/items");
  const back = link(result.page);
  const notice = noticeText(q.notice);
  const roomName = rooms.find((r) => r.slug === room)?.name;

  return c.html(
    <Layout title="Items">
      <h1>Items{roomName ? ` · ${roomName}` : ""}</h1>
      {notice && <div class="notice">{notice}</div>}
      <form method="get" action="/items">
        <div class="row">
          <input type="search" name="q" value={search ?? ""} placeholder="Search name, notes, room, spot, category" style="flex:1 1 12rem" />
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
          <select name="at" aria-label="Which place">
            <option value="any" selected={at === "any"}>Stored or displayed</option>
            <option value="now" selected={at === "now"}>Right now</option>
            <option value="storage" selected={at === "storage"}>Stored there</option>
            <option value="display" selected={at === "display"}>Displayed there</option>
          </select>
          <select name="state" aria-label="State">
            <option value="" selected={!state}>Out or stored</option>
            <option value="out" selected={state === "out"}>Out on display</option>
            <option value="stored" selected={state === "stored"}>Put away</option>
          </select>
          <select name="sort" aria-label="Sort">
            <option value="updated" selected={sort === "updated"}>Recently updated</option>
            <option value="created" selected={sort === "created"}>Recently added</option>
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
        <form method="post" action="/items/bulk" id="bulk">
          <input type="hidden" name="back" value={back} />
          <div class="row bulkbar">
            <label class="check"><input type="checkbox" id="select-all" /> Select all</label>
            <button class="btn secondary" type="submit" name="action" value="away">Put away selected</button>
            <button class="btn secondary" type="submit" name="action" value="out">Put out selected</button>
            <button class="btn secondary" type="submit" formaction="/labels" formmethod="get">Print labels for selected</button>
          </div>
          {result.items.map((it) => {
            const place = currentPlace(it);
            return (
              <div class="pickrow">
                <input type="checkbox" name="code" value={it.code} aria-label={`Select ${it.name}`} />
                <a class="card withthumb" href={`/i/${it.code}`}>
                  {it.photo_key ? (
                    <img class="thumb" src={`/photos/${thumbKey(it.photo_key)}`} alt="" loading="lazy" width="64" height="64" />
                  ) : (
                    <span class="thumb blank" aria-hidden="true" />
                  )}
                  <span>
                  <strong>{it.name}</strong> {place.out ? <span class="chip out">Out</span> : <span class="chip">Stored</span>}
                  <div class="muted">
                    {FLOOR_LABEL[place.floor]} · {place.room}
                    {place.spot ? ` · ${place.spot}` : ""}
                  </div>
                  </span>
                </a>
              </div>
            );
          })}
          <script
            dangerouslySetInnerHTML={{
              __html: `document.getElementById('select-all').addEventListener('change',function(e){document.querySelectorAll('#bulk input[name=code]').forEach(function(b){b.checked=e.target.checked})})`,
            }}
          />
          <p class="muted">Select up to {MAX_BULK} items. Putting out needs a display place; items without one are skipped.</p>
        </form>
      )}

      <p class="row">
        {result.items.length > 0 && <a class="btn secondary" href={`/labels${query(result.page) ? `?${query(result.page)}` : ""}`}>Print labels for this page</a>}
        {result.page > 1 && <a class="btn secondary" href={link(result.page - 1)}>← Previous</a>}
        {result.hasNext && <a class="btn secondary" href={link(result.page + 1)}>Next →</a>}
        <span class="muted">Page {result.page} · {PAGE_SIZE} per page</span>
      </p>
    </Layout>,
  );
});

items.post("/items/bulk", async (c) => {
  const fd = await c.req.formData();
  const action = fd.get("action") === "out" ? "out" : "away";
  const codes = fd.getAll("code").filter((v): v is string => typeof v === "string" && isCode(v));
  // Redirect only into our own item list. Resolve the address first and check the result: a string check on the
  // raw value is not enough ("/items/..//evil.example" starts with /items but resolves to //evil.example).
  const resolved = new URL(String(fd.get("back") ?? "/items"), "http://placeholder.invalid");
  const url = resolved.host === "placeholder.invalid" && resolved.pathname === "/items" ? resolved : new URL("/items", "http://placeholder.invalid");
  const { changed, skipped } = await setDisplayed(c.env.DB, codes, action === "out", c.get("user"));
  url.searchParams.set("notice", `${action}:${Math.min(changed, 999)}:${Math.min(skipped, 999)}`);
  return c.redirect(`${url.pathname}${url.search}`, 303);
});

items.get("/new", async (c) => {
  const [rooms, categories] = await Promise.all([listRooms(c.env.DB), listCategories(c.env.DB)]);
  const preset = rooms.find((r) => r.slug === c.req.query("room"));
  return c.html(
    <Layout title="Add item">
      <h1>Add item</h1>
      <ItemForm
        action="/items"
        submit="Add item"
        cancel="/items"
        values={{ ...emptyValues, storageRoomId: preset?.id ?? null }}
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
  const errors: FieldErrors = parsed.ok ? checkRefs(parsed.value, rooms, categories) : { ...parsed.errors };
  // Nothing is written until everything validates, so a rejected form leaves no orphan files.
  const upload = await readPhotoUpload(fd);
  if (upload.kind === "error") errors.photo = upload.message;
  if (!parsed.ok || Object.keys(errors).length > 0) {
    return c.html(
      <Layout title="Add item">
        <h1>Add item</h1>
        <ItemForm action="/items" submit="Add item" cancel="/items" values={valuesFromForm(fd)} errors={errors} rooms={rooms} categories={categories} />
      </Layout>,
      422,
    );
  }

  const code = generateCode();
  let photoKey: string | null = null;
  if (upload.kind === "photo") {
    photoKey = newPhotoKey(code);
    await putPhotos(c.env.PHOTOS, photoKey, upload.photo, upload.thumb);
  }
  try {
    await createItem(c.env.DB, parsed.value, c.get("user"), { code, photoKey });
  } catch (e) {
    await deletePhotos(c.env.PHOTOS, photoKey); // do not leave a photo with no item
    throw e;
  }
  return c.redirect(`/i/${code}`, 303);
});

items.get("/i/:code", async (c) => {
  const code = c.req.param("code");
  const item = isCode(code) ? await getItem(c.env.DB, code) : null;
  if (!item) return notFound(c);
  const out = item.is_displayed === 1;
  return c.html(
    <Layout title={item.name}>
      <h1>{item.name}</h1>
      <p>{out ? <span class="chip out">Out on display</span> : <span class="chip">Put away</span>}</p>
      {item.photo_key && <img class="photo" src={`/photos/${item.photo_key}`} alt={item.name} />}
      <dl>
        <dt>Stored</dt>
        <dd>
          {FLOOR_LABEL[item.storage_floor]} · <a href={`/items?room=${item.storage_room_slug}&at=storage`}>{item.storage_room_name}</a>
          {item.storage_spot ? ` · ${item.storage_spot}` : ""}{" "}
          <a class="chip" href={`/?room=${item.storage_room_slug}&view=storage`}>Show on floor plan</a>
        </dd>
        <dt>Displayed</dt>
        <dd>
          {item.display_room_slug ? (
            <>
              {FLOOR_LABEL[item.display_floor!]} · <a href={`/items?room=${item.display_room_slug}&at=display`}>{item.display_room_name}</a>
              {item.display_spot ? ` · ${item.display_spot}` : ""}{" "}
              <a class="chip" href={`/?room=${item.display_room_slug}&view=now`}>Show on floor plan</a>
            </>
          ) : (
            <span class="muted">No display place</span>
          )}
        </dd>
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
      <h2>QR code</h2>
      <p class="qrbox"><img src={`/i/${item.code}/qr.svg`} width="160" height="160" alt={`QR code for ${item.name}`} /></p>
      <p class="row">
        <a class="btn secondary" href={`/i/${item.code}/label`}>Print label</a>
        <a class="btn secondary" href={`/i/${item.code}/qr.svg`} download={`${item.code}.svg`}>Download QR (SVG)</a>
      </p>
      <p class="row">
        {out ? (
          <form method="post" action={`/i/${item.code}/state`}>
            <input type="hidden" name="action" value="away" />
            <button class="btn" type="submit">Put away</button>
          </form>
        ) : item.display_room_id ? (
          <form method="post" action={`/i/${item.code}/state`}>
            <input type="hidden" name="action" value="out" />
            <button class="btn" type="submit">Put out</button>
          </form>
        ) : null}
        <a class="btn secondary" href={`/i/${item.code}/edit`}>Edit</a>
        <a class="btn secondary" href={`/i/${item.code}/delete`}>Delete</a>
      </p>
    </Layout>,
  );
});

items.post("/i/:code/state", async (c) => {
  const code = c.req.param("code");
  if (!isCode(code)) return notFound(c);
  const fd = await c.req.formData();
  const out = fd.get("action") === "out";
  const { changed } = await setDisplayed(c.env.DB, [code], out, c.get("user"));
  if (changed === 0 && out) {
    return c.html(
      <Layout title="Cannot put out">
        <h1>Cannot put out</h1>
        <p>This item has no display place yet. <a href={`/i/${code}/edit`}>Edit it</a> and choose where it is displayed.</p>
      </Layout>,
      409,
    );
  }
  return c.redirect(`/i/${code}`, 303);
});

items.get("/i/:code/edit", async (c) => {
  const code = c.req.param("code");
  const item = isCode(code) ? await getItem(c.env.DB, code) : null;
  if (!item) return notFound(c);
  const [rooms, categories] = await Promise.all([listRooms(c.env.DB), listCategories(c.env.DB)]);
  return c.html(
    <Layout title={`Edit ${item.name}`}>
      <h1>Edit item</h1>
      <ItemForm action={`/i/${code}`} submit="Save" cancel={`/i/${code}`} values={valuesFromItem(item)} errors={{}} rooms={rooms} categories={categories} photoKey={item.photo_key} />
    </Layout>,
  );
});

items.post("/i/:code", async (c) => {
  const code = c.req.param("code");
  if (!isCode(code)) return notFound(c);
  const fd = await c.req.formData();
  const [rooms, categories] = await Promise.all([listRooms(c.env.DB), listCategories(c.env.DB)]);
  const parsed = parseItemForm(fd);
  const errors: FieldErrors = parsed.ok ? checkRefs(parsed.value, rooms, categories) : { ...parsed.errors };
  const upload = await readPhotoUpload(fd);
  if (upload.kind === "error") errors.photo = upload.message;
  const oldKey = await getPhotoKey(c.env.DB, code);
  if (!parsed.ok || Object.keys(errors).length > 0) {
    return c.html(
      <Layout title="Edit item">
        <h1>Edit item</h1>
        <ItemForm action={`/i/${code}`} submit="Save" cancel={`/i/${code}`} values={valuesFromForm(fd)} errors={errors} rooms={rooms} categories={categories} photoKey={oldKey} />
      </Layout>,
      422,
    );
  }

  // A new photo replaces the old one; "remove" clears it; otherwise the photo is kept.
  const removing = fd.get("remove_photo") === "1";
  let change = { set: false, key: null as string | null };
  if (upload.kind === "photo") {
    const key = newPhotoKey(code);
    await putPhotos(c.env.PHOTOS, key, upload.photo, upload.thumb);
    change = { set: true, key };
  } else if (removing) {
    change = { set: true, key: null };
  }

  let found: boolean;
  try {
    found = await updateItem(c.env.DB, code, parsed.value, c.get("user"), change);
  } catch (e) {
    if (change.key) await deletePhotos(c.env.PHOTOS, change.key);
    throw e;
  }
  if (!found) {
    if (change.key) await deletePhotos(c.env.PHOTOS, change.key);
    return notFound(c);
  }
  if (change.set) await deletePhotos(c.env.PHOTOS, oldKey); // only after the row points at the new photo
  return c.redirect(`/i/${code}`, 303);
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
  const photoKey = await getPhotoKey(c.env.DB, code);
  if (await deleteItem(c.env.DB, code)) await deletePhotos(c.env.PHOTOS, photoKey);
  return c.redirect("/items", 303);
});
