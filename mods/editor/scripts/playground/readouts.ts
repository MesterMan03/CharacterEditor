import type { Session } from "./session.ts";
import { bar, control, ink, fmt, cyan, short, measure, wrapText, type UI } from "./ui.ts";
import { clamp } from "./space.ts";

// Share only the same bounded scalar strings and progress displayed to the host.
// Private pack state and command capabilities never cross the network.
export type Readings = [name: string, value: string, color: string, progress: number][];
export function collectReadouts(s: Session) {
  const values: Readings = [];
  const definitions = [...s.mod.shelf.readouts.values()];
  // Keep the live game ahead of old results and passive counters.
  const playing = (p: string) => Number(!!s.state[p]?.round);
  if (definitions.length > 6) definitions.sort((a, b) => playing(b.provider) - playing(a.provider));
  for (const d of definitions) {
    const n = s.state[d.provider]?.[d.key];
    if (typeof n !== "string" && typeof n !== "number" && typeof n !== "boolean") continue;
    const value =
      (typeof n === "number" ? fmt(n, 2) : typeof n === "boolean" ? (n ? "On" : "Off") : n) +
      (d.unit ?? "");
    values.push([
      d.name.slice(0, 40),
      value.slice(0, 96),
      d.color ?? cyan,
      d.max && typeof n === "number" ? clamp(n / d.max, 0, 1) : -1,
    ]);
    if (values.length === 6) break;
  }
  return values.length ? values : undefined;
}
export function validReadouts(r: Readings) {
  return (
    Array.isArray(r) &&
    r.length <= 6 &&
    r.every(
      (k) =>
        Array.isArray(k) &&
        k.length === 4 &&
        typeof k[0] === "string" &&
        k[0].length <= 40 &&
        typeof k[1] === "string" &&
        k[1].length <= 96 &&
        typeof k[2] === "string" &&
        /^#[a-f0-9]{6}$/i.test(k[2]) &&
        Number.isFinite(k[3]) &&
        k[3] >= -1 &&
        k[3] <= 1,
    )
  );
}
export function drawReadouts(ui: UI, r: Readings | undefined, y: number) {
  if (!r) return;
  const { w, width } = ui;
  const label = Math.max(...r.map((k) => Math.min(111, measure(k[0], 12.5, true))));
  const size = clamp(
    label + 41 + Math.max(...r.map((k) => measure(k[1], 13, true))),
    172,
    Math.min(410, width * 0.39),
  );
  const x = width - size - 16;
  for (const [name, value, tint, f] of r) {
    const room = size - label - 32;
    const lines = measure(value, 13, true) > room ? wrapText(value, room * 0.9, 13) : [value];
    const h = lines.length > 1 ? 51 : 34;
    w.box(x, y, size, h, bar, 8, 0, 0.92);
    w.text(short(name, label + 2, 12.5, true), x + 11, y + 16, 12.5, ink, true);
    w.text(short(lines[0] ?? "", room, 13, true), x + size - 11, y + 16, 13, tint, true, 1);
    if (lines.length > 1)
      w.text(
        short(lines.slice(1).join(" "), room, 13, true),
        x + size - 11,
        y + 33,
        13,
        tint,
        true,
        1,
      );
    if (f >= 0) {
      w.box(x + 8, y + h - 6, size - 16, 3, control, 1);
      if (f > 0) w.box(x + 8, y + h - 6, (size - 16) * f, 3, tint, 1);
    }
    ui.help(x, y, size, h, name + "  ·  " + value);
    y += h + 5;
  }
}
