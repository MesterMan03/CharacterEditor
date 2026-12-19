import { clamp } from "../math.ts";
import type { Surface } from "./sheet.ts";

// The same indexed triangles drive picking and the depth-tested renderer.
// Bin them once per frozen drag, then solve perspective-correct barycentrics.
export function trianglePicker(
  surface: Pick<Surface, "vertices" | "indices"> | Surface,
  project: (x: number, y: number, z: number) => number[],
  distance: number,
) {
  const { vertices, indices } = surface;
  const points = vertices.map((p) => project(p[0], p[1], p[2]));
  const side = 48;
  const bins: number[][] = Array.from({ length: side * side }, () => []);
  let reach = 0.1;
  for (const p of points) reach = Math.max(reach, Math.abs(p[0]), Math.abs(p[1]));
  const cell = (x: number) => clamp(Math.floor((x / reach + 1) * 0.5 * side), 0, side - 1);
  for (let k = 0; k < indices.length; k += 3) {
    const a = points[indices[k]],
      b = points[indices[k + 1]],
      c = points[indices[k + 2]];
    const x0 = cell(Math.min(a[0], b[0], c[0])),
      x1 = cell(Math.max(a[0], b[0], c[0]));
    const y0 = cell(Math.min(a[1], b[1], c[1])),
      y1 = cell(Math.max(a[1], b[1], c[1]));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) bins[y * side + x].push(k);
  }
  function hit(x: number, y: number, out: number[] = []) {
    let front = -Infinity;
    for (const k of bins[cell(y) * side + cell(x)]) {
      const a = points[indices[k]],
        b = points[indices[k + 1]],
        c = points[indices[k + 2]];
      const bx = b[0] - a[0],
        by = b[1] - a[1],
        cx = c[0] - a[0],
        cy = c[1] - a[1];
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-12) continue;
      const u = ((x - a[0]) * cy - (y - a[1]) * cx) / det;
      const v = (bx * (y - a[1]) - by * (x - a[0])) / det;
      if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
      const i = (1 - u - v) / (distance - a[2]),
        j = u / (distance - b[2]),
        l = v / (distance - c[2]);
      const scale = 1 / (i + j + l),
        depth = distance - scale;
      if (depth <= front) continue;
      front = depth;
      if ("faceU" in surface) {
        out[0] =
          (i * surface.faceU(k, 0) + j * surface.faceU(k, 1) + l * surface.faceU(k, 2)) * scale -
          0.5;
        out[1] =
          (i * surface.faceV(k, 0) + j * surface.faceV(k, 1) + l * surface.faceV(k, 2)) * scale -
          0.5;
      } else {
        out[0] = 0;
        out[1] = 0;
      }
      out[2] = depth;
      out[3] = k;
      out[4] = clamp(j * scale);
      out[5] = Math.min(1 - out[4], clamp(l * scale));
      if ("body" in surface && surface.body) {
        // Keep an exact edge hit on the selected material chart.
        const p = surface.body.net.chart[k / 3],
          u = p % surface.cols,
          v = Math.floor(p / surface.cols);
        out[0] = clamp(out[0], u / surface.cols - 0.5 + 1e-9, (u + 1) / surface.cols - 0.5 - 1e-9);
        out[1] = clamp(
          out[1],
          v / surface.lines - 0.5 + 1e-9,
          (v + 1) / surface.lines - 0.5 - 1e-9,
        );
      }
    }
    return front === -Infinity ? null : out;
  }
  return { points, hit };
}
