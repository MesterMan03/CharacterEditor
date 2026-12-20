import type { Accessory } from "./catalog.ts";
import { mix, smooth } from "../math.ts";
import type { Vec } from "../model/sheet.ts";
import { combine, enamel, matte, velvet, tint, type Builder } from "./geometry.ts";

type Stop = [number, number, number, number, number?];
const tau = Math.PI * 2;
const signed = (a: number, p: number) => Math.sign(a) * Math.abs(a) ** p;
const curve = (a: Accessory) => (a.bend ?? 0) * 0.01;

// A convex, rolled plate. The outer flanges wrap around a limb at full
// curvature. Use the same part with a low curvature for breast and brow.
export function plate(g: Builder, a: Accessory) {
  const n = 48;
  const lip = a.trim ?? tint(a.color, 0.42),
    shade = tint(lip, 0.37);
  const bend = curve(a);
  const theta = 1.043 + 0.554 * bend;
  let previous: number[] = [];
  for (const [r, d, ink, material] of [
    [0, -0.116, shade, matte],
    [0.91, -0.095, shade, matte],
    [0.99, -0.045, shade, matte],
    [1, 0.009, lip, enamel],
    [1, 0.035, lip, enamel],
    [0.978, 0.053, lip, enamel],
    [0.95, 0.062, a.color, enamel],
    [0.913, 0.071, a.color, enamel],
    [0.878, 0.073, tint(a.color, 0.769), enamel],
    [0.867, 0.085, tint(a.color, 0.895), enamel],
    [0.845, 0.102, a.color, enamel],
    [0.72, 0.133, a.color, enamel],
    [0.55, 0.157, a.color, enamel],
    [0.31, 0.179, a.color, enamel],
    [0.16, 0.19, a.color, enamel],
    [0, 0.192, a.color, enamel],
  ] as [number, number, string, number][]) {
    const row = Array.from({ length: r ? n : 1 }, (_, i) => {
      const u = (i * tau) / n,
        t = r * signed(Math.sin(u), 0.69);
      const s = r * signed(Math.cos(u), 0.648);
      const angle = theta * s;
      const x =
        ((0.497 + 0.066 * t - 0.082 * Math.max(0, -t) ** 3) * Math.sin(angle)) / Math.sin(theta);
      const y =
        0.472 * t +
        0.124 * s * s -
        0.094 * r * Math.max(0, -t) -
        0.071 * Math.abs(s) * Math.max(0, t);
      const ridge = 0.067 * (1 - Math.abs(s)) ** 4 * (1 - Math.abs(t) ** 0.493);
      const z = d - (0.397 * (1 - Math.cos(angle))) / Math.sin(theta) - 0.107 * t * t + ridge;
      return g.vertex(
        x,
        y,
        z,
        tint(ink, 0.633 + 0.313 * smooth(0.462 + 1.822 * s) + 0.117 * smooth(t * 3)),
        material,
      );
    });
    if (previous.length) g.band(previous, row);
    previous = row;
  }
}

// A stepped fan of individually bevelled blades. Size across and thickness
// are independent, so it also works as a flat trim or a single long fin.
export function flare(g: Builder, a: Accessory) {
  const v = curve(a),
    n = v < -0.58 ? 1 : v > 0.62 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const u = i / Math.max(1, n - 1),
      t = 0.11 + 0.59 * (1 - u) + 0.36 * v;
    const c = Math.cos(t),
      s = Math.sin(t);
    const length = 0.918 - 0.233 * u;
    const points = [
      [-0.12, -0.115],
      [0.13, -0.126],
      [0.78, -0.085],
      [0.951, -0.023],
      [1.026, 0.041],
      [0.928, 0.078],
      [0.21, 0.161],
      [-0.083, 0.116],
    ];
    let prev: number[] = [];
    for (const [r, depth, color] of [
      [0.85, -0.051, tint(a.color, 0.49)],
      [1, -0.027, a.trim ?? a.color],
      [1, 0.029, a.trim ?? a.color],
      [0.943, 0.053, a.color],
      [0.816, 0.072, a.color],
      [0, 0.082, a.color],
    ] as [number, number, string][]) {
      const row = points.slice(0, r ? points.length : 1).map(([x, y]) => {
        const q = (0.43 + (x - 0.43) * r) * length,
          w = y * r * (n === 1 ? 1.245 : 1);
        return g.vertex(
          c * q - s * w,
          s * q + c * w - u * 0.128,
          depth + 0.024 * u + 0.054 * q * v,
          color,
          enamel,
        );
      });
      if (prev.length) g.band(prev, row);
      prev = row;
    }
  }
}

export function crook(g: Builder, a: Accessory, short: boolean) {
  const v = curve(a),
    outline = short ? 0.213 : 0.151;
  const k = short ? 14 : 42;
  const path: Stop[] = [];
  for (let i = 0; i <= k; i++) {
    const t = i / k;
    const r = outline * (1 - t) ** (short ? 0.67 : 0.82) * (1 + 0.058 * Math.sin(Math.PI * t * 19));
    const x = (short ? 0.308 : 0.192) * t + 0.115 * v * Math.sin(t * Math.PI);
    const y = short ? 0.614 * t : 0.967 * t - 0.244 * v * v * t * t;
    const z = (short ? -0.032 : -0.04) + 0.174 * t - 0.745 * t * t * v;
    path.push([x, y - 0.101, z, r, r * 1.065]);
  }
  g.sweep(
    path,
    (t, x, z) => {
      const tip = smooth((t - 0.665) * 26),
        bands = short ? 0 : smooth((0.048 - Math.abs(t - 0.539)) * 120);
      const c = combine(a.color, a.trim ?? tint(a.color, 0.599), Math.max(tip, bands));
      return tint(c, 0.91 + 0.108 * z + 0.098 * Math.sin(t * 59) - 0.101 * Math.abs(x * z));
    },
    short ? enamel : velvet,
    short ? 8 : 16,
    k * 2,
    [0, 0, 1],
  );
}

export function ridges(g: Builder, a: Accessory, points: boolean) {
  const v = curve(a);
  for (let i = 0; i < 5; i++) {
    const t = i / 4,
      r = 0.118 + 0.045 * Math.sin(t * Math.PI);
    const y = 0.422 - 0.211 * i,
      z = -0.023 - v * (t - 0.5) ** 2;
    const h = (points ? 0.339 : 0.152) * (0.86 + 0.15 * Math.sin(Math.PI * t));
    const p: Stop[] = [
      [0, y, z - 0.076, r * 0.9, 0.136],
      [0, y, z + 0.024, r, 0.17],
      [0, y - 0.061, z + 0.61 * h, r * 0.82, 0.114],
      [0, y - 0.129, z + 0.943 * h, r * 0.485, 0.065],
      [0, y - 0.178, z + h, 0.002],
    ];
    g.sweep(
      p,
      (s, x) => tint(combine(a.color, a.trim ?? a.color, s * s), 0.995 - 0.17 * Math.abs(x)),
      points ? velvet : enamel,
      12,
      12,
      [0, 1, 0],
    );
  }
}

// A sewn, double-sided web between curved fingers. The trailing edge
// hangs under tension at a different depth on each bay. Both surfaces
// meet at every spar, so the membrane stays closed as the wing folds.
export function sail(g: Builder, a: Accessory, tail: boolean) {
  const v = curve(a),
    hem = a.trim ?? tint(a.color, 0.62);
  const root: Vec = [-0.055, -0.055, 0];
  const elbow: Vec = tail ? [0.114, 0.167, 0.013] : [0.278, 0.318, -0.127];
  const wrist: Vec = tail ? [0.09, 0.361, 0.024] : [0.473, 0.554, -0.101];
  const rim: Vec[] = tail
    ? [
        [0.102, 0.045, 0],
        [0.456, 0.156, 0.036],
        [0.754, 0.374, 0.013],
        [0.932, 0.799, 0.032],
      ]
    : [
        [0.028, -0.423, -0.077],
        [0.39, -0.618, -0.242],
        [0.666, -0.645, -0.197],
        [0.89, -0.464, -0.192],
        [1.025, 0.126, -0.063],
      ];
  const deform = ([x, y, z]: Vec): Vec => {
    const distance = Math.hypot(x, y * 0.445),
      angle = v * (0.21 + 1.186 * x);
    return [x * Math.cos(angle), y + 0.08 * distance * v, z - x * Math.sin(angle)];
  };
  const cu = 12,
    cv = 19;
  // Radial seams from the wrist to the outer hem.
  function web(j: number, t: number, u: number, side: number): Vec {
    const p = rim[j],
      q = rim[j + 1];
    const scallop = Math.sin(Math.PI * u);
    const sag = (tail ? 0.17 : 0.184) * scallop * t ** 3;
    const run = t * (1 - sag);
    const x = mix(wrist[0], mix(p[0], q[0], u), run) + 0.046 * t * (1 - t);
    const y = mix(wrist[1], mix(p[1], q[1], u), run) + (0.333 * t * (1 - t) * j) / (rim.length - 2);
    const z =
      mix(wrist[2], mix(p[2], q[2], u), run) + t * scallop * (0.081 - 0.039 * t + side * 0.012);
    return deform([x, y, z]);
  }
  for (let j = 0; j < rim.length - 1; j++) {
    let edge: number[] = [];
    for (const side of [1, -1]) {
      let prev: number[] = [];
      for (let i = 0; i <= cv; i++) {
        const t = i / cv;
        const row = Array.from({ length: i ? cu + 1 : 1 }, (_, k) => {
          const u = k / cu,
            shade = 0.729 + 0.171 * t + 0.138 * Math.sin(Math.PI * u);
          return g.vertex(
            ...web(j, t, u, side),
            tint(combine(a.color, hem, i === cv ? 0.69 : 0.216 * (1 - t)), shade),
            velvet,
          );
        });
        if (i) side > 0 ? g.band(row, prev, false) : g.band(prev, row, false);
        prev = row;
      }
      if (side > 0) edge = prev;
      else g.band(prev, edge, false);
    }
    const border = Array.from({ length: cu + 1 }, (_, i): Stop => [...web(j, 1, i / cu, 0), 0.009]);
    g.sweep(border, hem, velvet, 8, cu);
  }
  for (let j = 0; j < rim.length; j++) {
    const bone = Array.from({ length: 11 }, (_, i): Stop => [
      ...web(Math.min(j, rim.length - 2), i * 0.1, j === rim.length - 1 ? 1 : 0, 0),
      (0.033 + (j === rim.length - 1 ? 0.017 : 0)) * (1 - 0.84 * (i * 0.1) ** 2),
    ]);
    g.sweep(bone, hem, velvet, 10, 20);
  }
  const main: Stop[] = [
    [...deform(root), 0.114],
    [...deform(elbow), 0.055],
    [...deform(wrist), 0.05],
  ];
  if (!tail) {
    const lower: Stop[] = [
      [...deform([-0.072, -0.231, 0.04]), 0.012, 0.012],
      [...deform([-0.01, -0.096, 0.036]), 0.109, 0.078],
      [...deform([0.066, 0.046, 0.014]), 0.127, 0.084],
      [...deform([0.178, 0.202, -0.081]), 0.076, 0.05],
      [...deform(elbow), 0.039, 0.042],
    ];
    g.sweep(lower, (t, _x, z) => tint(hem, 0.911 + 0.083 * t + 0.121 * z), velvet, 16, 19);
  }
  for (let i = 1; i <= 5; i++)
    main.push([...web(rim.length - 2, i * 0.2, 1, 0), 0.055 - i * 0.009]);
  g.sweep(main, hem, velvet, 13, 28);
  if (!tail) {
    const p = deform(wrist);
    g.sweep(
      [
        [...p, 0.054],
        [p[0] + 0.012, p[1] + 0.065, p[2] + 0.025, 0.037],
        [p[0] + 0.034, p[1] + 0.127, p[2] + 0.061, 0.001],
      ],
      hem,
      velvet,
      10,
      10,
    );
  }
  // Fill the triangle bounded by the arm and the innermost finger.
  const path = [root, elbow, wrist, rim[0]];
  for (const s of [-1, 1]) {
    let prev: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const row = Array.from({ length: 13 }, (_, j) => {
        const u = j / 12,
          t = i / 12;
        const p = path[0].map((x, k) =>
          mix(mix(x, path[1][k], t), mix(path[3][k], path[2][k], t), u),
        ) as Vec;
        p[2] += (0.078 + 0.016 * s) * Math.sin(Math.PI * u) * Math.sin(Math.PI * t);
        return g.vertex(...deform(p), tint(a.color, 0.812 + 0.175 * u), velvet);
      });
      if (i) s > 0 ? g.band(prev, row, false) : g.band(row, prev, false);
      prev = row;
    }
  }
}
