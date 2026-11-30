import { objectKey, thumbKey } from "../domain/photo";

const webp = { httpMetadata: { contentType: "image/webp" } };

/** Stores the photo and its thumbnail. If the second write fails the first is removed. */
export async function putPhotos(bucket: R2Bucket, key: string, photo: ArrayBuffer, thumb: ArrayBuffer): Promise<void> {
  await bucket.put(objectKey(key), photo, webp);
  try {
    await bucket.put(objectKey(thumbKey(key)), thumb, webp);
  } catch (e) {
    await bucket.delete(objectKey(key)).catch(() => {});
    throw e;
  }
}

/** Removes a photo and its thumbnail. Best effort: a leftover object costs a few KB, a failed request costs the user. */
export async function deletePhotos(bucket: R2Bucket, key: string | null | undefined): Promise<void> {
  if (!key) return;
  await bucket.delete([objectKey(key), objectKey(thumbKey(key))]).catch(() => {});
}
