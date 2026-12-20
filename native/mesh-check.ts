import assert from "node:assert/strict";
import {
  buildSheet,
  packSheet,
  cellCount,
  cellBudget,
  packedCapacity,
  vertexCapacity,
  indexCapacity,
  columns,
  rows,
  square,
  validateSheet,
  flat,
  type Surface,
} from "../mods/editor/scripts/model/sheet.ts";
import { trianglePicker } from "../mods/editor/scripts/model/picking.ts";
import { projectedIndex } from "../mods/editor/scripts/model/projected.ts";
import { prepareSculpt, startSculpt, surfacePicker } from "../mods/editor/scripts/model/sculpt.ts";
import { makeView, fitSheet } from "../mods/editor/scripts/render/view.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";

function topology(mesh: Surface) {
  const { indices, vertices } = mesh;
  const edges = new Map<string, number>();
  for (let i = 0; i < indices.length; i += 3) {
    const tri = indices.slice(i, i + 3);
    assert.equal(new Set(tri).size, 3);
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3];
      assert.ok(a >= 0 && a < vertices.length);
      const key = [Math.min(a, b), Math.max(a, b)].join();
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...edges.values()].every((n) => n === 1 || n === 2));
  const rim = [...edges].filter(([, n]) => n === 1);
  for (const [edge] of rim) {
    const [a, b] = edge.split(",").map((i) => vertices[Number(i)]);
    const boundary = (q: number) => a[q] === b[q] && (a[q] === 0 || a[q] === 1);
    assert.ok(
      boundary(4) || (!mesh.shape.closed && boundary(3)),
      "split inside surface " + JSON.stringify([edge, a, b, mesh.shape.levels]),
    );
  }
  if (!Object.keys(mesh.shape.levels ?? {}).length)
    assert.equal(rim.length, 2 * (columns + (mesh.shape.closed ? 0 : rows)));
  assert.equal(vertices.length - edges.size + indices.length / 3, mesh.shape.closed ? 0 : 1);
  for (const v of vertices) {
    assert.ok(v.every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(...v.slice(5)) - 1) < 1e-6);
  }
}
const initial = buildSheet(square());
topology(initial);
assert.deepEqual(initial.sample(0, 0).slice(0, 6), [0, 0, 0, 0, 1, 0]);
assert.deepEqual(initial.sample(0.5, 0.5).slice(0, 3), [0.5, 0, 0.5]);
for (const bend of [1, 90, 180, 270, 350]) {
  const open = buildSheet({
    ...square(),
    width: 164,
    length: 85,
    bend,
    taper: 18,
    twist: 35,
    bulge: 12,
  });
  topology(open);
  const loop = buildSheet({ ...open.shape, closed: true });
  topology(loop);
  for (const t of [-0.5, -0.1, 0.17, 0.5]) {
    const a = loop.sample(-0.5, t),
      b = loop.sample(0.5, t);
    for (let i = 0; i < 12; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-6);
  }
}
const tube = buildSheet({ ...square(), closed: true, width: 200 });
for (const [width, left] of [
  [368, 372],
  [800, 480],
  [1440, 480],
]) {
  for (const [yaw, tilt] of [
    [23, 43],
    [0, 0],
    [25, -62],
    [0, 90],
  ]) {
    for (const mesh of [
      tube,
      buildSheet({ ...square(), width: 320, length: 240, twist: 90, bulge: 88 }),
    ]) {
      const camera = { yaw, tilt, zoom: 1, x: 0, y: 0 };
      camera.zoom = fitSheet(mesh, camera, width, left);
      const v = makeView(camera, width, 640, { free: true, screenWidth: width + left, left });
      for (const p of mesh.vertices) {
        const [x, y] = v.project(p[0], p[1], p[2]);
        assert.ok(
          x >= left + width * 0.09 && x <= left + width * 0.91 && y >= 78 && y <= 550,
          "framing missed",
        );
      }
    }
  }
}
const hit = trianglePicker(tube, (x, y, z) => [(x * 8) / (8 - y), (-z * 8) / (8 - y), y], 8).hit(
  0,
  0,
);
assert.ok(hit && Math.abs(hit[2] - 1 / Math.PI) < 1e-6);
const view = makeView({ yaw: 0, tilt: 90, zoom: 1, x: 0, y: 0 }, 880, 640);
const sculpt = startSculpt(
  tube,
  view,
  { tool: "Inflate", size: 45, strength: 100, mirror: false },
  view.CX,
  view.CY,
)!;
assert.ok(sculpt);
const raised = sculpt(view.CX, view.CY - 60);
assert.ok(Object.keys(raised.offsets).length > 0);
const next = buildSheet({ ...tube.shape, ...raised });
assert.ok(next.sample(0, 0)[1] > tube.sample(0, 0)[1]);
assert.deepEqual(next.sample(0.5, 0).slice(0, 3), tube.sample(0.5, 0).slice(0, 3));
assert.deepEqual(sculpt(view.CX, view.CY - 60), {});
assert.notDeepEqual(sculpt(view.CX, view.CY).offsets, raised.offsets);
const underside = makeView({ yaw: 0, tilt: -90, zoom: 1, x: 0, y: 0 }, 880, 640, { free: true });
const seam = startSculpt(
  tube,
  underside,
  { tool: "Inflate", size: 15, strength: 100, mirror: false },
  underside.CX,
  underside.CY,
)!;
const seamEdit = seam(underside.CX, underside.CY - 24);
assert.ok(seamEdit.offsets[330]);
assert.deepEqual(seamEdit.offsets[330], seamEdit.offsets[362]);
const twisted = buildSheet({ ...square(), bend: 90, twist: 95 });
const picked = twisted.vertices[twisted.id(9, 5)];
const [px, py] = view.project(picked[0], picked[1], picked[2]);
const grab = startSculpt(
  twisted,
  view,
  { tool: "Grab", size: 8, strength: 100, mirror: true },
  px,
  py,
)!;
const mirrored = grab(px + 30, py + 15).offsets;
const l = mirrored[twisted.id(9, 5)],
  r = mirrored[twisted.id(columns - 9, 5)];
assert.ok(l && r && Math.abs(l[0]) > 0.001);
assert.deepEqual(r, [-l[0], l[1], l[2]]);
const smoothed = buildSheet({ ...tube.shape, ...raised });
for (const tool of ["Smooth", "Restore"] as const) {
  const relax = startSculpt(
    smoothed,
    view,
    { tool, size: 45, strength: 100, mirror: false },
    view.CX,
    view.CY,
  )!;
  const softened = buildSheet({ ...smoothed.shape, ...relax(view.CX + 265, view.CY) });
  assert.ok(softened.sample(0, 0)[1] < smoothed.sample(0, 0)[1]);
}
assert.throws(() => validateSheet({ ...square(), width: 0 }));
assert.throws(() => validateSheet({ ...square(), offsets: { 3455: [1, 2, 3] } }));
assert.throws(() => validateSheet({ ...square(), closed: 1 }));
const lab = createSwatch(0, tiledLayout());
assert.ok(flat(lab.surface.shape));
lab.shape({ bend: 110 });
lab.finishShape(true);
assert.ok(flat(lab.surface.shape));
assert.equal(lab.strokeCount, 0);
lab.shape({ bend: 20 });
lab.shape({ bend: 180, width: 200 });
lab.finishShape();
lab.shape({ closed: true });
lab.finishShape();
lab.shape(raised);
lab.finishShape();
const saved = JSON.stringify(lab.save());
lab.undoSteps().next();
assert.deepEqual(lab.surface.shape, { ...tube.shape, bend: 180 });
lab.undoSteps().next();
assert.equal(lab.surface.shape.closed, false);
assert.equal(lab.surface.shape.bend, 180);
lab.undoSteps().next();
assert.ok(flat(lab.surface.shape));
for (let i = 0; i < 3; i++) lab.redoSteps().next();
assert.equal(JSON.stringify(lab.save()), saved);
const original = lab.surface.vertices;
for (const _ of lab.loadSteps(parseRecipe(saved))) {
}
assert.deepEqual(lab.surface.vertices, original);
assert.equal(JSON.stringify(lab.save()), saved);
console.log(
  "PASS indexed sheet, welded open rims, seam frames, perspective picking, hidden wall, brush history and shape round-trip",
);

// Exercise the actual fur picker from above and below a hollow tube. The two
// views must edit disjoint regions, even though both project onto the center.
lab.shape({ ...square(), width: 200, closed: true });
lab.finishShape();
lab.brush.size = 7;
lab.brush.strength = 100;
lab.palette.pigment = "#00ff00";
const before = lab.colors.slice();
const center = (tilt: number) => {
  const v = makeView({ yaw: 0, tilt, zoom: 1, x: 0, y: 0 }, 850, 640, { free: true });
  const projection = { ...v.projection(0.004, 0.95), sheet: lab.surface.shape };
  // A press can interrupt preparation, including after a camera change.
  assert.equal(lab.prepareBrush("Solid", { ...projection, yaw: 36 }), false);
  assert.equal(lab.prepareBrush("Solid", projection), false);
  if (tilt < 0) {
    for (let i = 0; i < 10 && !lab.prepareBrush("Solid", projection); i++) {}
    assert.ok(lab.prepareBrush("Solid", projection));
  }
  lab.beginStroke("Solid", 0, 0, 1, projection);
  lab.endStroke();
};
const start = performance.now();
center(90);
const elapsed = performance.now() - start;
const painted = lab.colors.slice();
let top = 0;
for (let i = 0; i < 131072; i++)
  if (painted[i * 128] !== before[i * 128]) {
    top++;
    assert.ok(Math.abs(lab.fiber[i * 20]) < 0.25, "paint went through to underside");
  }
assert.ok(top > 100);
lab.undoSteps().next();
assert.deepEqual(lab.colors, before);
lab.redoSteps().next();
assert.deepEqual(lab.colors, painted);
center(-90);
const activeTube = lab.save();
assert.equal(activeTube.brushSheets, undefined);
assert.equal(activeTube.strokes.at(-1)?.projection?.sheetIndex, 0);
let bottom = 0;
for (let i = 0; i < 131072; i++)
  if (lab.colors[i * 128] !== painted[i * 128]) {
    bottom++;
    assert.ok(Math.abs(lab.fiber[i * 20]) > 0.25, "paint went through to top");
  }
assert.ok(bottom > 100);
lab.shape({ closed: false, bend: 120 });
lab.finishShape();
const dye = lab.colors.slice(),
  file = JSON.stringify(lab.save());
const compact = parseRecipe(file);
assert.equal(compact.brushSheets?.length, 1);
assert.ok(compact.strokes.every((s) => s.projection?.sheetIndex === 1));
compact.strokes[0].projection!.sheetIndex = 7;
assert.throws(() => parseRecipe(JSON.stringify(compact)));
for (const _ of lab.loadSteps(parseRecipe(file))) {
}
assert.deepEqual(lab.colors, dye);
assert.equal(lab.surface.shape.closed, false);
assert.equal(lab.surface.shape.bend, 120);
assert.equal(JSON.stringify(lab.save()), file);
console.log(
  "PASS depth-tested tube dye, both sides and replay after reopening. First projected stroke",
  Math.round(elapsed),
  "ms.",
);

// Querying an isolated disk must agree with building all projected cells first.
for (const [yaw, tilt] of [
  [0, 90],
  [35, -22],
  [53, 7],
]) {
  const v = makeView({ yaw, tilt, zoom: 1, x: 0, y: 0 }, 800, 640, {
    free: true,
    screenWidth: 1280,
    left: 480,
  });
  const p = { ...v.projection(0.004, 0.95), sheet: { ...tube.shape, twist: 43, taper: 28 } };
  const lazy = projectedIndex(lab.fiber, p, 0),
    full = projectedIndex(lab.fiber, p, 0);
  full.visit(0, 0, 3, () => {});
  for (let i = 0; i < 8; i++) {
    const x = 0.35 * Math.sin(i * 5.1),
      y = 0.38 * Math.cos(i * 2);
    const a: number[] = [],
      b: number[] = [];
    lazy.visit(x, y, 0.09, (k) => a.push(k));
    full.visit(x, y, 0.09, (k) => b.push(k));
    assert.deepEqual(a.sort(), b.sort());
  }
}
console.log(
  "PASS framing at three widths, cancelling edits, seam sculpting and incremental brush selection",
);

// A stroke enters several new patches, with no direct topology controls.
const fine = { tool: "Ridge", size: 2, strength: 80, mirror: false, hard: 22 } as const;
prepareSculpt(initial, view);
const ready = surfacePicker(initial, view);
assert.equal(surfacePicker(initial, { ...view }), ready);
assert.notEqual(surfacePicker(initial, underside), ready);
const draw = startSculpt(initial, view, fine, view.CX, view.CY)!;
const firstStamp = draw(view.CX, view.CY);
assert.ok(firstStamp.offsets![346][1] > 0);
assert.deepEqual(draw(view.CX, view.CY), {});
const fineStroke = draw(view.CX + view.K * 0.13, view.CY);
const detailed = buildSheet({ ...initial.shape, ...fineStroke });
validateSheet(detailed.shape);
topology(detailed);
assert.ok(detailed.vertices.length > initial.vertices.length);
assert.ok(Object.keys(detailed.shape.levels!).length < 30);
assert.equal(detailed.divisions[0], 1);
assert.ok(detailed.sample(0.126, 0)[1] > 0, "stroke missed the end");
assert.ok(detailed.sample(0.065, 0)[1] > 0, "gap between pointer events");
assert.equal(detailed.sample(0.15, 0.1)[1], 0);
assert.ok(cellCount(detailed.shape.levels!) <= cellBudget);
const soft = startSculpt(initial, view, fine, view.CX, view.CY)!(view.CX, view.CY, 0.25);
assert.ok(Math.abs(soft.offsets![346][1] * 4 - firstStamp.offsets![346][1]) < 1e-8);
const detailedTube = buildSheet({
  ...tube.shape,
  ...startSculpt(tube, underside, fine, underside.CX, underside.CY)!(underside.CX, underside.CY),
});
topology(detailedTube);
assert.ok(detailedTube.vertices.length > tube.vertices.length);
assert.equal(detailedTube.divisions[336], 1, "subdivided the front wall from behind");
assert.deepEqual(detailedTube.sample(0.5, 0), detailedTube.sample(-0.5, 0));
const band = { at: 0.25, radius: 22, width: 25, depth: 10, x: 5, y: 3 };
const adjusted = buildSheet({ ...square(), bands: [band] });
assert.ok(Math.abs(adjusted.sample(0, -0.25)[0] - 0.05) < 1e-7);
assert.ok(Math.abs(adjusted.sample(0, -0.25)[1] - 0.13) < 1e-7);
assert.equal(adjusted.sample(0, 0.25)[1], 0);
assert.throws(() => validateSheet({ ...square(), bands: [{ ...band, radius: 0 }] }));
assert.throws(() => validateSheet({ ...square(), levels: { 2: 5 } }));
assert.throws(() => validateSheet({ ...square(), levels: { 640: 1 } }));
const mixed = buildSheet({
  ...tube.shape,
  levels: { 0: 4, 31: 1, 32: 2, 319: 3, 320: 4, 639: 3 },
  bands: [band],
});
for (const mesh of [detailed, detailedTube, mixed]) {
  topology(mesh);
  const packed = packSheet(mesh);
  assert.equal(packed[2], packed.length);
  assert.ok(
    packed.length <= packedCapacity &&
      mesh.vertices.length < vertexCapacity &&
      mesh.indices.length < indexCapacity,
  );
  let leaves = 0;
  for (let i = packed[1]; i < packed.length; i += 8) {
    const a = packed[i + 3],
      end = packed[i + 7];
    if (!a) {
      assert.ok(end > i && end <= packed.length);
      continue;
    }
    leaves++;
    assert.ok(end > a && end <= packed[1] && (end - a) % 3 === 0);
    for (let j = a; j < end; j++)
      for (let q = 0; q < 3; q++) {
        const v = packed[4 + packed[j] * 12 + q];
        assert.ok(v >= packed[i + q] && v <= packed[i + 4 + q]);
      }
  }
  assert.equal(leaves, cellCount(mesh.shape.levels!));
  for (let k = 0; k < mesh.indices.length; k += 3) {
    let x = 0,
      z = 0;
    for (let i = 0; i < 3; i++) {
      x += mesh.faceU(k, i) / 3;
      z += mesh.vertices[mesh.indices[k + i]][4] / 3;
    }
    const [face, ...weights] = mesh.locate(x - 0.5, z - 0.5);
    assert.equal(face, k);
    assert.ok(weights.every((a) => Math.abs(a - 1 / 3) < 1e-5));
  }
}
const beforeFine = lab.surface.shape;
lab.shape({ ...detailed.shape, bands: [band] });
lab.finishShape();
const sculptFile = JSON.stringify(lab.save()),
  points = lab.surface.vertices;
lab.undoSteps().next();
assert.deepEqual(lab.surface.shape, beforeFine);
lab.redoSteps().next();
assert.deepEqual(lab.surface.vertices, points);
for (const _ of lab.loadSteps(parseRecipe(sculptFile))) {
}
assert.deepEqual(lab.surface.vertices, points);
assert.equal(JSON.stringify(lab.save()), sculptFile);
console.log(
  "PASS pressure, continuous local detail, welded transitions, cross sections, packed tree and saved refinement",
);

// Every brush should move the existing surface when applied to a bump.
// Keep Grab anchored, while all painting tools respond to the initial dab.
const bump = buildSheet({ ...square(), offsets: { 346: [0, 0.024, 0] } });
for (const tool of [
  "Build",
  "Carve",
  "Inflate",
  "Deflate",
  "Ridge",
  "Crease",
  "Pinch",
  "Spread",
  "Smooth",
  "Flatten",
  "Restore",
  "Grab",
] as const) {
  const step = startSculpt(bump, view, { ...fine, tool, size: 15 }, view.CX, view.CY)!;
  const patch = step(view.CX + (tool === "Grab" ? 10 : 0), view.CY);
  assert.notDeepEqual(patch.offsets, bump.shape.offsets, tool);
  const mesh = buildSheet({ ...bump.shape, ...patch }, bump);
  assert.equal(mesh.indices, bump.indices);
  assert.deepEqual(mesh.vertices, buildSheet(mesh.shape).vertices);
  if (tool === "Grab") assert.deepEqual(step(view.CX, view.CY).offsets, bump.shape.offsets);
}
const arc = buildSheet({ ...mixed.shape, sweep: 20, arch: -12 }, mixed);
assert.equal(arc.indices, mixed.indices);
assert.deepEqual(arc.vertices, buildSheet(arc.shape).vertices);
assert.ok(Math.abs(arc.sample(0, 0.0)[0] - mixed.sample(0, 0.0)[0] - 0.2) < 1e-7);
assert.ok(Math.abs(arc.sample(0, 0.0)[1] - mixed.sample(0, 0.0)[1] + 0.12) < 1e-7);
assert.deepEqual(arc.sample(0, 0.5).slice(0, 3), mixed.sample(0, 0.5).slice(0, 3));
console.log("PASS all 12 sculpt tools, anchored Grab, whole-form curves and connectivity reuse");

// A user can recolor a guide which gained visible siblings through local
// stretching. Old projected strokes keep the old normalized threshold.
const sizePicker = (cm: number, areaDensity: boolean) =>
  projectedIndex(
    lab.fiber,
    {
      ...view.projection(0.004, 0.25),
      sheet: { ...square(), width: cm, length: cm },
      areaDensity,
    },
    0,
  );
const mini = sizePicker(30, true),
  large = sizePicker(300, true),
  legacy = sizePicker(300, false);
let miniature = 0,
  expanded = 0,
  originalCount = 0;
for (let i = 0; i < lab.fiber.length / 20; i++) {
  if (mini.active(i)) miniature++;
  if (large.active(i)) expanded++;
  if (legacy.active(i)) originalCount++;
}
assert.ok(miniature < originalCount * 0.11 && miniature > originalCount * 0.07);
assert.ok(expanded > originalCount * 3);
console.log("PASS projected guide visibility and legacy density replay");
