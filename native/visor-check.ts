import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { faceRegion, smoked } from "../mods/editor/scripts/character/geometry.ts";
import { bodyTypes, faceOptions, newBody } from "../mods/editor/scripts/character/catalog.ts";
import { signals } from "../mods/editor/scripts/character/display.ts";
import { suitFace } from "../mods/editor/scripts/character/face.ts";
import { buildSheet, square, cross, sub } from "../mods/editor/scripts/model/sheet.ts";

installCollections();
const family = "fursuit:fursuit";
assert(bodyTypes.has(family));
for (const [key, names] of Object.entries(signals)) {
  assert.equal(names.length, faceOptions[key as keyof typeof signals].length, key);
}
for (let visor = 1; visor < faceOptions.visor.length; visor++) {
  const b = newBody(family);
  b.parts.head = { style: "fursuit:head-streamline", pile: 0, width: 22, length: 22, depth: 22 };
  Object.assign(b.face, {
    visor,
    muzzle: 13,
    eyes: 15,
    nose: 8,
    brows: 1,
    mouth: 1,
    expression: 0,
    fit: { visor: { pixel: 3 } },
  });
  const surface = buildSheet({ ...square(), body: b });
  const make = () => suitFace(surface);
  const ref = make();
  const leds = (p: number[]) => p[4] < -3 && p[4] >= -3.5;
  const points = ref.vertices.filter(leds);
  assert(points.length > 200);
  if (visor === 4) {
    // The glass is the first section of smoked material, between the
    // first visor vertex and its painted return. Test dimensions of the
    // complete editor mesh, including the head and fitting transforms.
    const start = ref.vertices.findIndex((p) => faceRegion.get(p) === "visor");
    const next = ref.vertices.findIndex((p, i) => i > start && p[4] !== smoked);
    const glass = ref.vertices.slice(start, next);
    const size = [0, 1, 2].map((k) => {
      const values = glass.map((p) => p[k] * 1000);
      return Math.max(...values) - Math.min(...values);
    });
    for (const [k, target] of [244.04, 219.82, 237.68].entries()) {
      assert(Math.abs(size[k] - target) < 0.2, "Wedge dimension " + k);
    }
    console.log(
      glass.length,
      "glass vertices, dimensions (mm)",
      size.map((v) => v.toFixed(2)),
    );
  }
  const fit = surface.shape.body!.face.fit!;
  fit.visor!.z = 18;
  const shifted = make();
  for (let i = 0; i < ref.vertices.length; i++) {
    const p = ref.vertices[i],
      q = shifted.vertices[i];
    if (faceRegion.get(p) === "visor" || leds(p)) assert(Math.abs(q[2] - p[2] - 0.018) < 1e-6);
  }
  for (const key of ["eyes", "nose", "mouth", "brows"] as const) {
    fit[key] = { x: 85, y: -95, roll: 73, width: 195, height: 185, curve: -60, taper: 70 };
  }
  const extreme = make();
  const channels = new Set();
  const { vertices, indices } = extreme;
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]],
      b = vertices[indices[i + 1]],
      c = vertices[indices[i + 2]];
    if (!leds(a)) continue;
    channels.add(faceRegion.get(a));
    const area = Math.hypot(...cross(sub(b, a), sub(c, a)));
    assert(area > 1e-12, "Collapsed LED on visor " + visor);
  }
  assert.equal(channels.size, 4);
}
console.log("Visor dimensions, LED layouts and movement verified");
