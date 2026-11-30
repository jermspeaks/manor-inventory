import type { Child } from "hono/jsx";

// Palette from docs/colors.md: Pink Mist, Soft Linen, Sand, Wine Plum, Olive Leaf.
const css = `
:root {
  --pink: #d999b9; --linen: #ede7d9; --sand: #cdb975; --plum: #632b30; --olive: #345511;
  --bg: var(--linen); --fg: var(--plum); --accent: var(--olive); --muted: var(--sand); --hl: var(--pink);
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #2a1417; --fg: var(--linen); --accent: var(--sand); --muted: #8a7a45; --hl: var(--pink); }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif; }
header { display: flex; gap: 1rem; align-items: center; padding: .75rem 1rem; border-bottom: 2px solid var(--muted); }
header a { color: var(--accent); font-weight: 600; text-decoration: none; }
main { max-width: 56rem; margin: 0 auto; padding: 1rem; }
footer { max-width: 56rem; margin: 0 auto; padding: 1rem; font-size: .9rem; }
h1 { margin: .25rem 0 1rem; font-size: 1.5rem; }
a { color: var(--accent); }
.muted { opacity: .75; font-size: .9rem; }
.row { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; }
.card { display: block; padding: .75rem 1rem; margin: 0 0 .5rem; border: 1px solid var(--muted); border-radius: .5rem; text-decoration: none; color: inherit; }
.card strong { color: var(--accent); }
label { display: block; font-weight: 600; margin: .75rem 0 .25rem; }
input[type=text], input[type=search], select, textarea { width: 100%; padding: .6rem; font: inherit; color: inherit; background: transparent; border: 1px solid var(--muted); border-radius: .4rem; }
textarea { min-height: 7rem; }
.btn { display: inline-block; padding: .6rem 1rem; font: inherit; font-weight: 600; color: var(--bg); background: var(--accent); border: 0; border-radius: .4rem; text-decoration: none; cursor: pointer; }
.btn.secondary { background: transparent; color: var(--accent); border: 1px solid var(--accent); }
.btn.danger { background: var(--fg); }
.err { color: var(--fg); background: var(--hl); padding: .5rem .75rem; border-radius: .4rem; margin: .5rem 0; }
.chips { display: flex; flex-wrap: wrap; gap: .5rem; }
.chips label { display: inline-flex; gap: .35rem; align-items: center; margin: 0; padding: .35rem .6rem; border: 1px solid var(--muted); border-radius: 2rem; font-weight: 400; }
.chip { display: inline-block; padding: .1rem .6rem; border: 1px solid var(--muted); border-radius: 2rem; font-size: .85rem; text-decoration: none; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: .25rem 1rem; }
dt { font-weight: 600; }
dd { margin: 0; }
.pre { white-space: pre-wrap; }
fieldset { border: 1px solid var(--muted); border-radius: .5rem; margin: 1rem 0; padding: 0 1rem 1rem; }
legend { font-weight: 700; padding: 0 .4rem; }
label.check { display: flex; gap: .5rem; align-items: center; font-weight: 400; }
.notice { background: var(--accent); color: var(--bg); padding: .5rem .75rem; border-radius: .4rem; margin: .5rem 0; }
.chip.out { background: var(--hl); color: var(--plum); border-color: var(--hl); font-weight: 600; }
.pickrow { display: flex; gap: .5rem; align-items: flex-start; }
.pickrow input { margin-top: 1.1rem; width: 1.2rem; height: 1.2rem; }
.pickrow .card { flex: 1; }
.bulkbar { margin-bottom: .5rem; }
.qrbox { display: inline-block; background: #fff; padding: .25rem; border-radius: .4rem; margin: 0; line-height: 0; }
/* Labels are always black on white and sized in inches so they print at a predictable size. */
.labels { display: grid; gap: .5rem; grid-template-columns: repeat(auto-fill, minmax(var(--lw, 2.5in), max-content)); }
.labels.single { display: block; }
.label { background: #fff; color: #000; border: 1px dashed #777; padding: .1in; display: flex; flex-direction: column; gap: .05in; break-inside: avoid; page-break-inside: avoid; }
.label .qr { display: block; width: 100%; height: auto; }
.label .ltext { display: flex; flex-direction: column; line-height: 1.15; overflow-wrap: anywhere; }
.label .ltext code { font-size: .7em; opacity: .75; }
.label.sm { width: 1.75in; font-size: 9pt; } .label.md { width: 2.5in; font-size: 11pt; } .label.lg { width: 3.5in; font-size: 14pt; }
.labels:has(.sm) { --lw: 1.75in; } .labels:has(.lg) { --lw: 3.5in; }
@media print {
  header, footer, .noprint { display: none !important; }
  body { background: #fff; color: #000; }
  main { max-width: none; padding: 0; }
  .label { border: 1px dashed #aaa; }
  @page { margin: .4in; }
}
.photo { display: block; max-width: 100%; max-height: 28rem; margin: .5rem 0; border-radius: .5rem; border: 1px solid var(--muted); }
.card.withthumb { display: flex; gap: .75rem; align-items: center; }
.thumb { flex: none; width: 64px; height: 64px; object-fit: cover; border-radius: .4rem; background: var(--muted); }
.thumb.blank { display: block; opacity: .35; }
input[type=file] { width: 100%; padding: .5rem 0; font: inherit; }
.views { display: flex; gap: .5rem; justify-content: center; margin: .5rem 0 1rem; }
.views a { padding: .3rem .8rem; border: 1px solid var(--muted); border-radius: 2rem; text-decoration: none; }
.views a[aria-current=true] { background: var(--sand); color: var(--plum); font-weight: 600; }
.tabs { display: flex; gap: .5rem; margin-bottom: 1rem; }
.tabs a { flex: 1; text-align: center; padding: .6rem; border: 1px solid var(--accent); border-radius: .4rem; text-decoration: none; font-weight: 600; }
.tabs a[aria-current=page] { background: var(--accent); color: var(--bg); }
.floorplan { width: 100%; max-width: 30rem; height: auto; display: block; margin: 0 auto; }
.floorplan .room { cursor: pointer; }
.floorplan .room rect, .floorplan .room polygon { fill: transparent; stroke: var(--fg); stroke-width: 4; }
.floorplan .room.has rect, .floorplan .room.has polygon { fill: color-mix(in srgb, var(--hl) 40%, transparent); }
.floorplan .room.hl rect, .floorplan .room.hl polygon { stroke: var(--accent); stroke-width: 9; fill: color-mix(in srgb, var(--sand) 55%, transparent); }
.floorplan .room:hover rect, .floorplan .room:hover polygon, .floorplan .room:focus rect, .floorplan .room:focus polygon { stroke: var(--accent); }
.floorplan text { fill: var(--fg); font: 600 24px system-ui, sans-serif; text-anchor: middle; dominant-baseline: middle; pointer-events: none; }
.floorplan text.count { font-weight: 400; font-size: 20px; opacity: .8; }
.floorplan .room.empty text.count { opacity: .5; }
`;

export function Layout(props: { title: string; children?: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} · Manor</title>
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <header>
          <a href="/">Manor</a>
          <a href="/items">Items</a>
          <a href="/holidays">Holidays</a>
          <a href="/categories">Categories</a>
          <a href="/new">+ Add item</a>
        </header>
        <main>{props.children}</main>
        <footer class="noprint">
          <a href="/export.json">Export all data (JSON)</a>
        </footer>
      </body>
    </html>
  );
}
