import type { Sheet, Topology, Vec, Vertex } from "../model/sheet.ts";
import { chartRotation } from "./chain.ts";
import { socket, openShell } from "./catalog.ts";
import { buildCage, type Cage, type Quad } from "./cage.ts";
import { clamp } from "../math.ts";

export const atlasWidth = 16,
  atlasHeight = 61;
export const bodyCells = 21600;
export const bodyKeyLimit = 20000 + atlasWidth * atlasHeight * 289;
export function bodyCellCount(levels: Record<number, number>) {
  let n = atlasWidth * atlasHeight * 16;
  for (const l of Object.values(levels)) n += 4 ** l - 16;
  return n;
}
const edgeId = (a: number, b: number) => Math.min(a, b) * 32768 + Math.max(a, b);
const corners = [
  [0, 0],
  [16, 0],
  [16, 16],
  [0, 16],
];
const faceKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join("/");
type Edge = { a: number; b: number; f: number; g: number; id: number };

// Precompute the Catmull-Clark stencils once. The same vertex is evaluated
// once on either side of an armpit, a crotch, a cap or a material boundary.
function pass(input: number, faces: Quad[]) {
  const neighbors = Array.from({ length: input }, () => [] as number[]);
  const incident = Array.from({ length: input }, () => [] as number[]);
  const edges = new Map<number, Edge>();
  const refined: Quad[] = [];
  for (let f = 0; f < faces.length; f++) {
    const ring = faces[f];
    const mids = ring.map((a, i) => {
      const b = ring[(i + 1) % 4],
        key = edgeId(a, b);
      incident[a].push(input + f);
      const other = edges.get(key);
      if (other) {
        if (other.g !== -1 || other.a !== b) throw Error("Inconsistent component winding");
        other.g = input + f;
        return other.id;
      }
      neighbors[a].push(b);
      neighbors[b].push(a);
      const id = input + faces.length + edges.size;
      edges.set(key, { a, b, f: input + f, g: -1, id });
      return id;
    });
    const [a, b, c, d] = ring,
      [ab, bc, cd, da] = mids,
      m = input + f;
    refined.push([a, ab, m, da], [ab, b, bc, m], [m, bc, c, cd], [da, m, cd, d]);
  }
  for (const e of edges.values()) if (e.g < 0) throw Error("Unjoined component socket");
  const edgeList = Array.from(edges.values());
  const size = input + faces.length + edgeList.length;
  function apply(points: Vec[]) {
    const out: Vec[] = new Array(size);
    for (let i = 0; i < faces.length; i++) {
      const [a, b, c, d] = faces[i];
      const p: Vec = [0, 0, 0];
      for (let j = 0; j < 3; j++)
        p[j] = (points[a][j] + points[b][j] + points[c][j] + points[d][j]) * 0.25;
      out[input + i] = p;
    }
    for (const { a, b, f, g, id } of edgeList) {
      const p: Vec = [0, 0, 0];
      for (let j = 0; j < 3; j++)
        p[j] = (points[a][j] + points[b][j] + out[f][j] + out[g][j]) * 0.25;
      out[id] = p;
    }
    for (let i = 0; i < input; i++) {
      const n = neighbors[i].length;
      if (!n) {
        out[i] = points[i];
        continue;
      }
      const p: Vec = [0, 0, 0];
      for (let k = 0; k < n; k++) {
        const q = points[neighbors[i][k]],
          f = out[incident[i][k]];
        for (let j = 0; j < 3; j++) p[j] += q[j] + f[j];
      }
      for (let j = 0; j < 3; j++) p[j] = points[i][j] * (1 - 2 / n) + p[j] / (n * n);
      out[i] = p;
    }
    return out;
  }
  return { refined, size, apply };
}

function plan(cage: Cage) {
  const base = cage.faces.map((f) => f.corners);
  if (base.length !== atlasWidth * atlasHeight)
    throw Error("Component atlas does not match the socket graph");
  const first = pass(cage.nodes.length, base),
    second = pass(first.size, first.refined);
  const edgeMap = new Map<number, [number, number]>();
  const adjacent = base.map(() => [0, 0, 0, 0]);
  const opposite = base.map(() => [0, 0, 0, 0]);
  const byCorners = new Map(base.map((face, i) => [faceKey(face), i]));
  const reflected = base.map((face, i) => {
    for (let j = 0; j < 4; j++) {
      const k = edgeId(face[j], face[(j + 1) % 4]),
        prev = edgeMap.get(k);
      if (prev) {
        const [p, s] = prev;
        adjacent[i][j] = p;
        opposite[i][j] = s;
        adjacent[p][s] = i;
        opposite[p][s] = j;
      } else edgeMap.set(k, [i, j]);
    }
    const ids = face.map((v) => cage.mirror[v]);
    const mate = byCorners.get(faceKey(ids));
    if (mate === undefined) throw Error("Missing reflected socket: " + i);
    const [a, b, , d] = ids.map((k) => corners[base[mate].indexOf(k)]);
    return {
      mate,
      x: a[0],
      y: a[1],
      xx: (b[0] - a[0]) / 16,
      xy: (d[0] - a[0]) / 16,
      yx: (b[1] - a[1]) / 16,
      yy: (d[1] - a[1]) / 16,
    };
  });
  const grids = base.map((_, i) => {
    const grid = new Int32Array(25);
    for (let v = 0; v < 4; v++)
      for (let u = 0; u < 4; u++) {
        const corner = (x: number, y: number) => (y ? 3 - x : x);
        const f = second.refined[i * 16 + 4 * corner(u >> 1, v >> 1) + corner(u & 1, v & 1)];
        const k = u + 5 * v;
        grid[k] = f[0];
        grid[k + 1] = f[1];
        grid[k + 6] = f[2];
        grid[k + 5] = f[3];
      }
    return grid;
  });
  function pointKey(p: number, x: number, y: number) {
    if (x % 4 === 0 && y % 4 === 0) return grids[p][(x + 5 * y) / 4];
    const side = y === 0 ? 0 : x === 16 ? 1 : y === 16 ? 2 : x === 0 ? 3 : -1;
    if (side >= 0 && adjacent[p][side] < p) {
      const t = [x, y, 16 - x, 16 - y][side];
      const s = opposite[p][side];
      p = adjacent[p][side];
      x = [16 - t, 16, t, 0][s];
      y = [0, 16 - t, 16, t][s];
    }
    return 20000 + 289 * p + x + y * 17;
  }
  return {
    grids,
    pointKey,
    adjacent,
    reflected,
    apply: (c: Cage, neutral = false) =>
      second.apply(first.apply(neutral && c.neutral ? c.neutral : c.nodes.map((n) => n.p))),
  };
}
type Plan = ReturnType<typeof plan>;
let connected: Plan | undefined;

function* stitch(mesh: Plan, levels: Record<number, number>, batch: number) {
  const { adjacent, pointKey, reflected } = mesh;
  const indices: number[] = [],
    keys: number[] = [],
    detail: number[] = [],
    cells: number[] = [],
    lookup = new Map<number, number>();
  const chart: number[] = [],
    coordinates: number[] = [],
    owners: number[] = [],
    positions: number[] = [],
    mirrors: number[] = [];
  const divisions = adjacent.map((_, i) => 1 << (levels[i] ?? 2)),
    starts: number[] = [];
  function id(p: number, x: number, y: number) {
    const key = pointKey(p, x, y);
    let k = lookup.get(key);
    if (k === undefined) {
      k = lookup.size;
      lookup.set(key, k);
      keys.push(key);
      detail.push(0);
      owners.push(p);
      positions.push(x + 17 * y);
      const r = reflected[p];
      mirrors.push(pointKey(r.mate, r.x + x * r.xx + y * r.xy, r.y + x * r.yx + y * r.yy));
    }
    detail[k] = Math.max(detail[k], levels[p] ?? 2);
    return k;
  }
  let work = 0;
  for (let p = 0; p < divisions.length; p++) {
    const n = divisions[p],
      h = 16 / n;
    work += n * n;
    if (work >= batch) {
      work = 0;
      yield;
    }
    starts.push(cells.length);
    for (let y = 0; y < 16; y += h)
      for (let x = 0; x < 16; x += h) {
        cells.push(indices.length);
        const side = [y === 0, x + h === 16, y + h === 16, x === 0];
        const gap = adjacent[p].map((o, i) => (side[i] ? Math.max(1, divisions[o] / n) : 1));
        const a = x + 17 * y,
          b = a + h,
          c = b + 17 * h,
          d = a + 17 * h;
        function triangle(a: number, b: number, c: number) {
          chart.push(p);
          for (const uv of [a, b, c]) {
            coordinates.push(uv);
            indices.push(id(p, uv % 17, Math.floor(uv / 17)));
          }
        }
        if (Math.max(...gap) === 1) {
          if (((x + y) / h) % 2 === 0) {
            triangle(a, b, d);
            triangle(d, b, c);
          } else {
            triangle(a, b, c);
            triangle(c, d, a);
          }
        } else {
          const mid = a + h * 9,
            ring = [a, b, c, d, a];
          for (let s = 0; s < 4; s++) {
            const distance = (ring[s + 1] - ring[s]) / gap[s];
            for (let k = 0; k < gap[s]; k++)
              triangle(mid, ring[s] + k * distance, ring[s] + (k + 1) * distance);
          }
        }
      }
  }
  cells.push(indices.length);
  if (keys.length > 24576 || indices.length > 147456)
    throw Error("Body surface exceeds mesh budget");
  const mirror = mirrors.map((k) => lookup.get(k));
  return {
    keys,
    indices,
    lookup,
    cells,
    detail,
    divisions,
    starts,
    owners,
    positions,
    coordinates,
    chart,
    mirror,
  };
}
type Stitched = ReturnType<typeof stitch> extends Generator<void, infer Result> ? Result : never;
let regular: Stitched | undefined;
export type BodyData = {
  cage: Cage;
  plan: Plan;
  net: Stitched;
  points: Vec[];
  rest: Vec[];
  flow: Vec[];
};

// Pile length weights the comb at shared nodes. Recompute just the
// affected material frames, including the neighbor across the seam.
export function patchFlow(previous: BodyData, cage: Cage, update: (k: number, dir: Vec) => void) {
  const changed = cage.nodes.map(({ flow }, i) => {
    const old = previous.cage.nodes[i].flow;
    return flow[0] !== old[0] || flow[1] !== old[1] || flow[2] !== old[2];
  });
  const dirty = cage.faces.map((f) => f.corners.some((i) => changed[i]));
  if (!dirty.includes(true)) return previous.flow;
  const flow = previous.flow.slice();
  const { owners, positions } = previous.net;
  for (let k = 0; k < owners.length; k++) {
    const p = owners[k];
    if (!dirty[p]) continue;
    const c = positions[k];
    const dir = flowAt(cage, p, (c % 17) / 16, Math.floor(c / 17) / 16);
    flow[k] = dir;
    update(k, dir);
  }
  return flow;
}
function flowAt(cage: Cage, p: number, a: number, b: number): Vec {
  const dir: Vec = [0, 0, 0];
  const corners = cage.faces[p].corners;
  for (let i = 0; i < 4; i++) {
    const w = (i === 1 || i === 2 ? a : 1 - a) * (i >= 2 ? b : 1 - b);
    const f = cage.nodes[corners[i]].flow;
    dir[0] += w * f[0];
    dir[1] += w * f[1];
    dir[2] += w * f[2];
  }
  return dir;
}

// Evaluate positions in either the posed or neutral subdivision. The
// backing must be fitted before neck weights distort the lower skull.
export function positionAt(points: Vec[], grid: Int32Array, coord: number): Vec {
  const x = coord % 17,
    y = Math.floor(coord / 17);
  const ix = Math.min(3, Math.floor(x / 4)),
    iy = Math.min(3, Math.floor(y / 4));
  const m = ix + iy * 5;
  // Standard level-two vertices already coincide with subdivision points.
  if (x % 4 === 0 && y % 4 === 0) return points[grid[x / 4 + 5 * (y / 4)]];
  else {
    const pos: Vec = [0, 0, 0];
    const ax = x / 4 - ix,
      by = y / 4 - iy;
    for (let i = 0; i < 4; i++) {
      const right = i === 1 || i === 2,
        low = i >= 2;
      const w = (right ? ax : 1 - ax) * (low ? by : 1 - by);
      const v = points[grid[m + (right ? 1 : 0) + (low ? 5 : 0)]];
      for (let j = 0; j < 3; j++) pos[j] += v[j] * w;
    }
    return pos;
  }
}

// Chart coordinates are per corner. A vertex shared by four patches still
// has one position, one normal and one sculpt displacement.
export function offsetFrame(cage: Cage, patch: number, coord: number) {
  const f = cage.faces[patch];
  if (f.part === "head") return cage.pose;
  if (cage.frames.size)
    return chartRotation(
      cage.frames,
      socket(f.part, f.side),
      f.along + (Math.floor(coord / 17) / 16) * f.step,
    );
}
export function* characterMeshSteps(
  shape: Sheet,
  previous: Topology | undefined,
  batch: number,
): Generator<void, Topology> {
  const last = previous?.body;
  const b = shape.body!;
  const same =
    last &&
    previous!.shape.body?.parts === b.parts &&
    previous!.shape.body?.family === b.family &&
    openShell(previous!.shape.body) === openShell(b);
  const cage = same ? last.cage : buildCage(b);
  if (batch !== Infinity) yield;
  const mesh = (connected ??= plan(cage));
  if (batch !== Infinity) yield;
  const points = same ? last.points : mesh.apply(cage);
  if (batch !== Infinity) yield;
  const levels = shape.levels ?? {};
  const net =
    last && previous!.shape.levels === levels
      ? last.net
      : Object.keys(levels).length
        ? yield* stitch(mesh, levels, batch)
        : (regular ??= yield* stitch(mesh, levels, batch));
  const reuse = same && last.net === net;
  const rest: Vec[] = reuse ? last.rest : [],
    flow: Vec[] = reuse ? last.flow : [];
  const vertices: Vertex[] = [];
  const { keys, indices, lookup, detail, divisions, cells, starts, owners, positions } = net;
  for (let k = 0; k < keys.length; k++) {
    if (k && k % batch === 0) yield;
    const p = owners[k],
      coord = positions[k],
      x = coord % 17,
      y = Math.floor(coord / 17);
    const a = x / 16,
      b = y / 16;
    if (!reuse) {
      rest.push(positionAt(points, mesh.grids[p], coord));
      flow.push(flowAt(cage, p, a, b));
    }
    const pos = rest[k],
      delta = shape.offsets[keys[k]];
    const d = delta && (offsetFrame(cage, p, coord)?.vector(...delta) ?? delta);
    const u = ((p % atlasWidth) + a) / atlasWidth,
      v = (Math.floor(p / atlasWidth) + b) / atlasHeight;
    vertices.push([
      pos[0] + (d?.[0] ?? 0),
      pos[1] + (d?.[1] ?? 0),
      pos[2] + (d?.[2] ?? 0),
      u,
      v,
      0,
      0,
      1,
    ]);
  }
  const body = { cage, points, net, plan: mesh, rest, flow };
  return { body, shape, keys, indices, vertices, lookup, detail, divisions, cells, starts };
}
export function chartAt(x: number, y: number) {
  const a = clamp((x + 0.5) * atlasWidth, 0, atlasWidth - 1e-9),
    b = clamp((y + 0.5) * atlasHeight, 0, atlasHeight - 1e-9);
  return Math.floor(a) + Math.floor(b) * atlasWidth;
}
export function materialAt(p: number, u: number, v: number) {
  return [
    ((p % atlasWidth) + clamp(u, 1e-6, 1 - 1e-6)) / atlasWidth - 0.5,
    (Math.floor(p / atlasWidth) + clamp(v, 1e-6, 1 - 1e-6)) / atlasHeight - 0.5,
  ];
}
export function mirrorUV(data: BodyData, x: number, y: number) {
  const p = chartAt(x, y),
    r = data.plan.reflected[p];
  const u = (x + 0.5) * atlasWidth - (p % atlasWidth),
    v = (y + 0.5) * atlasHeight - Math.floor(p / atlasWidth);
  return materialAt(r.mate, r.x / 16 + u * r.xx + v * r.xy, r.y / 16 + u * r.yx + v * r.yy);
}
