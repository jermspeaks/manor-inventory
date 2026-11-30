import { Hono } from "hono";
import { isPhotoName, objectKey } from "../domain/photo";
import type { AppEnv } from "../env";

export const photos = new Hono<AppEnv>();

/**
 * Serves a photo or thumbnail from the private bucket. Access has already authenticated the caller.
 * Each upload has a new key, so the response is immutable and browsers keep it for a year.
 */
photos.get("/photos/:name", async (c) => {
  const name = c.req.param("name");
  if (!isPhotoName(name)) return c.notFound();
  const obj = await c.env.PHOTOS.get(objectKey(name));
  if (!obj) return c.notFound();

  const headers = new Headers();
  headers.set("Content-Type", "image/webp");
  headers.set("ETag", obj.httpEtag);
  headers.set("Cache-Control", "private, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  if (c.req.header("If-None-Match") === obj.httpEtag) return new Response(null, { status: 304, headers });
  return new Response(obj.body, { headers });
});
