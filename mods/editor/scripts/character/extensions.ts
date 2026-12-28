import type { Accessory } from "./catalog.ts";
import { mix, smooth } from "../math.ts";
import { combine, plush, tint, type Builder } from "./geometry.ts";
type Ring = [number, number, number, number, number?];

// Rounded stuffed extensions with contrast cuffs. The end may be
// left straight, bowed forward, or swept behind its support.
export function rod(g: Builder, a: Accessory) {
  const b = (a.bend ?? 0) / 100;
  const path: Ring[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24,
      x = 0.078 * t + 0.246 * t * t * b;
    const r =
      (0.183 - 0.037 * Math.sin(t * 5.45) + 0.012 * Math.cos(4 * Math.PI * t)) *
      (t > 0.78 ? Math.sqrt(Math.max(0, 1 - ((t - 0.78) / 0.22) ** 2)) : 1);
    path.push([
      x,
      t - 0.129 - 0.111 * b * b * t * t,
      -0.067 - 0.074 * t - 0.281 * b * t * t,
      r,
      r * 0.936,
    ]);
  }
  g.pile(5);
  g.sweep(
    path,
    (t, x, z) =>
      tint(
        t > 0.393 + 0.028 * x && t < 0.655 + 0.013 * x ? (a.trim ?? tint(a.color, 0.51)) : a.color,
        0.82 + 0.21 * t + 0.091 * z - 0.075 * x * x,
      ),
    plush,
    16,
    48,
  );
  g.pile(0);
}

// A beam with separate tapered tines. The curvature control adjusts both
// the rake and the spacing, while the paired mounting reflects chirality.
export function branch(g: Builder, a: Accessory) {
  const k = (a.bend ?? 0) / 100,
    tip = a.trim ?? tint(a.color, 1.22);
  // Lift out of a rounded burr before sweeping away from the crown.
  const x = (t: number) => 0.838 * t + 0.094 * k * t * t - 0.016 * Math.sin(7.5 * t);
  const y = (t: number) => 0.325 * t + 0.34 * t ** 4 + 0.058 * Math.sin(t * 5.7) - 0.011;
  const z = (t: number) => -0.038 - 0.268 * t * t * k - 0.061 * Math.sin(t * 3.86);
  const beam: Ring[] = [];
  const ink = (t: number, u: number, v: number) =>
    tint(
      combine(a.color, tip, smooth((t - 0.639) * 2.77)),
      0.93 + 0.238 * t + 0.127 * v - 0.146 * u * u + 0.049 * Math.sin(17 * u + 2.7 * t),
    );
  for (let i = 0; i <= 24; i++) {
    const t = i / 24,
      r =
        (0.072 -
          0.039 * t +
          0.004 * Math.cos(t * 22) +
          0.021 * Math.exp(-(((t - 0.048) * 18) ** 2))) *
        Math.sqrt(Math.min(1, 4.8 * (1 - t)));
    beam.push([x(t), y(t), z(t), r]);
  }
  g.pile(4);
  g.sweep(beam, ink, plush, 15, 44);
  g.sweep(
    [
      [-0.037, -0.062, -0.086, 0.051],
      [-0.011, -0.021, -0.047, 0.109],
      [0.002, -0.004, -0.029, 0.114],
      [0.026, 0.022, -0.032, 0.081],
    ],
    (t, x, z) => tint(ink(0, x, z), 0.83 + 0.38 * Math.sin(t * 3.14) + 0.084 * Math.cos(21 * x)),
    plush,
    19,
    10,
  );
  for (const [t, h, dx, dz] of [
    [0.187, 0.243, -0.128, 0.165],
    [0.452, 0.366, -0.119, 0.131],
    [0.707, 0.353, -0.036, -0.081],
  ]) {
    const c = x(t),
      d = y(t),
      w = z(t),
      m = dx + 0.071 * k;
    g.sweep(
      [
        [c - 0.017, d - 0.024, w, 0.028],
        [c, d + 0.018, w, 0.064],
        [c + m * 0.454 - 0.014, d + h * 0.33, w + dz * 0.31, 0.049],
        [c + m * 0.99 - 0.017, d + h * 0.67, w + dz * 0.71, 0.036],
        [c + m - 0.007, d + h * 0.913, w + dz * 0.975, 0.021],
        [c + m + 0.004, d + h, w + dz, 0],
      ],
      ink,
      plush,
      13,
      22,
    );
  }
  g.pile(0);
}

// Taper the trailing side of one or two curved fins. Color bands follow
// the length along the blade even when its width or sweep changes.
export function blade(g: Builder, a: Accessory, fork: boolean) {
  const b = (a.bend ?? 0) / 100;
  const trim = a.trim ?? tint(a.color, 0.724);
  for (const side of fork ? [1, -1] : [1]) {
    const stops: Ring[] = [],
      scale = side === 1 ? 1 : 0.732;
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const r = fork
        ? 0.235 * (1 - t) ** 0.675 * (0.92 + 0.113 * Math.cos(t * 6))
        : 0.441 * (1 - t) ** 1.044;
      const x = (fork ? 0.467 : 0.378) * t + 0.268 * t * t * (b + 0.27) - 0.037;
      const y = scale * (t - 0.055 - 0.171 * t * t * b * b) * side;
      stops.push([x, y, 0.045 * Math.sin(t * Math.PI) - 0.043, r, r * 0.25]);
    }
    g.pile(5);
    g.sweep(
      stops,
      (t, x, v) => {
        const band = fork
          ? Math.max(
              smooth((t - 0.728 + 0.057 * x) * 30),
              smooth((0.046 - Math.abs(t - 0.539 + 0.038 * x)) * 27),
            )
          : smooth((t - 0.759 + 0.114 * x) * 18);
        return tint(combine(a.color, trim, band), 0.751 + 0.249 * Math.abs(v) + 0.052 * t);
      },
      plush,
      20,
      45,
    );
    g.pile(0);
  }
}

// Overlapping primaries on a bent arm, with shorter inset coverts and
// a piped leading edge. The bend control folds both rows together.
export function vanes(g: Builder, a: Accessory) {
  const b = (a.bend ?? 0) / 100,
    trim = a.trim ?? tint(a.color, 0.55);
  const arch = (x: number) => 0.584 * Math.sin(2.42 * x) - 0.049;
  const bend = (x: number) => -0.115 * Math.sin(3.1 * x) - 0.515 * b * x * x;
  const path: Ring[] = [];
  g.pile(8);
  for (let i = 0; i <= 18; i++) {
    const t = i / 18,
      x = 0.852 * t;
    path.push([
      x,
      arch(x),
      bend(x),
      (0.092 + 0.053 * Math.sin(t * 5.35)) * Math.sqrt(Math.min(1, 5 * (1 - t))),
    ]);
  }
  g.sweep(path, (t, _u, v) => tint(trim, 0.89 + 0.114 * v + 0.105 * t), plush, 16, 33);
  for (const row of [0, 1]) {
    const count = row ? 10 : 12;
    for (let i = count - 1; i >= 0; i--) {
      const t = i / (count - 1),
        x = 0.048 + 0.707 * t;
      const X = mix(x, 0.167 + 1.068 * t, row ? 0.539 : 1);
      const y = arch(x) + 0.041 * row;
      const Y = mix(
        y,
        -0.493 + 0.782 * t - 0.363 * Math.sin(t * 3.1) - 0.497 * b * (1 - 0.82 * t),
        row ? 0.523 : 1,
      );
      const z = bend(x) + 0.078 * row - 0.091 * t;
      const r = (row ? 0.12 : 0.115) * (1 - 0.24 * t + 0.067 * Math.sin(t * Math.PI));
      const feather: Ring[] = [];
      for (let j = 0; j <= 12; j++) {
        const f = j / 12;
        const w = r * Math.sin(Math.PI * (0.18 + 0.82 * f)) ** 0.683;
        feather.push([
          mix(x, X, f) - 0.057 * Math.sin(Math.PI * f),
          mix(y, Y, f) + 0.104 * t * Math.sin(Math.PI * f),
          z + 0.152 * Math.sin(3.1 * f) - 0.291 * b * f * t + 0.023 * Math.cos(t * 6),
          w,
          w * 0.434,
        ]);
      }
      g.pile(row ? 6 : 3);
      g.sweep(
        feather,
        (f, u, v) => {
          const bar = smooth(
            (0.071 - Math.abs(f - 0.76 + 0.041 * u + 0.061 * Math.cos(t * 13.25))) * 38,
          );
          const ink = row
            ? combine(trim, a.color, smooth((f - 0.69) * 7.17))
            : combine(a.color, trim, bar);
          return tint(
            ink,
            0.745 + 0.181 * Math.abs(v) + 0.093 * f + 0.108 * Math.exp(-133 * u * u),
          );
        },
        plush,
        11,
        22,
      );
    }
  }
  g.pile(0);
}
