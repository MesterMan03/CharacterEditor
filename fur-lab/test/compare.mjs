import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createSwatch } from "../src/swatch.mjs";
import { makeCPU } from "../src/software.mjs";
import { makeView } from "../src/view.mjs";
import { ctools, gtools, presets, validate, parseRecipe } from "../src/recipe.mjs";
import { makeRamp } from "../src/presets.mjs";
import { originalFactory } from "./original.mjs";

const hash = (data) => createHash("sha256").update(data).digest("hex");
const goldenUrl = new URL("golden.json", import.meta.url);
const record = process.argv.includes("--record");
const golden = record ? {} : JSON.parse(readFileSync(goldenUrl, "utf8"));
const moonrise = parseRecipe(
  readFileSync(new URL("../examples/Moonrise.json", import.meta.url), "utf8"),
);
const target = { clientWidth: 1024, clientHeight: 800, width: 450, height: 352, style: {} };
const lab = record ? new Function("return " + originalFactory())()(target) : createSwatch();
function compare(name, actual) {
  if (record) golden[name] = actual;
  else assert.deepEqual(actual, golden[name], name);
}
function digest(name) {
  compare(name, { groom: hash(lab.fiber), dye: hash(lab.colors) });
}
function options(values) {
  if (record) lab.setOptions(values);
  else Object.assign(lab.palette, values);
}
function edit(tool, x = 0.034, z = -0.072) {
  // One pressure-sensitive drag, including exactly four interpolated points.
  if (record) {
    const points = ["Comb", "Flatten", "Part"].includes(tool) ? [] : [[x, z, 0, 1, 0.6]];
    for (let i = 1; i <= 4; i++)
      points.push([+(x + i * 0.021).toFixed(5), +(z + i * 0.01575).toFixed(5), 0.8, 0.6, 0.87]);
    lab.edit(tool, points);
  } else {
    lab.beginStroke(tool, x, z, 0.6);
    lab.dragTo(x + 0.084, z + 0.063, 0.87);
    lab.endStroke();
  }
}
for (let id = 0; id < presets.length; id++) {
  if (id) lab.reset(id);
  digest(presets[id]);
}
lab.reset(0);
Object.assign(lab.brush, { size: 11, strength: 96, hard: 62, mirrorX: true, mirrorY: true });
options({ clip: 2, dragAngle: -59 });
for (const tool of Object.keys(gtools)) {
  if (tool === "Grow") options({ clip: 82 });
  edit(tool);
  digest(tool);
}
options({ coat: 3, bandA: 54, bandB: 68, pepper: 49, fade: 3 });
compare("sample", lab.sample(0, 0));
let idx = 0;
for (const tool of Object.keys(ctools)) {
  if (tool === "Sample") continue;
  options({ pigment: idx++ % 2 ? "#dd1290" : "#1277cc" });
  edit(tool, 0.22, 0.17);
  digest(tool);
}
lab.brush.strength = 100;
if (record) lab.edit("Band", [[0, 0, 0, 1, 1]], true);
else lab.fill("Band");
digest("fill");
lab.undo();
digest("undo");
lab.redo();
digest("redo");
lab.undo();
edit("Solid", 0.16, 0.11);
digest("branch");
if (!record) assert.equal(lab.redoCount, 0);
lab.load(JSON.parse(JSON.stringify(lab.save())));
digest("reload");
lab.load(structuredClone(moonrise));
digest("Moonrise");
assert.equal(lab.strokeCount, 27);
for (let i = 0; i < 9; i++) lab.undo();
digest("Moonrise undo 9");
for (let i = 0; i < 9; i++) lab.redo();
digest("Moonrise redo 9");
let pixels;
const context = {
  createImageData: (width, height) => ({
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  }),
  putImageData(image) {
    pixels = image.data;
  },
};
for (const az of [-42, 135]) {
  lab.scene.az = az;
  if (record) lab.drawCPU(context);
  else
    makeCPU(context)(lab, {
      ...makeView(lab.camera, 1024, 800, { quality: 0, gpu: false }),
      width: 450,
      height: 352,
    });
  compare("CPU " + az, hash(pixels));
}

if (record) {
  writeFileSync(goldenUrl, JSON.stringify(golden, null, 2) + "\n");
  console.log("Recorded", Object.keys(golden).length, "cases from the original HTML");
} else {
  const before = lab.save();
  for (const corrupt of [
    (p) => p.version++,
    (p) => (p.strokes[0].tool = "constructor"),
    (p) => (p.strokes[0].points[0][0] = NaN),
    (p) => (p.brush.hard = 101),
    (p) => (p.palette.ramp = []),
    (p) => (p.preset = 6),
    (p) => (p.strokes[1].points = Array(2501).fill([0, 0, 0, 1, 1])),
    (p) => (p.strokes = Array(600).fill(p.strokes[0])),
    (p) => (p.camera.zoom = 8),
    (p) => (p.scene.power = null),
  ]) {
    const p = structuredClone(before);
    corrupt(p);
    assert.throws(() => lab.load(p));
  }
  assert.throws(() => parseRecipe(" ".repeat(12582913)), /too large/);
  assert.deepEqual(lab.save(), before);
  const profile = makeRamp([
    [0, "#000000", false],
    [50, "#ffffff", true],
    [100, "#ffffff", false],
  ]);
  assert.equal(profile[60], 0);
  assert.equal(profile[64], 255);
  for (const yaw of [0, 2, 23, 67, 90, 127, 178, 180, 255, 270, 300, 359])
    for (const tilt of [5, 17, 43, 90]) {
      const view = makeView({ yaw, tilt, x: -0.14, y: 0.12, zoom: 3.2 }, 1024, 800);
      for (const x of [-0.5, 0, 0.4])
        for (const z of [-0.44, 0.27, 0.5]) {
          const [u, v] = view.root(...view.project(x, 0, z));
          assert(Math.abs(u - x) < 1e-10 && Math.abs(v - z) < 1e-10);
        }
    }
  lab.beginStroke("Frizz", 0, 0);
  lab.endStroke(true);
  digest("Moonrise");
  assert.equal(lab.save().strokes.length, 27);
  validate(lab.save());
  console.log(
    "PASS",
    Object.keys(golden).length,
    "reference cases, invalid imports, stroke cancellation, hard stops and 48 camera poses",
  );
}
