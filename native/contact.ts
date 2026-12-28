import { parts } from "../mods/editor/scripts/character/catalog.ts";
import type { Placed } from "../mods/editor/scripts/character/accessories.ts";
import { append, blank, type DetailMesh } from "../mods/editor/scripts/character/geometry.ts";
import { sub, cross, dot, type Surface, type Vertex } from "../mods/editor/scripts/model/sheet.ts";

// Pile can conceal a floating component. Check the actual triangles for
// contact, following a path through as many other parts as necessary.
export function loosePieces(
  surface: Surface,
  head: DetailMesh,
  nearby: readonly string[],
  describe: (index: number) => string | undefined,
) {
  const vertices = head.vertices.slice();
  const indices = head.indices.slice();
  const offset = vertices.length;
  const body = surface.body!;
  for (const p of surface.vertices) vertices.push(p);
  for (let i = 0; i < surface.indices.length; i += 3) {
    const f = body.cage.faces[body.net.chart[i / 3]];
    if (!nearby.includes(f.part)) continue;
    for (let k = i; k < i + 3; k++) indices.push(surface.indices[k] + offset);
  }
  const parent = vertices.map((_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      i = parent[i] = parent[parent[i]];
    }
    return i;
  }
  function join(a: number, b: number) {
    const i = root(a),
      j = root(b);
    if (i !== j) parent[Math.min(i, j)] = Math.max(i, j);
  }
  const groups = new Map<number, number>();
  for (let i = 0; i < indices.length; i += 3) {
    join(indices[i], indices[i + 1]);
    join(indices[i], indices[i + 2]);
  }
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i];
    const key =
      (Math.round(p[0] * 2e4) * 1e5 + Math.round(p[1] * 2e4)) * 1e5 + Math.round(p[2] * 2e4);
    const prior = groups.get(key);
    if (prior !== undefined) join(prior, i);
    groups.set(key, i);
  }
  // Insert the body first and compare only still unconnected groups.
  intersections(
    vertices,
    indices,
    56,
    (i, j) => indices[i] < offset && root(indices[i]) !== root(indices[j]),
    (i, j) => join(indices[i], indices[j]),
  );

  const islands = new Map<number, Set<string>>();
  for (let i = 0; i < offset; i++) {
    const k = root(i);
    if (k >= offset) continue;
    const role = describe(i);
    if (!role) continue;
    const roles = islands.get(k) ?? new Set<string>();
    roles.add(role);
    islands.set(k, roles);
  }
  return [...islands.values()].map((s) => [...s].join("+"));
}

// Candidate triangle pairs within one spatial bin. A pair that straddles
// several bins may be revisited, so the callback must be idempotent.
export function intersections(
  vertices: Vertex[],
  indices: ArrayLike<number>,
  bins: number,
  eligible: (i: number, j: number) => boolean,
  hit: (i: number, j: number) => void,
) {
  const geo = new Map<number, number[]>();
  // Möller–Trumbore for the finite segment between two vertices.
  function side(a: Vertex, b: Vertex, c: Vertex, v: Vertex, w: Vertex) {
    const dir = sub(w, v);
    const u = sub(b, a),
      z = sub(c, a);
    const p = cross(dir, z),
      det = dot(u, p);
    if (Math.abs(det) < 1e-16) return false;
    const t = sub(v, a),
      l = dot(t, p) / det;
    if (l < -0.00001 || l > 1.00001) return false;
    const q = cross(t, u),
      r = dot(dir, q) / det;
    if (r < -0.00001 || l + r > 1.00001) return false;
    const f = dot(z, q) / det;
    return f >= -0.00001 && f <= 1.00001;
  }
  for (let i = indices.length - 3; i >= 0; i -= 3) {
    const a = vertices[indices[i]],
      b = vertices[indices[i + 1]],
      c = vertices[indices[i + 2]];
    const xmin = Math.min(a[0], b[0], c[0]),
      xmax = Math.max(a[0], b[0], c[0]);
    const ymin = Math.min(a[1], b[1], c[1]),
      ymax = Math.max(a[1], b[1], c[1]);
    const zmin = Math.min(a[2], b[2], c[2]),
      zmax = Math.max(a[2], b[2], c[2]);
    for (let x = Math.floor(xmin * bins); x <= Math.floor(xmax * bins); x++)
      for (let y = Math.floor(ymin * bins); y <= Math.floor(ymax * bins); y++)
        for (let z = Math.floor(zmin * bins); z <= Math.floor(zmax * bins); z++) {
          const id = (x * 1024 + y) * 1024 + z;
          let list = geo.get(id);
          if (!list) {
            list = [];
            geo.set(id, list);
          }
          for (const j of list) {
            if (!eligible(i, j)) continue;
            const d = vertices[indices[j]],
              e = vertices[indices[j + 1]],
              f = vertices[indices[j + 2]];
            if (
              (d[0] < xmin && e[0] < xmin && f[0] < xmin) ||
              (d[0] > xmax && e[0] > xmax && f[0] > xmax) ||
              (d[1] < ymin && e[1] < ymin && f[1] < ymin) ||
              (d[1] > ymax && e[1] > ymax && f[1] > ymax) ||
              (d[2] < zmin && e[2] < zmin && f[2] < zmin) ||
              (d[2] > zmax && e[2] > zmax && f[2] > zmax)
            )
              continue;
            if (
              side(a, b, c, d, e) ||
              side(a, b, c, d, f) ||
              side(a, b, c, e, f) ||
              side(d, e, f, a, b) ||
              side(d, e, f, a, c) ||
              side(d, e, f, b, c)
            )
              hit(i, j);
          }
          list.push(i);
        }
  }
}

export function loosePins(
  s: Surface,
  detail: { head: DetailMesh; paw: DetailMesh },
  items: Placed,
) {
  if (!items.mesh.vertices.length) return [];
  const all = blank();
  append(all, items.mesh);
  const attachments = s.shape.body!.attachments;
  if (s.shape.body!.face.visor || attachments.some((a) => a.support?.kind === "head"))
    append(all, detail.head);
  if (attachments.some((a) => a.support?.kind === "paws")) append(all, detail.paw);
  const labels: string[] = [];
  let start = 0;
  for (const [i, stop] of items.ends.entries()) {
    for (let j = start; j < stop; j++)
      labels[all.indices[j]] = attachments[i].kind + " #" + (i + 1);
    start = stop;
  }
  return loosePieces(s, all, parts, (i) => labels[i]);
}
