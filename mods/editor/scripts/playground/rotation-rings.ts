import type { Cameras } from "./camera.ts";
import type { Guides, Screen } from "./guides.ts";
import {
  P,
  clamp,
  component,
  zero,
  rayPlane,
  type JointPose,
  type Point3,
  type Ray,
} from "./space.ts";
import { bar, ink } from "./ui.ts";
import { axisColors } from "./widgets.ts";

const tau = Math.PI * 2;
const samples = Array.from({ length: 97 }, (_, i) => [
  Math.cos((tau * i) / 96),
  Math.sin((tau * i) / 96),
]);
type Handle = { axis: number; radial: Point3 };
type Projected = Screen & { depth: number; at: Point3; radial: Point3 };
type Arc = { axis: number; points: Projected[] };
const basis = (t: JointPose, k: number) => P.rotate(t.rotation, component(zero(), k, 1));

// Use the same projected circles for rendering and hit testing. The normal
// stays fixed throughout the drag, even when the other two rings rotate.
export function rings(camera: Cameras, t: JointPose, radius: number) {
  const values: Arc[] = [];
  if (!camera.visible(t.position, radius)) return values;
  const axes = [0, 1, 2].map((k) => basis(t, k));
  for (let k = 0; k < 3; k++) {
    const u = axes[(k + 1) % 3],
      v = axes[(k + 2) % 3];
    const points: Projected[] = [];
    for (const [x, y] of samples) {
      const radial = P.plus(P.scale(u, x), v, y);
      const at = P.plus(t.position, radial, radius);
      const screen = camera.project(at);
      if (!screen) break;
      points.push({ ...screen, radial, at });
    }
    if (points.length === samples.length) values.push({ axis: k, points });
  }
  return values;
}
export function ringAt(arcs: Arc[], mouse: Screen) {
  let best = 8,
    depth = Infinity,
    handle: Handle | undefined;
  for (const { axis, points } of arcs)
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const dx = b.x - a.x,
        dy = b.y - a.y,
        mx = mouse.x - a.x,
        my = mouse.y - a.y;
      const t = clamp((mx * dx + my * dy) / Math.max(0.0001, dx * dx + dy * dy), 0, 1);
      const dist = Math.hypot(mx - t * dx, my - t * dy),
        z = a.depth + (b.depth - a.depth) * t;
      if (dist > best || (best - dist < 0.05 && z > depth)) continue;
      best = dist;
      depth = z;
      handle = { axis, radial: P.unit(P.plus(a.radial, P.minus(b.radial, a.radial), t)) };
    }
  return handle;
}
export function paintRings(g: Guides, arcs: Arc[], active: number) {
  // One retained path per stroke rather than a UI entity per line segment.
  for (const { axis, points } of arcs.sort(
    (a, b) => Number(a.axis === active) - Number(b.axis === active),
  )) {
    const color = axisColors[axis],
      width = axis === active ? 4 : 2.5;
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const x = Math.min(...xs) - 5,
      y = Math.min(...ys) - 5,
      w = Math.max(...xs) + 5 - x,
      h = Math.max(...ys) + 5 - y;
    if (x + w < g.sidebar || x > g.ui.width || y + h < 46 || y > 670) continue;
    if (x < g.sidebar || x + w > g.ui.width || y < 46 || y + h > 670) {
      const world = points.map((p) => p.at);
      for (let i = 1; i < world.length; i++) g.line(world[i - 1], world[i], color, width);
      continue;
    }
    const path = points.map((p): [number, number] => [(p.x - x) / w, (p.y - y) / h]);
    g.w.paths(x, y, w, h, [path], bar, width + 2.4, 0.65);
    g.w.paths(x, y, w, h, [path], color, width, active === -1 || active === axis ? 1 : 0.72);
    if (active === axis)
      for (let i = 0; i < 96; i += 24) g.w.ring(points[i].x, points[i].y, 2.4, 2.4, ink);
  }
}

export function startTurn(t: JointPose, radius: number, h: Handle, camera: Cameras, ray: Ray) {
  const normal = basis(t, h.axis),
    pivot = t.position;
  const radial = (ray: Ray) => {
    const hit = rayPlane(ray, pivot, normal);
    if (!hit) return;
    const v = P.minus(hit, pivot);
    return P.length(v) > radius * 0.045 ? P.unit(v) : undefined;
  };
  // At grazing angles a pixel of movement can reverse a ray/plane
  // intersection. Use the ring's screen tangent for that case.
  const facing = Math.abs(P.dot(normal, P.unit(P.minus(pivot, ray.origin))));
  const plane = facing > 0.15 ? radial(ray) : undefined;
  const start = plane ?? h.radial;
  const point = P.plus(pivot, start, radius),
    tangent = P.cross(normal, start);
  const a = camera.project(point),
    b = camera.project(P.plus(point, tangent, radius * 0.01));
  let tx = a && b ? (b.x - a.x) * 100 : 73,
    ty = a && b ? (b.y - a.y) * 100 : 0;
  if (Math.hypot(tx, ty) < 6) {
    const c = camera.project(pivot);
    tx = a && c ? c.y - a.y : 73;
    ty = a && c ? a.x - c.x : 0;
  }
  let angle = 0,
    previous = 0;
  return {
    start,
    radius,
    measure(ray: Ray, dx: number, dy: number) {
      if (!plane)
        return (
          (((dx * tx + dy * ty) / Math.max(Math.hypot(tx, ty) * 32, tx * tx + ty * ty, 1)) * 360) /
          tau
        );
      const current = radial(ray);
      if (current) {
        const raw = Math.atan2(P.dot(normal, P.cross(start, current)), P.dot(start, current));
        angle += Math.atan2(Math.sin(raw - previous), Math.cos(raw - previous));
        previous = raw;
      }
      return (angle * 360) / tau;
    },
  };
}
