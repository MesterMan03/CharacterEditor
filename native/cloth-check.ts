// A watertight mesh can still fold into itself. Test non-neighbouring
// triangles on the final subdivided shell rather than just the sewing cage.
import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { intersections } from "./contact.ts";
import {
  bodyTypes,
  choices,
  dimensionRange,
  newBody,
  paired,
  parts,
  profile,
  replacePart,
  validateBody,
  type Body,
  type Part,
} from "../mods/editor/scripts/character/catalog.ts";
import {
  buildProportions,
  buildsList,
  poseNames,
  poseParts,
  proportion,
} from "../mods/editor/scripts/character/proportions.ts";
import { randomBody } from "../mods/editor/scripts/character/random.ts";
import { buildSheet, square } from "../mods/editor/scripts/model/sheet.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";

installCollections();
const family = "fursuit:fursuit";
const stress = process.argv.includes("--stress");
const issues: string[] = [];
let count = 0;
function check(body: Body, label: string, shape = square()) {
  validateBody(body);
  const surface = buildSheet({ ...shape, body });
  const { indices, vertices } = surface;
  const { net, cage } = surface.body!;
  const hits = new Set<string>();
  intersections(
    vertices,
    indices,
    28,
    (i, j) => {
      for (let k = i; k < i + 3; k++) {
        const n = indices[k];
        if (n === indices[j] || n === indices[j + 1] || n === indices[j + 2]) return false;
      }
      return true;
    },
    (i, j) => {
      const a = cage.faces[net.chart[i / 3]],
        b = cage.faces[net.chart[j / 3]];
      hits.add([a.part, b.part].sort().join("/"));
    },
  );
  count++;
  if (hits.size) issues.push(label + " — " + [...hits].join(", "));
}

// Combine swing, bend and twist on thick and thin sleeves. Each slider
// on its own can pass while a folded forearm cuts back through the bicep.
function elbows(body: Body, name: string) {
  for (const angle of [-45, -36, -12, 20, 40])
    for (const turn of [-95, -72, -48, 0, 45, 75, 95])
      for (const pitch of [-30, 5, 45, 72, 99, 108]) {
        const pose = { angle, turn, pitch };
        const parts = {
          ...body.parts,
          forearmL: { ...body.parts.forearmL, ...pose },
          forearmR: { ...body.parts.forearmR, ...pose },
        };
        check({ ...body, parts }, name + " elbow " + [angle, turn, pitch].join("/"));
      }
}

const starter = newBody(family);
if (stress) elbows(starter, "Starter");
check(starter, "Starter");
for (const example of bodyTypes.get(family)!.examples!) {
  const sheet = example.project ? parseRecipe(example.project).sheet : undefined;
  const b = sheet?.body ?? newBody(family, example);
  check(b, example.name, sheet);
  if (!stress) continue;
  elbows(b, example.name);
  for (const name of buildsList)
    check({ ...b, parts: buildProportions(b, name) }, example.name + " " + name);
  for (const name of poseNames)
    check({ ...b, parts: poseParts(b, name) }, example.name + " " + name);
}

type Control = Parameters<typeof proportion>[4];
const controls: Partial<Record<Part, Partial<Record<Control, number[]>>>> = {
  head: { turn: [-54, 54], angle: [-25, 25], pitch: [-24, 24] },
  arm: { angle: [-15, 40], pitch: [-30, 64] },
  forearm: { angle: [-45, 40], pitch: [-30, 108], turn: [-95, 95] },
  hand: { pitch: [-65, 66], turn: [-145, -90, 90, 145] },
  foot: { turn: [-40, 40] },
  thigh: { angle: [-9, 38], pitch: [-32, 32] },
  shin: { angle: [-28, 32], pitch: [0, 44] },
  tail: { angle: [-45, 75], swing: [-100, 100], drape: [100] },
};
for (const slot of parts)
  for (const style of choices(family, slot)) {
    const side = paired(slot) ? 1 : 0;
    const b = replacePart(starter, slot, side, true, { style });
    check(b, style);
    const p = profile(b, slot, side);
    if (!stress || !p.width) continue;
    const endpoints = {
      ...controls[slot],
      length: dimensionRange(p.length),
      width: dimensionRange(p.width),
      depth: dimensionRange(p.depth),
      ...(slot === "head" ? {} : { volume: [-45, 70] }),
    };
    for (const [key, values] of Object.entries(endpoints))
      for (const v of values) {
        const changed = proportion(b, slot, side, true, key as Control, v);
        check({ ...b, parts: changed }, style + " " + key + " " + v);
      }
  }
if (stress) for (let seed = 0; seed < 1200; seed++) check(randomBody(family, seed), "seed " + seed);
assert(
  !issues.length,
  issues.length + " / " + count + " intersecting shells\n" + issues.join("\n"),
);
console.log("PASS", count, "subdivided suits without crossed panels");
