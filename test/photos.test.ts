import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import type { Env } from "../src/env";
import { MAX_PHOTO_BYTES, MAX_THUMB_BYTES, isPhotoKey, isPhotoName, isWebp, newPhotoKey, thumbKey } from "../src/domain/photo";

const testEnv: Env = { ...(env as unknown as Env), ACCESS_JWT_OPTIONAL: "1" };

/** A minimal buffer with WebP magic bytes (the Worker only checks the header). */
function webp(size = 64): Uint8Array {
  const b = new Uint8Array(size);
  b.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  b.set([..."WEBP"].map((c) => c.charCodeAt(0)), 8);
  return b;
}
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0]);

const get = (path: string, headers: Record<string, string> = {}) => app.request(path, { headers }, testEnv);
const postForm = (path: string, fd: FormData) =>
  app.request(path, { method: "POST", body: fd, headers: { Origin: "http://localhost" } }, testEnv);

async function roomId(slug: string) {
  return (await testEnv.DB.prepare("SELECT id FROM rooms WHERE slug = ?").bind(slug).first<{ id: number }>())!.id;
}

async function itemForm(extra: Record<string, string> = {}, photo?: { photo?: Uint8Array; thumb?: Uint8Array }) {
  const fd = new FormData();
  fd.set("name", "Lamp");
  fd.set("storage_room_id", String(await roomId("basement")));
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  if (photo?.photo) fd.set("photo", new File([photo.photo], "photo.webp", { type: "image/webp" }));
  if (photo?.thumb) fd.set("thumb", new File([photo.thumb], "thumb.webp", { type: "image/webp" }));
  return fd;
}

const codeOf = (res: Response) => res.headers.get("location")!.replace("/i/", "");
const keyOf = async (code: string) =>
  (await testEnv.DB.prepare("SELECT photo_key FROM items WHERE code = ?").bind(code).first<{ photo_key: string | null }>())!.photo_key;
const objects = async () => (await testEnv.PHOTOS.list()).objects.map((o) => o.key);

async function clean() {
  await testEnv.DB.batch([testEnv.DB.prepare("DELETE FROM item_categories"), testEnv.DB.prepare("DELETE FROM items")]);
  const all = await objects();
  if (all.length) await testEnv.PHOTOS.delete(all);
}
beforeEach(clean);

describe("photo domain", () => {
  it("recognises WebP by its magic bytes", () => {
    expect(isWebp(webp())).toBe(true);
    expect(isWebp(png())).toBe(false);
    expect(isWebp(new Uint8Array(4))).toBe(false);
    const almost = webp();
    almost[8] = 0; // RIFF but not WEBP
    expect(isWebp(almost)).toBe(false);
  });

  it("makes unique, well-formed keys and matching thumbnail keys", () => {
    const a = newPhotoKey("2345678abc");
    expect(isPhotoKey(a)).toBe(true);
    expect(newPhotoKey("2345678abc")).not.toBe(a);
    expect(thumbKey(a)).toBe(a.replace(".webp", "-t.webp"));
    expect(isPhotoName(thumbKey(a))).toBe(true);
  });

  it("rejects names that could escape the photo prefix", () => {
    for (const bad of ["../x.webp", "items/abc.webp", "2345678abc-abcdefgh.png", "2345678abc-abcdefgh.webp/../x", "%2e%2e", ""]) {
      expect(isPhotoName(bad)).toBe(false);
    }
  });
});

describe("uploading a photo", () => {
  it("stores the photo and thumbnail, shows them, and serves them with long cache headers", async () => {
    const res = await postForm("/items", await itemForm({}, { photo: webp(200), thumb: webp(50) }));
    expect(res.status).toBe(303);
    const code = codeOf(res);
    const key = (await keyOf(code))!;
    expect(isPhotoKey(key)).toBe(true);
    expect((await objects()).sort()).toEqual([`items/${key}`, `items/${thumbKey(key)}`].sort());

    const page = await (await get(`/i/${code}`)).text();
    expect(page).toContain(`src="/photos/${key}"`);
    expect(await (await get("/items")).text()).toContain(`src="/photos/${thumbKey(key)}"`);

    const img = await get(`/photos/${key}`);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/webp");
    expect(img.headers.get("cache-control")).toContain("immutable");
    expect((await img.arrayBuffer()).byteLength).toBe(200);

    const etag = img.headers.get("etag")!;
    expect((await get(`/photos/${key}`, { "If-None-Match": etag })).status).toBe(304);
  });

  it("works without a photo", async () => {
    const res = await postForm("/items", await itemForm());
    expect(res.status).toBe(303);
    expect(await keyOf(codeOf(res))).toBeNull();
    expect(await objects()).toEqual([]);
  });

  it("rejects a non-WebP photo and writes nothing", async () => {
    const res = await postForm("/items", await itemForm({}, { photo: png(), thumb: webp() }));
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("must be a WebP image");
    expect(await objects()).toEqual([]);
    expect((await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM items").first<{ n: number }>())!.n).toBe(0);
  });

  it("rejects an oversize photo or thumbnail by size", async () => {
    const big = await postForm("/items", await itemForm({}, { photo: webp(MAX_PHOTO_BYTES + 1), thumb: webp() }));
    expect(big.status).toBe(422);
    expect(await big.text()).toContain("too large");
    const bigThumb = await postForm("/items", await itemForm({}, { photo: webp(), thumb: webp(MAX_THUMB_BYTES + 1) }));
    expect(bigThumb.status).toBe(422);
    expect(await objects()).toEqual([]);
  });

  it("asks for JavaScript when the thumbnail is missing", async () => {
    const res = await postForm("/items", await itemForm({}, { photo: webp() }));
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("JavaScript");
  });

  it("stores nothing when the item itself is invalid", async () => {
    const res = await postForm("/items", await itemForm({ name: "" }, { photo: webp(), thumb: webp() }));
    expect(res.status).toBe(422);
    expect(await objects()).toEqual([]);
  });

  it("treats an empty file input as no photo", async () => {
    const fd = await itemForm();
    fd.set("photo", new File([], "", { type: "application/octet-stream" }));
    fd.set("thumb", new File([], "", { type: "application/octet-stream" }));
    expect((await postForm("/items", fd)).status).toBe(303);
  });
});

describe("changing and removing a photo", () => {
  async function created() {
    const code = codeOf(await postForm("/items", await itemForm({}, { photo: webp(100), thumb: webp(30) })));
    return { code, key: (await keyOf(code))! };
  }

  it("replaces a photo and deletes the old objects", async () => {
    const { code, key } = await created();
    const fd = await itemForm({}, { photo: webp(150), thumb: webp(40) });
    expect((await postForm(`/i/${code}`, fd)).status).toBe(303);
    const next = (await keyOf(code))!;
    expect(next).not.toBe(key);
    expect((await objects()).sort()).toEqual([`items/${next}`, `items/${thumbKey(next)}`].sort());
    expect((await get(`/photos/${key}`)).status).toBe(404);
  });

  it("keeps the photo when the edit has no new file", async () => {
    const { code, key } = await created();
    expect((await postForm(`/i/${code}`, await itemForm({ name: "Renamed lamp" }))).status).toBe(303);
    expect(await keyOf(code)).toBe(key);
    expect(await objects()).toHaveLength(2);
  });

  it("removes the photo when asked", async () => {
    const { code } = await created();
    expect((await postForm(`/i/${code}`, await itemForm({ remove_photo: "1" }))).status).toBe(303);
    expect(await keyOf(code)).toBeNull();
    expect(await objects()).toEqual([]);
  });

  it("keeps the old photo and stores nothing new when the edit is invalid", async () => {
    const { code, key } = await created();
    const res = await postForm(`/i/${code}`, await itemForm({ name: "" }, { photo: webp(), thumb: webp() }));
    expect(res.status).toBe(422);
    expect(await keyOf(code)).toBe(key);
    expect(await objects()).toHaveLength(2);
  });

  it("shows the current photo and a remove option on the edit form", async () => {
    const { code, key } = await created();
    const html = await (await get(`/i/${code}/edit`)).text();
    expect(html).toContain(`src="/photos/${key}"`);
    expect(html).toContain("remove_photo");
    expect(html).toContain('enctype="multipart/form-data"');
  });

  it("deletes the photo objects when the item is deleted", async () => {
    const { code } = await created();
    const res = await app.request(`/i/${code}/delete`, { method: "POST", headers: { Origin: "http://localhost" } }, testEnv);
    expect(res.status).toBe(303);
    expect(await objects()).toEqual([]);
  });
});

describe("serving photos", () => {
  it("404s for missing, malformed or traversal names", async () => {
    expect((await get("/photos/2345678abc-abcdefgh.webp")).status).toBe(404);
    expect((await get("/photos/not-a-photo")).status).toBe(404);
    expect((await get("/photos/..%2Fsecret.webp")).status).toBe(404);
  });

  it("requires Access like every other route", async () => {
    const res = await app.request("/photos/2345678abc-abcdefgh.webp", {}, { ...testEnv, ACCESS_JWT_OPTIONAL: "", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" });
    expect(res.status).toBe(503);
  });
});
