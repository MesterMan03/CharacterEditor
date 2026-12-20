// A controlled comparison. All examples start from one unmodified
// character. Only commands available on Shape are applied.
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { newBody, profile, type Body } from "../mods/editor/scripts/character/catalog.ts";
import {
  proportion,
  buildProportions,
  poseParts,
} from "../mods/editor/scripts/character/proportions.ts";
import { family, model, current, change, drain } from "./studio.ts";

const directory = process.argv[2] ?? ".bench/build-demo";
mkdirSync(directory, { recursive: true });
const base = newBody(family);
model.character(base);
Object.assign(model.scene, {
  variation: 42,
  bundle: 72,
  rough: 74,
  fill: 21,
  shadow: 81,
  rim: 103,
  az: -38,
  alt: 39,
});
const initial = JSON.stringify(model.save());
function snapshot(name: string, parts: Body["parts"]) {
  change({ parts });
  const b = current();
  for (const k of Object.keys(b.parts) as (keyof Body["parts"])[])
    assert.equal(b.parts[k].style, base.parts[k].style);
  assert.deepEqual(b.face, base.face);
  assert.deepEqual(b.colors, base.colors);
  assert.ok(model.surface.vertices.every((v) => v.every(Number.isFinite)));
  writeFileSync(directory + "/" + name + ".json", JSON.stringify(model.save()));
  drain(model.undoSteps());
  assert.equal(JSON.stringify(model.save()), initial);
}
writeFileSync(directory + "/base.json", initial);
for (const build of ["Lean", "Soft", "Athletic"] as const)
  snapshot(build.toLowerCase(), buildProportions(base, build));
const longer = {
  ...base,
  parts: proportion(base, "arm", 1, true, "length", profile(base, "arm", 1).length * 1.35),
};
snapshot(
  "long",
  proportion(longer, "forearm", 1, true, "length", profile(base, "forearm", 1).length * 1.29),
);
let power = { ...base, parts: buildProportions(base, "Athletic") };
for (const region of ["arm", "forearm"] as const) {
  power.parts = proportion(power, region, 1, true, "girth", profile(power, region, 1).width * 1.18);
  power.parts = proportion(power, region, 1, true, "volume", region === "arm" ? 49 : 24);
}
snapshot("power", power.parts);
snapshot("wave", poseParts(power, "Wave", 1));
snapshot("stride", poseParts(base, "Stride", -1));
console.log("PASS identical cuts, colors and face with build, pose, girth, length and undo");
