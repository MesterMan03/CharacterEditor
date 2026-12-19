import { clamp, rad, smooth } from "../math.ts";
import {
  buildSheet,
  cellCount,
  cellBudget,
  columns,
  latticeId,
  maxLevel,
  offset,
  rows,
  dot,
  sub,
  type Sheet,
  type Surface,
  type Vec,
} from "./sheet.ts";
import { trianglePicker } from "./picking.ts";
import { bodyCellCount, bodyCells, materialAt } from "../character/surface.ts";
import type { View } from "../render/view.ts";

export const sculptTools = {
  Build: "Paint a soft layer of material. Cross a stroke to build it up.",
  Carve: "Cut a rounded channel. Use a smaller radius for fine lines.",
  Inflate: "Expand along the surface normals to round out a form.",
  Deflate: "Press a patch inward along its normals.",
  Pinch: "Draw nearby points together along the stroke.",
  Spread: "Push material away from the brush center.",
  Crease: "Cut a narrow groove and pull its sides together.",
  Ridge: "Raise a sharp line with sloping sides.",
  Flatten: "Brush down peaks to the local tangent plane.",
  Smooth: "Soften high spots while preserving the underlying profile.",
  Restore: "Erase local sculpting under the brush. Keep the main shape.",
  Grab: "Pull one patch in the plane of the screen. Right drag to change the angle.",
};
export type SculptTool = keyof typeof sculptTools;
export type Sculpt = {
  tool: SculptTool;
  size: number;
  strength: number;
  hard?: number;
  mirror: boolean;
  pressure?: boolean;
};
export function surfacePicker(surface: Surface, view: View) {
  const { B, distance } = view;
  return trianglePicker(
    surface,
    (x, y, z) => {
      const q = view.project(x, y, z);
      return [...view.screen(q[0], q[1]), x * B.v[0] + y * B.v[1] + z * B.v[2]];
    },
    distance,
  );
}

type Dab = { hit: number[]; point: number[]; pressure: number };
// Cache patch bounds for the frozen stroke. Walk from the picked triangle
// through adjoining patches only, so a small brush inside a fold does not
// spend the subdivision budget on a disconnected wall behind it.
function refinement(surface: Surface, brush: Sculpt) {
  const {
    shape,
    vertices,
    indices,
    starts,
    cells,
    divisions,
    cols: columns,
    lines: rows,
    body,
  } = surface;
  const radius = brush.size * 0.01;
  const bounds = divisions.map((_, i) => {
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    const end = cells[starts[i + 1] ?? cells.length - 1];
    for (let k = cells[starts[i]]; k < end; k++) {
      const v = vertices[indices[k]];
      for (let q = 0; q < 3; q++) {
        low[q] = Math.min(low[q], v[q]);
        high[q] = Math.max(high[q], v[q]);
      }
    }
    const size = Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
    const wanted = clamp(Math.ceil(Math.log2((size * 2) / radius) - 1e-6), 0, maxLevel);
    return { low, high, wanted };
  });
  const visited = new Uint32Array(bounds.length);
  let serial = 0;
  return (current: Sheet, dabs: Dab[]) => {
    const candidates = new Map<number, number>();
    for (const { hit, point } of dabs) {
      const u = clamp(Math.floor((hit[0] + 0.5) * columns), 0, columns - 1);
      const v = clamp(Math.floor((hit[1] + 0.5) * rows), 0, rows - 1);
      const stack = [u + v * columns];
      serial++;
      while (stack.length) {
        const i = stack.pop()!;
        if (visited[i] === serial) continue;
        visited[i] = serial;
        const { low, high, wanted } = bounds[i];
        let d2 = 0;
        for (let q = 0; q < 3; q++) d2 += Math.max(0, low[q] - point[q], point[q] - high[q]) ** 2;
        if (d2 > radius * radius) continue;
        const x = i % columns;
        if (wanted > (body ? 2 : 0)) {
          candidates.set(i, Math.max(wanted, candidates.get(i) ?? 0));
          if (brush.mirror) {
            const other = body ? body.plan.reflected[i].mate : i + columns - 1 - 2 * x;
            candidates.set(other, Math.max(candidates.get(other) ?? 0, wanted));
          }
        }
        if (body) {
          for (const adj of body.plan.adjacent[i]) if (visited[adj] !== serial) stack.push(adj);
          continue;
        }
        if (i >= columns) stack.push(i - columns);
        if (i < bounds.length - columns) stack.push(i + columns);
        if (x > 0) stack.push(i - 1);
        else if (shape.closed) stack.push(i + columns - 1);
        if (x + 1 < columns) stack.push(i + 1);
        else if (shape.closed) stack.push(i - columns + 1);
      }
    }
    if (!candidates.size) return;
    const levels = { ...current.levels };
    let total = body ? bodyCellCount(levels) : cellCount(levels),
      changed = false;
    for (const [key, target] of candidates) {
      const old = levels[key] ?? (body ? 2 : 0);
      const mate = body && brush.mirror ? body.plan.reflected[key].mate : key;
      if (mate !== key && mate < key) continue;
      const other = levels[mate] ?? (body ? 2 : 0);
      let next = target;
      const cost = (level: number) =>
        Math.max(0, 4 ** level - 4 ** old) +
        (mate !== key ? Math.max(0, 4 ** level - 4 ** other) : 0);
      while (next > Math.min(old, other) && total + cost(next) > (body ? bodyCells : cellBudget))
        next--;
      if (cost(next)) {
        if (next > old) levels[key] = next;
        if (next > other) levels[mate] = next;
        total += cost(next);
        changed = true;
      }
    }
    return changed ? levels : undefined;
  };
}

// Interpolate the reference shape and the in-progress stroke independently.
// Newly inserted vertices must inherit earlier strokes without moving the
// brush's reference surface partway through a gesture.
function transfer(surface: Surface, result: Surface, shape: Sheet) {
  const { vertices, indices } = surface;
  const offsets = { ...shape.offsets };
  let inherited = false;
  if (Object.keys(offsets).length) {
    for (let k = 0; k < result.vertices.length; k++) {
      const key = result.keys[k];
      if (surface.lookup.has(key) || offsets[key]) continue;
      const v = result.vertices[k],
        net = result.body?.net;
      const [u, w] = net
        ? materialAt(
            net.owners[k],
            (net.positions[k] % 17) / 16,
            Math.floor(net.positions[k] / 17) / 16,
          )
        : [v[3] - 0.5, v[4] - 0.5];
      const [face, a, b, c] = surface.locate(u, w);
      const value: Vec = [0, 0, 0];
      for (let t = 0; t < 3; t++) {
        const p = vertices[indices[face + t]],
          prev = surface.body
            ? (shape.offsets[surface.keys[indices[face + t]]] ?? [0, 0, 0])
            : offset(shape, p[3] * columns, p[4] * rows);
        const w = [a, b, c][t];
        for (let q = 0; q < 3; q++) value[q] += prev[q] * w;
      }
      if (value.some((v) => Math.abs(v) > 1e-8)) {
        inherited = true;
        offsets[key] = value;
        if (shape.closed && v[3] === 0) offsets[latticeId(columns, v[4] * rows)] = value;
      }
    }
  }
  return inherited ? offsets : shape.offsets;
}

function adjacency(mesh: Surface) {
  const graph = mesh.vertices.map(() => [] as number[]);
  const idx = mesh.indices;
  for (let k = 0; k < idx.length; k += 3)
    for (let q = 0; q < 3; q++) {
      const a = idx[k + q],
        b = idx[k + ((q + 1) % 3)];
      if (!graph[a].includes(b)) {
        graph[a].push(b);
        graph[b].push(a);
      }
    }
  return graph;
}

// Freeze the stroke's reference surface. New samples follow the cursor,
// while already displaced points cannot move the target out from under it.
export function startSculpt(initial: Surface, view: View, brush: Sculpt, x: number, y: number) {
  const pick = surfacePicker(initial, view);
  const contact = (mx: number, my: number, pressure: number): Dab | undefined => {
    const hit = pick.hit(...view.screen(mx, my));
    if (hit) return { hit, point: initial.sample(hit[0], hit[1]), pressure };
  };
  const first = contact(x, y, 1);
  if (!first) return;
  const { K, B, distance } = view;
  const r = brush.size * 0.01;
  const spacing = Math.max(1, K * r * 0.24);
  let lastX = x,
    lastY = y,
    remainder = 0,
    began = false;
  let base = initial,
    graph = adjacency(base);
  let current = initial.shape;
  const grab = brush.tool === "Grab";
  const refine =
    (brush.tool === "Smooth" || brush.tool === "Restore") &&
    !Object.keys(initial.shape.offsets).length
      ? undefined
      : refinement(initial, brush);
  let grabReady = false;
  const step = (mx: number, my: number, pressure = 1): Partial<Sheet> => {
    const dabs: Dab[] = [];
    if (grab) {
      if (mx === x && my === y)
        return { offsets: initial.shape.offsets, levels: initial.shape.levels };
      dabs.push({ ...first, pressure });
    } else {
      if (!began) {
        dabs.push({ ...first, pressure });
        began = true;
      }
      const dx = mx - lastX,
        dy = my - lastY,
        len = Math.hypot(dx, dy);
      const interval = Math.max(spacing, len / 96);
      for (let at = interval - remainder; at <= len && len > 0; at += interval) {
        const dab = contact(lastX + (dx * at) / len, lastY + (dy * at) / len, pressure);
        if (dab) dabs.push(dab);
      }
      remainder = (len + remainder) % interval;
      lastX = mx;
      lastY = my;
    }
    if (!dabs.length) return {};
    const tool = brush.tool;
    const levels = grabReady ? undefined : refine?.(current, dabs);
    if (levels) {
      let next = buildSheet({ ...base.shape, levels }, base);
      const reference = transfer(base, next, base.shape);
      const updated =
        current.offsets === base.shape.offsets ? reference : transfer(base, next, current);
      if (reference !== base.shape.offsets)
        next = buildSheet({ ...next.shape, offsets: reference }, next);
      current = { ...current, levels, offsets: updated };
      base = next;
      graph = adjacency(base);
    }
    grabReady = grab;
    const { vertices, indices, keys, shape } = base;
    const offsets = { ...(grab ? base.shape.offsets : current.offsets) };
    const working = { ...shape, offsets };
    const local = (k: number) =>
      base.body
        ? (offsets[keys[k]] ?? ([0, 0, 0] as Vec))
        : offset(working, vertices[k][3] * columns, vertices[k][4] * rows);
    const strength = brush.strength * 0.01;
    for (const dab of dabs) {
      const { hit } = dab;
      const point = base === initial ? dab.point : base.sample(hit[0], hit[1]);
      const [face] = base.locate(hit[0], hit[1]);
      const queue = indices.slice(face, face + 3),
        seen = new Set<number>();
      const writes = new Map<number, { value: Vec; weight: number }>();
      const scale = (1 - hit[2] / distance) / K;
      const move = B.r.map((a, i) => (a * (mx - x) + B.u[i] * (y - my)) * scale) as Vec;
      const n = point.slice(3, 6);
      while (queue.length) {
        const k = queue.pop()!;
        if (seen.has(k)) continue;
        seen.add(k);
        const p = vertices[k],
          diff = sub(p, point),
          d = Math.sqrt(dot(diff, diff)) / r;
        if (d >= 1) continue;
        const [sx, sy] = view.screen(...(view.project(p[0], p[1], p[2]) as [number, number]));
        const front = pick.hit(sx, sy);
        if (front && front[2] - dot(p, B.v) > Math.max(0.0015, r * 0.06)) continue;
        for (const q of graph[k]) if (!seen.has(q)) queue.push(q);
        const w =
          smooth((1 - d) / Math.max(0.02, 1 - (brush.hard ?? 20) * 0.01)) * strength * dab.pressure;
        const normal = p.slice(5, 8);
        const along = dot(diff, n);
        const tangent = diff.map((v, i) => v - n[i] * along);
        let delta: Vec = [0, 0, 0];
        for (let q = 0; q < 3; q++) {
          const push = normal[q] * r * 0.055;
          switch (tool) {
            case "Grab":
              delta[q] = move[q];
              break;
            case "Build":
              delta[q] = n[q] * r * 0.048;
              break;
            case "Carve":
              delta[q] = -n[q] * r * 0.048;
              break;
            case "Inflate":
              delta[q] = push;
              break;
            case "Deflate":
              delta[q] = -push;
              break;
            case "Pinch":
              delta[q] = -tangent[q] * 0.18;
              break;
            case "Spread":
              delta[q] = tangent[q] * 0.18;
              break;
            case "Ridge":
            case "Crease":
              delta[q] =
                (tool === "Ridge" ? 1 : -1) * push * (1 - d) ** 2 * 1.7 - tangent[q] * 0.08;
              break;
            case "Flatten":
              delta[q] = -n[q] * along * 0.38;
              break;
          }
        }
        const angle =
          ((p[3] - 0.5) * (shape.closed ? 360 : shape.bend) - shape.twist * (p[4] - 0.5)) * rad;
        const cs = Math.cos(angle),
          sn = Math.sin(angle);
        const change = [delta[0] * cs - delta[1] * sn, delta[0] * sn + delta[1] * cs, delta[2]];
        const mirror = base.body
          ? base.body.net.mirror[k]
          : base.lookup.get(latticeId((1 - p[3]) * columns, p[4] * rows));
        const apply = (id: number, sign: number) => {
          if ((writes.get(id)?.weight ?? 0) >= w) return;
          const v = local(id);
          const value = v.map((a, q) => {
            let amount = change[q] * (q === 0 ? sign : 1);
            if (tool === "Smooth") {
              let avg = 0;
              for (const other of graph[id]) avg += local(other)[q];
              amount = (avg / graph[id].length - a) * 0.65;
            }
            if (tool === "Restore") amount = -a;
            if (brush.mirror && q === 0 && (mirror === k || (shape.closed && p[3] === 0)))
              amount = 0;
            return clamp(a + amount * w, -1, 1);
          }) as Vec;
          writes.set(id, { value, weight: w });
        };
        apply(k, 1);
        if (brush.mirror && mirror !== undefined && mirror !== k) apply(mirror, -1);
      }
      for (const [k, { value }] of writes) {
        const v = vertices[k];
        function write(key: number) {
          if (value.every((a) => Math.abs(a) < 1e-8)) delete offsets[key];
          else offsets[key] = value;
        }
        write(keys[k]);
        if (shape.closed && v[3] === 0) write(latticeId(columns, v[4] * rows));
      }
    }
    current = { ...current, offsets };
    return { offsets, levels: current.levels };
  };
  return step;
}
