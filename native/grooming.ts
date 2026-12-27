// Same head, same camera and light. The only geometry changes here
// are the brush's own surface subdivisions, never new model parts.
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { newBody } from "../mods/editor/scripts/character/catalog.ts";
import { headMesh } from "../mods/editor/scripts/character/head.ts";
import { packPile } from "../mods/editor/scripts/character/geometry.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import { family, model, head, stroke, change, drain } from "./studio.ts";

const directory = process.argv[2] ?? ".local/face-demo";
mkdirSync(directory, { recursive: true });
const b = newBody(family);
model.character(b);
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
function save(name: string) {
  const file = JSON.stringify(model.save());
  const old = packPile(headMesh(model.surface)!)?.data;
  const parsed = parseRecipe(file);
  drain(model.loadSteps(parsed));
  assert.deepEqual(packPile(headMesh(model.surface)!)?.data, old);
  writeFileSync(directory + "/" + name + ".json", file);
  console.log(name, file.length, "bytes");
}
save("original");
change({ face: { ...b.face, fur: "bare" } });
save("shaved");
change({ face: { ...b.face, fur: "short" } });
save("short");
const h = head(),
  y = h.chin + h.height * 0.414,
  x = h.width * 0.369;
const top = h.chin + h.height * 0.968;
const cheeks = { faceMask: "cheeks" as const };
const fringe = { faceMask: "fringe" as const };
stroke({
  tool: "Grow",
  x,
  y,
  size: 9,
  time: 2.7,
  strength: 100,
  hard: 63,
  palette: { ...cheeks, growLimit: 51 },
});
stroke({
  tool: "Grow",
  x: 0,
  y: top,
  size: 8,
  time: 3.71,
  strength: 97,
  hard: 62,
  mirror: false,
  palette: { ...fringe, growLimit: 69 },
});
stroke({
  tool: "Comb",
  x,
  y,
  to: [x + 0.045, y - 0.012],
  size: 9,
  strength: 91,
  hard: 67,
  palette: cheeks,
});
stroke({
  tool: "Comb",
  x: 0,
  y: top,
  to: [0.024, top + 0.036],
  size: 9.25,
  mirror: false,
  strength: 84,
  palette: fringe,
});
save("brushed");
stroke({ tool: "Curl", x, y, size: 8.5, strength: 54, palette: { ...cheeks, coat: 3 } });
stroke({ tool: "Frizz", x, y, size: 8.5, strength: 83, palette: { ...cheeks, coat: 3 } });
stroke({
  tool: "Tips",
  x,
  y,
  size: 9,
  strength: 100,
  hard: 71,
  palette: { ...cheeks, coat: 3, bandA: 24, fade: 7, pigment: "#de4932" },
});
stroke({
  tool: "Tips",
  x: 0,
  y: top,
  size: 9.25,
  strength: 97,
  mirror: false,
  palette: { ...fringe, bandA: 28, fade: 13, pigment: "#751b3a" },
});
stroke({
  tool: "Solid",
  x: 0.164,
  y: h.chin + h.height * 1.14,
  size: 7.25,
  strength: 96,
  palette: { faceMask: "ears", pigment: "#4f2233" },
});
save("layered");
