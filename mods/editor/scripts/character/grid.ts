import type { DetailMesh } from "./geometry.ts";
import type { Vertex } from "../model/sheet.ts";

// A triangle needs three distinct basis vectors. Six choices let adjacent
// triangles share their indexed vertices, including irregular refinements.
// Split only a corner that cannot reuse any of its existing assignments.
const cached = new WeakMap<number[], { indices: number[]; source: number[]; codes: Uint8Array }>();
export function triangleGrid(mesh: DetailMesh): DetailMesh {
  let grid = cached.get(mesh.indices);
  if (!grid) {
    const n = mesh.vertices.length,
      edges = mesh.indices;
    const neighbours = new Int32Array(n).fill(-1),
      next = new Int32Array(edges.length);
    for (let i = 0; i < edges.length; i++) {
      const k = edges[i];
      next[i] = neighbours[k];
      neighbours[k] = i;
    }
    const codes = new Uint8Array(n),
      source: number[] = [],
      indices = edges.slice();
    for (let k = 0; k < n; k++) {
      let mask = 0;
      for (let j = neighbours[k]; j >= 0; j = next[j]) {
        const base = j - (j % 3);
        for (let l = base; l < base + 3; l++) if (edges[l] < k) mask |= 1 << codes[edges[l]];
      }
      codes[k] = mask === 63 ? 0 : 31 - Math.clz32(~mask & (mask + 1));
    }
    for (let i = 0; i < edges.length; i += 3) {
      let taken = 0;
      for (let j = i; j < i + 3; j++) {
        const c = codes[edges[j]];
        if (taken & (1 << c)) {
          let q = 0;
          while (taken & (1 << q)) q++;
          indices[j] = n + source.length;
          source.push(edges[j] * 8 + q);
          taken |= 1 << q;
        } else taken |= 1 << c;
      }
    }
    grid = { indices, source, codes };
    cached.set(edges, grid);
  }
  const { indices, source, codes } = grid;
  function corner(v: Vertex, code: number): Vertex {
    return [v[0], v[1], v[2], code, -7, v[5], v[6], v[7]];
  }
  const vertices = mesh.vertices.map((v, i) => corner(v, codes[i]));
  for (const key of source) vertices.push(corner(mesh.vertices[key >> 3], key & 7));
  return { vertices, indices };
}
