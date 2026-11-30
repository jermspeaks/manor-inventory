import QRCode from "qrcode";

/** Quiet zone around the code, in modules. The QR spec requires 4 for reliable scanning. */
const QUIET = 4;

/**
 * Renders `text` as a QR code SVG: black modules on a white background, medium error correction.
 * Always black on white, whatever the page theme, because scanners need the contrast.
 * Drawn from the raw module matrix (one path of horizontal runs) so the output has no dependency on a renderer.
 */
export function renderQrSvg(text: string): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const bits = qr.modules.data;
  const size = n + QUIET * 2;
  let d = "";
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!bits[y * n + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < n && bits[y * n + x]) x++;
      d += `M${start + QUIET} ${y + QUIET}h${x - start}v1h-${x - start}z`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><path fill="#000" d="${d}"/></svg>`
  );
}

/**
 * The origin to print on labels. Always https for a real host, even if the request reached the Worker over http
 * (as `wrangler dev` does), because a printed label cannot be reprinted; only localhost keeps http for local testing.
 */
export function publicOrigin(requestUrl: string): string {
  const { protocol, host, hostname } = new URL(requestUrl);
  const local = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  return `${local ? protocol : "https:"}//${host}`;
}

/** The URL a label's QR code encodes: the item's permanent page. */
export function itemUrl(origin: string, code: string): string {
  return `${origin}/i/${code}`;
}
