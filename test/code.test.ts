import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, CODE_LENGTH, generateCode, isCode } from "../src/domain/code";

describe("item code", () => {
  it("has the right length and only unambiguous characters", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCode();
      expect(code).toHaveLength(CODE_LENGTH);
      expect([...code].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
      expect(isCode(code)).toBe(true);
    }
  });

  it("never uses look-alike characters", () => {
    for (const ch of "01ilo") expect(CODE_ALPHABET).not.toContain(ch);
  });

  it("does not collide in a large sample", () => {
    const seen = new Set(Array.from({ length: 5000 }, generateCode));
    expect(seen.size).toBe(5000);
  });

  it("isCode rejects bad input", () => {
    expect(isCode("")).toBe(false);
    expect(isCode("short")).toBe(false);
    expect(isCode("ABCDEFGHJK")).toBe(false);
    expect(isCode("../../etc/")).toBe(false);
  });
});
