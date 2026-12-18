import assert from "node:assert/strict";
import { createSwatch as webModel } from "../fur-lab/src/swatch.mjs";
import { createSwatch } from "../mods/core/scripts/model/swatch.ts";
import {
  ctools,
  gtools,
  count,
  presets,
  slots,
  stride,
  type Tool,
} from "../mods/core/scripts/model/recipe.ts";
import { tiledLayout } from "../mods/core/scripts/render/layout.ts";
import { detail } from "../mods/core/scripts/render/lod.ts";
import { makeView } from "../mods/core/scripts/render/view.ts";
import moonrise from "../mods/core/scripts/model/Moonrise.json";
import { TouchControls } from "../mods/core/scripts/editor/touch.ts";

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
  assert.deepEqual(mod.save(), web.save(), label);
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
for (const name of [...Object.keys(gtools), ...Object.keys(ctools)] as Tool[]) {
  if (name === "Sample") {
    assert.equal(mod.sample(0.14, 0.08), web.sample(0.14, 0.08));
    continue;
  }
  web.beginStroke(name, 0.16, 0.09, 0.75);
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
  const plan = (pixels: number, last = -1) =>
    detail({ ...v, K: pixels, width: v.W }, quality, last);
  assert(plan(100).n < plan(1200).n);
  assert.equal(plan(161, plan(159).band).n, plan(159).n);
  assert.equal(plan(1200).steps, [6, 9, 13][quality]);
}
const touch = new TouchControls();
const mock = { model: mod, stage: 960, fit: 1, interact() {} };
const sample = (id: number, x: number, phase: "began" | "moved" | "ended") => ({
  id,
  position: [x, 200] as const,
  phase,
  delta: [0, 0] as const,
  pressure: 0.6,
  pen: false,
});
const contact = (...list: ReturnType<typeof sample>[]) =>
  touch.update(mock as Parameters<typeof touch.update>[0], list);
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
