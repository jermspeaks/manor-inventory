import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === "" ? null : s));

export const itemInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Name is too long (120 max)"),
  description: optionalText(2000),
  spot: optionalText(120),
  roomId: z.coerce.number({ error: "Pick a room" }).int().positive("Pick a room"),
  categoryIds: z
    .array(z.coerce.number().int().positive())
    .max(50)
    .transform((ids) => [...new Set(ids)]),
});
export type ItemInput = z.infer<typeof itemInputSchema>;

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Name is too long (60 max)"),
  kind: z.enum(["general", "holiday"]),
});
export type CategoryInput = z.infer<typeof categoryInputSchema>;

export type FieldErrors = Record<string, string>;
export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

const str = (v: unknown) => (typeof v === "string" ? v : "");

function toErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

export function parseItemForm(fd: FormData): Parsed<ItemInput> {
  const r = itemInputSchema.safeParse({
    name: str(fd.get("name")),
    description: str(fd.get("description")),
    spot: str(fd.get("spot")),
    roomId: str(fd.get("room_id")),
    categoryIds: fd.getAll("category_id").map(str),
  });
  return r.success ? { ok: true, value: r.data } : { ok: false, errors: toErrors(r.error) };
}

export function parseCategoryForm(fd: FormData): Parsed<CategoryInput> {
  const r = categoryInputSchema.safeParse({ name: str(fd.get("name")), kind: str(fd.get("kind")) || "general" });
  return r.success ? { ok: true, value: r.data } : { ok: false, errors: toErrors(r.error) };
}
