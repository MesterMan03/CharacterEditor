import assert from "node:assert/strict";
import { collections, installCollections } from "./library.ts";
import { installPack } from "../mods/editor/scripts/character/library.ts";
import {
  families,
  bodyTypes,
  textures,
  newBody,
  replacePart,
  validateBody,
  setStance,
  catalog,
} from "../mods/editor/scripts/character/catalog.ts";
import { randomBody } from "../mods/editor/scripts/character/random.ts";
import { buildSheet, square, type Surface } from "../mods/editor/scripts/model/sheet.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { surfaceOrder, surfaceOrderSteps } from "../mods/editor/scripts/render/population.ts";
import { stampMask, outlines } from "../mods/editor/scripts/character/pattern.ts";
import {
  characterGeometry,
  pileGeometry,
  undercoat,
  undercoatSteps,
} from "../mods/editor/scripts/character/appearance.ts";
import { packPile } from "../mods/editor/scripts/character/geometry.ts";

function manifold(s: Surface) {
  const pending = new Set<number>(),
    used = new Set<number>();
  for (let j = 0; j < s.indices.length; j += 3) {
    for (let k = 0; k < 3; k++) {
      const a = s.indices[j + k],
        b = s.indices[j + ((k + 1) % 3)];
      assert(a !== b && s.vertices[a].every(Number.isFinite));
      const id = a * 65536 + b;
      assert(!used.has(id), "duplicate directed edge");
      used.add(id);
      if (!pending.delete(b * 65536 + a)) pending.add(id);
    }
  }
  assert.equal(pending.size, 0, "open edge");
  assert.equal(s.vertices.length - s.indices.length / 6, 2);
}
assert.equal(families.length, 0);
installCollections();
assert.deepEqual(families, ["fursuit:fursuit"]);
const heads = catalog.head.length;
assert.throws(() =>
  installPack("broken", {
    ...collections.fursuit,
    components: [{ ...collections.fursuit.components[0], guideMap: ["!"] }],
  }),
);
assert.equal(catalog.head.length, heads);
for (const f of families) {
  for (let seed = 1; seed <= 32; seed++) {
    const b = randomBody(f, seed);
    validateBody(b);
    assert.deepEqual(b, randomBody(f, seed));
    manifold(buildSheet({ ...square(), body: b }));
  }
}
for (const stance of ["digitigrade", "plantigrade"] as const) {
  const b = setStance(newBody("fursuit:fursuit"), stance);
  validateBody(b);
  manifold(buildSheet({ ...square(), body: b, levels: { 122: 3, 391: 4, 816: 3 } }));
}
const mask = textures.get("fursuit:heart")!;
assert(outlines(mask).length > 0);
const read = stampMask(mask, 0);
assert(read(0, 0) > 0.7 && read(-0.98, 0.97) === 0);
const model = createSwatch(5, tiledLayout());
const family = "fursuit:fursuit";
for (const example of bodyTypes.get(family)!.examples!) {
  const body = newBody(family, example);
  model.character(body);
  const layout = tiledLayout();
  const other = createSwatch(5, layout);
  let batches = 0;
  for (const _ of other.characterSteps(body, false, 4096)) batches++;
  assert(batches > 1);
  assert.deepEqual(other.fiber, model.fiber);
  assert.deepEqual(other.colors, model.colors);
  assert.deepEqual(other.save(), model.save());
  assert.deepEqual(other.surface.vertices, model.surface.vertices);
  assert.deepEqual(other.surface.indices, model.surface.indices);
  const population = surfaceOrderSteps(other.surface, other.fiber, layout.order, 8192);
  let result = population.next();
  assert(!result.done);
  while (!result.done) result = population.next();
  assert.deepEqual(result.value, surfaceOrder(model.surface, model.fiber, layout.order));
  const backing = undercoatSteps(other, 4096);
  let finished = backing.next();
  assert(!finished.done);
  while (!finished.done) finished = backing.next();
  assert.deepEqual(finished.value, undercoat(model));
  manifold(model.surface);
  const mesh = characterGeometry(model);
  assert(mesh.vertices.length > 25000 && mesh.vertices.every((v) => v.every(Number.isFinite)));
  assert(mesh.indices.every((i) => i >= 0 && i < mesh.vertices.length));
  assert(packPile(pileGeometry(model))!.area > 0);
  const proj = {
    yaw: 0,
    tilt: 0,
    distance: 3.5,
    ox: 0,
    oy: 0,
    height: 0,
    lengthScale: 0.001,
    density: 1,
    tip: 1,
    areaDensity: true,
    sheet: model.surface.shape,
  };
  model.palette.pattern = "fursuit:heart";
  model.palette.pigment = "#1199ee";
  model.beginStroke("Solid", 0.05, 0.36, 1, proj);
  model.endStroke();
  assert(
    model.painted.some((v) => !!(v & 2)),
    "Pattern missed the chest",
  );
  const before = model.fiber.slice();
  model.beginStroke("Tuft", -0.09, 0.34, 1, proj);
  for (const _ of model.dragSteps(-0.146, 0.397)) {
  }
  model.endStroke();
  assert(
    model.painted.some((v) => !!(v & 1)),
    "Tuft missed the chest",
  );
  for (const _ of model.undoSteps()) {
  }
  assert.deepEqual(model.fiber, before);
  for (const _ of model.redoSteps()) {
  }
  // A fast partial slider update must agree with a full dress on load,
  // even when hand-combed guides and painted colors share the changed area.
  for (const pile of [0, 48, 9]) {
    const current = model.surface.shape.body!;
    model.shape({
      body: replacePart(current, "chest", 0, false, { ...current.parts.chest, pile }),
    });
  }
  model.finishShape();
  for (const _ of other.loadSteps(parseRecipe(JSON.stringify(model.save())))) {
  }
  assert.deepEqual(other.surface.axes, model.surface.axes);
  assert(
    other.fiber.every((value, i) => value === model.fiber[i]),
    "Pile slider disagrees with reload",
  );
  assert(
    other.colors.every((value, i) => value === model.colors[i]),
    "Pile slider changed dye",
  );
  const old = JSON.stringify(model.save());
  model.fill("Solid");
  const colored = JSON.stringify(model.save());
  assert.notEqual(colored, old);
  for (const _ of model.undoSteps()) {
  }
  assert.equal(JSON.stringify(model.save()), old);
  for (const _ of model.redoSteps()) {
  }
  assert.equal(JSON.stringify(model.save()), colored);
  for (const _ of other.loadSteps(parseRecipe(colored), 4096)) {
  }
  assert.deepEqual(other.colors, model.colors);
  assert.deepEqual(other.fiber, model.fiber);
  assert.equal(other.strokeCount, 0);
  console.log(example.name, mesh.vertices.length, "vertices", mesh.indices.length / 3, "triangles");
}
console.log(
  "PASS collections, deterministic randomizer, both stances, welded topology, mask, pile, history and character files",
);
