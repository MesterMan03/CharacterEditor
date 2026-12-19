import { accessories, type Placed } from "./accessories.ts";
import { paws } from "./paws.ts";
import type { Swatch } from "../model/swatch.ts";
import { slots, stride, count } from "../model/recipe.ts";
import type { Vertex } from "../model/sheet.ts";
import { dyeField } from "./coat.ts";
import { suitFace } from "./face.ts";
import { append, blank, type DetailMesh } from "./geometry.ts";
import { baseOf } from "./catalog.ts";

// Bake the same material into the backing at each shared vertex. Fill in
// the color of edited guides so markings survive through short pile and LOD.
const skins = new WeakMap<
  Swatch,
  { source: Swatch["surface"]["vertices"]; dye: number; mesh: DetailMesh }
>();
export function undercoat(lab: Swatch): DetailMesh {
  const cached = skins.get(lab);
  if (cached && cached.source === lab.surface.vertices && cached.dye === lab.dyeRevision)
    return cached.mesh;
  const { surface: s, painted, colors, fiber } = lab;
  const { net, cage } = s.body!;
  const field = dyeField(s.shape.body!, cage),
    sample: number[] = [];
  const mixed = new Float32Array(s.vertices.length * 4);
  const hit: number[] = [];
  const shade = baseOf(s.shape.body!.family) === "Human" ? 1 : 0.89;
  const vertices = s.vertices.map((p, i): Vertex => {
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
    return [p[0], p[1], p[2], rgb, -1 - code * 0.125, p[5], p[6], p[7]];
  });
  for (let i = 0; i < count; i++) {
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
  Swatch,
  {
    source: Swatch["surface"]["vertices"];
    key: string;
    mesh: DetailMesh;
    head: DetailMesh;
    paw: DetailMesh;
  }
>();
export function detailParts(lab: Swatch) {
  const b = lab.surface.shape.body!;
  const key = JSON.stringify([b.face, b.colors, b.marking]);
  const old = heads.get(lab);
  if (old?.source === lab.surface.vertices && old.key === key) return old;
  const parts = blank();
  const head = suitFace(lab.surface),
    paw = paws(lab.surface);
  append(parts, head);
  append(parts, paw);
  const result = { key, source: lab.surface.vertices, mesh: parts, head, paw };
  heads.set(lab, result);
  return result;
}
export function details(lab: Swatch) {
  return detailParts(lab).mesh;
}
const jewelry = new WeakMap<Swatch, { surface: Swatch["surface"]; items: Placed }>();
export function placedItems(lab: Swatch) {
  const saved = jewelry.get(lab);
  if (saved?.surface === lab.surface) return saved.items;
  const items = accessories(lab.surface, detailParts(lab));
  jewelry.set(lab, { surface: lab.surface, items });
  return items;
}
export function pileGeometry(lab: Swatch) {
  const mesh = details(lab),
    items = placedItems(lab);
  if (!items.fluffy) return mesh;
  const out = blank();
  append(out, mesh);
  append(out, items.mesh);
  return out;
}
export function characterGeometry(lab: Swatch) {
  const base = undercoat(lab);
  const out = { vertices: base.vertices, indices: base.indices.slice() };
  append(out, details(lab));
  append(out, placedItems(lab).mesh);
  return out;
}
