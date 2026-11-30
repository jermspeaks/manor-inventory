import { describe, expect, it } from "vitest";
import { parseCategoryForm, parseItemForm } from "../src/domain/schemas";

const form = (pairs: [string, string][]) => {
  const fd = new FormData();
  for (const [k, v] of pairs) fd.append(k, v);
  return fd;
};

describe("parseItemForm", () => {
  it("trims, nulls blanks and dedupes categories", () => {
    const r = parseItemForm(form([["name", "  Wreath "], ["room_id", "3"], ["spot", " "], ["description", ""], ["category_id", "2"], ["category_id", "2"], ["category_id", "5"]]));
    expect(r).toEqual({ ok: true, value: { name: "Wreath", roomId: 3, spot: null, description: null, categoryIds: [2, 5] } });
  });

  it("requires a name and a room", () => {
    const r = parseItemForm(form([["name", "   "], ["room_id", ""]]));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.name).toBeTruthy();
      expect(r.errors.roomId).toBeTruthy();
    }
  });

  it("rejects an over-long name", () => {
    const r = parseItemForm(form([["name", "x".repeat(121)], ["room_id", "1"]]));
    expect(r.ok).toBe(false);
  });
});

describe("parseCategoryForm", () => {
  it("defaults kind to general and rejects unknown kinds", () => {
    expect(parseCategoryForm(form([["name", "Tools"]]))).toEqual({ ok: true, value: { name: "Tools", kind: "general" } });
    expect(parseCategoryForm(form([["name", "Tools"], ["kind", "nope"]])).ok).toBe(false);
  });
});
