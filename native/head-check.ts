import { headAnchor, locateAnchor, midpointGuide } from "../mods/editor/scripts/character/head.ts";
import { newAccessory, mountPicker, mount } from "../mods/editor/scripts/character/accessories.ts";
import { models } from "../mods/editor/scripts/character/catalog.ts";
import { clearRelief } from "../mods/editor/scripts/character/sculpted.ts";
import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { bodyTypes, newBody, replacePart } from "../mods/editor/scripts/character/catalog.ts";
import { headMesh, isFabric } from "../mods/editor/scripts/character/head.ts";
import {
  characterGeometry,
  detailParts,
  pileGeometry,
} from "../mods/editor/scripts/character/appearance.ts";
import { packPile } from "../mods/editor/scripts/character/geometry.ts";
import { makeView } from "../mods/editor/scripts/render/view.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { startSculpt, surfacePicker } from "../mods/editor/scripts/model/sculpt.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";

installCollections();
const family = "fursuit:fursuit";
const lab = createSwatch(5, tiledLayout());
const view = makeView({ yaw: 0, tilt: 0, x: 0, y: 0, zoom: 1 }, 1280, 640, { free: true });
const projection = () => ({
  ...view.projection(lab.scene.lengthMm / 25000, 1),
  sheet: lab.surface.shape,
  areaDensity: true,
});
const drain = (g: Generator) => {
  for (const _ of g) {
  }
};
for (const example of bodyTypes.get(family)!.examples!) {
  lab.character(newBody(family, example));
  const source = headMesh(lab.surface)!;
  const picker = surfacePicker(source, view);
  const pick = mountPicker(lab.surface, detailParts(lab), view);
  const visor = !!example.face?.visor;
  const region = visor ? "ear" + lab.surface.shape.body!.face.ears : "cheek";
  const cheek = source.sections.find((s) => s.id.includes("/1" + region + "/"))!;
  const candidates = source.vertices.slice(cheek.start, cheek.end).filter((p) => {
    if (!isFabric(p) || p[5] > 0.8 || p[7] < 0.7) return false;
    const [x, y] = view.project(p[0], p[1], p[2]);
    const hit = picker.hit(...view.screen(x, y));
    return (
      hit &&
      Math.abs(hit[2] - p[2]) < 0.00001 &&
      pick(...view.screen(x, y)).anchor?.support?.section === cheek.id
    );
  });
  assert(candidates.length, example.name + " " + region + " has no exposed cloth");
  const p = candidates[Math.floor(candidates.length / 2)];
  const [mx, my] = view.project(p[0], p[1], p[2]);
  const [x, y] = view.screen(mx, my);
  // Use a point inside a triangle, so snapping to the closest corner fails.
  const face = cheek.first + 3 * Math.floor((cheek.last - cheek.first) / 6);
  const u = 0.22,
    v = 0.31;
  const anchor = headAnchor(source, face, u, v)!;
  const at = (points: number[][], idx: number[], k: number, u: number, v: number) =>
    [0, 1, 2].map(
      (j) =>
        points[idx[k]][j] * (1 - u - v) + points[idx[k + 1]][j] * u + points[idx[k + 2]][j] * v,
    );
  const checkAnchor = (mesh: typeof source) => {
    const [k, l, r] = locateAnchor(mesh, anchor.section, anchor.index, anchor.u, anchor.v)!;
    const a = at(source.vertices, source.indices, face, u, v),
      b = at(mesh.rest, mesh.indices, k, l, r);
    assert(a.every((x, j) => Math.abs(x - b[j]) < 1e-8));
  };
  const item = newAccessory([...models.keys()][0], pick(x, y).anchor!);
  assert(item.support?.section === cheek.id);
  lab.shape({ body: { ...lab.surface.shape.body!, attachments: [item] } });
  lab.finishShape();
  const initial = JSON.stringify(lab.save());
  const dab = startSculpt(
    lab.surface,
    view,
    { tool: "Build", size: 1.1, strength: 100, mirror: true },
    mx,
    my,
  )!;
  const patch = dab(mx, my);
  assert(patch.headEdits, "missed head");
  lab.shape(patch);
  lab.finishShape();
  const after = headMesh(lab.surface)!;
  assert(after.vertices.length > source.vertices.length, "unrefined patch");
  assert(after.vertices.every((p) => p.every(Number.isFinite)));
  checkAnchor(after);
  // Place a second anchor on a newly generated triangle, not a base face.
  const part = after.sections.find((s) => s.id === cheek.id)!;
  const mid = after.indices.findIndex(
    (v, i) => i >= part.first && i < part.last && v >= part.start + cheek.end - cheek.start,
  );
  assert(mid >= 0);
  const added = mid - (mid % 3);
  const later = headAnchor(after, added, u, v)!;
  const position = at(after.rest, after.indices, added, u, v);
  const atMount = mount(lab.surface, detailParts(lab), item);
  assert(atMount.o.every(Number.isFinite));
  assert.equal(after, detailParts(lab).head);
  const merged = midpointGuide(
    p,
    p,
    { dye: [0xff0000] },
    { dye: Array(32).fill(0x0000ff), groom: [20, 1, 0, 1, 0, 0, 1] },
  );
  assert.equal(merged.dye!.length, 32);
  assert(merged.dye!.every((c) => c === 0x7f007f));
  assert.equal(merged.groom![3], 0.5);
  assert(Object.keys(patch.headEdits[cheek.id].offsets).length);
  assert(Object.keys(patch.headEdits).some((k) => k.includes("/-1" + region + "/")));
  const sculpted = JSON.stringify(lab.save());
  drain(lab.undoSteps());
  assert.equal(JSON.stringify(lab.save()), initial);
  drain(lab.redoSteps());
  assert.equal(JSON.stringify(lab.save()), sculpted);
  Object.assign(lab.brush, { size: 3.5, strength: 100, hard: 70, mirrorX: false });
  Object.assign(lab.palette, { pigment: "#1188cc", clip: 2, coat: 0 });
  lab.palette.coat = 1;
  lab.beginStroke("Solid", x, y, 1, projection());
  lab.endStroke();
  assert.notEqual(lab.surface.shape.headEdits, patch.headEdits);
  assert.equal(lab.sample(x, y, projection()), "#1188cc");
  lab.palette.coat = 2;
  assert.notEqual(lab.sample(x, y, projection()), "#1188cc");
  drain(lab.undoSteps());
  assert.equal(lab.surface.shape.headEdits, patch.headEdits);
  lab.palette.coat = 3;
  lab.beginStroke("Solid", x, y, 1, projection());
  lab.endStroke();
  assert.equal(lab.sample(x, y, projection()), "#1188cc");
  lab.palette.coat = 0;
  lab.beginStroke("Solid", x, y, 1, projection());
  lab.endStroke();
  assert(detailParts(lab).head.vertices.some((v) => v[3] === 0x1188cc));
  const dyed = JSON.stringify(lab.save());
  lab.beginStroke("Cut", x, y, 1, projection());
  lab.endStroke(true);
  assert.equal(JSON.stringify(lab.save()), dyed);
  lab.beginStroke("Cut", x, y, 1, projection());
  lab.endStroke();
  const cropped = JSON.stringify(lab.save());
  assert.notEqual(cropped, dyed);
  drain(lab.undoSteps());
  assert.equal(JSON.stringify(lab.save()), dyed);
  drain(lab.redoSteps());
  assert.equal(JSON.stringify(lab.save()), cropped);
  lab.beginStroke("Tuft", x, y, 1, projection());
  drain(lab.dragSteps(x + 0.025, y + 0.02));
  lab.endStroke();
  lab.beginStroke("Curl", x, y, 1, projection());
  lab.endStroke();
  lab.palette.pigment = "#ff00ff";
  lab.palette.bandA = 5;
  lab.beginStroke("Tips", x, y, 1, projection());
  lab.endStroke();
  const pile = packPile(pileGeometry(lab))!;
  assert(pile.detailed > 0 && pile.data.every(Number.isFinite));
  assert(pile.data.includes(0xff00ff));
  const beforeClear = JSON.stringify(lab.save());
  lab.shape({ headEdits: clearRelief(lab.surface.shape.headEdits) });
  lab.finishShape();
  assert(Object.values(lab.surface.shape.headEdits!).every((e) => !Object.keys(e.offsets).length));
  assert(detailParts(lab).head.vertices.some((v) => v[3] === 0x1188cc));
  drain(lab.undoSteps());
  assert.equal(JSON.stringify(lab.save()), beforeClear);
  const body = lab.surface.shape.body!;
  const seatBeforeEarSwap = mount(lab.surface, detailParts(lab), item).o;
  lab.shape({
    body: { ...body, face: { ...body.face, ...(visor ? { fringe: 3 } : { ears: 2 }) } },
  });
  lab.finishShape();
  assert(detailParts(lab).head.vertices.some((v) => v[3] === 0x1188cc));
  checkAnchor(headMesh(lab.surface)!);
  const seated = mount(lab.surface, detailParts(lab), item).o;
  assert(atMount.o.every((x, j) => Math.abs(x - seated[j]) < 0.025));
  assert(
    seatBeforeEarSwap.every((x, j) => Math.abs(x - seated[j]) < 1e-7),
    "Swapping an unrelated part moved a pin",
  );
  const fine = startSculpt(
    lab.surface,
    view,
    { tool: "Inflate", size: 0.6, strength: 60, mirror: false },
    mx,
    my,
  )!;
  lab.shape(fine(mx, my));
  lab.finishShape();
  const refined = headMesh(lab.surface)!;
  checkAnchor(refined);
  const [offset, a, b] = locateAnchor(refined, later.section, later.index, later.u, later.v)!;
  const found = at(refined.rest, refined.indices, offset, a, b);
  assert(found.every((x, j) => Math.abs(x - position[j]) < 1e-8));
  const ids = new Set(refined.indices);
  for (const s of refined.sections) {
    const cuts = lab.surface.shape.headEdits?.[s.id]?.splits ?? [];
    for (let i = s.end - cuts.length / 2; i < s.end; i++) assert(ids.has(i), "orphaned midpoint");
    for (let j = s.first; j < s.last; j++)
      assert(refined.indices[j] >= s.start && refined.indices[j] < s.end);
  }
  lab.shape({
    body: replacePart(lab.surface.shape.body!, "head", 0, false, { ...body.parts.head, width: 37 }),
  });
  lab.finishShape();
  const copy = createSwatch(5, tiledLayout());
  drain(copy.loadSteps(parseRecipe(JSON.stringify(lab.save()))));
  const mesh = characterGeometry(copy);
  assert.deepEqual(mesh, characterGeometry(lab));
  assert.deepEqual(packPile(pileGeometry(copy)), packPile(pileGeometry(lab)));
  assert.deepEqual(mesh, characterGeometry(copy));
  const corrupt = JSON.parse(JSON.stringify(lab.save()));
  const bad = corrupt.sheet.headEdits[cheek.id];
  bad.rounds = [1, bad.splits.length];
  assert.throws(() => parseRecipe(JSON.stringify(corrupt)));
  bad.rounds = [2];
  bad.splits = [0, 9999999];
  assert.throws(() => parseRecipe(JSON.stringify(corrupt)));
  console.log(
    example.name,
    source.vertices.length,
    after.vertices.length,
    "head sculpt, dye, cut, tuft, curl, tips, swaps, history, reload and validation passed",
  );
}
