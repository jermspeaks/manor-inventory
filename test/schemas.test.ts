import { describe, expect, it } from "vitest";
import { parseCategoryForm, parseItemForm } from "../src/domain/schemas";

const form = (pairs: [string, string][]) => {
  const fd = new FormData();
  for (const [k, v] of pairs) fd.append(k, v);
  return fd;
};

describe("parseItemForm", () => {
  it("trims, nulls blanks and dedupes categories", () => {
    const r = parseItemForm(form([["name", "  Wreath "], ["storage_room_id", "3"], ["storage_spot", " "], ["description", ""], ["category_id", "2"], ["category_id", "2"], ["category_id", "5"]]));
    expect(r).toEqual({
      ok: true,
      value: { name: "Wreath", storageRoomId: 3, storageSpot: null, displayRoomId: null, displaySpot: null, isDisplayed: false, description: null, categoryIds: [2, 5] },
    });
  });

  it("accepts a display place and the out flag", () => {
    const r = parseItemForm(form([["name", "Wreath"], ["storage_room_id", "1"], ["display_room_id", "4"], ["display_spot", "front door"], ["is_displayed", "1"]]));
    expect(r.ok && r.value).toMatchObject({ displayRoomId: 4, displaySpot: "front door", isDisplayed: true });
  });

  it("cannot be out without a display room", () => {
    const r = parseItemForm(form([["name", "Wreath"], ["storage_room_id", "1"], ["is_displayed", "1"]]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.displayRoomId).toContain("displayed");
  });

  it("rejects a display spot with no display room", () => {
    const r = parseItemForm(form([["name", "Wreath"], ["storage_room_id", "1"], ["display_spot", "mantel"]]));
    expect(r.ok).toBe(false);
  });

  it("requires a name and a storage room", () => {
    const r = parseItemForm(form([["name", "   "], ["storage_room_id", ""]]));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.name).toBeTruthy();
      expect(r.errors.storageRoomId).toBeTruthy();
    }
  });

  it("rejects an over-long name", () => {
    expect(parseItemForm(form([["name", "x".repeat(121)], ["storage_room_id", "1"]])).ok).toBe(false);
  });
});

describe("parseCategoryForm", () => {
  it("defaults kind to general and rejects unknown kinds", () => {
    expect(parseCategoryForm(form([["name", "Tools"]]))).toEqual({ ok: true, value: { name: "Tools", kind: "general" } });
    expect(parseCategoryForm(form([["name", "Tools"], ["kind", "nope"]])).ok).toBe(false);
  });
});
