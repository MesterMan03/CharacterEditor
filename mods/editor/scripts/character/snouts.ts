import type { Body } from "./catalog.ts";
import { clamp, mix, smooth } from "../math.ts";
import { combine, plush, matte, velvet, tint, type Builder } from "./geometry.ts";
import { snout } from "./padding.ts";

// Each row gives distance from the head centre, half width, lower and
// upper contours. The narrowing seam is shared between the two jaw panels.
type Section = [z: number, r: number, low: number, high: number];
function interpolate(rows: Section[], u: number) {
  const v = clamp(u) * (rows.length - 1),
    k = Math.min(rows.length - 2, Math.floor(v)),
    s = v - k;
  const a = rows[k],
    b = rows[k + 1],
    p = rows[Math.max(0, k - 1)],
    q = rows[Math.min(rows.length - 1, k + 2)];
  return a.map(
    (x, i) =>
      mix(x, b[i], smooth(s)) + 0.5 * s * (1 - s) * ((b[i] - p[i]) * (1 - s) - (q[i] - x) * s),
  );
}
const longUpper: Section[] = [
  [0.439, 0.176, -0.621, -0.355],
  [0.697, 0.453, -0.469, -0.157],
  [0.846, 0.488, -0.527, -0.087],
  [1, 0.402, -0.591, -0.029],
  [1.149, 0.399, -0.654, -0.063],
  [1.309, 0.391, -0.684, -0.105],
  [1.442, 0.422, -0.721, -0.131],
  [1.567, 0.402, -0.733, -0.158],
  [1.657, 0.363, -0.717, -0.193],
  [1.741, 0.247, -0.632, -0.317],
  [1.764, 0, -0.504, -0.504],
];
const longLower: Section[] = [
  [0.266, 0.257, -0.877, -0.48],
  [0.572, 0.432, -0.916, -0.445],
  [0.756, 0.423, -0.868, -0.462],
  [0.988, 0.339, -0.871, -0.581],
  [1.198, 0.261, -0.919, -0.644],
  [1.353, 0.231, -0.928, -0.686],
  [1.478, 0.167, -0.899, -0.732],
  [1.553, 0.083, -0.862, -0.766],
  [1.567, 0, -0.813, -0.813],
];
const shortUpper: Section[] = [
  [0.586, 0.213, -0.589, -0.336],
  [0.835, 0.363, -0.558, -0.142],
  [1.009, 0.353, -0.561, -0.062],
  [1.147, 0.345, -0.572, -0.141],
  [1.267, 0.404, -0.632, -0.196],
  [1.353, 0.445, -0.663, -0.231],
  [1.409, 0.416, -0.635, -0.289],
  [1.46, 0.309, -0.585, -0.338],
  [1.491, 0, -0.476, -0.476],
];
const shortLower: Section[] = [
  [0.524, 0.229, -0.839, -0.506],
  [0.87, 0.347, -0.881, -0.438],
  [1.087, 0.386, -0.799, -0.512],
  [1.231, 0.358, -0.759, -0.552],
  [1.319, 0.254, -0.716, -0.583],
  [1.367, 0, -0.653, -0.653],
];

// A separate flexible lining closes the mouth as its ends sweep back. The
// tongue rests on the bottom piece and the upper pads occlude its margins.
export function paddedMuzzle(g: Builder, b: Body) {
  const f = b.face,
    [coat, bib] = b.colors;
  const { small, gap } = snout(f);
  const open = gap > 0.01,
    smile = f.mouth === 0 ? 0.056 : f.mouth === 3 ? -0.064 : 0;
  const gape = small ? gap * 0.81 : gap - 0.073;
  function panel(rows: Section[], upper: boolean, inside = false) {
    const steps = (rows.length - 1) * 4,
      n = 44;
    let last: number[] = [];
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      let [z, r, low, high] = interpolate(rows, t);
      const span = smooth((z - 0.734) / 0.657);
      const curve = smile * smooth((1.36 - z) * 2.8);
      if (upper) {
        low += curve + (open ? 0.013 * span : 0);
        if (!open && !small) low -= 0.029 * span;
      } else {
        high += curve;
        high -= span * gape;
        low -= span * gape * 0.653;
      }
      if (inside) {
        const [, , floor] = interpolate(small ? shortUpper : longUpper, t);
        low = high - 0.046;
        high = Math.max(high + 0.009, floor + 0.044 + curve);
        r *= 0.885;
        z -= 0.027;
      }
      const row: number[] = [];
      for (let k = 0; k < (j === steps ? 1 : n); k++) {
        const a = (k * 2 * Math.PI) / n,
          s = Math.sin(a),
          c = Math.cos(a);
        const dx = Math.sign(s) * Math.pow(Math.abs(s), 0.843);
        const dy = Math.sign(c) * Math.pow(Math.abs(c), 0.86);
        const x = r * dx * (1 - (upper ? 0.128 : 0.073) * c);
        const seam = Math.exp(-x * x * 193) * span;
        const y =
          mix(low, high, 0.5 + 0.5 * dy) +
          (upper ? 0.091 * seam * smooth((0.19 - c) * 1.5) : 0.078 * dx * dx * span);
        const zz = z - (upper ? 0.09 * seam * smooth((z - 1.174) * 3.1) : 0);
        const boundary =
          (small ? -0.358 : -0.434) + 0.265 * Math.abs(x) + 0.064 * smooth((1.147 - z) * 4.53);
        const white = upper ? smooth((boundary - y) * 34 + 0.5) : 1;
        const color = tint(
          combine(coat, bib, white),
          (0.902 + 0.093 * (0.5 + 0.5 * c)) * (1 - 0.152 * seam * white),
        );
        if (!inside)
          g.pile((small ? 5 : 4) * (1 - 0.49 * span), [x * 2.13, -0.679, -0.883 + 1.414 * span]);
        row.push(g.vertex(x, y, zz, inside ? "#371822" : color, inside ? matte : plush));
      }
      if (j) g.band(row, last);
      last = row;
    }
  }
  g.region("mouth");
  panel(small ? shortLower : longLower, false);
  g.region("muzzle");
  panel(small ? shortUpper : longUpper, true);
  g.region("mouth");
  g.pile(0);
  if (open) {
    panel(small ? shortLower : longLower, false, true);
    const z = small ? 1.306 : 1.444;
    g.ellipsoid(
      [0, (small ? -0.619 : -0.718) - gape * 0.47, z],
      [small ? 0.258 : 0.182, 0.058 + gap * 0.188, 0.118],
      "#4b1725",
      matte,
      20,
      13,
    );
  }
  // Stitching on the line where the jaw padding meets the cheek.
  if (!open)
    for (const side of [-1, 1]) {
      const base = small ? -0.612 : -0.741;
      g.sweep(
        (small
          ? [
              [0.026, base - 0.035, 1.444, 0.007],
              [0.167, base - 0.039, 1.412, 0.012],
              [0.274, base - 0.013, 1.358, 0.009],
              [0.319, base + 0.042 + smile, 1.158, 0],
            ]
          : [
              [0.124, base - 0.007, 1.526, 0.006],
              [0.212, base - 0.006, 1.453, 0.014],
              [0.295, base + 0.027, 1.237, 0.017],
              [0.366, base + 0.102 + smile * 0.7, 1.048, 0.015],
              [0.404, base + 0.161 + smile, 0.889, 0],
            ]
        ).map(([x, y, z, r]) => [side * x, y, z, r]),
        "#382126",
        matte,
        8,
        16,
      );
    }
  padNose(g, b);
  return { gap, small, gape };
}
import { sculptedNose } from "./nose.ts";
export function padNose(g: Builder, b: Body) {
  g.region("nose");
  const f = b.face,
    { small, w, nose } = snout(f);
  g.pile(0);
  // Squashed triangular foam nose. The rounded top meets the bridge while
  // the underside meets the division between the two white lobes.
  const c = f.nose === 2 ? "#ec805e" : "#281d21";
  const a = f.nose === 1 ? 0.152 : w;
  const nz = small ? 1.377 : 1.692;
  if (f.nose >= 3) return sculptedNose(g, f, nose, nz, w);
  g.ellipsoid(
    [0, nose, nz],
    [a, small ? 0.118 : 0.167, small ? 0.134 : 0.209],
    (t) => combine(c, tint(c, 0.636), smooth((0.614 - t) * 1.63)),
    velvet,
    36,
    22,
    (x, y, z) => [
      x * (1 + (small ? 0.777 : 0.426) * y),
      y - 0.117 * (1 - y * y) + 0.081 * x * x,
      z + 0.149 * y,
    ],
  );
  if (f.nose !== 2)
    for (const s of [-1, 1]) {
      g.ellipsoid(
        [s * a * 0.617, nose - 0.002, nz + (small ? 0.101 : 0.159)],
        [a * 0.138, 0.014, 0.013],
        tint(c, 0.459),
        matte,
        11,
        7,
        (x, y, z) => [x, y + 0.43 * x * s, z - 0.348 * x * s],
      );
    }
}
