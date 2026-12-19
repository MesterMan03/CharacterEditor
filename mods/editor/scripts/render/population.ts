import { count, stride } from "../model/recipe.ts";
import type { Surface } from "../model/sheet.ts";

// Each entry references a groom guide, never a second copy of its dye or
// history. The tag keeps these distinct from the flat LOD tile-order tags.
export const populationCapacity = 12 * count;
const areaTag = 0x40000000;

// Groom roots do not move in chart space. A slider changes the areas of
// the triangles, but the same roots still point at the same triangles.
const bindings = new WeakMap<Float32Array, { indices: number[]; faces: Uint32Array }>();
function bodyFaces(surface: Surface, fiber: Float32Array) {
  const previous = bindings.get(fiber);
  if (previous?.indices === surface.indices) return previous.faces;
  const faces = new Uint32Array(count),
    hit: number[] = [];
  for (let id = 0; id < count; id++) {
    const i = id * stride;
    faces[id] = surface.locate(fiber[i], fiber[i + 1], hit)[0] / 3;
  }
  bindings.set(fiber, { indices: surface.indices, faces });
  return faces;
}

// A uniform UV guide owns 1/count of the parameter domain. Stratify its
// offspring using the permanent seed used for Thin/Thicken. Integer crossings
// retain every previous root, including when an edit is undone.
export function surfaceOrder(surface: Surface, fiber: Float32Array, order: Uint32Array) {
  const sizes = new Uint16Array(count);
  const faces = surface.body ? bodyFaces(surface, fiber) : null;
  // Interleave the spatially sorted guides inside each of the 32 LOD
  // blocks. A partial prefix must not favour one side or the first siblings.
  const offsets = new Uint32Array(512);
  const bucket = (rank: number, j: number) => ((rank >>> 12) * 16 + (rank & 15) + 211 * j) & 511;
  let total = 0;
  for (let rank = 0; rank < count; rank++) {
    const i = order[rank] * stride;
    const stretch = faces
      ? surface.stretch[faces[order[rank]]]
      : surface.areaAt(fiber[i], fiber[i + 1]);
    const n = Math.min(8192, Math.max(0, Math.ceil(stretch - fiber[i + 14])));
    sizes[rank] = n;
    total += n;
    // Each sibling enters in a different progressive block. At a distance
    // this samples the whole groom instead of drawing a few dense clumps.
    for (let j = 0; j < n; j++) offsets[bucket(rank, j)]++;
  }
  let start = 0;
  for (let i = 0; i < offsets.length; i++) {
    const size = offsets[i];
    offsets[i] = start;
    start += size;
  }
  // The first blocks already provide spatially stratified LOD if a heavily
  // sculpted mesh exceeds the renderer's per-pass capacity.
  const ids = new Uint32Array(Math.min(populationCapacity, total));
  for (let rank = 0; rank < count; rank++) {
    const id = order[rank];
    for (let j = 0; j < sizes[rank]; j++) {
      const at = offsets[bucket(rank, j)]++;
      if (at < ids.length) ids[at] = areaTag | (j << 17) | id;
    }
  }
  return ids;
}
