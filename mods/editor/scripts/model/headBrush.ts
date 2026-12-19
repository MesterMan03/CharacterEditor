import { dot, type Sheet, type Vertex } from "./sheet.ts";
import { slots, stride, type Stroke } from "./recipe.ts";
import { frameAt, isFabric, originalGroom, type HeadMesh } from "../character/head.ts";
import { noRelief, type Guide } from "../character/sculpted.ts";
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
function load(
  t: HeadTarget,
  p: Vertex,
  frame: number[],
  g: Guide | undefined,
  scale: number,
  i: number,
) {
  const base = originalGroom(p, frame);
  const current = g?.groom ?? base;
  for (let j = 0; j < fields.length; j++) {
    const k = fields[j];
    t.f[k] = current[j] / (j ? 1 : scale);
    t.original[k] = base[j] / (j ? 1 : scale);
  }
  t.f[16] = (Math.imul(i, 72397) & 1023) / 512 - 1;
  t.f[17] = (Math.imul(i, 31493) & 1023) / 512 - 1;
  t.f[18] = (Math.imul(i, 16807) & 1023) / 1024;
  for (let k = 0; k < slots; k++) {
    unpack(t.base, k * 4, p[3]);
    unpack(t.dye, k * 4, g?.dye?.[k] ?? g?.dye?.[0] ?? p[3]);
  }
}
function store(t: HeadTarget, g: Guide | undefined, scale: number, paint: boolean) {
  const result = { ...g };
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
    else result.groom = fields.map((k, j) => Math.round(t.f[k] * (j ? 1 : scale) * 10000) / 10000);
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
export function headBrush(mesh: HeadMesh, view: Index | null, op: Stroke, scale: number) {
  const points = view?.headPoints();
  const visible = new Int8Array(mesh.vertices.length);
  function visit(
    x: number,
    y: number,
    r: number,
    apply: (s: HeadMesh["sections"][number], i: number, rx: number, ry: number) => void,
  ) {
    for (const s of mesh.sections)
      for (let i = s.start; i < s.end; i++) {
        const p = mesh.vertices[i];
        if (!isFabric(p) || visible[i] < 0) continue;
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
    let result = sheet.headEdits;
    const paint = op.kind === "dye";
    visit(x, y, reach, (s, i, rx, ry) => {
      const frame = frameAt(mesh.vertices[i]),
        w = weight(rx, ry, frame);
      if (!(w > 0)) return;
      const k = i - s.start,
        id = s.id;
      const old = sheet.headEdits?.[id],
        g = old?.guides[k];
      load(t, mesh.rest[i], frame, g, scale, i);
      const [ax, az] = view ? local(view, frame, dx, dy) : [0, 1];
      const [a, b] = view ? local(view, frame, rx, ry) : [0, 0],
        d = Math.hypot(rx, ry);
      apply(t, w, -a * d, -b * d, ax, az, frame);
      const edited = store(t, g, scale, paint);
      if (!g && !edited.dye && !edited.groom) return;
      if (result === sheet.headEdits) result = { ...result };
      if (!result![id] || result![id] === old)
        result![id] = { ...(old ?? noRelief()), guides: { ...old?.guides } };
      if (edited.dye || edited.groom) result![id].guides[k] = edited;
      else delete result![id].guides[k];
    });
    return result;
  };
}

export function sampleHead(view: Index, sheet: Sheet, x: number, y: number, mm: number) {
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
      const g = sheet.headEdits?.[s.id]?.guides[i - s.start];
      const length = g?.groom?.[0] ?? originalGroom(p, frameAt(p))[0];
      const slot = Math.round(Math.min(1, mm / Math.max(0.001, length)) * (slots - 1));
      color = g?.dye?.[slot] ?? p[3];
    }
  if (color !== undefined) return "#" + color.toString(16).padStart(6, "0");
}
