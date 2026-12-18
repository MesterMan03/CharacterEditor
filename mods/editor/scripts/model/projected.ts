import { axes, clamp, smooth } from "../math.ts";
import { count, stride, type Brush, type Projection } from "./recipe.ts";

// Positions are in swatch widths on a camera-facing plane through the mesh origin.
// Freeze this mapping and the selected shafts for a drag so combing cannot chase its own edits.
export function projection(p: Projection) {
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
  function plane(x: number, y: number, height: number) {
    const t =
      (oy * u[1] + distance * v[1] - height) / Math.max(0.00001, distance * v[1] - (y - oy) * u[1]);
    const a = ox + (x - ox) * t,
      b = oy + (y - oy) * t;
    return [
      a * r[0] + b * u[0] + distance * (1 - t) * v[0],
      a * r[2] + b * u[2] + distance * (1 - t) * v[2],
    ];
  }
  function centers(x: number, y: number, brush: Brush) {
    const points = [[x, y, 1, 1]];
    if (brush.mirrorX || brush.mirrorY) {
      const [a, b] = plane(x, y, p.height);
      for (const sx of brush.mirrorX ? [1, -1] : [1]) {
        for (const sz of brush.mirrorY ? [1, -1] : [1]) {
          if (sx === 1 && sz === 1) continue;
          const [mx, my] = project(a * sx, p.height, b * sz);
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
  return { project, plane, centers, r, u };
}

// Evaluate the same lean, curl, frizz and lock terms as curve() in coat.wgsl.
// At the top the brush paints roots. As the view lowers, track the exposed shaft.
export function projectedIndex(f: Float32Array, p: Projection, coat: number) {
  const view = projection(p);
  const side = 256,
    scale = side / 2;
  const cell = (x: number) => clamp(Math.floor((x + 1) * scale), 0, side - 1);
  const head = new Int32Array(side * side).fill(-1),
    next = new Int32Array(count);
  const front = new Float32Array(side * side).fill(-Infinity);
  const pos = new Float32Array(count * 3);
  const t = p.tip * smooth((90 - p.tilt) / 70) * 0.82;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const n = i * stride;
    if (coat && f[n + 3] !== coat - 1) continue;
    const length = f[n + 2] * p.lengthScale;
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
    view.project(x, length * t * (h + bow * (1 - t)), z, out);
    const j = cell(out[0]) + side * cell(out[1]);
    pos[3 * i] = out[0];
    pos[3 * i + 1] = out[1];
    pos[3 * i + 2] = out[2];
    next[i] = head[j];
    head[j] = i;
    if (f[n + 13] * p.density >= f[n + 14]) front[j] = Math.max(front[j], out[2]);
  }
  function visit(x: number, y: number, radius: number, apply: (i: number, d2: number) => void) {
    const left = cell(x - radius),
      right = cell(x + radius),
      bottom = cell(y - radius),
      top = cell(y + radius);
    for (let row = bottom; row <= top; row++)
      for (let col = left; col <= right; col++) {
        const j = row * side + col;
        for (let i = head[j]; i !== -1; i = next[i]) {
          if (pos[3 * i + 2] < front[j] - 0.08) continue;
          const d2 = (pos[3 * i] - x) ** 2 + (pos[3 * i + 1] - y) ** 2;
          if (d2 < radius * radius) apply(i, d2);
        }
      }
  }
  return { ...view, visit };
}
