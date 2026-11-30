/** Largest accepted full-size photo. The browser aims lower (about 100 to 200 KB). */
export const MAX_PHOTO_BYTES = 300 * 1024;
/** Largest accepted list thumbnail. */
export const MAX_THUMB_BYTES = 40 * 1024;

/** A WebP file is a RIFF container: "RIFF" <size> "WEBP". Checks the magic bytes only. */
export function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const tag = (o: number, s: string) => [...s].every((ch, i) => bytes[o + i] === ch.charCodeAt(0));
  return tag(0, "RIFF") && tag(8, "WEBP");
}

const KEY_RE = /^[2-9a-hj-km-np-z]{10}-[a-z0-9]{8}\.webp$/;
const NAME_RE = /^[2-9a-hj-km-np-z]{10}-[a-z0-9]{8}(-t)?\.webp$/;

/** A new unique key for an item's photo. A new key per upload means caches never serve a stale photo. */
export function newPhotoKey(code: string): string {
  const rand = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => "23456789abcdefghjkmnpqrstuvwxyz"[b % 31]).join("");
  return `${code}-${rand}.webp`;
}

/** The thumbnail lives next to the photo: `<key>.webp` becomes `<key>-t.webp`. */
export function thumbKey(photoKey: string): string {
  return photoKey.replace(/\.webp$/, "-t.webp");
}

export const isPhotoKey = (s: string) => KEY_RE.test(s);
/** Valid request name for /photos/:name (photo or thumbnail). Rejects anything that could escape the prefix. */
export const isPhotoName = (s: string) => NAME_RE.test(s);

/** R2 object key for a photo name. All photos live under one prefix. */
export const objectKey = (name: string) => `items/${name}`;
