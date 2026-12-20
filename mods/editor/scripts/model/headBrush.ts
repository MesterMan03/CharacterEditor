import { faceRegion } from "../character/geometry.ts";
import { dot, type Sheet, type Vertex } from "./sheet.ts";
import { slots, stride, type Stroke } from "./recipe.ts";
import {
  edge,
  frameAt,
  headMesh,
  isFabric,
  originalGroom,
  splitSection,
  type HeadMesh,
} from "../character/head.ts";
import {
  layerEdit,
  maxSplits,
  noRelief,
  sameLayer,
  type Guide,
  type LayerEdit,
} from "../character/sculpted.ts";
import type { projectedIndex } from "./projected.ts";

type Index = ReturnType<typeof projectedIndex>;
const fields = [2, 4, 5, 6, 7, 8, 13];
function buffers() {
  return {
    f: new Float32Array(stride),
    original: new Float32Array(stride),
    dye: new Uint8Array(4 * slots),
    base: new Uint8Array(4 * slots),
  };
}
export type HeadTarget = ReturnType<typeof buffers>;
const unpack = (dst: Uint8Array, k: number, c: number) => {
  dst[k] = c >>> 16;
  dst[k + 1] = c >>> 8;
  dst[k + 2] = c;
  dst[k + 3] = 255;
};
const pack = (c: Uint8Array, k: number) => (c[k] << 16) | (c[k + 1] << 8) | c[k + 2];
function load(t: HeadTarget, p: Vertex, frame: number[], g: LayerEdit | undefined, i: number) {
  const base = originalGroom(p, frame);
  const current = g?.groom ?? base;
  for (let j = 0; j < fields.length; j++) {
    const k = fields[j];
    t.f[k] = current[j];
    t.original[k] = base[j];
  }
  t.f[16] = (Math.imul(i, 72397) & 1023) / 512 - 1;
  t.f[17] = (Math.imul(i, 31493) & 1023) / 512 - 1;
  t.f[18] = (Math.imul(i, 16807) & 1023) / 1024;
  for (let k = 0; k < slots; k++) {
    unpack(t.base, k * 4, p[3]);
    unpack(t.dye, k * 4, g?.dye?.[k] ?? g?.dye?.[0] ?? p[3]);
  }
}
function store(t: HeadTarget, g: LayerEdit | undefined, paint: boolean) {
  const result: LayerEdit = {};
  if (g?.dye) result.dye = g.dye;
  if (g?.groom) result.groom = g.groom;
  if (paint) {
    const color = pack(t.dye, 0),
      dye = [color];
    let solid = true;
    for (let i = 1; i < slots; i++) {
      const v = pack(t.dye, 4 * i);
      dye.push(v);
      if (v !== color) solid = false;
    }
    if (solid && color === pack(t.base, 0)) delete result.dye;
    else result.dye = solid ? [color] : dye;
  } else {
    if (fields.every((k) => Math.abs(t.f[k] - t.original[k]) < 0.00001)) delete result.groom;
    else result.groom = fields.map((k) => Math.round(t.f[k] * 100000) / 100000);
  }
  return result;
}
function local(view: Index, frame: number[], x: number, y: number) {
  const v = view.r.map((r, i) => r * x + view.u[i] * y);
  const a = dot(v, frame.slice(6)),
    b = dot(v, frame.slice(9)),
    l = Math.hypot(a, b) || 1;
  return [a / l, b / l];
}

// Paint the same frozen projection as the body, using reusable one-guide
// buffers so the editor's normal stroke kernel owns every tool and mask.
export function headBrush(mesh: HeadMesh, view: Index | null, op: Stroke) {
  let points = view?.headPoints();
  let visible = new Int8Array(mesh.vertices.length);
  // A 1 mm brush can fit entirely inside a triangle. Refine the fabric it
  // hits, never the lens in front or a hidden cheek. Splits are linear, so
  // the depth test from the start of the stroke remains valid.
  const visited: number[][] = [];
  const original = mesh;
  const allowed = (i: number) =>
    !op.faceMask ||
    op.faceMask === "head" ||
    (faceRegion.get(mesh.rest[i]) === op.faceMask &&
      (!op.faceSide || mesh.rest[i][0] * op.faceSide >= 0));
  function refine(sheet: Sheet, x: number, y: number, r: number) {
    if (!view || r > 0.02 || !r) return;
    if (visited.some((p) => (p[0] - x) ** 2 + (p[1] - y) ** 2 < r * r * 0.36)) return;
    const center = view.facePoint(x, y);
    if (!center) return;
    visited.unshift([x, y]);
    if (visited.length > 4) visited.pop();
    const edits = { ...sheet.headEdits };
    let remaining = maxSplits - Object.values(edits).reduce((n, e) => n + e.splits.length / 2, 0);
    const target = Math.max(0.00055, r * 0.56) ** 2;
    const size = r * 1.7;
    const before = mesh;
    for (let pass = 0; pass < 5 && remaining > 0; pass++) {
      let changed = false;
      for (const { start, end, first, last, id } of mesh.sections) {
        const cuts = new Set<number>();
        const { indices, vertices } = mesh;
        for (let j = first; j < last; j += 3) {
          const a = vertices[indices[j]],
            b = vertices[indices[j + 1]],
            c = vertices[indices[j + 2]];
          if (!allowed(indices[j]) && !allowed(indices[j + 1]) && !allowed(indices[j + 2]))
            continue;
          if (!isFabric(a) || !isFabric(b) || !isFabric(c)) continue;
          let near = true;
          for (let k = 0; k < 3; k++) {
            if (
              Math.min(a[k], b[k], c[k]) > center[k] + size ||
              Math.max(a[k], b[k], c[k]) < center[k] - size
            ) {
              near = false;
              break;
            }
          }
          if (!near) continue;
          for (let k = 0; k < 3; k++) {
            const l = indices[j + k],
              h = indices[j + ((k + 1) % 3)];
            const p = vertices[l],
              q = vertices[h];
            if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 > target)
              cuts.add(edge(l - start, h - start));
          }
        }
        if (!cuts.size || cuts.size > remaining) continue;
        splitSection(mesh, id, start, end, cuts, edits);
        remaining -= cuts.size;
        changed = true;
      }
      if (!changed) break;
      mesh = headMesh(view.surface()!, { ...edits })!;
    }
    if (mesh !== before) {
      points = mesh.vertices.map((p) => view.project(p[0], p[1], p[2]));
      visible = new Int8Array(mesh.vertices.length);
      return { ...sheet, headEdits: edits };
    }
  }
  function visit(
    x: number,
    y: number,
    r: number,
    apply: (s: HeadMesh["sections"][number], i: number, rx: number, ry: number) => void,
  ) {
    for (const s of mesh.sections)
      for (let i = s.start; i < s.end; i++) {
        const p = mesh.vertices[i];
        if (!allowed(i) || !isFabric(p) || visible[i] < 0) continue;
        if (!points) {
          apply(s, i, 0, 0);
          continue;
        }
        const q = points[i],
          rx = q[0] - x,
          ry = q[1] - y;
        if (rx * rx + ry * ry >= r * r) continue;
        if (!visible[i]) visible[i] = view!.occluded(q) ? -1 : 1;
        if (visible[i] > 0) apply(s, i, rx, ry);
      }
  }
  const t = buffers();
  return (
    sheet: Sheet,
    x: number,
    y: number,
    reach: number,
    dx: number,
    dy: number,
    weight: (rx: number, ry: number, frame: number[]) => number,
    apply: (
      t: HeadTarget,
      w: number,
      u: number,
      v: number,
      ax: number,
      az: number,
      frame: number[],
    ) => void,
  ) => {
    // Tuft redraws its first dab from the initial guide snapshot.
    if (op.tool === "Tuft" && mesh !== original) {
      mesh = original;
      points = view?.headPoints();
      visible = new Int8Array(mesh.vertices.length);
      visited.length = 0;
    }
    const before = sheet;
    sheet = refine(sheet, x, y, reach) ?? sheet;
    let result = sheet.headEdits;
    const paint = op.kind === "dye";
    visit(x, y, reach, (s, i, rx, ry) => {
      const pose = mesh.pose;
      const canonical = frameAt((mesh.local ?? mesh.vertices)[i]);
      // Project into the rotated basis, but store the result relative to
      // the original sewn panel, so turning the head carries the groom.
      const frame = pose
        ? [
            ...mesh.vertices[i].slice(0, 3),
            ...pose.vector(canonical[3], canonical[4], canonical[5]),
            ...pose.vector(canonical[6], canonical[7], canonical[8]),
            ...pose.vector(canonical[9], canonical[10], canonical[11]),
          ]
        : canonical;
      const w = weight(rx, ry, frame);
      if (!(w > 0)) return;
      const k = i - s.start,
        id = s.id;
      const old = sheet.headEdits?.[id],
        g = old?.guides[k];
      const [ax, az] = view ? local(view, frame, dx, dy) : [0, 1];
      const [a, b] = view ? local(view, frame, rx, ry) : [0, 0],
        d = Math.hypot(rx, ry);
      const brush = (value: LayerEdit | undefined) => {
        load(t, mesh.rest[i], canonical, value, i);
        apply(t, w, -a * d, -b * d, ax, az, frame);
        return store(t, value, paint);
      };
      const edited: Guide = op.coat ? { ...g } : brush(g);
      let changed = !sameLayer(g, edited);
      if (op.coat || g?.layers) {
        const layers = { ...g?.layers };
        for (const k of [1, 2, 3]) {
          if (op.coat ? op.coat !== k : !layers[k]) continue;
          const original = layerEdit(g, k);
          const next = brush(original);
          if (!sameLayer(next, original)) changed = true;
          if (sameLayer(next, edited)) delete layers[k];
          else layers[k] = next;
        }
        if (Object.keys(layers).length) edited.layers = layers;
        else delete edited.layers;
      }
      if (!changed) return;
      if (result === sheet.headEdits) result = { ...result };
      if (!result![id] || result![id] === old)
        result![id] = { ...(old ?? noRelief()), guides: { ...old?.guides } };
      if (edited.dye || edited.groom || edited.layers) result![id].guides[k] = edited;
      else delete result![id].guides[k];
    });
    if (sheet !== before && result === sheet.headEdits) {
      // A hard stop, an invisible surface or a transparent mask must not
      // consume refinement budget or add a history record.
      mesh = headMesh(view!.surface()!, before.headEdits)!;
      points = mesh.vertices.map((p) => view!.project(p[0], p[1], p[2]));
      visible = new Int8Array(mesh.vertices.length);
      visited.length = 0;
      return before.headEdits;
    }
    return result;
  };
}

export function sampleHead(
  view: Index,
  sheet: Sheet,
  x: number,
  y: number,
  mm: number,
  layer: number,
) {
  const head = view.getHead(),
    points = view.headPoints();
  if (!head || !points || !view.facePoint(x, y)) return;
  let dist = 0.0025,
    color: number | undefined;
  for (const s of head.sections)
    for (let i = s.start; i < s.end; i++) {
      const p = head.vertices[i],
        q = points[i];
      const d = (q[0] - x) ** 2 + (q[1] - y) ** 2;
      if (d >= dist || !isFabric(p) || view.occluded(q)) continue;
      dist = d;
      const g = layerEdit(sheet.headEdits?.[s.id]?.guides[i - s.start], layer);
      const length = g?.groom?.[0] ?? originalGroom(p, frameAt(p))[0];
      const slot = Math.round(Math.min(1, mm / Math.max(0.001, length)) * (slots - 1));
      color = g?.dye?.[slot] ?? g?.dye?.[0] ?? head.rest[i][3];
    }
  if (color !== undefined) return "#" + color.toString(16).padStart(6, "0");
}
