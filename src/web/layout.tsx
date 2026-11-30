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
          <a href="/categories">Categories</a>
        </header>
        <main>{props.children}</main>
      </body>
    </html>
  );
}
