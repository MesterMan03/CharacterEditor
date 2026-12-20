import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { newBody, bodyTypes, validateBody } from "../mods/editor/scripts/character/catalog.ts";
import { buildCage } from "../mods/editor/scripts/character/cage.ts";
import { faceRegion, packPile } from "../mods/editor/scripts/character/geometry.ts";
import { headMesh, isFabric, comb } from "../mods/editor/scripts/character/head.ts";
import { changeFit } from "../mods/editor/scripts/character/fit.ts";
import { detailParts, placedItems } from "../mods/editor/scripts/character/appearance.ts";
import { newAccessory, mountPicker } from "../mods/editor/scripts/character/accessories.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { projection } from "../mods/editor/scripts/model/projected.ts";
import { makeView } from "../mods/editor/scripts/render/view.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import { startSculpt } from "../mods/editor/scripts/model/sculpt.ts";

installCollections();
const family = "fursuit:fursuit",
  lab = createSwatch(5, tiledLayout());
const drain = (it: Generator) => {
  while (!it.next().done) {}
};
const near = (x: number[], y: number[], epsilon = 1e-8) =>
  assert(x.every((v, i) => Math.abs(v - y[i]) < epsilon));
const v = makeView({ yaw: 0, tilt: 0, x: 0, y: 0, zoom: 1 }, 1280, 640, { free: true });
const examples = bodyTypes.get(family)!.examples!;
for (const ex of examples) {
  const b = newBody(family, ex);
  b.attachments = [];
  const rest = buildCage(b),
    stash = JSON.stringify(rest.nodes);
  const parts = { ...b.parts, head: { ...b.parts.head, turn: 25, angle: 12, pitch: -11 } };
  const turned = buildCage({ ...b, parts });
  const jaw = turned.bones.find((t) => t.part === "head")!,
    neck = turned.bones.find((t) => t.part === "neck")!;
  near(jaw.root, neck.tip);
  for (const p of rest.nodes) near(turned.pose!.local(turned.pose!.world(p.p)), p.p);
  assert.equal(JSON.stringify(rest.nodes), stash);
  assert.equal(JSON.stringify(buildCage(b).nodes), stash);
  lab.character({ ...b, face: { ...b.face, fur: "bare" } });
  const shorn = headMesh(lab.surface)!;
  assert.equal(
    shorn.rest.filter((p) => isFabric(p) && comb(p).mm > 0).length,
    0,
    "Bare still growing hair on " + ex.name,
  );
  assert.equal(packPile(shorn), undefined);
  const face = changeFit({ ...b.face, fur: "short" }, "cheeks", 1, true, { pile: 24 });
  lab.character({ ...b, face });
  for (const p of headMesh(lab.surface)!.rest)
    if (isFabric(p)) assert.equal(comb(p).mm, faceRegion.get(p) === "cheeks" ? 24 : 4);
}
const body = newBody(
  family,
  examples.find((b) => b.id === "biscuit"),
);
const parts = { ...body.parts, head: { ...body.parts.head, turn: 9, angle: -11, pitch: 4 } };
lab.character({ ...body, parts });
const head = headMesh(lab.surface)!,
  pose = head.pose!;
const camera = () => ({ ...v.projection(0.004, 1), sheet: lab.surface.shape, areaDensity: true });
const hit = mountPicker(lab.surface, detailParts(lab), v);
const index = projection(camera(), lab.surface);
index.surface();
const source = head.vertices.find((p, k) => {
  if (
    !isFabric(p) ||
    faceRegion.get(head.rest[k]) !== "cheeks" ||
    head.rest[k][0] < 0.09 ||
    p[7] < 0.67
  )
    return false;
  const [u, w] = v.screen(...(v.project(p[0], p[1], p[2]) as [number, number]));
  return (
    hit(u, w).feature === "cheeks" &&
    index.centers(u, w, { ...lab.brush, mirrorX: true }).length === 2
  );
});
assert(source);
const [px, py] = v.project(source[0], source[1], source[2]);
const [u, w] = v.screen(px, py);
const anchor = hit(u, w).anchor!;
const pair = {
  ...newAccessory("fursuit:spur", anchor),
  pair: true,
  upright: true,
  yaw: 25,
  roll: 12,
};
const posed = { ...body, parts, attachments: [pair] };
validateBody(posed);
lab.shape({ body: posed });
lab.finishShape();
const dab = startSculpt(
  lab.surface,
  v,
  { tool: "Inflate", size: 5, strength: 84, mirror: true },
  px,
  py,
)!;
lab.shape(dab(px, py));
lab.finishShape();
assert(Object.keys(lab.surface.shape.headEdits ?? {}).length >= 2);
Object.assign(lab.brush, { mirrorX: true, strength: 89, size: 5 });
Object.assign(lab.palette, { coat: 2, faceMask: "cheeks" });
lab.beginStroke("Comb", u, w, 1, camera());
drain(lab.dragSteps(u + 0.012, w - 0.009));
lab.endStroke();
const withEdits = headMesh(lab.surface)!;
assert(packPile(withEdits)!.area > 0);
for (const side of [1, -1]) {
  const edited = Object.entries(lab.surface.shape.headEdits!).find(([k]) =>
    k.includes("/" + side + "cheek/"),
  );
  assert(edited && Object.keys(edited[1].offsets).length > 0);
  assert(Object.values(edited[1].guides).some((g) => g.layers?.[2]?.groom));
}
const pinned = placedItems(lab).mesh.vertices;
const raw = JSON.stringify(lab.save());
lab.shape({ body: { ...posed, parts: body.parts } });
lab.finishShape();
const original = headMesh(lab.surface)!;
const unpinned = placedItems(lab).mesh.vertices;
assert.equal(unpinned.length, pinned.length);
for (let i = 0; i < pinned.length; i++) near(pose.local(pinned[i]), unpinned[i]);
assert.equal(withEdits.vertices.length, original.vertices.length);
for (let i = 0; i < original.vertices.length; i++)
  near(pose.local(withEdits.vertices[i]), original.vertices[i]);
drain(lab.undoSteps());
assert.equal(JSON.stringify(lab.save()), raw);
drain(lab.loadSteps(parseRecipe(raw)));
assert.deepEqual(headMesh(lab.surface)!.vertices, withEdits.vertices);
console.log(
  "PASS neck continuity, local edits, mirror, paired supports, undo, reload and independent starting coats on",
  examples.length,
  "templates",
);
