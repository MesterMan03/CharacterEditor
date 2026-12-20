import type { Editor } from "../editor/Editor.ts";
import { baseOf, bodyTypes, families, type Family } from "../character/catalog.ts";
import { ink, mute, accent, bar, measure } from "./paint.ts";
import type { Widgets } from "./widgets.ts";

type Point = [number, number];
// Clockwise polygons keep the native edge antialiasing intact, including
// on fractional display scales. Profiles are drawn in a 100 by 160 space.
export function silhouette(
  w: Widgets,
  family: Family,
  cx: number,
  cy: number,
  size: number,
  color: string,
) {
  const type = baseOf(family),
    suit = type === "Fursuit",
    beast = type !== "Human";
  const paths: Point[][] = [];
  const push = (p: Point[], mirror = false) => {
    paths.push(p.map(([x, y]) => [(50 + x) / 100, y / 160]));
    if (mirror)
      paths.push(
        p
          .slice()
          .reverse()
          .map(([x, y]) => [(50 - x) / 100, y / 160]),
      );
  };
  function ellipse(x: number, y: number, rx: number, ry: number, mirror = false) {
    push(
      Array.from({ length: 20 }, (_, i) => [
        x + rx * Math.cos(i * Math.PI * 0.1),
        y + ry * Math.sin(i * Math.PI * 0.1),
      ]),
      mirror,
    );
  }
  const a = suit ? 3 : 0;
  if (beast) {
    push([
      [4, 86],
      [16, 83],
      [35, 103],
      [30, 124],
      [10, 101],
    ]);
    push([
      [20, 96],
      [31, 98],
      [44, 110],
      [47, 125],
      [34, 123],
      [23, 116],
    ]);
    push([
      [28, 105],
      [47, 117],
      [45, 135],
      [35, 126],
    ]);
  }
  push([
    [-5, 25],
    [5, 25],
    [6, 35],
    [-6, 35],
  ]);
  ellipse(0, suit ? 19 : 20, suit ? 13 : beast ? 10 : 7.4, suit ? 12 : 10);
  if (beast) {
    push(
      [
        [3, 16],
        [12 + a, 3],
        [11 + a, 16],
        [7, 20],
      ],
      true,
    );
    push(
      [
        [6, 16],
        [14 + a, 16],
        [12 + a, 22],
        [6, 24],
      ],
      true,
    );
    push(
      [
        [6, 19],
        [15 + a, 23],
        [6, 29],
      ],
      true,
    );
  } else ellipse(0, 17, 7.5, 7.3);
  push([
    [-18 - a, 39],
    [-5, 31],
    [5, 31],
    [18 + a, 39],
    [13 + a, 64],
    [-13 - a, 64],
  ]);
  push([
    [-14 - a, 54],
    [14 + a, 54],
    [15 + a, 86],
    [-15 - a, 86],
  ]);
  ellipse(0, 83, 16 + a, 12);
  for (const s of [1, -1]) {
    const limb = (p: Point[]) =>
      push(
        s === 1
          ? p
          : p
              .slice()
              .reverse()
              .map(([x, y]) => [-x, y]),
      );
    limb([
      [13, 36],
      [19 + a, 38],
      [24 + a, 61],
      [18, 66],
      [13, 49],
    ]);
    limb([
      [18, 60],
      [24 + a, 56],
      [28 + a, 82],
      [21, 85],
      [18, 74],
    ]);
    ellipse(s * (25 + a * 0.6), 86, beast ? 5 + a * 0.6 : 3.5, suit ? 9 : 7);
    limb([
      [2, 78],
      [15 + a, 78],
      [17 + a, 97],
      [15 + a, 119],
      [7, 120],
      [1, 100],
    ]);
    limb([
      [7, 113],
      [15 + a, 109],
      [19 + a, 128],
      [17 + a, 152],
      [10 - a, 151],
      [8, 129],
    ]);
    limb([
      [10 - a, 144],
      [17 + a, 142],
      [19 + a, 150],
      [23 + a, 154],
      [21 + a, 157],
      [8 - a, 157],
    ]);
    if (beast) ellipse(s * 16, 153, 8 + a, 5);
  }
  w.polygons(cx - size * 0.3125, cy - size / 2, size * 0.625, size, paths, color);
}
export function short(text: string, limit: number, px = 13) {
  if (measure(text, px) <= limit) return text;
  while (text.length && measure(text + "…", px) > limit) text = text.slice(0, -1);
  return text + "…";
}
export function bodyPicker(a: Editor, w: Widgets) {
  const d = a.dialog!,
    state = a.characters;
  const { box, button, hit, text, gradient } = w;
  a.hits = [];
  box(0, 0, a.width, 720, "#110f1c", 0, 0, 0.937);
  const width = Math.min(889, a.width - 68),
    x = (a.width - width) * 0.5,
    mid = a.width * 0.5;
  const gap = 16,
    cell = (width - gap * 2) / 3;
  const n = Math.max(1, Math.ceil(families.length / 3));
  d.page = Math.min(d.page, n - 1);
  text(
    families.length === 1 ? "Create a character" : "Select your body type",
    mid,
    82,
    30,
    ink,
    true,
    0.5,
  );
  text(
    "Start with a base, try a finished example or open a saved project.",
    mid,
    119,
    14,
    mute,
    false,
    0.5,
  );
  if (a.body) button(x + width - 34, 62, 34, 34, "×", () => a.close(), "plain", 23);
  const row = families.slice(d.page * 3, d.page * 3 + 3);
  for (const [i, f] of row.entries()) {
    const def = bodyTypes.get(f)!;
    const sx = x + (i + (3 - row.length) * 0.5) * (cell + gap),
      sy = 162;
    const center = sx + cell * 0.5;
    const hot = hit(sx, sy, cell, 349, () => state.create(f));
    const selected = hot || a.body?.family === f;
    const base = ["#ab96d5", "#9fbaed", "#e5a673"][i];
    if (hot) box(sx - 5, sy - 5, cell + 10, 359, base, 18, 0, 0.094);
    gradient(sx, sy, cell, 349, "#484251", "#302c3e", selected ? 0.98 : 0.68, 0.92, 15);
    gradient(sx, sy, cell, 349, base, "#8c85ae", selected ? 0.216 : 0.095, 0.014, 15);
    box(
      sx,
      sy,
      cell,
      349,
      selected ? ink : "#a6a2b7",
      15,
      selected ? 1.55 : 1,
      selected ? 0.839 : 0.327,
    );
    w.ring(center, sy + 113, 90, 90, base, 0, selected ? 0.13 : 0.083);
    w.ring(center, sy + 113, 96, 96, base, 1, 0.125);
    silhouette(w, f, center, sy + 116, 201, hot ? ink : "#d8d5e2");
    box(center - 38, sy + 216, 76, 1, ink, 1, 0, 0.218);
    text(short(def.name, cell - 28, 19), center, sy + 248, 19.5, ink, true, 0.5);
    const lines: string[] = [];
    for (const token of def.description.split(" ")) {
      const j = lines.length - 1;
      if (j < 0 || measure(lines[j] + " " + token, 12.7) > cell - 35) lines.push(token);
      else lines[j] += " " + token;
    }
    for (const [j, str] of lines.slice(0, 3).entries())
      text(short(str, cell - 32, 12.7), center, sy + 277 + 17 * j, 12.7, mute, false, 0.5);
    if (hot) box(center - 28, sy + 341, 56, 3, ink, 2);
  }
  if (!row.length) {
    box(x, 193, width, 253, bar, 16);
    text("No body types loaded", mid, 289, 21, ink, true, 0.5);
    text("Enable a character collection in the project to start.", mid, 327, 14, mute, false, 0.5);
  }
  if (n > 1) {
    button(mid - 78, 129, 32, 24, "‹", d.page ? () => d.page-- : null, "plain", 17);
    text(d.page + 1 + " / " + n, mid, 140, 11, mute, false, 0.5);
    button(mid + 46, 129, 32, 24, "›", d.page + 1 < n ? () => d.page++ : null, "plain", 17);
  }
  const looks = families.flatMap((f) => (bodyTypes.get(f)?.examples ?? []).map((v) => ({ f, v })));
  if (looks.length) {
    const pages = Math.ceil(looks.length / 3);
    state.featured = Math.min(pages - 1, state.featured);
    const slice = looks.slice(state.featured * 3, state.featured * 3 + 3);
    text("Examples", x + 2, 555, 14, accent, true);
    const bw = Math.min(214, (width - 178) / slice.length - 9);
    for (const [i, { f, v }] of slice.entries()) {
      const sx = x + 94 + i * (bw + 9);
      const hot = hit(sx, 532, bw, 45, () => state.create(f, v));
      box(sx, 532, bw, 45, hot ? "#645675" : "#393449", 9);
      for (const [j, c] of (v.colors ?? bodyTypes.get(f)!.colors).slice(0, 3).entries()) {
        w.ring(sx + 21 + 9 * j, 554, 10, 10, c);
        w.ring(sx + 21 + 9 * j, 554, 10, 10, ink, 1, 0.38);
      }
      text(short(v.name, bw - 62), sx + 56, 554, 13, ink, true);
    }
    if (pages > 1) {
      button(x + width - 73, 538, 31, 31, "‹", state.featured ? () => state.featured-- : null);
      button(
        x + width - 36,
        538,
        31,
        31,
        "›",
        state.featured + 1 < pages ? () => state.featured++ : null,
      );
    }
  }
  box(x, 602, width, 1, mute, 0, 0, 0.16);
  button(x + width - 156, 623, 156, 36, "Open project", () => a.files("Open"), "solid");
}
