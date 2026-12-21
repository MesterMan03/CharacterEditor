import { Scene, BuiltInComponents as C, type Entity } from "@whatever-engine/api";
import { bodyTypes, families } from "../character/catalog.ts";
import type { Editor } from "../editor/Editor.ts";
import type { Widgets } from "./widgets.ts";
import { ink, mute, accent, measure } from "./paint.ts";

// Reuse fixed screen-aligned quads as the window changes size. The UI
// nodes drawn over them still own all hit testing, focus and clipping.
// Providers opt in by declaring local portrait IDs in their collection.
type Card = { entity: Entity; source: string; rect: string; showing: boolean };
const catalogs = new WeakMap<Editor, Card[]>();
const indices = new Uint32Array([0, 2, 1, 1, 2, 3]);
function update(
  a: Editor,
  cards: Card[],
  i: number,
  source: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  let slot = cards[i];
  if (!slot) {
    const entity = Scene.createEntity().setComponent(new C.Transform());
    slot = { entity, source: "", rect: "", showing: true };
    cards[i] = slot;
  }
  if (!slot.showing) {
    slot.entity.setEnabled(true);
    slot.showing = true;
  }
  if (source !== slot.source) {
    slot.entity.setComponent(
      new C.MeshRenderer({
        shader: "editor://shaders/portrait.wgsl",
        texture: source,
        castShadows: false,
        visibility: "main",
      }),
    );
    slot.source = source;
    slot.rect = "";
  }
  const key = [a.width, a.fit, x, y, w, h].join();
  if (key === slot.rect) return;
  slot.rect = key;
  const p = (u: number, v: number) =>
    i === 0
      ? [2 * u - 1, 1 - 2 * v, 0.002, -2 + u, v, 0, 0, 1]
      : [((x + w * u) * 2) / a.width - 1, ((360 - y - h * v) * a.fit) / 360, 0.0001, u, v, 0, 0, 1];
  slot.entity.setMeshGeometry(
    new Float32Array([...p(0, 0), ...p(1, 0), ...p(0, 1), ...p(1, 1)]),
    indices,
    true,
  );
}
function hide(cards: Card[] | undefined, from = 0) {
  if (!cards) return;
  for (let i = from; i < cards.length; i++) {
    const slot = cards[i];
    if (slot.showing) {
      slot.entity.setEnabled(false);
      slot.showing = false;
    }
  }
}
export function hideGallery(a: Editor) {
  hide(catalogs.get(a));
}
export function disposeGallery(a: Editor) {
  for (const slot of catalogs.get(a) ?? []) slot.entity.destroy();
  catalogs.delete(a);
}
export function gallery(a: Editor, w: Widgets) {
  const family = families[0],
    def = bodyTypes.get(family);
  let cards = catalogs.get(a);
  if (
    a.dialog?.kind !== "New character" ||
    families.length !== 1 ||
    !def?.portrait ||
    !def.examples?.length
  ) {
    hide(cards);
    return false;
  }
  cards ??= [];
  catalogs.set(a, cards);
  const state = a.characters;
  const { text, box, button, hit, ring } = w;
  const prefix = family.split(":")[0] + "://previews/";
  let used = 0;
  const image = (id: string, x: number, y: number, width: number, height = width) =>
    update(a, cards!, used++, prefix + id + ".png", x, y, width, height);
  image(def.portrait, 0, 0, a.width, 720);
  const width = Math.min(1104, a.width - 64);
  const x = (a.width - width) / 2;
  const gap = 14;
  const cols = width >= 866 ? 4 : 3;
  const perPage = cols * 2;
  const examples = def.examples;
  const pages = Math.ceil(examples.length / perPage);
  state.featured = Math.max(0, Math.min(pages - 1, state.featured));
  const hero = Math.round(width * 0.244);
  const divider = x + hero + 27;
  const start = divider + 27;
  const tile = Math.floor((width - hero - 54 - gap * (cols - 1)) / cols);
  const top = 149,
    label = 39;
  const row = tile + label + gap;
  const bottom = top + 2 * row - gap;
  const last = x + width;
  const baseY = top + (bottom - top - hero - 116) * 0.5;
  const begin = () => state.create(family);
  text("New " + def.name.toLowerCase(), x, 52, 30, ink, true);
  if (a.navigation)
    button(
      last - (a.body ? 142 : 92),
      40,
      92,
      35,
      a.navigation.draft ? "Cancel edit" : "Main menu",
      a.navigation.home,
      "plain",
      13,
    );
  text("Build from a base or open an example. Every part stays editable.", x + 1, 89, 14, mute);
  if (a.body) button(last - 35, 40, 35, 35, "×", () => a.close(), "plain", 24);
  box(x, 113, width, 1, mute, 0, 0, 0.15);
  text("Starter", x, 132, 13, accent, true);
  text("Examples", start, 132, 13, accent, true);
  if (pages > 1) {
    button(
      last - 109,
      118,
      28,
      25,
      "‹",
      state.featured ? () => state.featured-- : null,
      "plain",
      18,
    );
    text(state.featured + 1 + " / " + pages, last - 55, 131, 12, mute, false, 0.5);
    button(
      last - 28,
      118,
      28,
      25,
      "›",
      state.featured + 1 < pages ? () => state.featured++ : null,
      "plain",
      18,
    );
  }
  box(divider, top, 1, bottom - top, mute, 0, 0, 0.15);
  const hot = hit(x, baseY, hero, hero + 72, begin);
  image(def.portrait, x, baseY, hero);
  box(x, baseY, hero, hero, hot ? accent : ink, 13, hot ? 2 : 1, hot ? 0.94 : 0.18);
  text(def.name + " base", x + 1, baseY + hero + 25, 17, ink, true);
  text("Fresh coat and proportions", x + 1, baseY + hero + 49, 12, mute);
  button(x, baseY + hero + 73, hero, 38, "Start building", begin, "solid", 14);
  for (const [i, look] of examples
    .slice(state.featured * perPage, (state.featured + 1) * perPage)
    .entries()) {
    const sx = start + (i % cols) * (tile + gap),
      sy = top + row * Math.floor(i / cols);
    const hover = hit(sx, sy, tile, tile + label, () => state.create(family, look));
    image(look.portrait ?? def.portrait, sx, sy, tile);
    if (hover) box(sx, sy, tile, tile, accent, 10, 0, 0.065);
    box(sx, sy, tile, tile, hover ? accent : ink, 10, hover ? 2 : 1, hover ? 0.95 : 0.16);
    let name = look.name;
    while (name.length && measure(name, 14, true) > tile - 18) name = name.slice(0, -1);
    text(
      name === look.name ? name : name + "…",
      sx + 1,
      sy + tile + 19,
      14,
      hover ? accent : ink,
      true,
    );
    const space = tile - measure(name, 14, true);
    if (look.description && measure(look.description, 12) < space - 20)
      text(look.description, sx + tile - 1, sy + tile + 19, 12, mute, false, 1);
    else if (space > 47)
      for (const [k, c] of (look.colors ?? def.colors).slice(0, 3).entries()) {
        const cx = sx + tile - 28 + k * 10;
        ring(cx, sy + tile + 19, 6, 6, c);
        ring(cx, sy + tile + 19, 6, 6, ink, 0.85, 0.39);
      }
  }
  hide(cards, used);
  const y = Math.max(613, bottom + 12);
  box(x, y, width, 1, mute, 0, 0, 0.15);
  text("Saved characters", x, y + 34, 14, ink, true);
  button(last - 160, y + 14, 160, 38, "Open project", () => a.files("Open"), "", 14);
  if (a.notice) text(a.notice, a.width * 0.5, y + 35, 12, mute, false, 0.5);
  return true;
}
