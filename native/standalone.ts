import { editLink } from "../mods/editor/scripts/character/links.ts";
import { surfacePicker } from "../mods/editor/scripts/model/sculpt.ts";
import { headMesh, isFabric } from "../mods/editor/scripts/character/head.ts";
import { makeView } from "../mods/editor/scripts/render/view.ts";
import { installCollections } from "./library.ts";
import { bodyTypes, newBody } from "../mods/editor/scripts/character/catalog.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { cp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { bake } from "./bake.ts";
import { square, columns, rows } from "../mods/editor/scripts/model/sheet.ts";

const root = resolve(import.meta.dir, "..");
const out = join(root, ".local", "split", "standalone");
const game = join(out, "mods/game");
await mkdir(game, { recursive: true });
await cp(join(root, "mods/fur"), join(out, "mods/fur"), { recursive: true });
await cp(join(root, "mods/core/assets"), join(out, "mods/core/assets"), { recursive: true });
await cp(join(root, "mods/core/meta.toml"), join(out, "mods/core/meta.toml"));
await Bun.write(
  join(out, "mods/core/mod.toml"),
  '[mod]\nid="core"\nname="Game base"\nversion="1.0.0"\n[assets]\nroot="assets"\n',
);
await Bun.write(
  join(out, "whatever.wproject"),
  (await Bun.file(join(root, "whatever.wproject")).text())
    .replace("mods/editor", "mods/game")
    .replace(/^[ \t]*"mods\/(?!(?:core|game|fur)")[^"]+",\s*$/gm, ""),
);
await Bun.write(
  join(game, "mod.toml"),
  `[mod]
id = "game"
name = "Renderer consumer"
version = "1.0.0"
sides = ["client"]
[dependencies]
core = "*"
fur = "^0.1.0"
[assets]
root = "assets"
[script]
client = "scripts/game.ts"
`,
);
await bake(
  join(root, "mods/editor/scripts/model/Moonrise.json"),
  join(game, "assets/coat"),
  join(game, "scripts/coat.json"),
);
// Exercise both file formats with the same consumer and without the editor mod.
const recipe = await Bun.file(join(root, "mods/editor/scripts/model/Moonrise.json")).json();
recipe.sheet = {
  ...square(),
  width: 186,
  closed: true,
  levels: { 335: 2, 336: 3, 319: 2 },
  bands: [{ at: 0.7, width: 27, depth: 8, x: 4, y: 3, radius: 25 }],
  offsets: { 346: [0, 0.08, 0] },
};
const source = join(out, "tube.json");
await Bun.write(source, JSON.stringify(recipe));
await bake(source, join(game, "assets/tube"), join(game, "scripts/tube.json"));
const mesh = await Bun.file(join(game, "assets/tube.mesh.json")).json();
const anchors = Bun.file(join(game, "assets/tube.anchors.bin"));
const descriptor = await Bun.file(join(game, "scripts/tube.json")).json();
if (
  descriptor.version !== 4 ||
  descriptor.sheet.population <= descriptor.count ||
  Bun.file(join(game, "assets/tube.order.bin")).size !== descriptor.sheet.population * 4 ||
  !mesh.doubleSided ||
  mesh.vertices.length <= columns * (rows + 1) ||
  mesh.indices.length <= columns * rows * 6 ||
  anchors.size !== descriptor.sheet.packedWords * 4
)
  throw Error("Incomplete welded sheet export");
installCollections();
const family = "fursuit:fursuit";
const editor = createSwatch(0, tiledLayout());
const suit = newBody(family, bodyTypes.get(family)!.examples![0]);
suit.parts = editLink(suit, "tail", 0, false, 3, { bend: 17, sway: 12, length: 113 });
suit.parts = editLink(suit, "arm", 1, false, 1, { roll: 18, width: 120 });
editor.character(suit);
// Bake a real head edit. A default suit alone never exercises detailed guide data.
const view = makeView({ yaw: 0, tilt: 0, x: 0, y: 0, zoom: 1 }, 1280, 640, { free: true });
const head = headMesh(editor.surface)!;
const cheek = head.sections.find((s) => s.id.includes("/1cheek/"))!;
const picker = surfacePicker(head, view);
const visible = head.vertices.slice(cheek.start, cheek.end).filter((v) => {
  if (!isFabric(v) || v[7] < 0.7) return false;
  const [mx, my] = view.project(v[0], v[1], v[2]);
  const hit = picker.hit(...view.screen(mx, my));
  return hit && Math.abs(hit[2] - v[2]) < 0.00001;
});
const p = visible[Math.floor(visible.length / 2)];
const [px, py] = view.project(p[0], p[1], p[2]);
const [x, y] = view.screen(px, py);
Object.assign(editor.brush, { size: 6, strength: 100, hard: 60 });
Object.assign(editor.palette, { pigment: "#1467ba", bandA: 5, coat: 0 });
editor.beginStroke("Tips", x, y, 1, {
  ...view.projection(0.001, 1),
  sheet: editor.surface.shape,
  areaDensity: true,
});
editor.endStroke();
if (!editor.surface.shape.headEdits) throw Error("Missed head dye stroke");
const outfit = join(out, "character.json");
await Bun.write(outfit, JSON.stringify(editor.save()));
await bake(outfit, join(game, "assets/actor"), join(game, "scripts/actor.json"));
const actor = await Bun.file(join(game, "scripts/actor.json")).json();
if (
  !actor.character ||
  !(actor.pile?.detailed > 0) ||
  Bun.file(join(game, "assets/actor.pile.bin")).size !== 4 * actor.pile.words
)
  throw Error("Incomplete baked character");
await cp(join(import.meta.dir, "game.ts"), join(game, "scripts/game.ts"));
