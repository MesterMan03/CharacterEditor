import { clamp, mix, smooth } from "../math.ts";
import { cross, sub, unit, type Vec } from "../model/sheet.ts";
import { enamel, luminous, matte, smoked, tint, type Builder } from "./geometry.ts";

// A loft in millimetres parallel to the lower sill. Dimensions measured
// from Freimor's Wolfy forming tool (see docs/studies/README.md).
// Rise above sill, centre depth, half span, cross-section coefficients.
// Squared half span keeps the final section tangent at the apex.
const stations = [
  [0, -143.24, 120.71, -0.319, -0.2786, -0.1948, -0.0391, -0.0379, 0.8156],
  [10, -149.72, 121.1, -0.3364, -0.3034, -0.1834, -0.0441, -0.0348, 0.7842],
  [20, -155.53, 121.37, -0.366, -0.3218, -0.1863, -0.0504, -0.0357, 0.6941],
  [30, -160.63, 121.5, -0.3915, -0.3071, -0.1846, -0.0466, -0.0353, 0.4093],
  [40, -165.17, 121.45, -0.3993, -0.2518, -0.1669, -0.028, -0.0305, -0.1025],
  [47, -168.32, 121.33, -0.3769, -0.1839, -0.1286, -0.0016, -0.0205, -0.7078],
  [53, -170.95, 121.16, -0.365, -0.1562, -0.1146, 0.0101, -0.0181, -0.9235],
  [57.5, -172.6, 122.02, -0.3362, -0.1387, -0.1289, 0.0011, -0.0294, 0.1741],
  [60, -173.29, 121.91, -0.3358, -0.1386, -0.128, 0.002, -0.0294, 0.176],
  [65.5, -173.93, 121.65, -0.3367, -0.1373, -0.1215, 0.0033, -0.0267, 0.1636],
  [72, -172.93, 121.3, -0.3409, -0.1252, -0.1026, 0.006, -0.0178, 0.0785],
  [80, -169.4, 120.79, -0.3431, -0.1054, -0.0596, 0.0067, 0.0008, -0.0848],
  [90, -162.6, 119.95, -0.3475, -0.0822, -0.0052, 0.0049, 0.0225, -0.2657],
  [100, -154.19, 118.77, -0.3574, -0.077, 0.0245, -0.0024, 0.0319, -0.296],
  [110, -144.67, 117.06, -0.3741, -0.0949, 0.0167, -0.0125, 0.0224, -0.169],
  [120, -134.21, 114.68, -0.3714, -0.0896, 0.0144, -0.0089, 0.0151, -0.131],
  [130, -122.93, 111.43, -0.359, -0.0839, 0.0096, -0.0069, 0.0095, -0.0644],
  [140, -110.87, 107.02, -0.3361, -0.0753, 0.0027, -0.0058, 0.0045, -0.0247],
  [155, -91.3, 97.44, -0.273, -0.0472, -0.0008, -0.0029, 0.0021, -0.016],
  [170, -69.83, 82.34, -0.1901, -0.0213, -0.0025, -0.004, -0.001, 0.0133],
  [180, -54.31, 67.29, -0.1231, -0.0047, 0.0045, 0.0019, -0.0001, -0.0109],
  [190, -37.67, 44.19, -0.0265, 0.0163, 0.0276, 0.0065, 0.0108, -0.1172],
  [196.89, -25.5, 0, 0, 0, 0, 0, 0, 0],
].map(([q, y, x, ...c]) => [q, y, x * x, ...c]);
const end = stations.length - 1;
const slopes = stations.map((p, i) => {
  const left = stations[Math.max(0, i - 1)],
    right = stations[Math.min(end, i + 1)];
  return p.map((_, k) => {
    if (i === end && k === 2) return -305;
    if (p[0] === 65.5 && k === 1) return 0;
    return (right[k] - left[k]) / (right[0] - left[0]);
  });
});
function section(v: number) {
  // Tighten the sampling as the last few rings converge.
  const a = clamp((v - 0.8) * 5);
  const level = (v + 0.2 * a * a * (1 - a)) * 196.89;
  let i = 0;
  while (i < end - 1 && stations[i + 1][0] < level) i++;
  const left = stations[i],
    right = stations[i + 1];
  const d = right[0] - left[0],
    t = (level - left[0]) / d;
  const h = t * t * (3 - 2 * t);
  function at(k: number) {
    return (
      mix(left[k], right[k], h) + t * (1 - t) * d * ((1 - t) * slopes[i][k] - t * slopes[i + 1][k])
    );
  }
  return [level, at(1), Math.sqrt(Math.max(0, at(2))), at(3), at(4), at(5), at(6), at(7), at(8)];
}
// In head space the origin sits between the two temple cups. A 22 cm
// unscaled skull gives the tool's actual size. Every head dimension and
// visor adjustment remains live, including a nonuniform depth change.
export function wedgePoint(u: number, v: number): Vec {
  const [q, front, width, a, b, c, d, e4, edge] = section(v);
  const x = u * (1.334 - 0.334 * u * u),
    e = x * x;
  // Chebyshev terms keep a smooth front and a short return at the temple.
  const k = 2 * e - 1,
    k2 = 2 * k * k - 1;
  const curve = a + b * k + c * k2 + d * k * (2 * k2 - 1) + e4 * (2 * k2 * k2 - 1) + edge * e ** 17;
  const y = mix(front, 63.74 - 0.4532 * q, e * (1 + (1 - e) * curve));
  const height = q + 110 + 0.1948 * y;
  return [(width * x) / 110, (height - 202) / 110, (78 - y) / 110];
}
export function wedgeSurface(u: number, v: number, raise: number): Vec {
  const p = wedgePoint(u, v);
  if (!raise) return p;
  const t = clamp(v, 0.0003, 0.9997);
  const across = sub(wedgePoint(u + 0.0002, t), wedgePoint(u - 0.0002, t));
  const up = sub(wedgePoint(u, t + 0.0002), wedgePoint(u, t - 0.0002));
  const n = unit(cross(across, up), [0, 0.8, 0.6]);
  return [p[0] + n[0] * raise, p[1] + n[1] * raise, p[2] + n[2] * raise];
}

export function hardShell(
  g: Builder,
  rim: [number, number][],
  frame: string,
  seam: string,
  light: string,
) {
  // Gasket, painted return, lower jaw and flexible lining. The roll
  // follows the sloping lower edge, then turns back towards the skull.
  let previous: number[] = [];
  for (const [relief, back, low, scale, shade, material] of [
    [0, 0, 0, 1, seam, matte],
    [0.014, 0.004, 0.006, 1, seam, matte],
    [0.019, 0.032, 0.019, 1, seam, enamel],
    [0.036, 0.037, 0.023, 1, tint(frame, 0.84), enamel],
    [0.049, 0.052, 0.041, 1, frame, enamel],
    [0.052, 0.151, 0.114, 1, frame, enamel],
    [0.048, 0.166, 0.13, 1, tint(frame, 0.827), enamel],
    [0.032, 0.177, 0.136, 1, seam, matte],
    [0.025, 0.196, 0.136, 1, seam, matte],
    [0.025, 0.223, 0.147, 0.991, tint(frame, 0.662), enamel],
    [-0.015, 0.288, 0.188, 0.963, tint(frame, 0.61), enamel],
    [-0.052, 0.386, 0.164, 0.881, seam, matte],
    [-0.091, 0.452, 0.037, 0.743, seam, matte],
    [-0.142, 0.566, -0.082, 0.592, seam, matte],
  ] as [number, number, number, number, string, number][]) {
    const row = rim.map(([u, v]) => {
      const [x, y, z] = wedgeSurface(u, v, relief);
      const jaw = 1 - smooth(v * 5.1);
      const side = smooth((Math.abs(u) - 0.586) * 2.415);
      const sink = 1 - scale;
      const under = 1 - side * jaw;
      const forward = z - back * (1 - jaw * 0.485) - sink * (z - 0.462);
      return g.vertex(
        x * scale,
        (y - low * jaw * under + back * 0.212 * (1 - jaw)) * scale,
        forward,
        shade,
        material,
      );
    });
    if (previous.length) g.band(row, previous);
    previous = row;
  }
  // Finish inside the chin, including the underside of the snout.
  const inside = g.vertex(0, -0.531, 0.26, seam, matte);
  g.band([inside], previous);
  for (const side of [-1, 1]) {
    const cy = -0.526,
      cz = -0.012;
    // A rigid folded fairing trails each cup. Its upper blade is split
    // from the lower one with a contrasting reveal between the edges.
    for (let i = 0; i < 2; i++) {
      const tall = i === 0;
      const y = tall ? -0.201 : -0.768;
      const z = tall ? -1.634 : -1.428;
      const skin = tall ? frame : tint(frame, 0.622);
      g.sweep(
        [
          [side * 0.841, cy, cz + 0.266, 0, 0],
          [side * 0.973, y - 0.023, -0.016, 0.196, 0.113],
          [side * 1.031, mix(y, -0.196, 0.441), -0.592, 0.146, 0.099],
          [side * 0.989, mix(y, -0.191, 0.843), z * 0.81, 0.074, 0.048],
          [side * 0.913, tall ? -0.043 : -0.153, z, 0, 0],
        ],
        skin,
        enamel,
        12,
        16,
        [1, 0, 0],
      );
    }
    g.sweep(
      [
        [side * 0.979, cy - 0.01, cz, 0],
        [side * 1.073, cy + 0.12, -0.491, 0.024],
        [side * 1.09, cy + 0.178, -0.791, 0.018],
        [side * 1.026, cy + 0.227, -1.147, 0],
      ],
      light,
      luminous,
      12,
      16,
    );
    const n = 64;
    let prev: number[] = [];
    for (const [radius, depth, color, material] of [
      [0, 0.784, seam, matte],
      [0.389, 0.826, seam, matte],
      [0.487, 1.016, seam, matte],
      [0.49, 1.096, tint(frame, 0.63), enamel],
      [0.482, 1.144, frame, enamel],
      [0.455, 1.177, frame, enamel],
      [0.427, 1.192, tint(frame, 0.863), enamel],
      [0.39, 1.192, seam, matte],
      [0.383, 1.202, seam, matte],
      [0.371, 1.204, light, luminous],
      [0.349, 1.205, light, luminous],
      [0.342, 1.203, seam, matte],
      [0.32, 1.218, seam, enamel],
      [0.283, 1.238, frame, enamel],
      [0.26, 1.246, tint(frame, 0.771), enamel],
      [0.214, 1.234, seam, matte],
      [0.202, 1.238, seam, smoked],
      [0, 1.253, seam, smoked],
    ] as [number, number, string, number][]) {
      const row = Array.from({ length: radius ? n : 1 }, (_, i) => {
        const a = (i * Math.PI * 2) / n;
        const y = cy + radius * Math.cos(a);
        const z = cz + radius * Math.sin(a) * side;
        return g.vertex(side * (depth + 0.126 * (y - cy)), y, z, color, material);
      });
      if (prev.length) g.band(prev, row);
      prev = row;
    }
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const points: [number, number, number, number][] = [];
      for (let j = 0; j <= 4; j++) {
        const d = a + (j * Math.PI) / 14 - 0.428;
        const y = cy + 0.134 * Math.cos(d);
        points.push([side * (1.247 + 0.126 * (y - cy)), y, cz + 0.134 * Math.sin(d), 0.018]);
      }
      g.sweep(points, light, luminous, 8, 7);
    }
  }
}
