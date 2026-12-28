import { clamp } from "../math.ts";
import { dot, sub, type Vec, type Vertex } from "../model/sheet.ts";
import type { DetailMesh } from "./geometry.ts";

// Nearest point on the *triangle*, including its edges. A nearest vertex
// leaves a visible gap on a sparse muzzle, particularly under a whisker.
export function nearest(mesh: DetailMesh, target: Vec, start = 0, end = mesh.indices.length) {
  const { vertices, indices: triangles } = mesh;
  let index = 0,
    u0 = 0,
    v0 = 0,
    face = start;
  let best = Infinity;
  let hit = target;
  function candidate(a: Vertex, u: Vec, t: number, v?: Vec, s = 0, edge = false) {
    const x = a[0] + u[0] * t + (v ? v[0] * s : 0),
      y = a[1] + u[1] * t + (v ? v[1] * s : 0),
      z = a[2] + u[2] * t + (v ? v[2] * s : 0);
    const d = (x - target[0]) ** 2 + (y - target[1]) ** 2 + (z - target[2]) ** 2;
    if (d < best) {
      best = d;
      index = face;
      u0 = edge ? 1 - t : t;
      v0 = edge ? t : s;
      hit = [x, y, z];
    }
  }
  for (let i = start; i < end; i += 3) {
    face = i;
    const a = vertices[triangles[i]],
      b = vertices[triangles[i + 1]],
      c = vertices[triangles[i + 2]];
    let bound = 0;
    for (let k = 0; k < 3; k++) {
      const d = Math.max(
        0,
        Math.min(a[k], b[k], c[k]) - target[k],
        target[k] - Math.max(a[k], b[k], c[k]),
      );
      bound += d * d;
    }
    if (bound >= best) continue;
    const u = sub(b, a),
      v = sub(c, a),
      w = sub(target, a);
    const uu = dot(u, u),
      uv = dot(u, v),
      vv = dot(v, v),
      uw = dot(u, w),
      vw = dot(v, w);
    const det = uu * vv - uv * uv;
    const t = uw * vv - vw * uv,
      s = vw * uu - uw * uv;
    if (det > 1e-21 && t >= 0 && s >= 0 && t + s <= det) candidate(a, u, t / det, v, s / det);
    else {
      candidate(a, u, clamp(uw / (uu || 1)));
      candidate(a, u, 0, v, clamp(vw / (vv || 1)));
      const e = sub(c, b);
      candidate(b, e, clamp(dot(e, sub(target, b)) / (dot(e, e) || 1)), undefined, 0, true);
    }
  }
  return { index, u: u0, v: v0, delta: sub(hit, target) };
}
