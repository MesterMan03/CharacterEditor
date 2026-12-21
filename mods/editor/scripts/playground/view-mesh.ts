import type { RigLink } from "@mods/fur";
import type { packPile } from "../character/geometry.ts";
import type { Surface } from "../model/sheet.ts";
import { stride } from "../model/recipe.ts";

// These ranges share one immutable buffer across the cast. The main view
// indexes just the selected limbs. A mirror uses the normal full-body order.
type Range = [number, number];
type Ranges = Record<string, Range>;
const parts = ["armL", "armR", "legL", "legR"];
export const pileLimit = 112640;
export type LimbRanges = {
  mesh: Ranges;
  coat: Ranges;
  basic: Ranges;
  detail: Ranges;
};
export function* firstPersonMesh(
  surface: Surface,
  links: RigLink[],
  weights: Uint8Array,
  indices: Uint32Array,
  roots: Float32Array,
  order: Uint32Array,
  pile: ReturnType<typeof packPile>,
) {
  const regions = links.map(({ owner }) => {
    const n = owner.split(".")[0],
      side = n.slice(-1);
    return /^(arm|forearm|hand)[LR]$/.test(n)
      ? parts.indexOf("arm" + side)
      : /^(thigh|shin|foot)[LR]$/.test(n)
        ? parts.indexOf("leg" + side)
        : -1;
  });
  const part = (v: number) => regions[weights[3 * v]];
  let offset = 0;
  const buffers: number[][] = [];
  function group() {
    const data: number[][] = parts.map(() => []);
    function ranges() {
      const start = offset,
        info: Ranges = {};
      for (let k = 0; k < data.length; k++) {
        const ids = data[k];
        info[parts[k]] = [offset, ids.length];
        offset += ids.length;
        buffers.push(ids);
      }
      info.arms = [start, data[0].length + data[1].length];
      info.limbs = [start, offset - start];
      info.legs = [start + info.arms[1], data[2].length + data[3].length];
      return info;
    }
    return { data, ranges };
  }
  const mesh = group(),
    coat = group(),
    basic = group(),
    detail = group();
  for (let i = 0; i < indices.length; i += 3) {
    const g = mesh.data[part(indices[i])];
    if (g) g.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  // Match anchor.wgsl and keep the original packed sibling and dye IDs.
  const hit: number[] = [],
    byRoot = new Int8Array(roots.length / stride);
  if (order.length)
    for (let k = 0; k < byRoot.length; k++) {
      if (k % 8192 === 0) yield "Fitting sleeves";
      const j = k * stride;
      const face = surface.locate(roots[j], roots[j + 1], hit)[0];
      byRoot[k] = part(surface.indices[face]);
    }
  for (const id of order) coat.data[byRoot[id & 131071]]?.push(id);
  // grow() uses the instance index for the triangle, groom, layer and
  // random seed. Keep it intact for both the short and combed paw fibers.
  if (pile) {
    const long = Math.round(pileLimit * pile.detailed);
    const start = pile.detailed ? 98304 : 49152;
    for (const g of [basic, detail]) {
      const n = g === basic ? pileLimit - long : long;
      for (let id = 0; id < n; id++) {
        if (id % 24576 === 0) yield "Fitting paw fur";
        const j = ((id * 10007) & 16383) * 3 + (g === basic ? 0 : 49152);
        const v = surface.vertices.length + (pile.data[j] - start) / 8;
        g.data[part(v)]?.push(id);
      }
    }
  }
  const sections: LimbRanges = {
    mesh: mesh.ranges(),
    coat: coat.ranges(),
    basic: basic.ranges(),
    detail: detail.ranges(),
  };
  const limbs = new Uint32Array(offset);
  let i = 0;
  for (const data of buffers) {
    limbs.set(data, i);
    i += data.length;
  }
  return { limbs, sections };
}
