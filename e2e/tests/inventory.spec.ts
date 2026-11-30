import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { makePng, readQr } from "./helpers";

// One story, in order, against a fresh database: a Christmas wreath from first entry to deletion.
test.describe.configure({ mode: "serial" });

const PHOTO = join(import.meta.dirname, "..", ".state", "fixtures", "wreath.png");
let code = "";
let photoSrc = "";

test.beforeAll(() => makePng(PHOTO, 1800, 1350)); // a big, noisy "phone photo"

const codeFrom = (page: Page) => page.url().split("/i/")[1];

test("the home page is the first-floor plan with every room on it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("nav.tabs").getByRole("link", { name: "First floor" })).toHaveAttribute("aria-current", "page");
  for (const room of ["Foyer", "Living Room", "Tea Room", "Kitchen", "Dining Room", "Bedroom", "Restroom", "Hallway", "Front Yard", "Garage", "Backyard"]) {
    await expect(page.locator("svg.floorplan")).toContainText(room);
  }
  await page.locator("nav.tabs").getByRole("link", { name: "Second floor" }).click();
  await expect(page.locator("svg.floorplan")).toContainText("Guest Bedroom");
  await expect(page.locator("svg.floorplan")).toContainText("Hallway");
  await page.locator("nav.tabs").getByRole("link", { name: "Basement" }).click();
  await expect(page.locator("#room-basement")).toContainText("0 items");
});

test("create a holiday category", async ({ page }) => {
  await page.goto("/categories");
  await page.getByPlaceholder("New category").fill("Christmas");
  await page.locator("form[action='/categories'] select[name=kind]").selectOption("holiday");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.locator("input[name=name][value=Christmas]")).toBeVisible();
});

test("add an item with a big photo: it is shrunk to WebP in the browser", async ({ page }) => {
  await page.goto("/new");
  await page.fill("#name", "Christmas wreath");
  await page.selectOption("#storage_room_id", { label: "Basement" });
  await page.fill("#storage_spot", "blue bin");
  await page.selectOption("#display_room_id", { label: "Foyer" });
  await page.fill("#display_spot", "front door");
  await page.getByLabel("Christmas").check();
  await page.fill("#description", "Pine with a red ribbon");

  await page.setInputFiles("#photo-input", PHOTO);
  await expect(page.locator("#photo-status")).toContainText("Photo ready", { timeout: 30_000 });
  const files = await page.evaluate(() => {
    const p = (document.getElementById("photo-input") as HTMLInputElement).files![0];
    const t = (document.getElementById("thumb-input") as HTMLInputElement).files![0];
    return { photo: [p.type, p.size], thumb: [t.type, t.size] };
  });
  expect(files.photo[0]).toBe("image/webp");
  expect(files.photo[1] as number).toBeLessThanOrEqual(300 * 1024);
  expect(files.thumb[0]).toBe("image/webp");
  expect(files.thumb[1] as number).toBeLessThanOrEqual(40 * 1024);

  await Promise.all([page.waitForURL(/\/i\/[2-9a-hj-km-np-z]{10}$/), page.click("#item-submit")]);
  code = codeFrom(page);

  await expect(page.getByRole("heading", { name: "Christmas wreath" })).toBeVisible();
  await expect(page.locator("dl")).toContainText("blue bin");
  await expect(page.locator("dl")).toContainText("front door");
  await expect(page.locator("dl")).toContainText("Christmas");
  await expect(page.getByText("Pine with a red ribbon")).toBeVisible();
  await expect(page.getByText("Put away", { exact: true }).first()).toBeVisible();

  // the photo is a real, small WebP no wider than 1600 px
  const img = page.locator("img.photo");
  photoSrc = (await img.getAttribute("src"))!;
  expect(photoSrc).toMatch(/^\/photos\/[2-9a-hj-km-np-z]{10}-[a-z0-9]{8}\.webp$/);
  const width = await img.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth));
  expect(width).toBeGreaterThan(0);
  expect(width).toBeLessThanOrEqual(1600);
  const res = await page.request.get(photoSrc);
  expect(res.headers()["content-type"]).toBe("image/webp");
  expect(res.headers()["cache-control"]).toContain("immutable");
  expect((await res.body()).length).toBeLessThanOrEqual(300 * 1024);
});

test("the item page QR code scans to the item's own address", async ({ page }) => {
  await page.goto(`/i/${code}`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  const decoded = await readQr(page.locator(".qrbox"));
  expect(decoded).toMatch(new RegExp(`/i/${code}$`));
  expect(decoded!.startsWith("http")).toBe(true);
});

test("put it out, and the floor plan follows it", async ({ page }) => {
  await page.goto(`/i/${code}`);
  await page.getByRole("button", { name: "Put out" }).click();
  await expect(page.getByText("Out on display")).toBeVisible();

  // "Right now" counts it in the Foyer ...
  await page.goto("/");
  await expect(page.locator("#room-first-foyer")).toContainText("1 item");
  // ... and "Storage" counts it in the basement
  await page.locator("nav.views").getByRole("link", { name: "Storage" }).click();
  await page.locator("nav.tabs").getByRole("link", { name: "Basement" }).click();
  await expect(page.locator("#room-basement")).toContainText("1 item");

  // tapping a room lists what is there
  await page.goto("/");
  await page.locator("#room-first-foyer").click();
  await expect(page).toHaveURL(/\/items\?room=first-foyer/);
  await expect(page.locator(".card", { hasText: "Christmas wreath" })).toBeVisible();
  await expect(page.locator(".card", { hasText: "Christmas wreath" })).toContainText("Out");
  await expect(page.locator(".card img.thumb")).toHaveAttribute("src", /-t\.webp$/);
});

test("the item page links back to the plan with its room highlighted", async ({ page }) => {
  await page.goto(`/i/${code}`);
  await page.getByRole("link", { name: "Show on floor plan" }).first().click();
  await expect(page.locator("a.room.hl")).toHaveCount(1);
});

test("search finds it by notes, spot, room and category", async ({ page }) => {
  for (const q of ["ribbon", "blue bin", "foyer", "christmas", "christmas basement"]) {
    await page.goto(`/items?q=${encodeURIComponent(q)}`);
    await expect(page.locator(".card", { hasText: "Christmas wreath" }), `search "${q}"`).toBeVisible();
  }
  await page.goto("/items?q=zebra");
  await expect(page.getByText("No items found.")).toBeVisible();
});

test("the holidays page shows where Christmas is, and puts it all away in one go", async ({ page }) => {
  await page.goto("/holidays");
  const card = page.locator("section.card", { hasText: "Christmas" });
  await expect(card).toContainText("1 item · 1 out · 0 put away");
  await expect(card).toContainText("Foyer");
  await card.getByRole("link", { name: /Put away \(1\)/ }).click();
  await page.getByRole("button", { name: "Put all away" }).click();
  await expect(page.getByText("Put away 1 item.")).toBeVisible();

  await page.goto("/holidays");
  await expect(page.locator("section.card", { hasText: "Christmas" })).toContainText("1 item · 0 out · 1 put away");
  await page.goto("/");
  await expect(page.locator("#room-first-foyer")).toContainText("0 items");
});

test("bulk: tick items and put them out, then away", async ({ page }) => {
  await page.goto("/items");
  await page.check("#select-all");
  await page.getByRole("button", { name: "Put out selected" }).click();
  await expect(page.getByText("Put out 1 item.")).toBeVisible();
  await page.check("#select-all");
  await page.getByRole("button", { name: "Put away selected" }).click();
  await expect(page.getByText("Put away 1 item.")).toBeVisible();
});

test("a printable label and a sheet, each with a scannable QR code", async ({ page }) => {
  await page.goto(`/i/${code}/label?size=md`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await expect(page.locator(".label")).toContainText("Christmas wreath");
  await expect(page.locator(".label")).toContainText("blue bin");
  expect(await readQr(page.locator(".label .qr"))).toMatch(new RegExp(`/i/${code}$`));

  await page.goto("/items");
  await page.check("#select-all");
  await page.getByRole("button", { name: "Print labels for selected" }).click();
  await expect(page).toHaveURL(/\/labels\?/);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await expect(page.locator(".label")).toHaveCount(1);

  await page.emulateMedia({ media: "print" });
  await expect(page.locator("header")).toBeHidden();
  await expect(page.locator(".label")).toBeVisible();
});

test("edit the item: rename it and remove the photo", async ({ page }) => {
  await page.goto(`/i/${code}/edit`);
  await expect(page.getByAltText("Current photo")).toBeVisible();
  await page.fill("#name", "Front door wreath");
  await page.getByLabel("Remove the current photo").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(new RegExp(`/i/${code}$`)); // same code after a rename
  await expect(page.getByRole("heading", { name: "Front door wreath" })).toBeVisible();
  await expect(page.locator("img.photo")).toHaveCount(0);
  expect((await page.request.get(photoSrc)).status()).toBe(404); // the file is really gone
});

test("validation errors keep what you typed", async ({ page }) => {
  await page.goto("/new");
  await page.fill("#description", "keep me");
  await page.evaluate(() => document.querySelector("form")!.setAttribute("novalidate", "")); // bypass the browser's own check
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("Name is required")).toBeVisible();
  await expect(page.locator("#description")).toHaveValue("keep me");
});

test("the export contains the item", async ({ page }) => {
  const res = await page.request.get("/export.json");
  expect(res.headers()["content-disposition"]).toContain("attachment");
  const data = await res.json();
  const item = data.items.find((i: { code: string }) => i.code === code);
  expect(item).toMatchObject({ name: "Front door wreath", categories: ["Christmas"], photo: null, isDisplayed: false });
  expect(data.rooms.length).toBeGreaterThanOrEqual(24);
});

test("delete the item: confirm page first, then it is gone", async ({ page }) => {
  await page.goto(`/i/${code}`);
  await page.getByRole("link", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: /Delete “Front door wreath”\?/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete item" }).click();
  await expect(page).toHaveURL(/\/items$/);
  expect((await page.request.get(`/i/${code}`)).status()).toBe(404);
  await page.goto("/?floor=basement");
  await expect(page.locator("#room-basement")).toContainText("0 items");
});

test("pages work on a phone-sized screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  for (const path of ["/", "/items", "/new", "/categories", "/holidays"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} should not scroll sideways`).toBeLessThanOrEqual(0);
  }
});

test("an unknown page is a friendly 404 with navigation", async ({ page }) => {
  const res = await page.goto("/no/such/page");
  expect(res!.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Back to the floor plan" })).toBeVisible();
});
