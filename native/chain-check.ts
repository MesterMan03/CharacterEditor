import assert from "node:assert/strict";
import { editLink, stops, type LinkEdit } from "../mods/editor/scripts/character/links.ts";
import { headMesh } from "../mods/editor/scripts/character/head.ts";
import { sub, packSheet, type Vec } from "../mods/editor/scripts/model/sheet.ts";
import {
  characterGeometry,
  detailParts,
  pileGeometry,
} from "../mods/editor/scripts/character/appearance.ts";
import { packPile } from "../mods/editor/scripts/character/geometry.ts";
import { bindRig } from "./rig.ts";
import { installCollections } from "./library.ts";
import {
  newBody,
  bodyTypes,
  validateBody,
  type Body,
  type Part,
  type Side,
} from "../mods/editor/scripts/character/catalog.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import { buildCage } from "../mods/editor/scripts/character/cage.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
installCollections();
const id = "fursuit:fursuit",
  presets = bodyTypes.get(id)!.examples!;
const lookup = (p: (typeof presets)[number]) =>
  p.project ? parseRecipe(p.project).sheet!.body! : newBody(id, p);
const model = createSwatch(0, tiledLayout());
// Signed crossings along +X count the closed surface even where two
// shells overlap in projection. Nudge the ray away from exact seam vertices.
function contains(s: typeof model.surface, p: number[]) {
  let hit = 0;
  const { indices, vertices } = s;
  const [x, y, z] = p;
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]],
      b = vertices[indices[i + 1]],
      c = vertices[indices[i + 2]];
    const u1 = b[1] - a[1],
      u2 = c[1] - a[1],
      v1 = b[2] - a[2],
      v2 = c[2] - a[2];
    const det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-14) continue;
    const u = ((y - a[1]) * v2 - (z - a[2]) * u2) / det;
    if (u < 0 || u > 1) continue;
    const v = ((z - a[2]) * u1 - (y - a[1]) * v1) / det;
    if (v < 0 || u + v > 1) continue;
    if (x < a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0])) hit += Math.sign(det);
  }
  return !!hit;
}
const distance = (a: Vec, b: Vec) => Math.hypot(...sub(a, b));
const part = (c: ReturnType<typeof buildCage>, id: string) => c.bones.find((t) => t.id === id)!;
const edit = (b: Body, p: Part, side: Side, i: number, e: LinkEdit | null) => ({
  ...b,
  parts: editLink(b, p, side, false, i, e),
});
let checked = 0;
for (const preset of presets) {
  const b = lookup(preset);
  model.character(b);
  const { cage } = model.surface.body!;
  for (const bone of cage.bones) {
    assert.equal(bone.path.length, stops[bone.part].length + 1);
    for (const [i, p] of bone.path.entries()) {
      assert(p.every(Number.isFinite));
      assert(
        contains(
          model.surface,
          p.map((v) => v + 1e-7),
        ),
        preset.name + " outside " + bone.id + " " + i,
      );
      if (i) {
        assert(distance(p, bone.path[i - 1]) > 0.001);
        checked++;
      }
    }
  }
  const rig = bindRig(
    model,
    characterGeometry(model),
    packSheet(model.surface),
    packPile(pileGeometry(model)),
  );
  assert.equal(rig.links.filter((l) => !l.digit).length, 56);
  assert(rig.links.length > 56 && rig.links.length <= 128);
  const weights = Buffer.from(rig.weights, "base64"),
    bound = new Set<number>();
  for (let i = 0; i < weights.length; i += 3) {
    if (weights[i + 2] < 255) bound.add(weights[i]);
    if (weights[i + 2] > 0) bound.add(weights[i + 1]);
  }
  for (const [index, link] of rig.links.entries())
    if (link.digit) {
      assert(bound.has(index), preset.name + " unweighted " + link.name);
      assert(distance(link.origin, link.end) > 0.0001);
      for (const axis of [link.digit.curlAxis, link.digit.spreadAxis])
        assert(Math.abs(Math.hypot(...axis) - 1) < 1e-5);
      assert(link.owner.startsWith("hand") || link.owner.startsWith("foot"));
    }
  assert.equal(new Set(rig.links.map((l) => l.owner)).size, 31);
  assert.equal(rig.links.filter((l) => l.hinge).length, 4);
  const seen = new Set<string>();
  for (const link of rig.links) {
    assert(!seen.has(link.name));
    assert(!link.parent || seen.has(link.parent));
    seen.add(link.name);
    assert(seen.has(link.owner));
    if (link.hinge) assert(link.hinge[0] <= 0 && link.hinge[1] >= 0);
  }
  const cuff = new Set(
    cage.faces
      .filter((f) => f.part === "forearm" && f.side === 1 && Math.abs(f.along + f.step - 1) < 1e-6)
      .flatMap((f) => f.corners.slice(2)),
  );
  const center: Vec = [0, 0, 0];
  for (const k of cuff) for (let i = 0; i < 3; i++) center[i] += cage.nodes[k].p[i] / cuff.size;
  assert(distance(center, part(cage, "handL").root) < 1e-7);
  const bent = buildCage(edit(b, "arm", 1, 1, { length: 128, bend: 17, roll: 12, width: 144 }));
  assert.deepEqual(part(bent, "handR"), part(cage, "handR"));
  assert.deepEqual(part(bent, "handL").root, part(bent, "forearmL").tip);
  assert(distance(part(bent, "handL").tip, part(cage, "handL").tip) > 0.025);
  const twisted = edit(b, "tail", 0, 4, { length: 145, bend: 18, sway: -20, roll: 20, depth: 76 });
  validateBody(twisted);
  const tail = part(cage, "tail").path,
    changed = part(buildCage(twisted), "tail").path;
  assert(changed.slice(0, 5).every((p, i) => distance(p, tail[i]) < 1e-7));
  assert(Math.abs(distance(changed[5], changed[4]) / distance(tail[5], tail[4]) - 1.45) < 1e-7);
  assert(distance(changed.at(-1)!, tail.at(-1)!) > 0.005);
  let stress = b;
  for (let i = 0; i < 10; i++)
    stress = edit(stress, "tail", 0, i, { bend: 1000, sway: -100, roll: 48 });
  for (const p of ["hips", "waist", "chest", "neck"] as const)
    for (let i = 0; i < stops[p].length; i++)
      stress = edit(stress, p, 0, i, { bend: -90, sway: 90, roll: 77 });
  validateBody(stress);
  const extreme = buildCage(stress);
  assert(extreme.limited.includes("tail") && extreme.limited.includes("neck"));
  assert(extreme.nodes.every((n) => n.p.every(Number.isFinite)));
}
const chase = lookup(presets[0]);
const flush = { ...chase, parts: { ...chase.parts, tail: { style: "fursuit:tail-flush" } } };
validateBody(flush);
model.character(flush);
assert(!model.surface.body!.cage.bones.some((b) => b.part === "tail"));
assert.equal(
  bindRig(
    model,
    characterGeometry(model),
    packSheet(model.surface),
    packPile(pileGeometry(model)),
  ).links.filter((l) => !l.digit).length,
  46,
);
model.character(chase);
const paw = detailParts(model).paw;
model.shape({ body: edit(chase, "hand", 1, 1, { width: 146, depth: 145 }) });
model.finishShape();
const changedPaw = detailParts(model).paw;
assert(
  changedPaw.vertices.some(
    (p, i) => distance(p.slice(0, 3) as Vec, paw.vertices[i].slice(0, 3) as Vec) > 0.008,
  ),
);
drain(model.undoSteps());
const base = model.surface,
  first = headMesh(base)!;
assert(part(base.body!.cage, "handL").root[2] < -0.04);
const pose = edit(
  edit(edit(chase, "tail", 0, 6, { bend: 30, sway: 9 }), "waist", 0, 1, { sway: 12, roll: 6 }),
  "head",
  0,
  1,
  { width: 115, bend: 8 },
);
model.shape({ body: pose });
model.finishShape();
const moved = model.surface,
  last = headMesh(moved)!;
assert.notDeepEqual(first.vertices[0], last.vertices[0]);
assert(moved.vertices.some((v, i) => Math.abs(v[0] - base.vertices[i][0]) > 0.05));
const joint = moved.body!.cage.pose!;
for (const p of last.vertices.filter((_, i) => !(i % 500))) {
  const point = p.slice(0, 3) as Vec;
  assert(distance(joint.world(joint.local(point)), point) < 1e-5);
}
const saved = parseRecipe(JSON.stringify(model.save()));
function drain(it: Generator) {
  while (!it.next().done) {}
}
drain(model.undoSteps());
assert.deepEqual(model.surface.vertices, base.vertices);
drain(model.redoSteps());
assert.deepEqual(model.surface.vertices, moved.vertices);
drain(model.loadSteps(saved));
assert.deepEqual(model.surface.body!.cage.bones, moved.body!.cage.bones);
assert.deepEqual(headMesh(model.surface)!.vertices, last.vertices);
for (const links of [
  [{ bend: 40 }],
  [{ width: 0 }],
  [{ sway: NaN }],
  [{ fake: 1 }],
  Array(11).fill({}),
  [null],
]) {
  const bad = { ...chase, parts: { ...chase.parts, tail: { ...chase.parts.tail, links } } };
  assert.throws(() => validateBody(bad));
}
console.log(
  "PASS",
  checked,
  "links inside",
  presets.length,
  "fitted suits, selective FK, limits, facial mapping, undo and replay",
);
