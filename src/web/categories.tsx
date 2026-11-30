import { Hono } from "hono";
import { parseCategoryForm, type FieldErrors } from "../domain/schemas";
import type { CategoryWithCount } from "../domain/types";
import type { AppEnv } from "../env";
import { createCategory, deleteCategory, getCategory, listCategories, updateCategory, type SaveResult } from "../repo/categories";
import { Layout } from "./layout";

const idOf = (s: string) => {
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function KindSelect(props: { value: string }) {
  return (
    <select name="kind" aria-label="Kind">
      <option value="general" selected={props.value === "general"}>General</option>
      <option value="holiday" selected={props.value === "holiday"}>Holiday</option>
    </select>
  );
}

function CategoriesPage(props: { categories: CategoryWithCount[]; error?: string; draft?: { name: string; kind: string } }) {
  return (
    <Layout title="Categories">
      <h1>Categories</h1>
      {props.error && <div class="err">{props.error}</div>}
      <form method="post" action="/categories" class="row">
        <input type="text" name="name" value={props.draft?.name ?? ""} placeholder="New category (e.g. Christmas)" required maxlength={60} style="flex:1 1 12rem" />
        <KindSelect value={props.draft?.kind ?? "general"} />
        <button class="btn" type="submit">Add</button>
      </form>
      <h2>All categories</h2>
      {props.categories.length === 0 && <p class="muted">None yet.</p>}
      {props.categories.map((c) => (
        <form method="post" action={`/categories/${c.id}`} class="row" style="margin-bottom:.5rem">
          <input type="text" name="name" value={c.name} required maxlength={60} aria-label="Name" style="flex:1 1 10rem" />
          <KindSelect value={c.kind} />
          <button class="btn secondary" type="submit">Save</button>
          <a class="chip" href={`/items?category=${c.id}`}>{c.item_count} item{c.item_count === 1 ? "" : "s"}</a>
          <a class="btn secondary" href={`/categories/${c.id}/delete`}>Delete</a>
        </form>
      ))}
    </Layout>
  );
}

const messageFor = (r: Extract<SaveResult, { ok: false }>) =>
  r.error === "duplicate" ? "A category with that name already exists." : "Category not found.";

const firstError = (errors: FieldErrors) => Object.values(errors)[0] ?? "Invalid input";

export const categories = new Hono<AppEnv>();

categories.get("/categories", async (c) => c.html(<CategoriesPage categories={await listCategories(c.env.DB)} />));

categories.post("/categories", async (c) => {
  const fd = await c.req.formData();
  const parsed = parseCategoryForm(fd);
  const draft = { name: String(fd.get("name") ?? ""), kind: String(fd.get("kind") ?? "general") };
  if (!parsed.ok) return c.html(<CategoriesPage categories={await listCategories(c.env.DB)} error={firstError(parsed.errors)} draft={draft} />, 422);
  const r = await createCategory(c.env.DB, parsed.value);
  if (!r.ok) return c.html(<CategoriesPage categories={await listCategories(c.env.DB)} error={messageFor(r)} draft={draft} />, 409);
  return c.redirect("/categories", 303);
});

categories.post("/categories/:id", async (c) => {
  const id = idOf(c.req.param("id"));
  if (!id) return c.notFound();
  const parsed = parseCategoryForm(await c.req.formData());
  if (!parsed.ok) return c.html(<CategoriesPage categories={await listCategories(c.env.DB)} error={firstError(parsed.errors)} />, 422);
  const r = await updateCategory(c.env.DB, id, parsed.value);
  if (!r.ok) return c.html(<CategoriesPage categories={await listCategories(c.env.DB)} error={messageFor(r)} />, r.error === "duplicate" ? 409 : 404);
  return c.redirect("/categories", 303);
});

categories.get("/categories/:id/delete", async (c) => {
  const id = idOf(c.req.param("id"));
  const cat = id ? await getCategory(c.env.DB, id) : null;
  if (!cat) return c.notFound();
  return c.html(
    <Layout title="Delete category">
      <h1>Delete “{cat.name}”?</h1>
      <p>
        {cat.item_count === 0
          ? "No items use this category."
          : `${cat.item_count} item${cat.item_count === 1 ? " is" : "s are"} in this category. They will be kept, but lose this category.`}
      </p>
      <form method="post" action={`/categories/${cat.id}/delete`} class="row">
        <button class="btn danger" type="submit">Delete category</button>
        <a class="btn secondary" href="/categories">Cancel</a>
      </form>
    </Layout>,
  );
});

categories.post("/categories/:id/delete", async (c) => {
  const id = idOf(c.req.param("id"));
  if (!id) return c.notFound();
  await deleteCategory(c.env.DB, id);
  return c.redirect("/categories", 303);
});
