import type { FaceRegion } from "@mods/fur";
import { baseColors, guides, type LayerEdit } from "./sculpted.ts";
import { rgb, hex, clamp, mix } from "../math.ts";
import { sub, cross, unit, type Vertex, type Vec } from "../model/sheet.ts";
export const faceRegion = new WeakMap<Vertex, FaceRegion>();
export type DetailMesh = { vertices: Vertex[]; indices: number[] };
export type Frame = (x: number, y: number, z: number) => Vec;
// Leave integer fabric and packed lens codes compatible with existing files.
// Fractional codes select hard, reflective and self-lit trim in both passes.
export const smoked = -5.125,
  enamel = -4.125,
  luminous = -5.25;
export const plush = -2,
  matte = -3,
  metal = -4,
  velvet = -5;
export const tint = (color: string, scale: number) => hex(rgb(color).map((c) => c * scale));
export const combine = (a: string, b: string, t: number) =>
  hex(rgb(a).map((v, i) => mix(v, rgb(b)[i], clamp(t))));
export function place(o: Vec, right: Vec, up: Vec, out: Vec): Frame {
  return (x, y, z) => [
    o[0] + right[0] * x + up[0] * y + out[0] * z,
    o[1] + right[1] * x + up[1] * y + out[1] * z,
    o[2] + right[2] * x + up[2] * y + out[2] * z,
  ];
}

// Area-stratified lookup. One entry is three vertex offsets, not geometry
// or a copy of a fiber. The shader refines this distribution with a stable
// sequence of surface samples at whatever density the view can resolve.
export function packPile({ vertices, indices }: DetailMesh) {
  const n = 16384;
  const groups = [0, 1].map(() => ({ areas: [] as number[], triangles: [] as number[], area: 0 }));
  const traits = new Uint8Array(vertices.length);
  let words = 0;
  const needsCurve = (e: LayerEdit) =>
    e.dye?.length === 32 || (e.groom?.[3] ?? 0) > 0.001 || (e.groom?.[4] ?? 0) > 0.001;
  const recordSize = (e: LayerEdit) => 9 + (e.dye?.length === 32 ? 32 : 0);
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i];
    if (p[4] <= -2097152) traits[i] = 1;
    const edit = guides.get(p);
    if (!edit || (!edit.layers && !edit.groom && (edit.dye?.length ?? 0) <= 1)) continue;
    traits[i] = needsCurve(edit) ? 3 : 2;
    words += recordSize(edit);
    if (edit.layers) {
      words += 3;
      for (const layer of Object.values(edit.layers)) {
        if (!layer) continue;
        words += recordSize(layer);
        if (needsCurve(layer)) traits[i] = 3;
      }
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const trait = Math.max(traits[indices[i]], traits[indices[i + 1]], traits[indices[i + 2]]);
    if (!trait) continue;
    const a = vertices[indices[i]],
      b = vertices[indices[i + 1]],
      c = vertices[indices[i + 2]];
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const w = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (w <= 1e-11) continue;
    const group = groups[trait === 3 ? 1 : 0];
    group.areas.push((group.area += w));
    group.triangles.push(i);
  }
  const area = groups[0].area + groups[1].area;
  if (!area) return;
  // Only triangles with painted bands or curled guides need a segmented
  // strand. Keep the rest on the original single-triangle draw.
  const start = n * 3 * (groups[1].area ? 2 : 1);
  let tail = start + vertices.length * 8;
  const data = new Float32Array(tail + words);
  for (let group = 0; group < 2; group++) {
    const { areas, triangles, area } = groups[group];
    if (!area) continue;
    let k = 0;
    for (let j = 0; j < n; j++) {
      const target = (area * (j + 0.5)) / n;
      while (areas[k] < target) k++;
      const t = triangles[k];
      for (let q = 0; q < 3; q++) data[(group * n + j) * 3 + q] = start + indices[t + q] * 8;
    }
  }
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i],
      at = start + i * 8;
    data.set(p, at);
    if (traits[i] < 2) continue;
    const e = guides.get(p)!;
    data[at + 4] = tail;
    // Bit 0 denotes a ramp. Bit 1 adds a table of three optional
    // layer pointers. A layer record starts with its own solid colour.
    const save = (v: LayerEdit, value: number, flags: number) => {
      data[tail++] = value;
      data.set(v.groom ?? [-1, 0, 0, 0, 0, 0, 1], tail);
      tail += 7;
      data[tail++] = flags + (v.dye?.length === 32 ? 1 : 0);
      if (v.dye?.length === 32) {
        data.set(v.dye, tail);
        tail += 32;
      }
    };
    save(e, p[4], e.layers ? 2 : 0);
    if (e.layers) {
      const table = tail;
      tail += 3;
      for (let k = 1; k <= 3; k++) {
        const channel = e.layers[k];
        if (!channel) continue;
        data[table + k - 1] = tail;
        save(channel, channel.dye?.[0] ?? baseColors.get(p) ?? p[3], 0);
      }
    }
  }
  return { data, area, detailed: groups[1].area / area };
}
export const scaleVec = (v: Vec, k: number): Vec => [v[0] * k, v[1] * k, v[2] * k];
export const blank = (): DetailMesh => ({ vertices: [], indices: [] });
const tau = 2 * Math.PI;
type Stop = [x: number, y: number, z: number, radius: number, depth?: number];
type Hue = string | ((t: number, x: number, z: number) => string);
const paint = (color: Hue, t: number, x: number, z: number) =>
  typeof color === "string" ? color : color(t, x, z);
export const packed = (s: string) => Number.parseInt(s.slice(1), 16);

export function packedComb(mm: number, x: number, y: number, z: number) {
  const scale = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z) || 1);
  const quant = (a: number, b: number) =>
    Math.round(127.5 + 127.5 * (z >= 0 ? a * scale : Math.sign(a) * (1 - Math.abs(b) * scale)));
  return -(2097152 + Math.round(clamp(mm, 1, 223)) * 65536 + 256 * quant(y, x) + quant(x, y));
}

// Build indexed sections with the same attributes for editing and export.
export function builder(mesh: DetailMesh, frame: Frame, reverse = false) {
  const { vertices, indices } = mesh;
  const first = vertices.length;
  // The upper material range stores an octahedral comb and its length.
  // 1–95 mm is a tangent comb. 96–223 is an authored tip vector whose
  // length is the code minus 96 mm. All codes fit exactly into a float.
  let mm = 0,
    flow: Vec = [0, -1, 0],
    strand = plush;
  const origin = frame(0, 0, 0);
  function direction(v: Vec) {
    strand = packedComb(mm, ...sub(frame(...v), origin));
  }
  function pile(lengthMm: number, comb: Vec = [0, -1, 0]) {
    mm = lengthMm;
    flow = comb;
    if (mm) direction(flow);
  }
  let region: FaceRegion | undefined;
  function vertex(x: number, y: number, z: number, color: string | number, material = plush) {
    const p = frame(x, y, z);
    vertices.push([
      p[0],
      p[1],
      p[2],
      typeof color === "number" ? color : packed(color),
      mm && material === plush ? strand : material,
      0,
      0,
      0,
    ]);
    if (region) faceRegion.set(vertices[vertices.length - 1], region);
    return vertices.length - 1;
  }
  function face(a: number, b: number, c: number) {
    if (a === b || a === c || b === c) return;
    if (reverse) [b, c] = [c, b];
    indices.push(a, b, c);
    const normal = cross(sub(vertices[b], vertices[a]), sub(vertices[c], vertices[a]));
    for (const k of [a, b, c]) for (let i = 0; i < 3; i++) vertices[k][i + 5] += normal[i];
  }
  function finish() {
    for (let i = first; i < vertices.length; i++) {
      const v = vertices[i],
        n = unit([v[5], v[6], v[7]], [0, 1, 0]);
      v[5] = n[0];
      v[6] = n[1];
      v[7] = n[2];
    }
  }
  function band(a: number[], b: number[], close = true) {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n - (close ? 0 : 1); i++) {
      const j = (i + 1) % n;
      face(a[i % a.length], a[j % a.length], b[i % b.length]);
      face(a[j % a.length], b[j % b.length], b[i % b.length]);
    }
  }
  function ellipsoid(
    origin: Vec,
    size: Vec,
    color: Hue,
    material = plush,
    n = 14,
    m = 9,
    warp?: (x: number, y: number, z: number) => Vec,
  ) {
    const start = vertices.length;
    let prev: number[] = [];
    for (let j = 0; j <= m; j++) {
      const t = j / m,
        a = (t - 0.5) * Math.PI,
        y = Math.sin(a);
      const row: number[] = [];
      for (let i = 0; i < (j === 0 || j === m ? 1 : n); i++) {
        const x = Math.sin((i * tau) / n) * Math.cos(a),
          z = Math.cos((i * tau) / n) * Math.cos(a);
        const q = warp ? warp(x, y, z) : [x, y, z];
        row.push(
          vertex(
            origin[0] + size[0] * q[0],
            origin[1] + size[1] * q[1],
            origin[2] + size[2] * q[2],
            paint(color, t, x, z),
            material,
          ),
        );
      }
      if (j) band(prev, row);
      prev = row;
    }
    return { start, end: vertices.length };
  }
  // Parallel transport avoids a half-turn when the tuft points toward the
  // viewer. Width and depth are independent for flattened ribbons and seams.
  function sweep(
    stops: Stop[],
    color: Hue,
    material = plush,
    n = 10,
    steps = 9,
    ref: Vec = [0, 0, 1],
    // Fixed cutting planes avoid folded rings on very short, thick toes.
    axis?: Vec,
  ) {
    const start = vertices.length;
    function sample(t: number): number[] {
      const s = clamp(t) * (stops.length - 1),
        k = Math.min(stops.length - 2, Math.floor(s)),
        u = s - k;
      const p = stops[Math.max(0, k - 1)],
        a = stops[k],
        b = stops[k + 1],
        c = stops[Math.min(stops.length - 1, k + 2)];
      const q: number[] = [];
      for (let j = 0; j < 5; j++) {
        const start = a[j] ?? a[3],
          end = b[j] ?? b[3],
          l = p[j] ?? p[3],
          r = c[j] ?? c[3];
        q.push(
          mix(start, end, u * u * (3 - 2 * u)) +
            0.5 * u * (1 - u) * ((end - l) * (1 - u) - (r - start) * u),
        );
      }
      return q;
    }
    let prev: number[] = [],
      last: Vec | undefined;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const p = sample(t),
        d = axis ?? unit(sub(sample(t + 0.002), sample(t - 0.002)), [0, 1, 0]);
      if (mm && material === plush) direction(d);
      const side: Vec = last
        ? unit(cross(d, last), [1, 0, 0])
        : unit(cross(d, ref), unit(cross(d, [0, 1, 0]), [1, 0, 0]));
      const forward = unit(cross(side, d), ref);
      last = forward;
      const at = place([p[0], p[1], p[2]], side, d, forward);
      const row: number[] = [];
      const point = p[3] < 0.0001 || p[4] < 0.0001;
      for (let i = 0; i < (point ? 1 : n); i++) {
        const x = Math.sin((i * tau) / n),
          z = Math.cos((i * tau) / n);
        const q = at(point ? 0 : p[3] * x, 0, point ? 0 : p[4] * z);
        row.push(vertex(q[0], q[1], q[2], paint(color, t, x, z), material));
      }
      if (j) band(prev, row);
      else if (!point) {
        const c = vertex(p[0], p[1], p[2], paint(color, t, 0, 0), material);
        band([c], row);
      }
      if (j === steps && !point) {
        const c = vertex(p[0], p[1], p[2], paint(color, t, 0, 0), material);
        band(row, [c]);
      }
      prev = row;
    }
    if (mm) direction(flow);
    return { start, end: vertices.length, steps, n };
  }
  return {
    vertex,
    face,
    finish,
    band,
    ellipsoid,
    sweep,
    pile,
    region: (key?: FaceRegion) => {
      region = key;
    },
  };
}
export type Builder = ReturnType<typeof builder>;
export function append(dest: DetailMesh, src: DetailMesh) {
  const start = dest.vertices.length;
  for (const v of src.vertices) dest.vertices.push(v);
  for (const i of src.indices) dest.indices.push(i + start);
}
