import { cross, dot, sub, unit, type Surface, type Vec, type Vertex } from "../model/sheet.ts";
import { suitFace, type FaceSection } from "./face.ts";
import { blank, type DetailMesh, plush } from "./geometry.ts";
import { guides, type HeadEdits, type Relief } from "./sculpted.ts";
import { baseOf } from "./catalog.ts";

export type HeadMesh = DetailMesh & { sections: FaceSection[]; rest: Vertex[] };
export const isFabric = (v: Vertex) => v[4] <= -2097152 || v[4] === plush;
export const edge = (a: number, b: number) => Math.min(a, b) * 131072 + Math.max(a, b);
export function frameAt(p: Vertex) {
  const n: Vec = [p[5], p[6], p[7]];
  const t = unit(cross(Math.abs(n[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0], n), [1, 0, 0]);
  return [p[0], p[1], p[2], ...n, ...t, ...cross(n, t)];
}
export function comb(p: Vertex) {
  const code = Math.max(0, -p[4] - 2097152);
  const mm = code >>> 16;
  const x = (code & 255) / 127.5 - 1,
    y = ((code >>> 8) & 255) / 127.5 - 1,
    z = 1 - Math.abs(x) - Math.abs(y);
  const d = unit(
    [x + Math.sign(x) * Math.min(0, z), y + Math.sign(y) * Math.min(0, z), z],
    [0, 0, 1],
  );
  return { mm: mm >= 96 ? mm - 96 : mm, d, authored: mm >= 96 };
}
export function originalGroom(p: Vertex, frame: number[]) {
  const { mm, d, authored } = comb(p);
  const slope = authored ? Math.max(0.16667, dot(d, frame.slice(3))) : 0.34;
  return [
    mm,
    mm ? dot(d, frame.slice(6)) / slope : 0,
    mm ? dot(d, frame.slice(9)) / slope : 0,
    0,
    0,
    0,
    1,
  ];
}
function middle(a: Vertex, b: Vertex): Vertex {
  const n = unit([a[5] + b[5], a[6] + b[6], a[7] + b[7]], [a[5], a[6], a[7]]);
  const c = (a[3] & b[3]) + (((a[3] ^ b[3]) & 0xfefefe) >>> 1);
  let m = a[4];
  if (m !== b[4] && m <= -2097152 && b[4] <= -2097152) {
    const x = comb(a),
      y = comb(b),
      d = x.d.map((p, i) => p + y.d[i]);
    const sum = Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) || 1;
    const q = (i: number) =>
      Math.round(
        127.5 +
          127.5 * (d[2] >= 0 ? d[i] / sum : Math.sign(d[i] || 1) * (1 - Math.abs(d[1 - i]) / sum)),
      );
    m = -(
      2097152 +
      65536 * ((x.authored ? 96 : 0) + Math.round((x.mm + y.mm) / 2)) +
      q(1) * 256 +
      q(0)
    );
  } else if (m <= -8 && m > -2097152 && b[4] <= -8 && b[4] > -2097152) {
    const x = -m - 8,
      y = -b[4] - 8;
    m = -(
      8 +
      (x & ~262143) +
      Math.round(((x & 511) + (y & 511)) / 2) +
      512 * Math.round((((x >> 9) & 511) + ((y >> 9) & 511)) / 2)
    );
  }
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, c, m, ...n];
}

// Apply every split to both triangles incident to the edge. A stored edge
// may itself include a midpoint from an earlier stroke. Iterative traversal
// also bounds stack use on a file with a long chain of refinements.
function refine(idx: number[], v: Vertex[], splits: number[]) {
  const cuts = new Map<number, number>();
  for (let k = 0; k < splits.length; k += 2) {
    const a = splits[k],
      b = splits[k + 1];
    cuts.set(edge(a, b), v.length);
    v.push(middle(v[a], v[b]));
  }
  const result: number[] = [],
    stack: number[] = [];
  for (let k = 0; k < idx.length; k += 3) {
    stack.push(idx[k], idx[k + 1], idx[k + 2]);
    while (stack.length) {
      let c = stack.pop()!,
        b = stack.pop()!,
        a = stack.pop()!;
      const ab = cuts.get(edge(a, b)),
        bc = cuts.get(edge(b, c)),
        ca = cuts.get(edge(c, a));
      if (ab !== undefined && bc !== undefined && ca !== undefined) {
        stack.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      } else if (ab !== undefined || bc !== undefined || ca !== undefined) {
        if (ab === undefined) [a, b, c] = bc === undefined ? [c, a, b] : [b, c, a];
        const m = ab ?? bc ?? ca!;
        stack.push(a, m, c, m, b, c);
      } else result.push(a, b, c);
      if (result.length + stack.length > 1500000) throw Error("Invalid head refinement");
    }
  }
  return result;
}

type Raw = { mesh: DetailMesh; sections: FaceSection[] };
type Patch = { rest: Vertex[]; vertices: Vertex[]; indices: number[] };
const patches = new WeakMap<FaceSection, { edit?: Relief; patch: Patch }>();
function patch(raw: Raw, section: FaceSection, edit?: Relief): Patch {
  const prev = patches.get(section);
  if (prev && prev.edit === edit) return prev.patch;
  const { start, end, first, last } = section;
  const rest = raw.mesh.vertices.slice(start, end);
  let indices = raw.mesh.indices.slice(first, last).map((i) => i - start);
  if (edit?.splits.length) indices = refine(indices, rest, edit.splits);
  const moved = edit && Object.keys(edit.offsets).length;
  const vertices = edit
    ? rest.map((p, i): Vertex => {
        const v: Vertex = [...p],
          d = edit.offsets[i],
          g = edit.guides[i];
        if (d) for (let j = 0; j < 3; j++) v[j] += d[j];
        if (g) {
          if (g.dye) v[3] = g.dye[0];
          if (isFabric(p)) guides.set(v, g);
        }
        if (moved) v[5] = v[6] = v[7] = 0;
        return v;
      })
    : rest;
  if (moved) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = vertices[indices[i]],
        b = vertices[indices[i + 1]],
        c = vertices[indices[i + 2]];
      const n = cross(sub(b, a), sub(c, a));
      for (let j = 0; j < 3; j++) {
        a[5 + j] += n[j];
        b[5 + j] += n[j];
        c[5 + j] += n[j];
      }
    }
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i],
        p = rest[i];
      const n = unit([v[5], v[6], v[7]], [p[5], p[6], p[7]]);
      v[5] = n[0];
      v[6] = n[1];
      v[7] = n[2];
    }
  }
  const patch = { vertices, rest, indices };
  patches.set(section, { edit, patch });
  return patch;
}
function assemble(raw: Raw, edits?: HeadEdits): HeadMesh {
  if (!edits) return { ...raw.mesh, sections: raw.sections, rest: raw.mesh.vertices };
  const mesh: HeadMesh = { ...blank(), rest: [], sections: [] };
  for (const section of raw.sections) {
    const { id } = section;
    const p = patch(raw, section, edits[id]),
      start = mesh.vertices.length,
      first = mesh.indices.length;
    for (const v of p.vertices) mesh.vertices.push(v);
    for (const v of p.rest) mesh.rest.push(v);
    for (const i of p.indices) mesh.indices.push(i + start);
    mesh.sections.push({ id, start, first, end: mesh.vertices.length, last: mesh.indices.length });
  }
  return mesh;
}
const cache = new WeakMap<object, { key: string; raw: Raw; edits?: HeadEdits; head: HeadMesh }>();
export function headMesh(s: Surface, edits = s.shape.headEdits): HeadMesh | undefined {
  const b = s.shape.body;
  if (!b || baseOf(b.family) !== "Fursuit") return;
  const { head: h } = s.body!.cage,
    affected: number[] = [];
  for (const k of Object.keys(s.shape.offsets)) {
    const i = s.lookup.get(+k);
    if (i !== undefined && s.body!.rest[i][1] >= h.chin - h.width * 0.32)
      affected.push(i, ...s.shape.offsets[+k]);
  }
  const key = JSON.stringify([b.family, h, b.parts.head, b.face, b.colors, b.marking, affected]);
  const prev = cache.get(b.face);
  let raw: Raw;
  if (prev?.key === key) {
    if (prev.edits === edits) return prev.head;
    raw = prev.raw;
  } else {
    const sections: FaceSection[] = [];
    raw = { mesh: suitFace(s, sections), sections };
  }
  const head = assemble(raw, edits);
  cache.set(b.face, { key, raw, edits, head });
  return head;
}
