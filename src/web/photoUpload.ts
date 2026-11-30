import { MAX_PHOTO_BYTES, MAX_THUMB_BYTES, isWebp } from "../domain/photo";

export type PhotoUpload =
  | { kind: "none" }
  | { kind: "photo"; photo: ArrayBuffer; thumb: ArrayBuffer }
  | { kind: "error"; message: string };

const isFile = (v: unknown): v is File => typeof v === "object" && v !== null && "size" in v && "arrayBuffer" in v;

async function readWebp(file: File, max: number, what: string): Promise<ArrayBuffer | string> {
  if (file.size > max) return `The ${what} is too large (${Math.ceil(file.size / 1024)} KB, limit ${Math.floor(max / 1024)} KB).`;
  const buf = await file.arrayBuffer();
  if (!isWebp(new Uint8Array(buf, 0, Math.min(12, buf.byteLength)))) return `The ${what} must be a WebP image.`;
  return buf;
}

/**
 * Reads and validates the optional `photo` and `thumb` form files. The browser converts both to WebP
 * before upload; the Worker never encodes images (the free plan's 10 ms CPU limit is too small). Size is checked
 * before the bytes are read.
 */
export async function readPhotoUpload(fd: FormData): Promise<PhotoUpload> {
  const photo = fd.get("photo");
  const thumb = fd.get("thumb");
  const hasPhoto = isFile(photo) && photo.size > 0;
  const hasThumb = isFile(thumb) && thumb.size > 0;
  if (!hasPhoto && !hasThumb) return { kind: "none" };
  if (!hasPhoto || !hasThumb)
    return { kind: "error", message: "The photo was not prepared. Turn on JavaScript (it shrinks photos to WebP) and choose it again." };

  const p = await readWebp(photo, MAX_PHOTO_BYTES, "photo");
  if (typeof p === "string") return { kind: "error", message: p };
  const t = await readWebp(thumb, MAX_THUMB_BYTES, "thumbnail");
  if (typeof t === "string") return { kind: "error", message: t };
  return { kind: "photo", photo: p, thumb: t };
}
