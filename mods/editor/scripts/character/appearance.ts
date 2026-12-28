import { triangleGrid } from "./grid.ts";
import { accessories, type Placed } from "./accessories.ts";
import { paws } from "./paws.ts";
import type { Swatch } from "../model/swatch.ts";
import { slots, stride, count } from "../model/recipe.ts";
import type { Vertex } from "../model/sheet.ts";
import { dyeField } from "./coat.ts";
import { headMesh } from "./head.ts";
import { append, blank, type DetailMesh } from "./geometry.ts";
import { baseOf } from "./catalog.ts";

export type Appearance = Pick<Swatch, "surface" | "painted" | "fiber" | "colors" | "dyeRevision">;

// Bake the same material into the backing at each shared vertex. Fill in
// the color of edited guides so markings survive through short pile and LOD.
const skins = new WeakMap<
  Appearance,
  { source: Swatch["surface"]["vertices"]; dye: number; mesh: DetailMesh }
>();
export function undercoat(lab: Appearance): DetailMesh {
  const result = undercoatSteps(lab).next();
  if (!result.done) throw Error("Incomplete backing mesh");
  return result.value;
}

export function* undercoatSteps(lab: Appearance, batch = Infinity): Generator<void, DetailMesh> {
  const cached = skins.get(lab);
  if (cached && cached.source === lab.surface.vertices && cached.dye === lab.dyeRevision)
    return cached.mesh;
  const { surface: s, painted, colors, fiber } = lab;
  if (cached && cached.mesh.indices === s.indices && cached.dye === lab.dyeRevision) {
    const vertices = s.vertices.map((p, i): Vertex => {
      const old = cached.mesh.vertices[i];
      return [p[0], p[1], p[2], old[3], old[4], p[5], p[6], p[7]];
    });
    const mesh = { vertices, indices: s.indices };
    skins.set(lab, { source: s.vertices, dye: lab.dyeRevision, mesh });
    return mesh;
  }
  const { net, cage } = s.body!;
  const field = dyeField(s.shape.body!, cage),
    sample: number[] = [];
  const mixed = new Float32Array(s.vertices.length * 4);
  const hit: number[] = [];
  const base = baseOf(s.shape.body!.family);
  // Shaved fursuit fabric has the same fine grain on both sides of
  // a seam. The upper parity bit distinguishes it from exposed skin.
  const cloth = base === "Fursuit";
  const shade = cloth ? 0.965 : base === "Human" ? 1 : 0.89;
  const vertices: Vertex[] = [];
  for (let i = 0; i < s.vertices.length; i++) {
    if (i && i % batch === 0) yield;
    const p = s.vertices[i];
    field(
      net.owners[i],
      (net.positions[i] % 17) / 16,
      Math.floor(net.positions[i] / 17) / 16,
      sample,
    );
    const rgb =
      (Math.round(sample[0] * shade) << 16) |
      (Math.round(sample[1] * shade) << 8) |
      Math.round(sample[2] * shade);
    // Encode chart-grid parity in the material. The grid shader reconstructs
    // line distance on each quad without duplicating any seam vertices.
    const step = 16 / (1 << s.detail[i]);
    const code =
      (Math.round((net.positions[i] % 17) / step) & 1) +
      2 * (Math.round(Math.floor(net.positions[i] / 17) / step) & 1);
    vertices.push([p[0], p[1], p[2], rgb, -1 - (code + (cloth ? 4 : 0)) * 0.125, p[5], p[6], p[7]]);
  }
  for (let i = 0; i < count; i++) {
    if (i && i % (4 * batch) === 0) yield;
    if (!(painted[i] & 2)) continue;
    const f = i * stride;
    const h = s.locate(fiber[f], fiber[f + 1], hit);
    const off = (i * slots + Math.floor(slots * 0.65)) * 4;
    for (let j = 0; j < 3; j++) {
      const k = 4 * s.indices[h[0] + j],
        w = h[1 + j] ** 2;
      mixed[k] += colors[off] * w;
      mixed[k + 1] += colors[off + 1] * w;
      mixed[k + 2] += colors[off + 2] * w;
      mixed[k + 3] += w;
    }
  }
  for (let i = 0; i < vertices.length; i++) {
    const k = i * 4,
      n = mixed[k + 3];
    if (n < 0.12) continue;
    vertices[i][3] =
      (Math.round((shade * mixed[k]) / n) << 16) |
      (Math.round((shade * mixed[k + 1]) / n) << 8) |
      Math.round((shade * mixed[k + 2]) / n);
  }
  const mesh = { vertices, indices: s.indices };
  skins.set(lab, { source: s.vertices, dye: lab.dyeRevision, mesh });
  return mesh;
}
// The live renderer, surface picker and print path all share the same
// finished topology. Never regenerate the face for a change of accessory.
const heads = new WeakMap<
  Appearance,
  {
    source: Swatch["surface"];

    pawKey: string;
    mesh?: DetailMesh;
    head: DetailMesh;
    paw: ReturnType<typeof paws>;
  }
>();
export function detailParts(lab: Appearance) {
  const s = lab.surface,
    b = s.shape.body!;
  const old = heads.get(lab);
  if (old?.source === s) return old;
  const { cage, rest } = s.body!;
  const { sockets } = cage;
  const pawEdits: number[] = [];
  for (const key of Object.keys(s.shape.offsets)) {
    const k = s.lookup.get(+key);
    if (k === undefined) continue;
    const p = rest[k];
    const delta = s.shape.offsets[+key];
    if (
      [...sockets.hands, ...sockets.feet].some(
        (o) => Math.abs(p[1] - o[1]) < 0.36 && Math.abs(p[0] - o[0]) < 0.36,
      )
    )
      pawEdits.push(k, ...delta);
  }
  const parts = b.parts;
  const head = headMesh(s) ?? (old?.head.vertices.length === 0 ? old.head : blank());
  const pawKey = JSON.stringify([
    b.family,
    sockets,
    ...(["handL", "handR", "footL", "footR"] as const).map(
      (key) => cage.frames.get(key)?.at(-1)?.matrix,
    ),
    parts.armL.pitch,
    parts.armR.pitch,
    parts.forearmL.pitch,
    parts.forearmR.pitch,
    parts.forearmL.turn,
    parts.forearmR.turn,
    parts.handL,
    parts.handR,
    parts.footL,
    parts.footR,
    b.colors,
    b.marking,
    b.markingFit?.socks,
    pawEdits,
  ]);
  if (old?.head === head && old.pawKey === pawKey) {
    old.source = s;
    return old;
  }
  const paw = old?.pawKey === pawKey ? old.paw : paws(s);
  const result = { pawKey, source: s, head, paw, mesh: undefined };
  heads.set(lab, result);
  return result;
}
export function details(lab: Appearance) {
  const p = detailParts(lab);
  if (p.mesh) return p.mesh;
  const mesh = blank();
  append(mesh, p.head);
  append(mesh, p.paw);
  p.mesh = mesh;
  return mesh;
}
const jewelry = new WeakMap<Appearance, { surface: Swatch["surface"]; items: Placed }>();
export function placedItems(lab: Appearance) {
  const saved = jewelry.get(lab);
  if (saved?.surface === lab.surface) return saved.items;
  const items = accessories(lab.surface, detailParts(lab));
  jewelry.set(lab, { surface: lab.surface, items });
  return items;
}
export function pileGeometry(lab: Appearance) {
  const mesh = details(lab),
    items = placedItems(lab);
  if (!items.fluffy) return mesh;
  const out = blank();
  append(out, mesh);
  append(out, items.mesh);
  return out;
}
export function characterGeometry(lab: Appearance, grid = false) {
  const base = undercoat(lab);
  const out = { vertices: base.vertices.slice(), indices: base.indices.slice() };
  append(out, grid ? triangleGrid(details(lab)) : details(lab));
  append(out, placedItems(lab).mesh);
  return out;
}
