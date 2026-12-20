import { headMesh } from "../character/head.ts";
import { buildSheet, type Surface } from "./sheet.ts";
import { mirrorUV } from "../character/surface.ts";
import { trianglePicker } from "./picking.ts";
import { axes, clamp, smooth } from "../math.ts";
import { count, stride, type Brush, type Projection } from "./recipe.ts";

// Positions are in swatch widths on a camera-facing plane through the mesh origin.
// Freeze this mapping and the selected shafts for a drag so combing cannot chase its own edits.
export function projection(p: Projection, existing?: Surface) {
  const { r, u, v } = axes(p.yaw, p.tilt);
  const { ox, oy, distance } = p;
  function project(x: number, y: number, z: number, out: number[] = []) {
    const depth = x * v[0] + y * v[1] + z * v[2];
    const k = distance / (distance - depth);
    out[0] = (x * r[0] + z * r[2] - ox) * k + ox;
    out[1] = (x * u[0] + y * u[1] + z * u[2] - oy) * k + oy;
    out[2] = depth;
    return out;
  }
  let mesh: Surface | undefined = existing?.shape === p.sheet ? existing : undefined;
  let picker: ReturnType<typeof trianglePicker> | undefined;
  let shell: ReturnType<typeof trianglePicker> | undefined;
  let head: ReturnType<typeof headMesh>;
  function surface() {
    if (!p.sheet) return;
    mesh ??= buildSheet(p.sheet);
    if (!picker) {
      picker = trianglePicker(mesh, project, distance);
      head = headMesh(mesh);
      if (head) shell = trianglePicker(head, project, distance);
    }
    return mesh;
  }
  function plane(x: number, y: number, height: number) {
    if (surface()) {
      const result = picker!.hit(x, y);
      return result ? [result[0], result[1]] : [x, y];
    }
    const t =
      (oy * u[1] + distance * v[1] - height) / Math.max(0.00001, distance * v[1] - (y - oy) * u[1]);
    const a = ox + (x - ox) * t,
      b = oy + (y - oy) * t;
    return [
      a * r[0] + b * u[0] + distance * (1 - t) * v[0],
      a * r[2] + b * u[2] + distance * (1 - t) * v[2],
    ];
  }
  function facePoint(x: number, y: number) {
    const hit = shell?.hit(x, y);
    if (!head || !hit || hit[2] < (picker?.hit(x, y)?.[2] ?? -Infinity)) return;
    const point = [0, 0, 0, 0, 0, 0];
    for (let j = 0; j < 3; j++) {
      const p = head.vertices[head.indices[hit[3] + j]],
        w = j ? hit[3 + j] : 1 - hit[4] - hit[5];
      for (let k = 0; k < 3; k++) {
        point[k] += w * p[k];
        point[k + 3] += w * p[5 + k];
      }
    }
    const l = Math.hypot(point[3], point[4], point[5]) || 1;
    for (let i = 3; i < 6; i++) point[i] /= l;
    return point;
  }
  function centers(x: number, y: number, brush: Brush) {
    const points = [[x, y, 1, 1]];
    if (brush.mirrorX || brush.mirrorY) {
      const h = facePoint(x, y);
      if (h) {
        const pose = mesh?.body?.cage.pose;
        if (brush.mirrorX && Math.abs(pose ? pose.local(h)[0] : h[0]) > 0.00001) {
          const q = pose ? project(...pose.reflect(h)) : project(-h[0], h[1], h[2]);
          if (!occluded(q)) points.push([q[0], q[1], -1, 1]);
        }
        return points;
      }
      const [a, b] = plane(x, y, p.height);
      for (const sx of brush.mirrorX ? [1, -1] : [1]) {
        for (const sz of brush.mirrorY ? [1, -1] : [1]) {
          if (sx === 1 && sz === 1) continue;
          if (mesh?.body && sz === -1) continue;
          const [mu, mv] = mesh?.body ? mirrorUV(mesh.body, a, b) : [a * sx, b * sz];
          const point = mesh?.sample(mu, mv);
          const [mx, my] = point
            ? project(point[0], point[1], point[2])
            : project(a * sx, p.height, b * sz);
          if (
            point &&
            (picker!.hit(mx, my)?.[2] ?? -Infinity) >
              point[0] * v[0] + point[1] * v[1] + point[2] * v[2] + 0.001
          )
            continue;
          if (
            Number.isFinite(mx) &&
            Number.isFinite(my) &&
            !points.some(([a, b]) => Math.hypot(mx - a, my - b) < 1e-6)
          )
            points.push([mx, my, sx, sz]);
        }
      }
    }
    return points;
  }
  const scratch: number[] = [];
  function occluded(q: number[]) {
    const depth = q[2] + 0.001;
    return !!(picker?.hit(q[0], q[1], scratch, depth) || shell?.hit(q[0], q[1], scratch, depth));
  }
  return {
    project,
    plane,
    centers,
    surface,
    occluded,
    r,
    u,
    v,
    facePoint,
    hasBody: (x: number, y: number) => !!picker?.hit(x, y),
    getHead: () => head,
    bodyPoints: () => picker?.points,
    headPoints: () => shell?.points,
  };
}

// A brush normally touches only a few of the 640 quads. Bound each one
// by its longest possible shaft and project the guides there on first use.
// Each quad is visited once, before any of its guides can be modified.
function* pendingCells(
  surface: Surface,
  f: Float32Array,
  p: Projection,
  view: ReturnType<typeof projection>,
) {
  const { vertices, starts, cells: patches, indices, cols: columns, lines: rows } = surface;
  const projected = view.bodyPoints()!;
  const cells = [];
  for (let j = 0; j < columns * rows; j++) {
    // Underfur has a much shorter reach than the sparse guard layer.
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      front = -Infinity,
      facing = 1;
    const end = patches[starts[j + 1] ?? patches.length - 1];
    for (let f = patches[starts[j]]; f < end; f++) {
      const k = indices[f];
      const v = vertices[k],
        q = projected[k];
      facing = Math.min(facing, v[5] * view.v[0] + v[6] * view.v[1] + v[7] * view.v[2]);
      x0 = Math.min(x0, q[0]);
      y0 = Math.min(y0, q[1]);
      x1 = Math.max(x1, q[0]);
      y1 = Math.max(y1, q[1]);
      front = Math.max(front, q[2]);
    }
    // The three layers share geometry, but have different shaft lengths.
    for (let layer = 0; layer < 3; layer++)
      cells.push({
        x0,
        y0,
        x1,
        y1,
        front,
        t: p.tip * smooth(1 - Math.max(0, facing)) * 0.82,
        reach: 0,
        ids: [] as number[],
      });
  }
  yield;
  for (let i = 0; i < count; i++) {
    if (i && (i & 32767) === 0) yield;
    const k = i * stride;
    const x = Math.min(columns - 1, Math.floor((f[k] + 0.5) * columns));
    const y = Math.min(rows - 1, Math.floor((f[k + 1] + 0.5) * rows));
    const q = cells[(y * columns + x) * 3 + f[k + 3]];
    q.ids.push(i);
    const length = f[k + 2] * p.lengthScale;
    const reach =
      length *
        ((1.36 - 0.36 * q.t) * q.t +
          Math.min(2, q.t * 6.29) * 0.212 * f[k + 6] +
          0.108 * q.t * f[k + 7]) +
      Math.abs(f[k + 8]) * (Math.abs(f[k + 9]) + Math.abs(f[k + 10])) * q.t * q.t;
    if (reach > q.reach) q.reach = reach;
  }
  for (const cell of cells) {
    const { x0, y0, x1, y1, reach, front } = cell;
    const max = Math.max(
      Math.abs(x0 - p.ox),
      Math.abs(x1 - p.ox),
      Math.abs(y0 - p.oy),
      Math.abs(y1 - p.oy),
    );
    const pad = (reach * (p.distance + max)) / Math.max(0.001, p.distance - front - reach) + 0.0001;
    cell.x0 -= pad;
    cell.y0 -= pad;
    cell.x1 += pad;
    cell.y1 += pad;
  }
  return cells;
}

// Evaluate the same lean, curl, frizz and lock terms as curve() in coat.wgsl.
// At the top the brush paints roots. As the view lowers, track the exposed shaft.
export function projectedIndex(f: Float32Array, p: Projection, coat: number, existing?: Surface) {
  const steps = projectedIndexSteps(f, p, coat, existing);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export function* projectedIndexSteps(
  f: Float32Array,
  p: Projection,
  coat: number,
  existing?: Surface,
) {
  const view = projection(p, existing);
  const surface = view.surface();
  if (surface) yield;
  const extent = surface ? Math.max(1, surface.reach + 0.3) : 1;
  const side = 256,
    scale = side / (2 * extent);
  const cell = (x: number) => clamp(Math.floor((x + extent) * scale), 0, side - 1);
  const head = new Int32Array(side * side).fill(-1),
    next = new Int32Array(count);
  const front = new Float32Array(side * side).fill(-Infinity);
  const pos = new Float32Array(count * 3);
  // Only the bins the brush actually covers need an exact mesh depth test.
  const resolved = surface ? new Uint8Array(side * side) : undefined;
  const planarT = p.tip * smooth((90 - p.tilt) / 70) * 0.82;
  const out: number[] = [],
    basis: number[] = [];
  const frame = surface ? new Float32Array(count * 6) : undefined;
  const pending = surface ? yield* pendingCells(surface, f, p, view) : null;
  // One guide controls all siblings. Old projections retain their original
  // visibility threshold so replaying an existing stroke remains deterministic.
  function active(i: number) {
    const k = i * stride;
    const occupancy = Math.min(1, f[k + 13] * p.density);
    return f[k + 14] < occupancy * (p.areaDensity && surface ? surface.areaAt(f[k], f[k + 1]) : 1);
  }
  function add(i: number) {
    const n = i * stride;
    if (coat && f[n + 3] !== coat - 1) return;
    let t = planarT;
    if (surface) {
      surface.sample(f[n], f[n + 1], basis);
      const facing = basis[3] * view.v[0] + basis[4] * view.v[1] + basis[5] * view.v[2];
      t = p.tip * smooth(1 - Math.max(0, facing)) * 0.82;
      for (let a = 0; a < 6; a++) frame![6 * i + a] = basis[6 + a];
    }
    const length = f[n + 2] * p.lengthScale;
    if (p.inspectMm && length > 0) t *= Math.min(1, p.inspectMm / (1000 * length));
    const sx = f[n + 4],
      sz = f[n + 5],
      h = 1 / Math.sqrt(1 + sx * sx + sz * sz);
    const bow = 0.36 * Math.sqrt(Math.max(0, 1 - h * h));
    const seed = f[n + 11],
      a = seed + 3.14159 * (1.15 + f[n + 19] * 0.85) * t,
      b = seed * 3 + t * 13;
    const lean = h * t * (0.69 + 0.31 * t),
      curl = f[n + 6] * 0.212,
      frizz = f[n + 7] * 0.076 * t;
    const lock = f[n + 8] * Math.min(1, length * 9) * t * t;
    const x =
      f[n] +
      length * (sx * lean + curl * (Math.sin(a) - Math.sin(seed)) + frizz * Math.cos(b)) +
      f[n + 9] * lock;
    const z =
      f[n + 1] +
      length * (sz * lean + curl * (Math.cos(a) - Math.cos(seed)) + frizz * Math.sin(b)) +
      f[n + 10] * lock;
    const y = length * t * (h + bow * (1 - t));
    if (surface) {
      const dx = x - f[n],
        dz = z - f[n + 1];
      view.project(
        basis[0] + basis[3] * y + basis[6] * dx + basis[9] * dz,
        basis[1] + basis[4] * y + basis[7] * dx + basis[10] * dz,
        basis[2] + basis[5] * y + basis[8] * dx + basis[11] * dz,
        out,
      );
    } else view.project(x, y, z, out);
    const j = cell(out[0]) + side * cell(out[1]);
    pos[3 * i] = out[0];
    pos[3 * i + 1] = out[1];
    pos[3 * i + 2] = out[2];
    next[i] = head[j];
    head[j] = i;
    if (resolved) resolved[j] = 0;
    else if (active(i)) front[j] = Math.max(front[j], out[2]);
  }
  function resolve(j: number) {
    let last = -1;
    for (let i = head[j]; i !== -1; i = next[i]) {
      out[0] = pos[i * 3];
      out[1] = pos[i * 3 + 1];
      out[2] = pos[i * 3 + 2];
      if (view.occluded(out)) {
        if (last === -1) head[j] = next[i];
        else next[last] = next[i];
        continue;
      }
      last = i;
      if (active(i)) front[j] = Math.max(front[j], out[2]);
    }
    resolved![j] = 1;
  }
  if (!pending)
    for (let i = 0; i < count; i++) {
      if (i && (i & 8191) === 0) yield;
      add(i);
    }
  function visit(
    x: number,
    y: number,
    radius: number,
    apply: (i: number, d2: number, dx: number, dy: number) => void,
    snap = false,
  ) {
    // At very small radii a brush may fit between two visible guides.
    // Use the nearest guide under the same surface only when the disk
    // would otherwise miss. Never transfer an empty-space click.
    const seek = snap && radius < 0.005 && !!surface?.body;
    const search = seek ? 0.006 : radius;
    let nearest = -1,
      near = search * search,
      found = false;
    if (pending) {
      // A whole extra depth bin ensures a neighbour just beyond the
      // brush disk can still occlude a sample within it.
      const r = search + 1 / scale;
      for (let j = pending.length - 1; j >= 0; --j) {
        const patch = pending[j];
        if (patch.x0 > x + r || patch.y0 > y + r || patch.x1 < x - r || patch.y1 < y - r) continue;
        for (const id of patch.ids) add(id);
        pending[j] = pending[pending.length - 1];
        pending.pop();
      }
    }
    const left = cell(x - search),
      right = cell(x + search),
      bottom = cell(y - search),
      top = cell(y + search);
    for (let row = bottom; row <= top; row++)
      for (let col = left; col <= right; col++) {
        const j = row * side + col;
        if (resolved && !resolved[j]) resolve(j);
        for (let i = head[j]; i !== -1; i = next[i]) {
          if (pos[3 * i + 2] < front[j] - 0.08) continue;
          const d2 = (pos[3 * i] - x) ** 2 + (pos[3 * i + 1] - y) ** 2;
          if (d2 < radius * radius) {
            found = true;
            apply(i, d2, pos[3 * i] - x, pos[3 * i + 1] - y);
          } else if (seek && !found && d2 < near) {
            nearest = i;
            near = d2;
          }
        }
      }
    if (!found && nearest >= 0 && !view.facePoint(x, y) && view.hasBody(x, y))
      apply(nearest, 0, 0, 0);
  }
  // Convert the screen drag to the local U,V frame at each affected root.
  function local(i: number, dx: number, dy: number) {
    const x = view.r[0] * dx + view.u[0] * dy,
      y = view.u[1] * dy,
      z = view.r[2] * dx + view.u[2] * dy;
    const k = i * 6;
    const a = frame ? x * frame[k] + y * frame[k + 1] + z * frame[k + 2] : x;
    const b = frame ? x * frame[k + 3] + y * frame[k + 4] + z * frame[k + 5] : z;
    const norm = Math.hypot(a, b) || 1;
    return [a / norm, b / norm];
  }
  return { ...view, visit, local, active };
}
