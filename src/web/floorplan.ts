import type { Floor } from "../domain/rooms";
import basement from "../floorplans/basement.svg";
import first from "../floorplans/first.svg";
import second from "../floorplans/second.svg";

export const FLOORPLANS: Record<Floor, string> = { basement, first, second };

export interface RoomCount {
  slug: string;
  name: string;
  count: number;
}

const GROUP_RE = /<g class="room" id="room-([a-z0-9-]+)">([\s\S]*?)<\/g>/g;
const TEXT_POS_RE = /<text x="(-?\d+(?:\.\d+)?)" y="(-?\d+(?:\.\d+)?)"/;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Turns a floor's SVG into a tappable plan: each room group becomes a link to that room's items,
 * gets a "has" or "empty" class, an item count under its label, and "hl" when it is the highlighted room.
 * Shapes are not parsed, so a room may be any SVG shape as long as its group has a <text x y> label.
 */
export function renderFloorplan(svg: string, rooms: RoomCount[], highlight?: string, linkQuery = ""): string {
  const bySlug = new Map(rooms.map((r) => [r.slug, r]));
  return svg.replace(GROUP_RE, (whole, slug: string, inner: string) => {
    const room = bySlug.get(slug);
    if (!room) return whole;
    const pos = TEXT_POS_RE.exec(inner);
    const countLabel = `${room.count} item${room.count === 1 ? "" : "s"}`;
    const countText = pos ? `<text class="count" x="${pos[1]}" y="${Number(pos[2]) + 26}">${countLabel}</text>` : "";
    const cls = `room ${room.count > 0 ? "has" : "empty"}${slug === highlight ? " hl" : ""}`;
    return (
      `<a class="${cls}" id="room-${slug}" href="/items?room=${encodeURIComponent(slug)}${linkQuery ? `&${linkQuery}` : ""}" aria-label="${esc(room.name)}, ${countLabel}">` +
      `${inner}${countText}</a>`
    );
  });
}
