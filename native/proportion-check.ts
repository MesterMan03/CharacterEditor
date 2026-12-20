import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import {
  newBody,
  bodyTypes,
  validateBody,
  profile,
} from "../mods/editor/scripts/character/catalog.ts";
import { headMesh, comb, isFabric } from "../mods/editor/scripts/character/head.ts";
import { faceRegion, packPile } from "../mods/editor/scripts/character/geometry.ts";
import {
  proportion,
  buildsList,
  buildProportions,
  clearProportions,
} from "../mods/editor/scripts/character/proportions.ts";
import { changeFit, faceFit } from "../mods/editor/scripts/character/fit.ts";
import { buildCage } from "../mods/editor/scripts/character/cage.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import { makeView } from "../mods/editor/scripts/render/view.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { surfacePicker } from "../mods/editor/scripts/model/sculpt.ts";

installCollections();
const family = "fursuit:fursuit";
const model = createSwatch(5, tiledLayout());
const drain = (it: Generator) => {
  while (!it.next().done) {}
};
for (const preset of [undefined, ...bodyTypes.get(family)!.examples!.slice(0, 2)]) {
  const b = newBody(family, preset);
  const cage = buildCage(b);
  const def = profile(b, "arm", 1);
  const parts = proportion(b, "arm", 1, false, "length", def.length * 1.25);
  const next = buildCage({ ...b, parts });
  const joint = (c: typeof cage, id: string) => c.bones.find((t) => t.id === id)!;
  assert.equal(joint(cage, "armL").parent, "chest");
  assert.equal(joint(cage, "handR").parent, "forearmR");
  assert.deepEqual(joint(next, "forearmL").root, joint(next, "armL").tip);
  assert.deepEqual(joint(next, "handL").root, joint(next, "forearmL").tip);
  assert.deepEqual(joint(next, "handR"), joint(cage, "handR"));
  assert(joint(next, "handL").tip[1] < joint(cage, "handL").tip[1] - 0.03);
  assert.deepEqual(joint(next, "armL").root, joint(cage, "armL").root);
  const extended = proportion(b, "arm", 1, true, "girth", def.width * 1.2);
  for (const p of [extended.armL, extended.armR]) {
    assert(p.width! > def.width && p.depth! > def.depth);
  }
  const deep = proportion(b, "arm", 1, false, "depth", def.depth * 0.9);
  assert.equal(profile({ ...b, parts: deep }, "arm", 1).width, def.width);
  assert.deepEqual(
    clearProportions({ ...b, parts: extended }, "arm", 1, true).armL,
    clearProportions(b).armL,
  );
  for (const shape of buildsList) {
    const built = { ...b, parts: buildProportions(b, shape) };
    validateBody(built);
    assert(buildCage(built).nodes.every((p) => p.p.every(Number.isFinite)));
  }
  model.character(b);
  const start = headMesh(model.surface)!;
  assert(start.rest.every((p) => faceRegion.has(p)));
  const adjust = {
    ...b,
    parts,
    face: {
      ...b.face,
      fit: {
        eyes: { width: 120, irisSize: 124 },
        muzzle: { depth: 125 },
        nose: { color: "#906053" },
        mouth: { curve: 8 },
      },
    },
  };
  adjust.face = changeFit(adjust.face, "eyes", -1, false, {
    color: "#cea31f",
    roll: 11,
  }) as typeof adjust.face;
  assert(!faceFit(adjust.face, "eyes", 1).color);
  assert.equal(faceFit(adjust.face, "eyes", -1).width, 120);
  assert.equal(faceFit(adjust.face, "eyes", -1).color, "#cea31f");
  const both = changeFit(adjust.face, "eyes", -1, true, { color: "#321010" });
  assert.equal(faceFit(both, "eyes", -1).color, "#321010");
  assert.equal(faceFit(both, "eyes", 1).color, "#321010");
  assert.equal(faceFit(both, "eyes", -1).roll, 11);
  assert.deepEqual(faceFit(changeFit(both, "eyes", 1, true, null), "eyes", -1), {});
  validateBody(adjust);
  model.shape({ body: adjust });
  model.finishShape();
  const end = headMesh(model.surface)!;
  assert.deepEqual(end.sections, start.sections);
  assert.equal(end.rest.length, start.rest.length);
  const tip = (m: typeof start) =>
    Math.max(...m.rest.filter((p) => faceRegion.get(p) === "nose").map((p) => p[2]));
  assert(tip(end) > tip(start) + 0.01);
  assert(end.rest.every((p) => p.every(Number.isFinite)));
  const seams = new Map<string, number>();
  for (let i = 0; i < start.rest.length; i++) {
    const k = start.rest[i]
      .slice(0, 3)
      .map((v) => Math.round(v * 1e7))
      .join();
    const match = seams.get(k);
    if (
      match !== undefined &&
      faceRegion.get(start.rest[i]) !== faceRegion.get(start.rest[match]) &&
      preset
    )
      assert.deepEqual(end.rest[i].slice(0, 3), end.rest[match].slice(0, 3), "cut edge split");
    else seams.set(k, i);
  }
  drain(model.undoSteps());
  assert.deepEqual(headMesh(model.surface)!.vertices, start.vertices);
  drain(model.redoSteps());
  const stored = parseRecipe(JSON.stringify(model.save()));
  drain(model.loadSteps(stored));
  assert.deepEqual(headMesh(model.surface)!.vertices, end.vertices);
  assert.deepEqual(model.surface.body!.cage.bones, next.bones);
  for (const invalid of [
    { eyes: { height: 0 } },
    { eyes: { color: "#12345" } },
    { fake: {} },
    { eyes: { flow: "sew" } },
  ]) {
    assert.throws(() => validateBody({ ...b, face: { ...b.face, fit: invalid as never } }));
  }

  const bare = { ...b, face: { ...b.face, fur: "bare" as const } };
  model.shape({ body: bare });
  model.finishShape();
  const smooth = headMesh(model.surface)!;
  assert.equal(packPile(smooth), undefined);
  assert(smooth.rest.filter(isFabric).every((p) => comb(p).mm === 0));
  const brushed = {
    ...bare,
    face: changeFit(bare.face, "ears", 1, false, { pile: 24, flow: "out" }),
  };
  model.shape({ body: brushed });
  model.finishShape();
  const ear = headMesh(model.surface)!;
  for (const p of ear.rest)
    if (isFabric(p)) assert.equal(comb(p).mm, faceRegion.get(p) === "ears" && p[0] >= 0 ? 24 : 0);
  assert(packPile(ear)!.area > 0);
  const view = makeView({ yaw: 0, tilt: 0, x: 0, y: 0, zoom: 1 }, 1280, 640, { free: true });
  const pick = surfacePicker(ear, view);
  let point: number[] | undefined;
  for (let j = 0; j < ear.indices.length; j += 3) {
    const tri = ear.indices.slice(j, j + 3).map((i) => ear.vertices[i]);
    if (!tri.every((p) => p[0] > 0 && isFabric(p) && faceRegion.get(p) === "ears")) continue;
    const c = [0, 1, 2].map((q) => (tri[0][q] + tri[1][q] + tri[2][q]) / 3);
    const [u, v] = view.screen(...(view.project(c[0], c[1], c[2]) as [number, number]));
    if (pick.hit(u, v)?.[3] !== j) continue;
    point = [u, v];
    break;
  }
  assert(point);
  const projection = {
    ...view.projection(model.scene.lengthMm / 25000, 1),
    sheet: model.surface.shape,
    areaDensity: true,
  };
  Object.assign(model.brush, { size: 15, hard: 100, strength: 100, mirrorX: true });
  Object.assign(model.palette, { faceMask: "ears", faceSide: 1, coat: 3 });
  model.beginStroke("Frizz", point[0], point[1], 1, projection);
  model.endStroke();
  assert(!model.painted.some((n) => n), "face mask leaked onto body");
  let marked = 0;
  for (const s of ear.sections) {
    const guide = model.surface.shape.headEdits?.[s.id]?.guides ?? {};
    for (const [id, g] of Object.entries(guide)) {
      const p = ear.rest[+id + s.start];
      assert(faceRegion.get(p) === "ears" && p[0] >= 0);
      assert(g.layers?.[3]?.groom && !g.groom);
      marked++;
    }
  }
  assert(marked > 0);
  console.log(preset?.name ?? "Starter", "passed. Masked ear guides", marked);
}
console.log(
  "PASS joint hierarchy, girth, builds, face fit, seam continuity, bare and regional groom, history and reload",
);
