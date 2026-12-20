import type { Body, Socket } from "./catalog.ts";
import type { Bone, Node } from "./cage.ts";
import type { NeckJoint } from "./articulation.ts";
import { clamp, mix, rad } from "../math.ts";
import { cross, dot, sub, unit, type Vec } from "../model/sheet.ts";
import { stops, type LinkEdit } from "./links.ts";

type Ring = { keys: number[]; t: number };
export type Rings = Partial<Record<Socket, Ring[]>>;
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a: Vec, n: number): Vec => [a[0] * n, a[1] * n, a[2] * n];
const blend = (a: Vec, b: Vec, t: number): Vec => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const X: Vec = [1, 0, 0],
  Y: Vec = [0, 1, 0],
  Z: Vec = [0, 0, 1];
type Basis = [Vec, Vec, Vec];
const identity: Basis = [X, Y, Z];
const mul = ([a, b, c]: Basis, [x, y, z]: Vec): Vec => [
  a[0] * x + b[0] * y + c[0] * z,
  a[1] * x + b[1] * y + c[1] * z,
  a[2] * x + b[2] * y + c[2] * z,
];
const inverse = ([a, b, c]: Basis, v: Vec): Vec => [dot(a, v), dot(b, v), dot(c, v)];
function turn(m: Basis, axis: Vec, angle: number) {
  if (!angle) return m;
  const s = Math.sin(angle * rad),
    c = Math.cos(angle * rad);
  return identity.map((p) =>
    mul(m, add(add(times(p, c), times(cross(axis, p), s)), times(axis, dot(p, axis) * (1 - c)))),
  ) as Basis;
}
function center(nodes: Node[], indices: number[]) {
  const p: Vec = [0, 0, 0];
  for (const k of indices) for (let j = 0; j < 3; j++) p[j] += nodes[k].p[j];
  return times(p, 1 / indices.length);
}
// Measure the actual pattern after fitting, including the authored displacement
// fields. A cap point is often on the sole or outside the last fingertip.
function fit(b: Bone, rs: Ring[], nodes: Node[], parent?: Bone) {
  const start = parent && !["arm", "thigh", "tail"].includes(b.part) ? parent.tip : b.root;
  const end = b.tip;
  const path = [start];
  const sample = (t: number) => center(nodes, rs.find((r) => Math.abs(r.t - t) < 0.001)!.keys);
  for (const t of stops[b.part]) {
    let p: Vec;
    if (b.part === "foot") {
      const ball = sample(0.83);
      const toe = rs.find((r) => r.t === 0.83)!.keys.map((k) => nodes[k].p);
      const forward = unit([end[0] - b.root[0], 0, end[2] - b.root[2]], Z);
      const d = Math.max(...toe.map((v) => dot(forward, sub(v, ball))));
      p = t === 1 ? add(ball, times(forward, 0.73 * d)) : blend(start, ball, 0.7);
    } else if (b.part === "head") p = blend(start, sample(0.9), t);
    else if (b.part === "hand" && t === 1) p = blend(sample(0.77), sample(0.94), 0.65);
    else if (b.part === "tail" && t === 1) {
      // The four quads at the tip converge at ~4/9 of the distance
      // from the last ring to its cap control point after subdivision.
      p = blend(path.at(-1)!, end, 0.36);
    } else p = sample(t);
    path.push(p);
  }
  if (b.part === "arm") {
    const opening = center(nodes, rs[0].keys);
    path[0] = [opening[0], start[1], opening[2]];
  }
  if (b.part === "tail" && Math.hypot(...sub(path[1], path[0])) < 0.01)
    path[0] = add(path[1], times(unit(sub(path[1], path[2]), Z), 0.012));
  b.root = path[0];
  b.tip = path.at(-1)!;
  b.path = path;
}

type Frame = { matrix: Basis; source: Vec; target: Vec };
const rigid = (frame: Frame, v: Vec) => add(frame.target, mul(frame.matrix, sub(v, frame.source)));
const base: Frame = { matrix: identity, source: [0, 0, 0], target: [0, 0, 0] };
type Segment = Frame & { u: Vec; v: Vec; d: Vec; edit: LinkEdit; end: Vec; length: number };
function chain(b: Bone, edits: LinkEdit[], parent: Frame, factors: number[], limit = 1) {
  const tail = b.part === "tail",
    foot = b.part === "foot";
  const path = [rigid(parent, b.root)];
  const links: Segment[] = [];
  let m = parent.matrix;
  for (let i = 0; i < b.path.length - 1; i++) {
    const source = b.path[i],
      end = b.path[i + 1],
      dir = sub(end, source);
    const d = unit(dir, Y),
      edit = edits[i] ?? {};
    const u = unit(cross(d, tail || foot ? Y : Z), X);
    if (u[0] < 0) for (let j = 0; j < 3; j++) u[j] *= -1;
    const v = unit(cross(u, d), Z);
    if ((tail || foot ? v[1] : v[2]) < 0) for (let j = 0; j < 3; j++) v[j] *= -1;
    const sign = b.side || 1,
      amount = (factors[i] ?? 1) * limit;
    m = turn(m, cross(d, v), (edit.bend ?? 0) * amount);
    m = turn(m, cross(d, u), (edit.sway ?? 0) * sign * amount);
    m = turn(m, d, (edit.roll ?? 0) * sign * amount);
    const target = path[i],
      length = (edit.length ?? 100) * 0.01;
    links.push({ matrix: m, source, target, edit, u, v, d, end, length });
    path.push(add(target, times(mul(m, dir), length)));
  }
  return { path, links };
}
function at(seg: Segment, p: Vec, scale = true) {
  const { edit, source, target, u, v, d, matrix, length } = seg;
  let r = sub(p, source);
  if (scale) {
    r = add(r, times(u, dot(r, u) * ((edit.width ?? 100) / 100 - 1)));
    r = add(r, times(v, dot(r, v) * ((edit.depth ?? 100) / 100 - 1)));
  }
  return add(target, mul(matrix, add(r, times(d, dot(r, d) * (length - 1)))));
}
function sampleFrame(b: Bone, links: Segment[], t: number) {
  const cuts = stops[b.part];
  let i = 0;
  while (i < links.length - 1 && t > cuts[i] + 1e-6) i++;
  const a = cuts[i - 1] ?? 0,
    f = clamp((t - a) / (cuts[i] - a));
  const j = clamp(i + (f < 0.5 ? -1 : 1), 0, links.length - 1);
  const w = Math.abs(f - 0.5);
  return { i, j, w };
}
// Keep the cumulative bend bounded even if every slider is pushed to its stop.
// Test the actual centerline so an existing curved pattern isn't folded back
// through the pelvis or an earlier link. Only the added rotation is attenuated.
function safeTail(path: Vec[], rest: Vec[], obstacles: { a: Vec; b: Vec; r: number }[]) {
  const near = (p: Vec, a: Vec, b: Vec) => {
    const d = sub(b, a);
    return Math.hypot(...sub(p, add(a, times(d, clamp(dot(sub(p, a), d) / (dot(d, d) || 1))))));
  };
  for (let i = 1; i < path.length; i++) {
    // Guard the segment centers too, since a long tail can cross the
    // thigh between two legal joint positions. Preserve authored clearance.
    for (const t of [0.5, 1]) {
      const p = blend(path[i - 1], path[i], t),
        q = blend(rest[i - 1], rest[i], t);
      for (const { a, b, r } of obstacles)
        if (near(p, a, b) < Math.min(r, near(q, a, b) * 0.92)) return false;
      for (let j = 1; j < i - 1; j++)
        if (near(p, path[j - 1], path[j]) < 0.43 * near(q, rest[j - 1], rest[j])) return false;
    }
  }
  return true;
}
export function shapeChains(
  body: Body,
  bones: Bone[],
  rings: Rings,
  nodes: Node[],
  pose?: NeckJoint,
) {
  const byId = new Map(bones.map((b) => [b.id, b]));
  for (const b of bones) fit(b, rings[b.id]!, nodes, b.parent ? byId.get(b.parent) : undefined);
  const frames = new Map<Socket, Segment[]>();
  const active = bones.some((b) => body.parts[b.id].links?.length);
  const limited: Socket[] = [];
  if (!active) return { frames, pose, limited };
  const sum = new Map<string, number>();
  const planned = new Map<Socket, number[]>();
  for (const b of bones) {
    const spine = ["hips", "waist", "chest", "neck"].includes(b.part);
    const group = spine
      ? "trunk"
      : b.part === "tail"
        ? "tail"
        : b.part === "head"
          ? "head"
          : (["arm", "forearm", "hand"].includes(b.part) ? "arm" : "leg") + b.side;
    const max = spine ? 76 : group === "tail" ? 210 : group === "head" ? 24 : 108;
    let used = sum.get(group) ?? 0;
    const factors = (body.parts[b.id].links ?? []).map((e) => {
      const demand = Math.hypot(e.bend ?? 0, e.sway ?? 0, (e.roll ?? 0) * 0.7);
      const k = demand ? clamp((max - used) / demand) : 1;
      used += k * demand;
      return k;
    });
    planned.set(b.id, factors);
    sum.set(group, used);
  }
  for (const b of bones) {
    const parent = b.parent ? frames.get(b.parent) : undefined;
    const fixed = b.part === "thigh";
    const edits = body.parts[b.id].links ?? [];
    if ((fixed || !parent) && !edits.length) continue;
    // At an actual joint the anchor includes any length change in the parent.
    let anchor = base;
    if (parent && !fixed) {
      const idx = b.part === "arm" ? 2 : b.part === "tail" ? 0 : parent.length - 1;
      const s = parent[idx];
      anchor = { matrix: s.matrix, source: s.end, target: at(s, s.end, false) };
    }
    const factors = planned.get(b.id)!;
    let q = chain(b, edits, anchor, factors);
    let constrained = factors.some((k) => k < 0.999);
    if (b.part === "tail" && edits.some((e) => e.bend || e.sway || e.roll)) {
      const rest = chain(b, edits, anchor, factors, 0);
      const obstacles = [];
      for (const other of bones) {
        if (!["hips", "waist", "chest", "thigh", "shin"].includes(other.part)) continue;
        for (let i = 1; i < other.path.length; i++) {
          const a = other.path[i - 1],
            p = other.path[i];
          const keys = rings[other.id]!.find((r) => r.t === stops[other.part][i - 1])!.keys;
          const radius =
            keys.reduce((d, k) => d + Math.hypot(...sub(nodes[k].p, p)), 0) / keys.length;
          obstacles.push({ a, b: p, r: radius * 0.89 + 0.018 });
        }
      }
      if (!safeTail(q.path, rest.path, obstacles)) {
        constrained = true;
        let lo = 0,
          hi = 1;
        q = rest;
        for (let trial = 0; trial < 9; trial++) {
          const mid = (lo + hi) / 2,
            test = chain(b, edits, anchor, factors, mid);
          if (safeTail(test.path, rest.path, obstacles)) {
            q = test;
            lo = mid;
          } else hi = mid;
        }
      }
    }
    if (constrained) limited.push(b.id);
    frames.set(b.id, q.links);
    b.path = q.path;
    b.root = q.path[0];
    b.tip = q.path.at(-1)!;
    for (const { keys, t } of rings[b.id]!) {
      if (!t) continue; // shared socket belongs to the upstream part
      const { i, j, w } = sampleFrame(b, q.links, t);
      const s = q.links[i],
        other = q.links[j];
      for (const key of keys) {
        const n = nodes[key];
        n.p = blend(at(s, n.p), at(other, n.p), w);
        n.flow = unit(blend(mul(s.matrix, n.flow), mul(other.matrix, n.flow), w), n.flow);
      }
    }
  }
  const h = frames.get("head");
  if (!h) return { frames, pose, limited };
  const old = pose;
  const lower = h[0],
    upper = h[1];
  // The jaw and crown blend around eye level. Use the same mapping for
  // face panels, the reflected hit point, ornaments and brush positions.
  const span = Math.max(0.02, Math.hypot(...sub(lower.end, lower.source)) * 0.55);
  function deform(p: Vec) {
    const f = clamp(0.5 + dot(sub(p, upper.source), lower.d) / (span * 2));
    return blend(at(lower, p), at(upper, p), f);
  }
  const world = (v: number[]) => deform(old ? old.world(v) : (v as Vec));
  const local = (v: number[]) => {
    const p = v as Vec;
    let q = add(upper.source, inverse(upper.matrix, sub(p, upper.target)));
    for (let j = 0; j < 9; j++) {
      const error = sub(p, deform(q));
      if (dot(error, error) < 1e-16) break;
      q = add(q, inverse(upper.matrix, error));
    }
    return old ? old.local(q) : q;
  };
  const vector = (x: number, y: number, z: number) =>
    mul(upper.matrix, old ? old.vector(x, y, z) : [x, y, z]);
  const undo = (x: number, y: number, z: number) => {
    const p = inverse(upper.matrix, [x, y, z]);
    return old ? old.undo(...p) : p;
  };
  const reflect = (p: number[]) => {
    const q = local(p);
    q[0] *= -1;
    return world(q);
  };
  return { frames, limited, pose: { world, local, vector, undo, reflect } };
}
export function linkRotation(links: Segment[] | undefined) {
  if (!links) return;
  const { matrix: m, edit, u, v, d, length } = links.at(-1)!;
  const width = (edit.width ?? 100) / 100,
    depth = (edit.depth ?? 100) / 100;
  function scale(p: Vec, normal = false) {
    if (width === 1 && depth === 1 && length === 1) return mul(m, p);
    const adjust = (axis: Vec, k: number) => times(axis, dot(axis, p) * (normal ? 1 / k : k));
    const r = mul(m, add(add(adjust(u, width), adjust(v, depth)), adjust(d, length)));
    return normal ? unit(r, Y) : r;
  }
  return { vector: (x: number, y: number, z: number) => mul(m, [x, y, z]), scale };
}
export function chartRotation(frames: Map<Socket, Segment[]>, id: Socket, t: number) {
  const links = frames.get(id);
  if (!links) return;
  const i = stops[id.replace(/[LR]$/, "") as Bone["part"]].findIndex((x) => x >= t - 1e-6);
  const m = links[i < 0 ? links.length - 1 : i].matrix;
  return {
    vector: (x: number, y: number, z: number) => mul(m, [x, y, z]),
    undo: (x: number, y: number, z: number) => inverse(m, [x, y, z]),
  };
}
