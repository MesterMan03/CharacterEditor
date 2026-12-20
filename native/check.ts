import assert from "node:assert/strict";
import { printSteps } from "../mods/editor/scripts/render/printDetail.ts";
import { gtools as legacyGroom } from "../fur-lab/src/recipe.mjs";
import { createSwatch as webModel } from "../fur-lab/src/swatch.mjs";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import {
  parseRecipe,
  ctools,
  gtools,
  count,
  presets,
  slots,
  stride,
  type Tool,
} from "../mods/editor/scripts/model/recipe.ts";
import { surfaceOrder, populationCapacity } from "../mods/editor/scripts/render/population.ts";
import {
  square,
  buildSheet,
  validateSheet,
  type Surface,
} from "../mods/editor/scripts/model/sheet.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { bakeSurface, surfaceWords } from "../mods/editor/scripts/render/bakeSurface.ts";
import { mock } from "bun:test";
mock.module("@whatever-engine/api", () => ({
  Graphics: {},
  Scene: {},
  Engine: {},
  Message: { onNotification: () => () => {} },
  Mods: { all: () => [] },
}));
const sdk = await import("../mods/fur/scripts/sdk.ts");
mock.module("@mods/fur", () => sdk);
const { detail, amplification } = await import("../mods/editor/scripts/render/lod.ts");
import { makeView } from "../mods/editor/scripts/render/view.ts";
import moonrise from "../mods/editor/scripts/model/Moonrise.json";
import { TouchControls } from "../mods/editor/scripts/editor/touch.ts";

const layout = tiledLayout();
const web = webModel();
const mod = createSwatch(0, layout);
// Positions never change. Match exact Float32 bit pairs without relying on the
// layout permutation, then verify every byte the shader can read.
const source = new BigUint64Array(web.fiber.buffer);
const target = new BigUint64Array(mod.fiber.buffer);
const index = new Uint32Array(count);
const roots = new Uint32Array(web.fiber.buffer);
const actual = new Uint32Array(mod.fiber.buffer);
const dyes = new Uint32Array(web.colors.buffer);
const dyed = new Uint32Array(mod.colors.buffer);
function identify() {
  const ids = new Map<bigint, number>();
  for (let i = 0; i < count; i++) ids.set(source[(i * stride) / 2], i);
  assert.equal(ids.size, count);
  for (let i = 0; i < count; i++) {
    const j = ids.get(target[(layout.order[i] * stride) / 2]);
    assert(j !== undefined && i >> 12 === j >> 12, "Changed progressive root subset");
    index[j] = layout.order[i];
  }
}
function compare(label: string) {
  for (let i = 0; i < count; i++) {
    const j = index[i];
    for (let k = 0; k < stride; k++)
      if (roots[i * stride + k] !== actual[j * stride + k])
        throw Error(label + " root " + i + " field " + k);
    for (let k = 0; k < slots; k++)
      if (dyes[i * slots + k] !== dyed[j * slots + k])
        throw Error(label + " root " + i + " dye " + k);
  }
  // The old web lab has no stamp or tuft controls.
  const saved = mod.save();
  for (const field of ["pattern", "angle", "spacing", "tuftLength", "spread"] as const)
    delete saved.palette[field];
  assert.deepEqual(saved, parseRecipe(JSON.stringify(web.save())), label);
}
function drain(it: Iterator<unknown>) {
  while (!it.next().done) {}
}
for (const [id, preset] of presets.entries()) {
  web.reset(id);
  mod.reset(id);
  identify();
  compare(preset);
}
web.reset(0);
mod.reset(0);
identify();
for (const coat of [web, mod]) {
  Object.assign(coat.brush, { mirrorX: true, mirrorY: true, size: 7 });
  Object.assign(coat.palette, { pigment: "#49a104", coat: 2 });
}
for (const name of [
  ...Object.keys(legacyGroom).filter((name) => Object.hasOwn(gtools, name)),
  ...Object.keys(ctools),
] as Tool[]) {
  if (name === "Sample") {
    // At the root the legacy and metric sample positions agree.
    const old = mod.palette.bandA;
    mod.palette.bandA = web.palette.bandA = 0;
    assert.equal(mod.sample(0.14, 0.08), web.sample(0.14, 0.08));
    mod.palette.bandA = web.palette.bandA = old;
    continue;
  }
  web.beginStroke(name, 0.16, 0.09, 0.75);
  if (["Band", "Tips", "Roots"].includes(name)) {
    // Old normalized masks must replay byte for byte. The new mm masks
    // are checked independently against each strand's physical length.
    web.dragTo(0.12, 0.17, 0.55);
    web.endStroke();
    drain(mod.loadSteps(web.save()));
    compare("Legacy " + name);
    continue;
  }
  mod.beginStroke(name, 0.16, 0.09, 0.75);
  web.dragTo(0.12, 0.17, 0.55);
  drain(mod.dragSteps(0.12, 0.17, 0.55));
  web.endStroke();
  mod.endStroke();
  compare(name);
}
web.fill("Ramp");
mod.fill("Ramp");
compare("Fill");
for (let i = 0; i < 10; i++) {
  web.undo();
  drain(mod.undoSteps());
  compare("Undo");
}
for (let i = 0; i < 3; i++) {
  web.redo();
  drain(mod.redoSteps());
  compare("Redo");
}
// Cross two more checkpoint boundaries after branching from the old timeline.
for (let i = 0; i < 34; i++) {
  const tool = i % 2 ? "Solid" : "Frizz";
  for (const coat of [web, mod]) {
    coat.beginStroke(tool, i / 50 - 0.34, i / 80 - 0.25);
    coat.endStroke();
  }
}
assert.equal(mod.redoCount, 0);
for (let i = 0; i < 7; i++) {
  web.undo();
  drain(mod.undoSteps());
  compare("Branched checkpoint");
}
web.load(moonrise);
drain(mod.loadSteps(moonrise));
identify();
compare("Moonrise");
assert.throws(() => drain(mod.loadSteps({ ...moonrise, version: 2 })));
for (const quality of [0, 1, 2]) {
  const v = makeView(mod.camera, 1024, 800);
  const plan = (pixels: number) => detail(v, quality, pixels, true);
  assert(plan(100).n < plan(1200).n);
  assert(plan(192).meshMix === 0 && plan(192).guides > 16000);
  assert(plan(16).far && !plan(90).far && plan(90).meshMix > 0);
  let last = plan(1);
  for (let x = 2; x < 1250; x++) {
    const next = plan(x);
    assert(next.guides >= last.guides && next.guides - last.guides < 280);
    assert(next.meshMix <= last.meshMix && last.meshMix - next.meshMix < 0.03);
    assert(next.segments >= last.segments && next.segments - last.segments < 0.03);
    assert(next.n % 4096 === 0 && next.n - next.guides < 4096 && next.n >= next.guides);
    assert(!next.far || next.meshMix === 1);
    last = next;
  }
  assert.equal(plan(1200).steps, [6, 8, 13][quality]);
  assert.equal(plan(1200).n, [32768, 98304, count][quality]);
}
for (const n of [4096, 49152, 98304, count]) {
  const subset = layout.order.slice(0, n).sort();
  const ids = layout.drawOrder(n, 30)!;
  assert.deepEqual(ids.slice().sort(), subset);
  assert.equal(layout.drawOrder(n, 32), undefined);
  assert.deepEqual(layout.drawOrder(n, -80)!.slice().sort(), subset);
  for (const yaw of [-90, 0, 80]) {
    const sorted = layout.drawOrder(n, yaw, undefined, undefined, 0, true)!;
    assert.deepEqual(sorted.map((i) => i & 0x1ffff).sort(), subset);
    const blocks = new Map<number, number>();
    for (let i = 0; i < n; i++) blocks.set(layout.order[i], i >>> 12);
    for (const packed of sorted) {
      assert.equal(packed >>> 31, 1);
      assert.equal((packed >>> 17) & 31, blocks.get(packed & 0x1ffff));
    }
  }
  const tight = makeView({ yaw: 0, tilt: 90, zoom: 7, x: 0, y: 0 }, 960, 640);
  tight.copies = 16;
  const visible = layout.drawOrder(n, 0, tight, mod)!;
  assert.equal(visible.length, n);
  assert(layout.visible > 0 && layout.visible < n);
  assert.deepEqual(visible.slice().sort(), subset);
  const off = makeView({ yaw: 0, tilt: 90, zoom: 1, x: 3, y: 3 }, 960, 640);
  layout.drawOrder(n, 0, off, mod);
  assert.equal(layout.visible, 0);
  layout.drawOrder(n, 0);
  assert.equal(layout.visible, n);
}
assert.equal(amplification(6000, 16), 16);
assert.equal(amplification(6000, 16, 1), 2);
assert(sdk.coatLod(90, true, 1).guides > sdk.coatLod(90).guides);
for (const n of [0, 1, 12, 32, 33, 200]) {
  const plan = sdk.planCoats(Array(n).fill(192));
  assert(plan.every((slot) => slot.n === plan[0].n));
  assert(plan.reduce((total, p) => total + p.n, 0) <= 131072);
}
for (let px = 2; px < 3600; px++) {
  assert(Math.abs(amplification(px, 16) - amplification(px - 1, 16)) < 0.01);
}
assert.equal(amplification(6000), 8);
assert.equal(amplification(320, 16), 1);
for (const angle of [0, 0.5, 1]) {
  for (const length of [1, 4]) {
    let last = 0;
    for (let x = 0; x <= 1200; x++) {
      const d = sdk.coatLod(x, true, angle, length);
      assert(d.guides >= last);
      last = d.guides;
    }
  }
}
const atlas = bakeSurface(mod.fiber, mod.colors, mod.scene);
assert.equal(atlas.length, surfaceWords);
assert.deepEqual(atlas, bakeSurface(mod.fiber, mod.colors, mod.scene));
const empty = bakeSurface(mod.fiber, mod.colors, { ...mod.scene, guides: 0 }, [9, 12, 34]);
assert.equal(empty[0], 9 + 12 * 256 + 34 * 65536);
assert.notDeepEqual(atlas, empty);
const touch = new TouchControls();
const touchEditor = { model: mod, stage: 960, fit: 1, interact() {} };
const sample = (id: number, x: number, phase: "began" | "moved" | "ended") => ({
  id,
  position: [x, 200] as const,
  phase,
  delta: [0, 0] as const,
  pressure: 0.6,
  pen: false,
});
const contact = (...list: ReturnType<typeof sample>[]) =>
  touch.update(touchEditor as Parameters<typeof touch.update>[0], list);
assert.equal(contact(sample(1, 100, "began")).pressure, 0.6);
assert.equal(contact(sample(2, 200, "began")).pointer, null);
const before = mod.camera.zoom;
contact(sample(2, 250, "moved"));
assert.equal(mod.camera.zoom, before * 1.5);
assert.equal(contact(sample(2, 250, "ended")).pointer, null);
contact(sample(1, 100, "ended"));
const tap = contact(sample(1, 100, "began"), sample(1, 100, "ended"));
assert(tap.pointer?.pressed && tap.pointer.released && !tap.pointer.down);
console.log(
  "PASS six presets, 24 tools, mirrored strokes, full buffers, fill, undo/redo, Moonrise, LOD and touch",
);

// The screen brush must reach exposed shafts even where a backing-plane ray misses.
mod.reset(0);
Object.assign(mod.brush, { size: 3, strength: 100, hard: 100, mirrorX: false, mirrorY: false });
Object.assign(mod.palette, { coat: 0, pigment: "#00ff00" });
const beforeDye = mod.colors.slice();
for (const tilt of [5, 12, 43, 90]) {
  const view = makeView({ yaw: 37, tilt, zoom: 1, x: 0.05, y: -0.02 }, 960, 640, {
    screenWidth: 1280,
  });
  const projection = view.projection(mod.scene.lengthMm / 25000, mod.scene.guides / count);
  for (const [x, z] of [
    [0, 0],
    [-0.43, 0.42],
    [0.42, -0.45],
  ]) {
    const [px, py] = view.project(x, 0, z);
    const [rx, rz] = view.root(px, py);
    assert(Math.hypot(x - rx, z - rz) < 1e-9);
  }
  const [px, py] = view.project(0, tilt === 5 ? 0.09 : 0.04, 0);
  if (tilt === 5) assert(Math.max(...view.root(px, py).map(Math.abs)) > 0.5);
  const [cx, cy] = view.screen(px, py);
  mod.beginStroke("Solid", cx, cy, 1, projection);
  mod.endStroke();
  assert.notDeepEqual(mod.colors, beforeDye);
  assert(mod.undoSteps().next().done);
  assert.deepEqual(mod.colors, beforeDye);
  assert(mod.redoSteps().next().done);
  const after = mod.colors.slice();
  const saved = mod.save();
  drain(mod.loadSteps(saved));
  assert.deepEqual(mod.colors, after);
  assert(mod.undoSteps().next().done);
  assert.deepEqual(mod.colors, beforeDye);
}
mod.reset(0);
mod.brush.size = 1;
for (let i = 0; i < 2050; i++) {
  mod.beginStroke("Lift", (i % 80) / 100 - 0.4, (i % 50) / 100 - 0.25);
  mod.endStroke();
}
assert.equal(mod.save().strokes.length, 2050);
const start = performance.now();
for (let i = 0; i < 2050; i++) assert(mod.undoSteps().next().done);
assert.equal(mod.strokeCount, 0);
for (let i = 0; i < 2050; i++) assert(mod.redoSteps().next().done);
assert.equal(mod.strokeCount, 2050);
console.log(
  "PASS projected painting at 5/12/43/90 degrees and replay. 4100 small history operations took",
  Math.round(performance.now() - start),
  "ms in Bun",
);

// A physical mask has the same boundary in mm for a short and a long
// fiber. Normalized masks on imported v1 projects are tested above.
const metric = createSwatch(0, tiledLayout());
metric.scene.lengthMm = 85;
metric.brush.strength = 100;
Object.assign(metric.palette, { bandA: 60, bandB: 92, fade: 0, pigment: "#00ff00" });
for (const tool of ["Roots", "Tips", "Band"] as const) {
  const previous = metric.colors.slice();
  metric.fill(tool);
  let short = 0,
    long = 0;
  for (let i = 0; i < count; i += 13) {
    const length = (metric.fiber[i * stride + 2] * 85) / 25;
    if (length < 60) short++;
    if (length > 92) long++;
    for (let j = 0; j < slots; j++) {
      const at = (i * slots + j) * 4;
      const mm = (length * j) / (slots - 1);
      const match = (tool === "Roots" || mm >= 60) && (tool === "Tips" || mm < 92);
      assert.equal(metric.colors[at], match ? 0 : previous[at]);
      assert.equal(metric.colors[at + 1], match ? 255 : previous[at + 1]);
      assert.equal(metric.colors[at + 2], match ? 0 : previous[at + 2]);
    }
  }
  assert.ok(short && long);
  const snapshot = metric.colors.slice();
  const saved = metric.save();
  saved.scene.lengthMm = 115;
  drain(metric.loadSteps(saved));
  assert.deepEqual(metric.colors, snapshot);
  drain(metric.undoSteps());
  assert.deepEqual(metric.colors, previous);
  metric.scene.lengthMm = 85;
}
metric.brush.size = 12;
metric.brush.hard = 100;
metric.palette.clip = 12;
metric.beginStroke("Cut", 0, 0);
metric.endStroke();
let tested = 0;
for (let i = 0; i < count; i++) {
  const offset = i * stride;
  if (Math.hypot(metric.fiber[offset], metric.fiber[offset + 1]) > 0.11) continue;
  const length = (metric.fiber[offset + 2] * metric.scene.lengthMm) / 25;
  assert.ok(length < 12.00001);
  if (Math.abs(length - 12) < 1e-5) tested++;
}
assert.ok(tested > 100);
const metricSave = metric.save();
assert.equal(metricSave.version, 2);
assert.ok(!("side" in metricSave.scene));
assert.throws(() =>
  parseRecipe(JSON.stringify({ ...metricSave, scene: { ...metricSave.scene, tipUm: 4000 } })),
);
console.log("PASS physical cuts, per-strand dye masks and deterministic replay after resizing");

// Mirror the packed shader acceptance test independently of submission counts.
const densityLayout = tiledLayout();
const densityLab = createSwatch(0, densityLayout);
const densityFiber = densityLab.fiber;
const population = (s: Surface) => surfaceOrder(s, densityFiber, densityLayout.order);
function activeRoots(mesh: Surface, ids: Uint32Array, density: number) {
  let active = 0;
  for (const packed of ids) {
    const k = (packed & 0x1ffff) * stride;
    const sibling = (packed >>> 17) & 8191;
    const area = mesh.areaAt(densityFiber[k], densityFiber[k + 1]);
    if (
      sibling + densityFiber[k + 14] <
      area * Math.min(1, (density * densityFiber[k + 13]) / count)
    )
      active++;
  }
  return active;
}
function sized(size: number) {
  const shape = { ...square(), width: size, length: size };
  validateSheet(shape);
  return buildSheet(shape);
}
const smallMesh = sized(30),
  bigMesh = sized(300);
const small = population(smallMesh),
  big = population(bigMesh);
assert.equal(big.length, 9 * count);
assert.ok(new Set(big).size === big.length);
assert.deepEqual(
  population(buildSheet({ ...bigMesh.shape, levels: { 0: 3, 335: 4, 336: 2 } })),
  big,
);
for (const density of [0, 20000, 65000, densityLab.scene.guides, count]) {
  const a = activeRoots(smallMesh, small, density),
    b = activeRoots(bigMesh, big, density);
  if (!density) {
    assert.equal(a + b, 0);
    continue;
  }
  assert.ok(Math.abs(b / (100 * a) - 1) < 0.04, "area scaling failed at " + density);
  assert.ok(Math.abs(b / (9 * density * 0.98) - 1) < 0.01, "density calibration failed");
  // Sparse coats must not disappear in the first, distant LOD blocks.
  const prefix = big.subarray(0, Math.floor((big.length * 6144) / count));
  assert.ok(
    Math.abs((activeRoots(bigMesh, prefix, density) * big.length) / (b * prefix.length) - 1) < 0.04,
  );
  if (density === densityLab.scene.guides)
    console.log("30 cm and 300 cm squares at full detail before contact clipping", a, b);
}
// Only the lower half is stretched. Adding faces to a flat area should
// leave its roots unchanged, while stretching must add actual siblings.
const offsetRows: Record<number, [number, number, number]> = {};
for (let j = 11; j <= 20; j++)
  for (let i = 0; i <= 32; i++) offsetRows[j * 33 + i] = [0, 0, (j - 10) / 10];
const stretched = buildSheet({ ...square(), offsets: offsetRows });
const localOrder = population(stretched);
assert.ok(Math.abs(stretched.area - 2) < 1e-6);
let lower = 0;
for (const packed of localOrder) if (densityFiber[(packed & 0x1ffff) * stride + 1] > 0) lower++;
assert.ok(Math.abs(lower / (localOrder.length - lower) - 3) < 0.05);
const cylinder = buildSheet({ ...bigMesh.shape, closed: true });
assert.ok(Math.abs(population(cylinder).length / (count * cylinder.area) - 1) < 0.001);
for (const size of [small.length, count, localOrder.length, big.length, populationCapacity]) {
  for (const q of [0, 1, 2])
    for (const pixels of [20, 96, 168, 440, 880, 1200, 4000]) {
      const base = detail(makeView(densityLab.camera, 800, 640), q, pixels, false);
      const requested = q === 2 ? amplification(pixels, 16) : 1;
      const result = sdk.surfaceDetail(size, count, { ...base, densityCopies: requested });
      assert.ok(result.guides <= result.n && result.n <= size);
      assert.ok(Math.abs(result.guides / size - base.guides / count) < 1e-6);
      assert.ok(result.copies * result.n <= 2097152);
      const draws = sdk.coatDraws(
        {} as never,
        [],
        {} as never,
        result.n,
        result.steps,
        result.copies,
      );
      const cost = draws.reduce((v, d) => v + d.vertexCount! * d.instanceCount!, 0);
      assert.ok(cost + 147456 <= 32 << 20);
      // A large portrait combines fitted pile with an indexed character
      // and the full physical coat in one pass. Check both kinds of strips.
      for (const reserved of [147456, 384000 + 287000 * 3, 3 * 393216 + 287000 * 48]) {
        const steps = printSteps(result.n, result.copies, result.steps, reserved);
        const total = (s: number) =>
          reserved + result.n * 2 * (s + 1 + (result.copies - 1) * (Math.min(s, 5) + 1));
        assert.ok(steps >= 1 && steps <= result.steps && total(steps) <= 32 << 20);
        if (steps < result.steps) assert.ok(total(steps + 1) > 32 << 20);
      }
      assert.ok(draws.every((d) => d.vertexCount! * d.instanceCount! <= 16 << 20));
    }
}
console.log("PASS area density, local stretch, welded tube, subdivision, LOD and draw budgets");
