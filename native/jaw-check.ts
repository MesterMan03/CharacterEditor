import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { blank, builder, faceRegion, matte } from "../mods/editor/scripts/character/geometry.ts";
import { newBody, faceOptions, type Face } from "../mods/editor/scripts/character/catalog.ts";
import { muzzleBlank } from "../mods/editor/scripts/character/visage.ts";
import { finishFace } from "../mods/editor/scripts/character/fit.ts";
import { inserts } from "../mods/editor/scripts/character/panels.ts";
import { fitRange } from "../mods/editor/scripts/character/placement.ts";
import { buildSheet, square } from "../mods/editor/scripts/model/sheet.ts";
import { intersections } from "./contact.ts";

installCollections();
const body = newBody("fursuit:fursuit");
body.parts.head = { style: "fursuit:head-vulpine", width: 36, length: 35, depth: 37 };
const surface = buildSheet({ ...square(), body });
const h = surface.body!.cage.head;
const face = body.face;
let seed = 12345678;
const rng = () => {
  seed = (Math.imul(1656803, seed) + 317) >>> 0;
  return seed / 4294967296;
};
function pose(r: number) {
  const fit: NonNullable<Face["fit"]> = {};
  if (!r) return fit;
  if (r === 1)
    return {
      mouth: { y: -24, z: 15, height: 134 },
      muzzle: { x: 23, y: 24, z: 42, roll: -14, pitch: 17, curve: 18 },
      nose: { depth: 158, roll: 23, y: -19 },
      tongue: { y: -19, z: 24, pitch: 26 },
    };
  for (const k of ["mouth", "nose", "muzzle", "tongue"] as const) {
    const values: NonNullable<typeof fit.mouth> = {};
    for (const key of [
      "width",
      "height",
      "depth",
      "x",
      "y",
      "z",
      "pitch",
      "yaw",
      "roll",
      "curve",
      "taper",
    ] as const) {
      if (rng() < 0.45) continue;
      values[key] = fitRange(k, key)[rng() > 0.5 ? 0 : 1];
    }
    fit[k] = values;
  }
  return fit;
}

let count = 0;
const errors: string[] = [];
for (let round = 0; round < (process.argv.includes("--stress") ? 8 : 2); round++) {
  for (let muzzle = 6; muzzle < faceOptions.muzzle.length; muzzle++) {
    if (muzzle === 13) continue;
    for (let mouth = 0; mouth < faceOptions.mouth.length; mouth++) {
      Object.assign(face, { muzzle, mouth, nose: round % 2 ? 8 : 6, fit: pose(round) });
      const mesh = blank();
      const g = builder(mesh, (x, y, z) => [
        (x * h.width) / 2,
        h.chin + (h.height * (1 + y)) / 2,
        h.z + (z * h.depth) / 2,
      ]);
      muzzleBlank(g, body);
      g.finish();
      finishFace(mesh, body, surface, inserts(body, h));
      const { vertices: v, indices: id } = mesh;
      const region = v.map((p) => faceRegion.get(p));
      const root = region.indexOf("tongue");
      const lining = v.findIndex((p, i) => region[i] === "mouth" && p[4] === matte);
      assert(lining > 0);
      // Ignore nose pins. The tongue must meet the lining or upper lip
      // roll. It cannot emerge through the outer chin or fold through itself.
      const bottom = lining - 2 * (muzzle >= 17 ? 96 : 72);
      let touches = false,
        chin = false,
        fold = false;
      intersections(
        v,
        id,
        101,
        (i, j) => {
          if (region[id[i]] === "nose" || region[id[j]] === "nose") return false;
          for (let a = i; a < i + 3; a++)
            for (let b = j; b < j + 3; b++) if (id[a] === id[b]) return false;
          return true;
        },
        (i, j) => {
          const a = region[id[i]] === "tongue",
            b = region[id[j]] === "tongue";
          if (a === b) fold = true;
          else {
            const seat = a ? j : i;
            touches = true;
            if (Math.max(id[seat], id[seat + 1], id[seat + 2]) <= bottom) chin = true;
          }
        },
      );
      if (fold || chin || (root >= 0 && !touches))
        errors.push(
          [round, muzzle, mouth, fold ? "crossed" : chin ? "pierced" : "loose"].join("/"),
        );
      count++;
    }
  }
}
assert.deepEqual(errors, [], errors.join(" "));
console.log(count, "jaw and tongue fits passed");
