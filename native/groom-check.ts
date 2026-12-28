import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { newBody, bodyTypes } from "../mods/editor/scripts/character/catalog.ts";
import { chartAt } from "../mods/editor/scripts/character/surface.ts";
import { headMesh, isFabric } from "../mods/editor/scripts/character/head.ts";
import { packPile } from "../mods/editor/scripts/character/geometry.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { makeView } from "../mods/editor/scripts/render/view.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { stride, type Tool, parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import {
  radiusAt,
  radiusStep,
  radiusSteps,
  falloff,
  trimRate,
  coverageRate,
} from "../mods/editor/scripts/model/brush.ts";
import { surfacePicker } from "../mods/editor/scripts/model/sculpt.ts";

installCollections();
const family = "fursuit:fursuit";
const model = createSwatch(5, tiledLayout());
const drain = (it: Generator) => {
  while (!it.next().done) {}
};
const near = (a: number, b: number, epsilon = 0.001) =>
  assert(Math.abs(a - b) < epsilon, a + " != " + b);
assert.equal(radiusAt(0), 0.1);
assert.equal(radiusAt(radiusSteps), 15);
for (let i = 0; i <= radiusSteps; i++) assert.equal(radiusStep(radiusAt(i)), i);
assert(radiusStep(1) >= 16 && radiusStep(2) - radiusStep(1) >= 16);
assert.equal(falloff(0.9, 95), 1);
assert(falloff(0.9, 0) < 0.04);
const view = makeView({ yaw: 0, tilt: 0, x: 0, y: 0, zoom: 1 }, 1280, 640, { free: true });
const projection = () => ({
  ...view.projection(model.scene.lengthMm / 25000, 1),
  sheet: model.surface.shape,
  areaDensity: true,
});
model.character(newBody(family));
Object.assign(model.brush, { size: 4, hard: 100, strength: 100 });
Object.assign(model.palette, { clip: 1, growLimit: 65, thinLimit: 25, thickenLimit: 85 });
const x = 0.031,
  y = 0.32;
function hold(tool: Tool, n = 0, hz = 60) {
  model.beginStroke(tool, x, y, 1, projection());
  for (let i = 0; i < n; i++) drain(model.dragSteps(x, y, 1, 1 / hz));
  model.endStroke();
}
const initial = model.fiber.slice();
hold("Cut");
const i = model.painted.findIndex((v, i) => !!v && initial[i * stride + 2] > 15);
assert(i >= 0);
const k = i * stride;
const length = () => model.fiber[k + 2];
near(initial[k + 2] - length(), trimRate / 30);
drain(model.undoSteps());
assert.deepEqual(model.fiber, initial);
for (const hz of [30, 60, 120]) {
  hold("Cut", hz / 2, hz);
  near(initial[k + 2] - length(), trimRate * (0.5 + 1 / 30), 0.008);
  assert.equal(model.strokeCount, 1);
  drain(model.undoSteps());
}
// The starting pile depends on the cut. Check both the timed result at
// 2.5 seconds and the stop on long chest fur that needs more than that.
hold("Cut", 25, 10);
near(length(), Math.max(1, initial[k + 2] - trimRate * (2.5 + 1 / 30)), 0.008);
const extra = Math.ceil(((length() - 1) * 10) / trimRate);
if (extra > 0) hold("Cut", extra, 10);
near(length(), 1);
hold("Grow", 42, 10);
near(length(), 65);
hold("Thin", 20, 10);
near(model.fiber[k + 13], 0.25);
hold("Thicken", 3, 10);
near(model.fiber[k + 13], 0.25 + coverageRate / 3);
hold("Thicken", 18, 10);
near(model.fiber[k + 13], 0.85);
hold("Length");
near(length(), initial[k + 2]);
near(model.fiber[k + 13], 0.85);
hold("Density");
near(model.fiber[k + 13], 1);
hold("Curl");
hold("Frizz");
hold("Clump");
hold("Tame");
near(model.fiber[k + 6], 0.92);
near(model.fiber[k + 7], 0);
near(model.fiber[k + 8], 1.45);
hold("Frizz");
hold("Uncurl");
near(model.fiber[k + 6], 0);
near(model.fiber[k + 7], 1);
hold("Curl");
model.beginStroke("Comb", x - 0.017, y, 1, projection());
drain(model.dragSteps(x + 0.017, y));
model.endStroke();
for (const q of [6, 7, 8]) near(model.fiber[k + q], 0);
hold("Direction");
for (const q of [4, 5]) near(model.fiber[k + q], initial[k + q]);
for (const preset of [undefined, ...bodyTypes.get(family)!.examples!.slice(0, 2)]) {
  model.character(newBody(family, preset));
  const head = headMesh(model.surface)!;
  const pick = surfacePicker(head, view);
  const backing = surfacePicker(model.surface, view);
  // Hit the middle of a visible triangle, deliberately missing every vertex.
  let target: number[] | undefined;
  const cheek = head.sections.find((s) => s.id.includes("/1cheek/"))!;
  for (let j = cheek.first; j < cheek.last; j += 3) {
    const tri = head.indices.slice(j, j + 3).map((i) => head.vertices[i]);
    if (!tri.every(isFabric)) continue;
    const c = [0, 1, 2].map((q) => (tri[0][q] + tri[1][q] + tri[2][q]) / 3);
    const [u, v] = view.screen(...(view.project(c[0], c[1], c[2]) as [number, number]));
    if (pick.hit(u, v)?.[3] !== j || (backing.hit(u, v)?.[2] ?? -Infinity) >= c[2] - 0.001)
      continue;
    if (tri.some((a) => Math.hypot(a[0] - c[0], a[1] - c[1]) < 0.002)) continue;
    target = [u, v];
    break;
  }
  assert(target, "no triangle to test");
  const [u, v] = target;
  Object.assign(model.brush, { size: 0.1, hard: 100, strength: 100 });
  model.palette.coat = 1;
  model.palette.pigment = "#16f7bd";
  const old = JSON.stringify(model.save());
  model.beginStroke("Solid", u, v, 1, projection());
  model.endStroke();
  assert(
    headMesh(model.surface)!.vertices.length > head.vertices.length,
    "fine stroke did not refine",
  );
  assert.equal(model.sample(u, v, projection()), "#16f7bd");
  const after = JSON.stringify(model.save());
  drain(model.undoSteps());
  assert.equal(JSON.stringify(model.save()), old);
  drain(model.redoSteps());
  assert.equal(JSON.stringify(model.save()), after);
  model.palette.coat = 3;
  assert.notEqual(model.sample(u, v, projection()), "#16f7bd");
  model.palette.coat = 2;
  model.beginStroke("Grow", u, v, 1, projection());
  drain(model.dragSteps(u, v, 1, 0.1));
  model.endStroke();
  const guides = Object.values(model.surface.shape.headEdits!).flatMap((e) =>
    Object.values(e.guides),
  );
  assert(guides.some((g) => g.layers?.[2]?.groom));
  const stream = packPile(headMesh(model.surface)!)!;
  assert(stream.data.includes(0x16f7bd));
  const stored = parseRecipe(JSON.stringify(model.save()));
  drain(model.loadSteps(stored));
  assert.deepEqual(packPile(headMesh(model.surface)!), stream);
}
// Head-only flood includes the backing surface as well as cloth panels.
for (const mask of ["head", "ruff", "crown"] as const) {
  model.character(newBody(family));
  Object.assign(model.palette, { faceMask: mask, faceSide: 0, coat: 0, pigment: "#08cefa" });
  const before = JSON.stringify(model.save());
  model.fill("Solid");
  const areas = new Set<string>();
  for (const [i, v] of model.painted.entries())
    if (v & 2)
      areas.add(
        model.surface.body!.cage.faces[
          chartAt(model.fiber[i * stride], model.fiber[i * stride + 1])
        ].part,
      );
  assert.deepEqual([...areas], [mask === "ruff" ? "neck" : "head"]);
  if (mask === "head") assert(Object.keys(model.surface.shape.headEdits ?? {}).length > 3);
  const file = parseRecipe(JSON.stringify(model.save()));
  drain(model.undoSteps());
  assert.equal(JSON.stringify(model.save()), before);
  drain(model.loadSteps(file));
  assert.equal(JSON.stringify(model.save()), JSON.stringify(file));
}
console.log(
  "PASS timed cut, grow, thin, thicken, channel inverses, comb, 1 mm face brushes, independent layers, undo and reload",
);
