import { cross, dot, sub, unit, type Surface, type Vec, type Vertex } from "../model/sheet.ts";
import { suitFaceSteps, type FaceSection } from "./face.ts";
import { blank, type DetailMesh, plush, faceRegion } from "./geometry.ts";
import {
  baseColors,
  guides,
  layerEdit,
  sameLayer,
  noRelief,
  type LayerEdit,
  type Guide,
  type HeadEdits,
  type Relief,
} from "./sculpted.ts";
import { rotateNap, type NeckJoint } from "./articulation.ts";
import { baseOf } from "./catalog.ts";

export type HeadMesh = DetailMesh & {
  sections: FaceSection[];
  rest: Vertex[];
  local?: Vertex[];
  pose?: NeckJoint;
};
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
// Transfer each channel independently. A missing override contributes
// its authored value, so a painted edge keeps the same gradient.
export function midpointGuide(a: Vertex, b: Vertex, l?: Guide, r?: Guide): Guide {
  const result: Guide = midpointLayer(a, b, l, r);
  if (l?.layers || r?.layers)
    for (const k of [1, 2, 3]) {
      if (!l?.layers?.[k] && !r?.layers?.[k]) continue;
      const value = midpointLayer(a, b, layerEdit(l, k), layerEdit(r, k));
      if (!sameLayer(result, value)) (result.layers ??= {})[k] = value;
    }
  return result;
}
function midpointLayer(a: Vertex, b: Vertex, l?: LayerEdit, r?: LayerEdit): LayerEdit {
  const result: Guide = {};
  if (l?.dye || r?.dye) {
    const n = Math.max(l?.dye?.length ?? 1, r?.dye?.length ?? 1);
    result.dye = Array.from({ length: n }, (_, i) => {
      const x = l?.dye?.[i] ?? l?.dye?.[0] ?? a[3],
        y = r?.dye?.[i] ?? r?.dye?.[0] ?? b[3];
      return (x & y) + (((x ^ y) & 0xfefefe) >>> 1);
    });
  }
  if (l?.groom || r?.groom) {
    const af = frameAt(a),
      bf = frameAt(b),
      mid = frameAt(middle(a, b));
    const x = l?.groom ?? originalGroom(a, af),
      y = r?.groom ?? originalGroom(b, bf);
    const dir = (f: number[], g: number[]) =>
      unit([0, 1, 2].map((j) => f[3 + j] + f[6 + j] * g[1] + f[9 + j] * g[2]) as Vec, [0, 1, 0]);
    const d = dir(af, x),
      e = dir(bf, y),
      v = d.map((a, i) => a + e[i]);
    const h = Math.max(0.001, dot(v, mid.slice(3)));
    const g = (result.groom = x.map((a, j) => (a + y[j]) * 0.5));
    for (let j = 1; j <= 2; j++) g[j] = Math.max(-8, Math.min(8, dot(v, mid.slice(3 + 3 * j)) / h));
  }
  return result;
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
      (x % 1) +
      Math.round(((x & 511) + (y & 511)) / 2) +
      512 * Math.round((((x >> 9) & 511) + ((y >> 9) & 511)) / 2)
    );
  }
  const point: Vertex = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, c, m, ...n];
  const region = faceRegion.get(a);
  if (region) faceRegion.set(point, region);
  return point;
}

// Both sculpt and coat brushes must subdivide in the same order. Interpolate
// offsets and every painted layer before a new guide can be addressed.
export function splitSection(
  base: HeadMesh,
  id: string,
  start: number,
  end: number,
  cuts: Set<number>,
  ref: HeadEdits,
  next: HeadEdits = ref,
) {
  const zero: Vec = [0, 0, 0];
  const prev = ref[id] ?? noRelief(),
    current = next[id] ?? prev;
  const splits = prev.splits.slice(),
    offsets = { ...prev.offsets },
    work = { ...current.offsets };
  const guides = { ...prev.guides };
  let mid = end - start;
  for (const pair of cuts) {
    const a = Math.floor(pair / 131072),
      b = pair % 131072;
    splits.push(a, b);
    for (const map of [offsets, work])
      if (map[a] || map[b]) {
        const l = map[a] ?? zero,
          h = map[b] ?? zero;
        map[mid] = [(l[0] + h[0]) * 0.5, (l[1] + h[1]) * 0.5, (l[2] + h[2]) * 0.5];
      }
    if (guides[a] || guides[b])
      guides[mid] = midpointGuide(base.rest[a + start], base.rest[b + start], guides[a], guides[b]);
    mid++;
  }
  const rounds = [
    ...(prev.rounds ?? (prev.splits.length ? [prev.splits.length] : [])),
    splits.length,
  ];
  ref[id] = { splits, rounds, offsets, guides };
  next[id] = { splits, rounds, offsets: work, guides };
}

// Replay refinement in batches. A later stroke must never change which
// diagonal an earlier batch chose, or its sculpted midpoints can disappear.
type Lineage = { first: number[]; uv: number[] };
const ancestry = new WeakMap<number[], Lineage>();
function refine(idx: number[], v: Vertex[], edit: Relief) {
  const { splits } = edit;
  const cuts = new Map<number, number>();
  const rounds = edit.rounds ?? [splits.length];
  const batch: number[] = [];
  let round = 0;
  for (let k = 0; k < splits.length; k += 2) {
    if (k === rounds[round]) round++;
    const a = splits[k],
      b = splits[k + 1];
    const id = v.length;
    cuts.set(edge(a, b), id);
    batch[id] = round;
    v.push(middle(v[a], v[b]));
  }
  const result: number[] = [],
    first: number[] = [],
    uv: number[] = [];
  // Barycentrics relative to the original triangle let a decoration stay
  // on the same patch through further edits and changes in other sections.
  type Corner = [number, number, number];
  const mid = (i: number, a: Corner, b: Corner): Corner => [
    i,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
  ];
  const stack: Corner[] = [];
  for (let k = 0; k < idx.length; k += 3) {
    first.push(result.length);
    stack.push([idx[k], 0, 0], [idx[k + 1], 1, 0], [idx[k + 2], 0, 1]);
    while (stack.length) {
      let c = stack.pop()!,
        b = stack.pop()!,
        a = stack.pop()!;
      const ab = cuts.get(edge(a[0], b[0])),
        bc = cuts.get(edge(b[0], c[0])),
        ca = cuts.get(edge(c[0], a[0]));
      if (ab === undefined && bc === undefined && ca === undefined) {
        result.push(a[0], b[0], c[0]);
        uv.push(a[1], a[2], b[1], b[2], c[1], c[2]);
      } else if (
        ab !== undefined &&
        bc !== undefined &&
        ca !== undefined &&
        batch[ab] === batch[bc] &&
        batch[ab] === batch[ca]
      ) {
        const x = mid(ab, a, b),
          y = mid(bc, b, c),
          z = mid(ca, c, a);
        stack.push(a, x, z, x, b, y, z, y, c, x, y, z);
      } else {
        const earliest = Math.min(
          batch[ab ?? -1] ?? Infinity,
          batch[bc ?? -1] ?? Infinity,
          batch[ca ?? -1] ?? Infinity,
        );
        if (batch[ab ?? -1] !== earliest)
          [a, b, c] = batch[bc ?? -1] === earliest ? [b, c, a] : [c, a, b];
        const m = mid(cuts.get(edge(a[0], b[0]))!, a, b);
        stack.push(a, m, c, m, b, c);
      }
      if (result.length + stack.length > 1500000) throw Error("Invalid head refinement");
    }
  }
  first.push(result.length);
  ancestry.set(result, { first, uv });
  return result;
}
const sections = new WeakMap<FaceSection, Lineage>();
export function headAnchor(mesh: DetailMesh, index: number, u: number, v: number) {
  const s = (mesh as HeadMesh).sections?.find((s) => s.first <= index && index < s.last);
  if (!s) return;
  const local = index - s.first,
    map = sections.get(s);
  if (!map) return { section: s.id, index: local, u, v };
  let i = 0;
  while (map.first[i + 1] <= local) i++;
  const at = (k: number) => map.uv[k] * (1 - u - v) + map.uv[k + 2] * u + map.uv[k + 4] * v;
  return { section: s.id, index: i * 3, u: at(local * 2), v: at(local * 2 + 1) };
}
export function locateAnchor(mesh: DetailMesh, id: string, index: number, u: number, v: number) {
  const s = (mesh as HeadMesh).sections?.find((s) => s.id === id);
  if (!s) return;
  const map = sections.get(s);
  if (!map) return index < s.last - s.first ? [s.first + index, u, v] : undefined;
  const { first, uv } = map;
  for (let i = first[index / 3]; i < first[index / 3 + 1]; i += 3) {
    const k = 2 * i,
      x = u - uv[k],
      y = v - uv[k + 1];
    const bx = uv[k + 2] - uv[k],
      by = uv[k + 3] - uv[k + 1],
      cx = uv[k + 4] - uv[k],
      cy = uv[k + 5] - uv[k + 1];
    const det = bx * cy - cx * by;
    const a = (x * cy - y * cx) / det,
      b = (y * bx - x * by) / det;
    if (a >= -1e-7 && b >= -1e-7 && a + b <= 1.0000001) return [s.first + i, a, b];
  }
}

type Raw = { mesh: DetailMesh; sections: FaceSection[]; previous?: HeadMesh };
type Patch = { rest: Vertex[]; vertices: Vertex[]; indices: number[] };
const patches = new WeakMap<FaceSection, { edit?: Relief; patch: Patch }>();
function patch(raw: Raw, section: FaceSection, edit?: Relief): Patch {
  const prev = patches.get(section);
  if (prev && prev.edit === edit) return prev.patch;
  const { start, end, first, last } = section;
  const reuse = prev && prev.edit?.splits === edit?.splits;
  const rest = reuse ? prev.patch.rest : raw.mesh.vertices.slice(start, end);
  let indices = reuse
    ? prev.patch.indices
    : raw.mesh.indices.slice(first, last).map((i) => i - start);
  if (!reuse && edit?.splits.length) indices = refine(indices, rest, edit);
  const moved = edit && Object.keys(edit.offsets).length;
  const vertices = edit
    ? rest.map((p, i): Vertex => {
        const v: Vertex = [...p],
          d = edit.offsets[i],
          g = edit.guides[i];
        if (d) for (let j = 0; j < 3; j++) v[j] += d[j];
        if (g) {
          if (g.dye) v[3] = g.dye[0];
          if (isFabric(p)) {
            guides.set(v, g);
            if (g.layers) baseColors.set(v, p[3]);
          }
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
  const parts = raw.sections.map((s) => patch(raw, s, edits[s.id]));
  if (
    raw.previous &&
    raw.sections.every((_, i) => patchIndices.get(raw.previous!.sections[i]) === parts[i].indices)
  ) {
    const vertices = raw.previous.vertices.slice();
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i],
        start = raw.previous.sections[i].start;
      if (p.vertices[0] !== vertices[start])
        for (let j = 0; j < p.vertices.length; j++) vertices[start + j] = p.vertices[j];
    }
    return (raw.previous = { ...raw.previous, vertices });
  }
  const mesh: HeadMesh = { ...blank(), rest: [], sections: [] };
  for (let i = 0; i < parts.length; i++) {
    const { id } = raw.sections[i],
      p = parts[i],
      start = mesh.vertices.length,
      first = mesh.indices.length;
    for (const v of p.vertices) mesh.vertices.push(v);
    for (const v of p.rest) mesh.rest.push(v);
    for (const i of p.indices) mesh.indices.push(i + start);
    const next = { id, start, first, end: mesh.vertices.length, last: mesh.indices.length };
    mesh.sections.push(next);
    patchIndices.set(next, p.indices);
    const trace = ancestry.get(p.indices);
    if (trace) sections.set(next, trace);
  }
  return (raw.previous = mesh);
}
// Brush data lives in head space. Render guides are re-expressed in
// the shader's world tangent basis, including its pole fallback.
function orientGuide(source: Guide, p: Vertex, q: Vertex, pose: NeckJoint) {
  const before = frameAt(p),
    after = frameAt(q);
  const x = pose.vector(before[6], before[7], before[8]);
  const c = dot(x, after.slice(6)),
    s = dot(x, after.slice(9));
  function turn(g: LayerEdit): LayerEdit {
    if (!g.groom) return g;
    const groom = g.groom.slice(),
      a = groom[1],
      b = groom[2];
    groom[1] = a * c - b * s;
    groom[2] = a * s + b * c;
    return { ...g, groom };
  }
  const out: Guide = turn(source);
  if (!source.layers) return out;
  const layers: Guide["layers"] = {};
  for (const k of [1, 2, 3]) if (source.layers[k]) layers[k] = turn(source.layers[k]!);
  return { ...out, layers };
}
function rotateHead(mesh: HeadMesh, pose?: NeckJoint): HeadMesh {
  if (!pose) return mesh;
  const vertices = mesh.vertices.map((p) => {
    const point = pose.world(p),
      n = pose.vector(p[5], p[6], p[7]);
    const q: Vertex = [...point, p[3], rotateNap(p[4], pose), ...n];
    const g = guides.get(p),
      h = baseColors.get(p);
    if (g) guides.set(q, orientGuide(g, p, q, pose));
    if (h !== undefined) baseColors.set(q, h);
    return q;
  });
  return { ...mesh, vertices, local: mesh.vertices, pose };
}

const patchIndices = new WeakMap<FaceSection, number[]>();
const cache = new WeakMap<object, { key: string; raw: Raw; edits?: HeadEdits; head: HeadMesh }>();
export function headMesh(s: Surface, edits = s.shape.headEdits): HeadMesh | undefined {
  const result = headMeshSteps(s, edits, false).next();
  if (!result.done) throw Error("Incomplete head mesh");
  return result.value;
}
export function* headMeshSteps(
  s: Surface,
  edits = s.shape.headEdits,
  incremental = true,
): Generator<void, HeadMesh | undefined> {
  const b = s.shape.body;
  if (!b || baseOf(b.family) !== "Fursuit") return;
  const { head: h } = s.body!.cage,
    affected: number[] = [];
  for (const k of Object.keys(s.shape.offsets)) {
    const i = s.lookup.get(+k);
    if (i !== undefined && s.body!.rest[i][1] >= h.chin - h.width * 0.32)
      affected.push(i, ...s.shape.offsets[+k]);
  }
  const key = JSON.stringify([
    b.family,
    h,
    b.parts.head,
    b.parts.neck,
    b.parts.hips.links,
    b.parts.waist.links,
    b.parts.chest.links,
    b.face,
    b.colors,
    b.marking,
    b.markingFit,
    b.stamps,
    b.seed,
    s.shape.levels,
    affected,
  ]);
  const prev = cache.get(b.face);
  let raw: Raw;
  if (prev?.key === key) {
    if (prev.edits === edits) return prev.head;
    raw = prev.raw;
  } else {
    const sections: FaceSection[] = [];
    raw = { mesh: yield* suitFaceSteps(s, sections, incremental), sections };
  }
  const head = rotateHead(assemble(raw, edits), s.body!.cage.pose);
  cache.set(b.face, { key, raw, edits, head });
  return head;
}
