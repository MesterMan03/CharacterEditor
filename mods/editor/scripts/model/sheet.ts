import { clamp, rad } from "../math.ts";
import { validateBody, type Body } from "../character/catalog.ts";
import {
  characterMeshSteps,
  patchFlow,
  atlasWidth,
  atlasHeight,
  bodyCells,
  bodyCellCount,
  bodyKeyLimit,
  type BodyData,
} from "../character/surface.ts";

// One parameter domain for the clay surface, groom and saved work. The last
// column of the editing lattice remains addressable when the seam is welded.
export const columns = 32,
  rows = 20;
export const shapeLimits = {
  width: [30, 320],
  length: [30, 320],
  bend: [0, 350],
  taper: [-70, 70],
  bulge: [-60, 90],
  twist: [-180, 180],
} as const;
export type Dimension = keyof typeof shapeLimits;
export type Vec = [number, number, number];
// Dimensions and band displacements are centimetres. Vertices and local
// sculpt deltas are in engine metres. The original three profile coefficients
// are retained only for loading old projects.
export type Band = {
  at: number;
  radius: number;
  width: number;
  depth: number;
  x: number;
  y: number;
};
import { checkRelief, type HeadEdits } from "../character/sculpted.ts";
export type Sheet = Record<Dimension, number> & {
  body?: Body;
  headEdits?: HeadEdits;
  closed: boolean;
  sweep?: number;
  arch?: number;
  bands?: Band[];
  levels?: Record<number, number>;
  offsets: Record<number, Vec>;
};
export const square = (): Sheet => ({
  width: 100,
  length: 100,
  bend: 0,
  taper: 0,
  bulge: 0,
  twist: 0,
  closed: false,
  sweep: 0,
  arch: 0,
  bands: [],
  levels: {},
  offsets: {},
});
export function flat(s: Sheet) {
  return (
    !s.body &&
    !s.closed &&
    !s.sweep &&
    !s.arch &&
    !s.bend &&
    !s.bands?.length &&
    !Object.keys(s.levels ?? {}).length &&
    !s.twist &&
    !s.taper &&
    !s.bulge &&
    s.width === 100 &&
    s.length === 100 &&
    !Object.keys(s.offsets).length
  );
}
export function validateSheet(s: Sheet) {
  if (s?.headEdits !== undefined) checkRelief(s.headEdits);
  const invalid = () => {
    throw Error("Invalid mesh shape");
  };
  if (
    !s ||
    typeof s.closed !== "boolean" ||
    !s.offsets ||
    typeof s.offsets !== "object" ||
    Array.isArray(s.offsets)
  )
    invalid();
  for (const key of Object.keys(shapeLimits) as Dimension[]) {
    const [min, max] = shapeLimits[key];
    if (!Number.isInteger(s[key]) || s[key] < min || s[key] > max) invalid();
  }
  for (const v of [s.sweep, s.arch])
    if (v !== undefined && (!Number.isFinite(v) || Math.abs(v) > 100)) invalid();
  if (s.bands !== undefined) {
    if (!Array.isArray(s.bands)) invalid();
    for (const b of s.bands) {
      if (
        !b ||
        !(b.at >= 0 && b.at <= 1) ||
        !Number.isFinite(b.radius) ||
        !(b.radius >= 1 && b.radius <= 320) ||
        [b.at, b.x, b.y, b.width, b.depth].some((n) => !Number.isFinite(n) || Math.abs(n) > 240)
      )
        invalid();
    }
  }
  if (s.levels !== undefined) {
    if (!s.levels || typeof s.levels !== "object" || Array.isArray(s.levels)) invalid();
    for (const [key, l] of Object.entries(s.levels)) {
      const k = Number(key);
      if (
        !Number.isInteger(k) ||
        String(k) !== key ||
        k < 0 ||
        k >= (s.body ? atlasWidth * atlasHeight : columns * rows) ||
        !Number.isInteger(l) ||
        l < (s.body ? 3 : 1) ||
        l > maxLevel
      )
        invalid();
    }
    if (s.body ? bodyCellCount(s.levels) > bodyCells : cellCount(s.levels) > cellBudget) invalid();
  }
  if (s.body !== undefined) {
    validateBody(s.body);
    if (s.closed || s.bend || s.twist || s.bands?.length) invalid();
  }
  for (const [key, v] of Object.entries(s.offsets)) {
    const id = Number(key);
    if (
      !Number.isInteger(id) ||
      String(id) !== key ||
      id < 0 ||
      id >= (s.body ? bodyKeyLimit : firstDetail + pitch * (rows * resolution + 1)) ||
      !Array.isArray(v) ||
      v.length !== 3 ||
      v.some((x) => !Number.isFinite(x) || Math.abs(x) > 1)
    )
      invalid();
  }
}

export type Vertex = [number, number, number, number, number, number, number, number];
export const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: number[], b: number[]): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: number[], b: number[]): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export function unit(v: Vec, fallback: Vec): Vec {
  const length = Math.sqrt(dot(v, v));
  return length > 1e-8 ? [v[0] / length, v[1] / length, v[2] / length] : fallback;
}

// Dyadic coordinates keep subdivision ids stable across undo, re-bending
// and welding. Original lattice keys remain valid for existing projects.
export const maxLevel = 4,
  resolution = 1 << maxLevel,
  cellBudget = 8192;
export const vertexCapacity = 24576,
  indexCapacity = vertexCapacity * 6;
const firstDetail = (columns + 1) * (rows + 1),
  pitch = columns * resolution + 1;
export function cellCount(levels: Record<number, number>) {
  let n = columns * rows;
  for (const l of Object.values(levels)) n += 4 ** l - 1;
  return n;
}
export const latticeId = (i: number, j: number) =>
  Number.isInteger(i) && Number.isInteger(j)
    ? j * (columns + 1) + i
    : firstDetail + Math.round(i * resolution) + Math.round(j * resolution) * pitch;
const zero: Vec = [0, 0, 0];
export function offset(s: Sheet, i: number, j: number): Vec {
  const a = s.offsets[latticeId(i, j)] ?? zero;
  if (!s.closed || i !== 0) return a;
  const b = s.offsets[latticeId(columns, j)] ?? zero;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}
export function sectionAt(shape: Sheet, v: number) {
  const z = v - 0.5;
  let width =
    shape.width *
    Math.max(0.15, 1 + 2 * z * shape.taper * 0.01 + (1 - 4 * z * z) * shape.bulge * 0.01);
  const arch = 1 - 4 * z * z;
  let x = (shape.sweep ?? 0) * arch,
    y = (shape.arch ?? 0) * arch,
    depth = 0;
  for (const band of shape.bands ?? []) {
    const q = Math.max(0, 1 - (Math.abs(v - band.at) * shape.length) / band.radius);
    const w = q * q * (3 - 2 * q);
    width += band.width * w;
    depth += band.depth * w;
    x += band.x * w;
    y += band.y * w;
  }
  return {
    width: clamp(width, 2, 440) * 0.01,
    depth: clamp(depth, -150, 150) * 0.01,
    x: clamp(x, -140, 140) * 0.01,
    y: clamp(y, -140, 140) * 0.01,
  };
}

// Immutable connectivity can be shared across pointer events, history
// states and slider changes until a patch splits or the seam changes.
export interface Topology {
  body?: BodyData;
  shape: Sheet;
  vertices: Vertex[];
  indices: number[];
  lookup: Map<number, number>;
  keys: number[];
  cells: number[];
  divisions: number[];
  starts: number[];
  detail: number[];
}
export function buildSheet(shape: Sheet, previous?: Topology) {
  const result = buildSheetSteps(shape, previous).next();
  if (!result.done) throw Error("Incomplete sheet geometry");
  return result.value;
}

export function* buildSheetSteps(shape: Sheet, previous?: Topology, batch = Infinity) {
  if (shape.body) {
    const mesh = yield* characterMeshSteps(shape, previous, batch);
    if (batch !== Infinity) yield;
    return yield* finishSurface(mesh, 0, batch);
  }
  if (previous?.body) previous = undefined;
  const { closed, levels = {} } = shape,
    stride = columns + Number(!closed);
  const angle = (closed ? 360 : shape.bend) * rad;
  const reuse =
    previous && previous.shape.closed === closed && previous.shape.levels === shape.levels
      ? previous
      : undefined;
  const vertices: Vertex[] = [];
  const {
    indices = [],
    keys = [],
    lookup = new Map<number, number>(),
    cells = [],
    divisions = [],
    starts = [],
    detail = [],
  } = reuse ?? {};
  let reach = 0;
  const sections = new Map<number, ReturnType<typeof sectionAt>>();
  function id(i: number, j: number) {
    if (closed && i === columns) i = 0;
    const key = latticeId(i, j);
    const old = lookup.get(key);
    if (old !== undefined) return old;
    const k = vertices.length;
    lookup.set(key, k);
    keys.push(key);
    detail.push(0);
    position(i, j);
    return k;
  }
  function position(i: number, j: number) {
    const u = i / columns,
      v = j / rows,
      z = v - 0.5;
    let section = sections.get(j);
    if (!section) {
      section = sectionAt(shape, v);
      sections.set(j, section);
    }
    const w = section.width,
      rot = shape.twist * rad * z,
      c = Math.cos(rot),
      s = Math.sin(rot),
      a = angle * (u - 0.5);
    const x = angle ? (Math.sin(a) * w) / angle : (u - 0.5) * w;
    // An open band can bow out. On a loop the same control adjusts its depth.
    const y = closed
      ? Math.cos(a) * Math.max(0.003, w / angle + section.depth * 0.5)
      : (angle ? ((Math.cos(a) - (1 + Math.cos(angle * 0.5)) * 0.5) * w) / angle : 0) +
        section.depth * Math.sin(u * Math.PI);
    const nx = Math.sin(a - rot),
      ny = Math.cos(a - rot);
    const [du, dn, dv] = offset(shape, i, j);
    const p: Vertex = [
      section.x + x * c - y * s + du * ny + dn * nx,
      section.y + x * s + y * c - du * nx + dn * ny,
      z * shape.length * 0.01 + dv,
      u,
      v,
      nx,
      ny,
      0,
    ];
    vertices.push(p);
    reach = Math.max(reach, dot(p, p));
  }
  if (reuse) {
    for (const p of reuse.vertices) position(p[3] * columns, p[4] * rows);
  } else {
    for (let j = 0; j <= rows; j++) for (let i = 0; i < stride; i++) id(i, j);
    const level = (i: number, j: number) => {
      if (closed) i = (i + columns) % columns;
      return i >= 0 && i < columns && j >= 0 && j < rows ? (levels[j * columns + i] ?? 0) : 0;
    };
    // Where two patches meet, the coarse face includes every fine edge
    // vertex in its perimeter. A center fan stitches it without T junctions.
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const l = level(i, j),
          n = 1 << l;
        divisions.push(n);
        starts.push(cells.length);
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            const u = i + x / n,
              v = j + y / n,
              h = 1 / n;
            const a = id(u, v),
              b = id(u + h, v),
              c = id(u, v + h),
              d = id(u + h, v + h);
            const left = x === 0 ? level(i - 1, j) - l : 0,
              bottom = y === n - 1 ? level(i, j + 1) - l : 0;
            const right = x === n - 1 ? level(i + 1, j) - l : 0,
              top = y === 0 ? level(i, j - 1) - l : 0;
            cells.push(indices.length);
            if (Math.max(left, bottom, right, top) <= 0) indices.push(a, c, b, b, c, d);
            else {
              const center = id(u + h / 2, v + h / 2);
              function edge(
                p: number,
                q: number,
                ex: number,
                ey: number,
                dx: number,
                dy: number,
                gap: number,
              ) {
                const parts = 1 << Math.max(0, gap);
                for (let t = 1; t <= parts; t++) {
                  const r = t === parts ? q : id(ex + (dx * t) / parts, ey + (dy * t) / parts);
                  indices.push(center, p, r);
                  p = r;
                }
              }
              edge(a, c, u, v, 0, h, left);
              edge(c, d, u, v + h, h, 0, bottom);
              edge(d, b, u + h, v + h, 0, -h, right);
              edge(b, a, u + h, v, -h, 0, top);
            }
            for (let t = cells[cells.length - 1]; t < indices.length; t++)
              detail[indices[t]] = Math.max(l, detail[indices[t]]);
          }
      }
    cells.push(indices.length);
  }
  return yield* finishSurface(
    { shape, vertices, indices, keys, lookup, cells, divisions, starts, detail },
    reach,
    batch,
  );
}

function flowAxis(nx: number, ny: number, nz: number, f: Vec): Vec {
  const x = ny * f[2] - nz * f[1],
    y = nz * f[0] - nx * f[2],
    z = nx * f[1] - ny * f[0];
  const d = Math.sqrt(x * x + y * y + z * z);
  return d > 1e-8 ? [x / d, y / d, z / d] : unit([ny, -nx, 0], [1, 0, 0]);
}

function* finishSurface(
  { shape, vertices, indices, keys, lookup, cells, divisions, starts, detail, body }: Topology,
  bound: number,
  batch: number,
) {
  const closed = shape.closed,
    cols = body ? atlasWidth : columns,
    lines = body ? atlasHeight : rows;
  const stride = cols + Number(!closed),
    axes: Vec[] = [];
  let reach = bound,
    area = 0;
  // Square metres per unit of UV area. Use true triangle areas so that
  // subdivision alone adds no fur and a stretched patch gains roots locally.
  const stretch = new Float32Array(indices.length / 3);
  let minStretch = Infinity,
    maxStretch = 0;
  const normals = new Float64Array(vertices.length * 3);
  const tangent = body ? [] : vertices.map((): Vec => [0, 0, 0]);
  // The welded column has a single index but two possible material coordinates.
  function faceU(k: number, t: number) {
    if (body)
      return ((body.net.chart[k / 3] % cols) + (body.net.coordinates[k + t] % 17) / 16) / cols;
    const u = vertices[indices[k + t]][3];
    return closed &&
      u === 0 &&
      (vertices[indices[k + ((t + 1) % 3)]][3] > 0.5 ||
        vertices[indices[k + ((t + 2) % 3)]][3] > 0.5)
      ? 1
      : u;
  }
  function faceV(k: number, t: number) {
    if (body)
      return (
        (Math.floor(body.net.chart[k / 3] / cols) +
          Math.floor(body.net.coordinates[k + t] / 17) / 16) /
        lines
      );
    return vertices[indices[k + t]][4];
  }
  for (let k = 0; k < indices.length; k += 3) {
    if (k && k % (3 * batch) === 0) yield;
    const a = vertices[indices[k]],
      b = vertices[indices[k + 1]],
      c = vertices[indices[k + 2]];
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const twiceArea = Math.sqrt(nx * nx + ny * ny + nz * nz);
    area += twiceArea * 0.5;
    let by = 0,
      cy = 0,
      uv: number;
    if (body) {
      const coords = body.net.coordinates;
      const a = coords[k],
        b = coords[k + 1],
        c = coords[k + 2];
      const x = a % 17,
        y = Math.floor(a / 17);
      uv =
        Math.abs(
          ((b % 17) - x) * (Math.floor(c / 17) - y) - ((c % 17) - x) * (Math.floor(b / 17) - y),
        ) /
        (256 * cols * lines);
    } else {
      const ax = faceU(k, 0),
        ay = faceV(k, 0);
      by = faceV(k, 1) - ay;
      cy = faceV(k, 2) - ay;
      uv = Math.abs((faceU(k, 1) - ax) * cy - (faceU(k, 2) - ax) * by);
    }
    const ratio = (stretch[k / 3] = Math.fround(twiceArea / uv));
    minStretch = Math.min(minStretch, ratio);
    maxStretch = Math.max(maxStretch, ratio);
    for (let t = k; t < k + 3; t++) {
      const n = 3 * indices[t];
      normals[n] += nx;
      normals[n + 1] += ny;
      normals[n + 2] += nz;
      if (!body) {
        const axis = tangent[indices[t]];
        axis[0] += vx * by - ux * cy;
        axis[1] += vy * by - uy * cy;
        axis[2] += vz * by - uz * cy;
      }
    }
  }
  for (let k = 0; k < vertices.length; k++) {
    if (k && k % batch === 0) yield;
    const p = vertices[k];
    const x = normals[k * 3],
      y = normals[k * 3 + 1],
      z = normals[k * 3 + 2];
    const d = Math.sqrt(x * x + y * y + z * z);
    if (body) {
      reach = Math.max(reach, dot(p, p));
    } else axes.push(unit(tangent[k], [p[6], -p[5], 0]));
    if (d > 1e-8) {
      p[5] = x / d;
      p[6] = y / d;
      p[7] = z / d;
    }
    if (body) axes.push(flowAxis(p[5], p[6], p[7], body.flow[k]));
  }
  function locate(x: number, z: number, out: number[] = []) {
    const u = clamp(x + 0.5),
      v = clamp(z + 0.5),
      gx = u * cols,
      gy = v * lines;
    const i = Math.min(cols - 1, Math.floor(gx)),
      j = Math.min(lines - 1, Math.floor(gy));
    const patch = j * cols + i,
      n = divisions[patch];
    const cell =
      starts[patch] +
      Math.min(n - 1, Math.floor((gx - i) * n)) +
      Math.min(n - 1, Math.floor((gy - j) * n)) * n;
    for (let k = cells[cell]; k < cells[cell + 1]; k += 3) {
      const ax = faceU(k, 0),
        ay = faceV(k, 0),
        bx = faceU(k, 1) - ax,
        cx = faceU(k, 2) - ax,
        by = faceV(k, 1) - ay,
        cy = faceV(k, 2) - ay;
      const det = bx * cy - cx * by;
      const f = ((u - ax) * cy - (v - ay) * cx) / det,
        g = ((v - ay) * bx - (u - ax) * by) / det;
      if (f >= -1e-7 && g >= -1e-7 && f + g <= 1.0000001) {
        out[0] = k;
        out[1] = 1 - f - g;
        out[2] = f;
        out[3] = g;
        return out;
      }
    }
    throw Error("Uncovered mesh coordinate");
  }
  const hit: number[] = [];
  const uniformStretch = minStretch === maxStretch;
  function areaAt(x: number, z: number) {
    return uniformStretch ? minStretch : stretch[locate(x, z, hit)[0] / 3];
  }
  const sampler =
    (axes: Vec[]) =>
    (x: number, z: number, out: number[] = []) => {
      const [k, w0, w1, w2] = locate(x, z, hit);
      const root = indices[k],
        b = indices[k + 1],
        c = indices[k + 2];
      const va = vertices[root],
        vb = vertices[b],
        vc = vertices[c];
      const ta = axes[root],
        tb = axes[b],
        tc = axes[c];
      for (let q = 0; q < 3; q++) {
        out[q] = va[q] * w0 + vb[q] * w1 + vc[q] * w2;
        out[q + 3] = va[q + 5] * w0 + vb[q + 5] * w1 + vc[q + 5] * w2;
        out[q + 6] = ta[q] * w0 + tb[q] * w1 + tc[q] * w2;
      }
      const inv = 1 / (Math.hypot(out[3], out[4], out[5]) || 1);
      for (let q = 3; q < 6; q++) out[q] *= inv;
      const d = out[3] * out[6] + out[4] * out[7] + out[5] * out[8];
      for (let q = 0; q < 3; q++) out[q + 6] -= d * out[q + 3];
      const scale = 1 / (Math.hypot(out[6], out[7], out[8]) || 1);
      for (let q = 6; q < 9; q++) out[q] *= scale;
      out[9] = out[7] * out[5] - out[8] * out[4];
      out[10] = out[8] * out[3] - out[6] * out[5];
      out[11] = out[6] * out[4] - out[7] * out[3];
      return out;
    };
  return {
    shape,
    vertices,
    indices,
    axes,
    stride,
    keys,
    lookup,
    detail,
    divisions,
    starts,
    cells,
    faceU,
    faceV,
    cols,
    lines,
    body,
    locate,
    id: (i: number, j: number) => lookup.get(latticeId(closed ? (i + columns) % columns : i, j))!,
    sampler,
    sample: sampler(axes),
    areaAt,
    stretch,
    area,
    reach: Math.sqrt(reach),
  };
}
export type Surface = ReturnType<typeof buildSheet>;

export function changePile(s: Surface, shape: Sheet, cage: BodyData["cage"]): Surface {
  const body = s.body!;
  let axes = s.axes;
  const flow = patchFlow(body, cage, (i, dir) => {
    if (axes === s.axes) axes = s.axes.slice();
    const v = s.vertices[i];
    axes[i] = flowAxis(v[5], v[6], v[7], dir);
  });
  return { ...s, shape, body: { ...body, cage, flow }, axes, sample: s.sampler(axes) };
}

// One immutable upload on mesh edits. Offsets below are in 32-bit words.
// A cell directory resolves a guide to the actual stitched triangles.
// The depth-first bounds tree skips whole regions in the contact pass.
// Header, vertex frames, patch directory, cell offsets, triangle indices
// and at most two eight-word tree nodes per leaf.
export const packedCapacity = 786432;
export function packSheet(s: Surface) {
  const { vertices, axes, indices, divisions, starts, cells, body, cols, lines } = s;
  const directory = 4 + vertices.length * 12,
    table = directory + divisions.length * 2;
  const faces = table + cells.length,
    tree = faces + indices.length;
  const data = new Float32Array(tree + 16 * (cells.length - 1));
  // A negative vertex count denotes material charts. A corner uses 15 bits
  // for its shared vertex and nine for an exact 17x17 local coordinate.
  data.set([directory, tree, data.length, body ? -vertices.length : vertices.length]);
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i],
      j = 4 + i * 12,
      axis = axes[i];
    data[j] = v[0];
    data[j + 1] = v[1];
    data[j + 2] = v[2];
    data[j + 3] = v[3];
    data[j + 4] = v[5];
    data[j + 5] = v[6];
    data[j + 6] = v[7];
    data[j + 7] = v[4];
    data[j + 8] = axis[0];
    data[j + 9] = axis[1];
    data[j + 10] = axis[2];
  }
  for (let i = 0; i < divisions.length; i++)
    data.set([divisions[i], table + starts[i]], directory + 2 * i);
  for (let i = 0; i < cells.length; i++) data[table + i] = faces + cells[i];
  if (body)
    for (let k = 0; k < indices.length; k++)
      data[faces + k] = indices[k] + 32768 * body.net.coordinates[k];
  else data.set(indices, faces);
  let end = tree;
  function region(x: number, y: number, w: number, h: number, patch = -1) {
    if (w * h === 1 && patch < 0) {
      const i = x + y * cols,
        n = divisions[i];
      return region(0, 0, n, n, i);
    }
    const at = end;
    end += 8;
    if (w * h === 1) {
      const cell = starts[patch] + x + y * divisions[patch],
        start = cells[cell],
        stop = cells[cell + 1];
      data[at + 3] = faces + start;
      data[at + 7] = faces + stop;
      let x0 = Infinity,
        y0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        z1 = -Infinity;
      for (let k = start; k < stop; k++) {
        const v = vertices[indices[k]];
        x0 = Math.min(x0, v[0]);
        y0 = Math.min(y0, v[1]);
        z0 = Math.min(z0, v[2]);
        x1 = Math.max(x1, v[0]);
        y1 = Math.max(y1, v[1]);
        z1 = Math.max(z1, v[2]);
      }
      data[at] = x0;
      data[at + 1] = y0;
      data[at + 2] = z0;
      data[at + 4] = x1;
      data[at + 5] = y1;
      data[at + 6] = z1;
    } else {
      const dx = w >= h ? Math.floor(w / 2) : 0,
        dy = w < h ? Math.floor(h / 2) : 0;
      const l = region(x, y, dx || w, dy || h, patch);
      const r = region(x + dx, y + dy, w - dx, h - dy, patch);
      for (let q = 0; q < 3; q++) {
        data[at + q] = Math.min(data[l + q], data[r + q]);
        data[at + 4 + q] = Math.max(data[l + 4 + q], data[r + 4 + q]);
      }
      data[at + 7] = end;
    }
    return at;
  }
  region(0, 0, cols, lines);
  data[2] = end;
  if (end > packedCapacity) throw Error("Mesh upload exceeds attachment capacity");
  return data.subarray(0, end);
}
