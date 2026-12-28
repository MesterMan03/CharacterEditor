// End-to-end test of the actual gallery payload, including plates, pins,
// persistent brush work and the geometry used by the GPU.
import assert from "node:assert/strict";
import { loosePins } from "./contact.ts";
import { readFileSync } from "node:fs";
import { installCollections, collections } from "./library.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import { bodyTypes, validateBody } from "../mods/editor/scripts/character/catalog.ts";
import {
  detailParts,
  placedItems,
  pileGeometry,
} from "../mods/editor/scripts/character/appearance.ts";
import { locateAnchor } from "../mods/editor/scripts/character/head.ts";
import { packPile } from "../mods/editor/scripts/character/geometry.ts";

installCollections();
const family = "fursuit:fursuit";
assert.deepEqual([...bodyTypes.keys()], [family]);
const types = bodyTypes.get(family)!;
const examples = types.examples!.filter((b) => b.project);
const drain = (it: Generator) => {
  while (!it.next().done) {}
};
assert.equal(examples.length, 14);
assert.equal(new Set(types.examples!.map((ex) => ex.id)).size, 16);
assert.ok(collections.fursuit.textures.length >= 16);
const model = createSwatch(5, tiledLayout());
let pins = 0,
  sections = 0,
  guides = 0;
for (const ex of examples) {
  const file = parseRecipe(ex.project!);
  assert.equal(file.format, "whatever-character");
  assert.equal(file.sheet?.body?.family, family);
  assert.deepEqual(
    JSON.parse(ex.project!),
    JSON.parse(readFileSync("mods/fursuit/scripts/studies/" + ex.id + ".json", "utf8")),
  );
  const thumb = readFileSync("mods/fursuit/assets/previews/" + ex.portrait + ".png");
  assert.ok(thumb.readUInt32BE(16) >= 240 && thumb.readUInt32BE(20) >= 240);
  drain(model.loadSteps(file, 32768));
  const b = model.surface.shape.body!;
  validateBody(b);
  const parts = detailParts(model),
    items = placedItems(model);
  assert.equal(items.ends.length, b.attachments.length);
  assert.deepEqual(
    loosePins(model.surface, parts, items),
    [],
    ex.name + " has floating accessories",
  );
  for (const a of b.attachments) {
    pins++;
    const d = a.support;
    if (d?.section) {
      sections++;
      assert.ok(
        locateAnchor(parts[d.kind], d.section, d.index, d.u, d.v),
        ex.id + " lost " + d.section,
      );
    }
  }
  for (const mesh of [model.surface, parts.head, parts.paw, items.mesh]) {
    assert.ok(
      mesh.vertices.every((v) => v.every(Number.isFinite)),
      ex.id + " has an invalid vertex",
    );
    assert.equal(mesh.indices.length % 3, 0);
    assert.ok(
      mesh.indices.every((i) => i >= 0 && i < mesh.vertices.length),
      ex.id + " has an invalid index",
    );
  }
  const rest = JSON.stringify(model.save());
  const pile = packPile(pileGeometry(model))!.data;
  for (const section of Object.values(model.surface.shape.headEdits ?? {}))
    guides += Object.keys(section.guides ?? {}).length;
  // Prove these load as editable proportions, with normal undo semantics.
  const head = { ...b.parts.head, turn: (b.parts.head.turn ?? 0) + 5 };
  model.shape({ body: { ...b, parts: { ...b.parts, head } } });
  model.finishShape();
  assert.notEqual(JSON.stringify(model.save()), rest);
  drain(model.undoSteps());
  assert.equal(JSON.stringify(model.save()), rest);
  drain(model.loadSteps(parseRecipe(rest)));
  assert.deepEqual(placedItems(model).anchors, items.anchors);
  assert.deepEqual(packPile(pileGeometry(model))!.data, pile);
  assert.deepEqual(JSON.parse(JSON.stringify(model.save())), JSON.parse(rest));
  console.log("OK", ex.name, b.attachments.length, "pins");
}
assert.ok(guides > 100 && pins > 25 && sections > 3, JSON.stringify({ guides, pins, sections }));
console.log(
  "PASS",
  examples.length,
  "editable projects,",
  pins,
  "pins,",
  sections,
  "panel bookmarks,",
  guides,
  "head edits",
);
