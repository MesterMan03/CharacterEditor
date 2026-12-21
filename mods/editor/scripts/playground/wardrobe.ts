import { maxJoints } from "./rules.ts";
import { firstPersonMesh, type LimbRanges } from "./view-mesh.ts";
import type { BodyPreset, RigLink } from "@mods/fur";
import type { Point3 } from "@whatever-engine/api";
import { bodyTypes, newBody, type Body } from "../character/catalog.ts";
import { randomBody } from "../character/random.ts";
import { characterGeometry, pileGeometry, undercoatSteps } from "../character/appearance.ts";
import { packPile } from "../character/geometry.ts";
import { fitRig } from "../character/bind.ts";
import { packSheet } from "../model/sheet.ts";
import { createSwatch } from "../model/swatch.ts";
import { parseRecipe, type Recipe, count, stride, slots } from "../model/recipe.ts";
import { tiledLayout } from "../render/layout.ts";
import { surfaceOrderSteps } from "../render/population.ts";

// Only recipes are saved. Everything below can be regenerated from installed
// packs, and live actors never own an editor, undo history, brushes or a cage.
export type Source = { name: string } & ({ file: Recipe } | { body: Body });
export const fromText = (name: string, source: string): Source => {
  const file = parseRecipe(source);
  if (file.format !== "whatever-character" || !file.sheet?.body)
    throw Error("Choose a character project");
  return { name, file };
};
export function example(family: string, preset: BodyPreset): Source {
  if (!preset.project) return { name: preset.name, body: newBody(family, preset) };
  const source = fromText(preset.name, preset.project);
  if (!("file" in source) || source.file.sheet?.body?.family !== family)
    throw Error("Example belongs to another pack");
  return source;
}
export function surprise(seed = (Math.random() * 4294967296) >>> 0): Source {
  const ids = [...bodyTypes.keys()].sort();
  if (!ids.length) throw Error("Enable a character pack first");
  const body = randomBody(ids[seed % ids.length], seed);
  return { name: bodyTypes.get(body.family)!.name + " " + (seed % 10000), body };
}

export type BodyMetrics = {
  links: RigLink[];
  ground: number;
  height: number;
  eye: Point3;
  radius: number;
};
export type Suit = ReturnType<typeof prepared>;
function prepared(
  source: Source,
  recipe: Recipe,
  model: BodyMetrics,
  data: {
    vertices: Float32Array;
    indices: Uint32Array;
    limbs: Uint32Array;
    sections: LimbRanges;
    pile: ReturnType<typeof packPile>;
    pileVertices: number;
    surface: Float32Array;
    columns: number;
    rows: number;
    roots: Float32Array;
    dye: Uint8Array;
    order: Uint32Array;
  },
) {
  return { name: source.name, recipe, model, ...data };
}

// Limit storage to a stable, distributed prefix. Re-index guides shared by
// several siblings, omitting unused dye ramps and invalidated bald patches.
const maximum = 131072;
export function* prepareSuit(source: Source, batch = 24576): Generator<string, Suit> {
  const layout = tiledLayout(),
    lab = createSwatch(0, layout, false);
  const generate =
    "body" in source
      ? lab.characterSteps(source.body, false, batch)
      : lab.loadSteps(source.file, batch);
  for (const _ of generate) yield "Fitting character";
  if (!lab.surface.body) throw Error("Choose a character project");
  const recipe = lab.save(),
    s = lab.surface;
  yield "Baking fabric";
  for (const _ of undercoatSteps(lab, 8192)) yield "Baking fabric";
  yield "Fitting face and paws";
  const mesh = characterGeometry(lab);
  yield "Binding skeleton";
  const { links, weights, pileVertices } = fitRig(lab, mesh);
  if (links.length > maxJoints) throw Error("Too many joints");
  const pile = packPile(pileGeometry(lab));
  yield "Preparing skin";
  const vertices = new Float32Array(mesh.vertices.length * 12);
  const codes = new Uint32Array(vertices.buffer);
  let floor = 0,
    high = 0;
  let eyeY = 0,
    eyeZ = 0,
    eyes = 0;
  for (let i = 0; i < mesh.vertices.length; ++i) {
    const p = mesh.vertices[i],
      j = i * 12;
    vertices.set(p, j);
    if (i < s.axes.length) vertices.set(s.axes[i], j + 8);
    codes[j + 11] = weights[3 * i] + (weights[3 * i + 1] << 8) + (weights[3 * i + 2] << 16);
    if (links[weights[3 * i]].owner.startsWith("foot")) floor = Math.min(floor, p[1]);
    high = Math.max(high, p[1]);
    if (p[4] <= -8 && p[4] > -2097152 && links[weights[3 * i]].name.startsWith("head")) {
      eyeY += p[1];
      eyeZ += p[2];
      eyes++;
    }
  }
  const indices = new Uint32Array(mesh.indices);
  const find = (name: string) => links.find((l) => l.name === name)!;
  const eye: Point3 = eyes
    ? [0, eyeY / eyes, eyeZ / eyes]
    : [0, find("head.2").origin[1] + 0.045, find("head").origin[2] + find("head").radius];
  const model = {
    links,
    ground: -floor,
    height: high - floor,
    eye,
    radius: Math.min(
      0.46,
      Math.max(0.18, find("armL").origin[0] + 0.03, find("hips").radius * 1.25),
    ),
  };
  yield "Resolving coat";
  const surface = packSheet(s);
  const build = surfaceOrderSteps(s, lab.fiber, layout.order, batch * 2);
  let progress = build.next();
  while (!progress.done) {
    yield "Resolving coat";
    progress = build.next();
  }
  const ranked = progress.value;
  const remap = new Uint32Array(count),
    ids = new Uint32Array(Math.min(ranked.length, maximum));
  const used: number[] = [];
  let n = 0;
  for (const entry of ranked) {
    const id = entry & 131071,
      at = id * stride;
    if (lab.fiber[at + 2] <= 0 || lab.fiber[at + 13] <= 0) continue;
    if (!remap[id]) {
      used.push(id);
      remap[id] = used.length;
    }
    ids[n++] = (entry & ~131071) | (remap[id] - 1);
    if (n === ids.length) break;
  }
  const roots = new Float32Array(Math.max(used.length, 1) * stride),
    dye = new Uint8Array(Math.max(used.length, 1) * slots * 4);
  for (let k = 0; k < used.length; k++) {
    if (k % 8192 === 0) yield "Packing coat";
    const i = used[k];
    roots.set(lab.fiber.subarray(i * stride, (i + 1) * stride), k * stride);
    dye.set(lab.colors.subarray(i * slots * 4, (i + 1) * slots * 4), k * slots * 4);
  }
  const order = ids.subarray(0, n);
  const { limbs, sections } = yield* firstPersonMesh(
    s,
    links,
    weights,
    indices,
    roots,
    order,
    pile,
  );
  return prepared(source, recipe, model, {
    vertices,
    indices,
    limbs,
    sections,
    pile,
    pileVertices,
    surface,
    columns: s.cols,
    rows: s.lines,
    roots,
    dye,
    order,
  });
}
