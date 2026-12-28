import { Engine, Graphics, Time } from "@whatever-engine/api";
import { previewRenderer, type Card } from "../render/preview.ts";
import type { TryOn } from "../character/tryOn.ts";
import type { Editor } from "../editor/Editor.ts";
import { short } from "./bodyPicker.ts";
import type { Widgets } from "./widgets.ts";
import { accent, ink, mute } from "./paint.ts";

type Page = { renderer: ReturnType<typeof previewRenderer>; cards: Card[]; tick: number };
const pages = new WeakMap<Editor, Page>();
export function disposePreviews(a: Editor) {
  pages.get(a)?.renderer.destroy();
  pages.delete(a);
}
export const hidePreviews = disposePreviews;
export function beginPreviews(a: Editor) {
  if (
    !a.body ||
    a.hiddenUI ||
    a.dialog?.kind === "New character" ||
    !a.anatomy ||
    (a.section !== 0 && a.section !== 1 && a.section !== 3) ||
    !Graphics.available()
  ) {
    hidePreviews(a);
    return false;
  }
  let p = pages.get(a);
  if (!p) {
    p = { renderer: previewRenderer(), cards: [], tick: Time.tickNumber };
    pages.set(a, p);
  }
  p.cards = [];
  return true;
}
export function finishPreviews(a: Editor) {
  const p = pages.get(a);
  if (p) {
    if (p.renderer.page(a.model, p.cards, a.width, a.fit, a.panel)) p.tick = Time.tickNumber;
  }
}
// Hovered choice first, then the active cut and remaining visible cards.
// Don't compete with dragging, loading a project or exporting a picture.
export function advancePreviews(a: Editor) {
  if (a.job || a.dialog || a.active || a.pending || a.png) return;
  const page = pages.get(a);
  if (!page || page.tick === Time.tickNumber) return;
  page.tick = Time.tickNumber;
  try {
    page.renderer.advance(a.model);
  } catch (e) {
    Engine.log("warn", "Could not render component preview: " + String(e));
  }
}
export function readyPreviews(a: Editor) {
  return pages.get(a)?.renderer.ready() ?? 0;
}
export function hasPreviews(a: Editor) {
  return pages.has(a);
}
// The page controls stay in the header, even on a short final page.
export function previewPage(
  w: Widgets,
  x: number,
  y: number,
  width: number,
  index: number,
  count: number,
  set: (i: number) => void,
) {
  const arrow = Math.min(30, (width - 36) / 2);
  w.button(x, y, arrow, 26, "‹", index > 0 ? () => set(index - 1) : null, "plain", 18);
  w.text(index + 1 + " / " + count, x + width / 2, y + 13, 11.5, mute, false, 0.5);
  w.button(
    x + width - arrow,
    y,
    arrow,
    26,
    "›",
    index < count - 1 ? () => set(index + 1) : null,
    "plain",
    18,
  );
}

export type Choice = { option: TryOn; name: string };
export function previewGrid(
  a: Editor,
  w: Widgets,
  x: number,
  y: number,
  width: number,
  items: Choice[],
  selected: number,
  choose: (index: number) => void,
) {
  const p = pages.get(a);
  if (!p) return 0;
  const gap = 6;
  const tile = (width - 2 * gap) / 3;
  const photo = Math.round((tile * 25) / 32);
  const height = photo + 21;
  const row = height + gap;
  for (const [i, item] of items.entries()) {
    const sx = x + (i % 3) * (tile + gap),
      sy = y + Math.floor(i / 3) * row;
    if (sy >= 658 || sy + height <= 151) continue;
    const on = i === selected;
    const hot = w.hit(sx, sy, tile, height, () => choose(i));
    p.cards.push({
      x: sx,
      y: sy,
      width: tile,
      height: photo,
      option: item.option,
      state: on ? 2 : hot ? 1 : 0,
    });
    const label = 24;
    w.box(sx, sy + height - label, tile, label, on ? "#594873" : hot ? "#49405f" : "#33303f", 6);
    w.box(sx, sy + photo - 3, tile, 11, on ? "#594873" : hot ? "#49405f" : "#33303f");
    w.box(
      sx,
      sy,
      tile,
      height,
      on || hot ? accent : ink,
      7,
      on ? 1.7 : 1,
      on ? 1 : hot ? 0.77 : 0.14,
    );
    const font = tile < 87 ? 10.6 : 11.5;
    w.text(
      short(item.name, tile - 10, font),
      sx + tile / 2,
      sy + photo + 8.8,
      font,
      on || hot ? ink : mute,
      on,
      0.5,
    );
    if (on) {
      w.ring(sx + 11, sy + 11, 6.8, 6.8, accent);
      w.line(sx + 8, sy + 10.7, sx + 10.2, sy + 13, "#30233f", 1.6);
      w.line(sx + 10.2, sy + 13, sx + 14, sy + 8.9, "#30233f", 1.6);
    }
  }
  return Math.ceil(items.length / 3) * row;
}
