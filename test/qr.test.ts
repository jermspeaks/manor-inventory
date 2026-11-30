import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { itemUrl, publicOrigin, renderQrSvg } from "../src/domain/qr";
import { generateCode } from "../src/domain/code";

/** Rebuilds the pixel grid from our SVG's path and decodes it with an independent QR reader. */
function decode(svg: string, scale = 6): string | null {
  const size = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)![1]);
  const px = size * scale;
  const rgba = new Uint8ClampedArray(px * px * 4).fill(255); // white, opaque
  for (const m of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const [x, y, w] = [Number(m[1]), Number(m[2]), Number(m[3])];
    for (let yy = y * scale; yy < (y + 1) * scale; yy++)
      for (let xx = x * scale; xx < (x + w) * scale; xx++) {
        const i = (yy * px + xx) * 4;
        rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
      }
  }
  return jsQR(rgba, px, px)?.data ?? null;
}

describe("QR code", () => {
  it("round-trips: the SVG we emit decodes back to the item URL", () => {
    for (let i = 0; i < 25; i++) {
      const url = itemUrl("https://manor.05152024.xyz", generateCode());
      expect(decode(renderQrSvg(url))).toBe(url);
    }
  });

  it("is black on white with a quiet zone", () => {
    const svg = renderQrSvg("https://manor.05152024.xyz/i/2345678abc");
    expect(svg).toContain('fill="#fff"');
    expect(svg).toContain('fill="#000"');
    // Modules start at 4 (the quiet zone), never at the edge.
    const xs = [...svg.matchAll(/M(\d+) (\d+)h/g)].map((m) => Number(m[1]));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(4);
  });

  it("prints https for real hosts and keeps http only for localhost", () => {
    expect(publicOrigin("http://manor.05152024.xyz/i/x")).toBe("https://manor.05152024.xyz");
    expect(publicOrigin("https://manor.05152024.xyz/i/x")).toBe("https://manor.05152024.xyz");
    expect(publicOrigin("http://localhost:8787/i/x")).toBe("http://localhost:8787");
    expect(publicOrigin("http://127.0.0.1:8787/i/x")).toBe("http://127.0.0.1:8787");
  });
});
