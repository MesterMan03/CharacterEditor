import { clamp, mix, smooth } from "../math.ts";
import { combine, matte, metal, plush, tint, velvet, type Builder } from "./geometry.ts";
import type { Accessory } from "./catalog.ts";
import type { Vec } from "../model/sheet.ts";
type Stop = [number, number, number, number];
const tau = 2 * Math.PI;
const curl = (a: Accessory) => (a.bend ?? 0) / 100;

export function coil(g: Builder, a: Accessory) {
  const stops: Stop[] = [
    [-0.162, -0.153, -0.261, 0.003],
    [-0.151, -0.086, -0.191, 0.096],
    [-0.124, -0.026, -0.114, 0.149],
    [-0.077, 0.011, -0.049, 0.177],
    [-0.037, 0.019, 0.004, 0.182],
  ];
  const angle = (0.835 + 0.31 * curl(a)) * tau;
  // Heights of the raised ridges decrease with the growing tip.
  for (let i = 0; i <= 64; i++) {
    const t = i / 64,
      theta = angle * t;
    const r = 0.418 - 0.219 * t;
    const ring = 1 + 0.046 * Math.sin(t * 32 * Math.PI);
    const x = r * Math.sin(theta);
    const y = r * Math.cos(theta) - 0.393;
    const z = 0.044 + 0.588 * t ** 0.815;
    stops.push([x, y, z, 0.184 * ring * (1 - t) ** 0.741]);
  }
  g.sweep(
    stops,
    (t, x) =>
      tint(
        combine(
          a.color,
          a.trim ?? tint(a.color, 0.61),
          Math.max(0.63 * (1 - smooth(t * 3.86)), smooth((t - 0.668) * 2.97)),
        ),
        0.67 + 0.21 * smooth(4 * t) + 0.106 * x + 0.113 * Math.sin(t * 37 * Math.PI) + 0.054 * t,
      ),
    velvet,
    16,
    112,
    [0, 1, 0],
  );
}
export function antenna(g: Builder, a: Accessory, plume: boolean) {
  const v = curl(a),
    w = plume ? 0.068 : 0.024;
  function spine(t: number): Vec {
    const theta = t * (0.764 + v * 1.98);
    const r = 0.309;
    return [
      0.221 * t + 0.091 * Math.sin(4 * t) + r * (1 - Math.cos(theta)),
      0.846 * t + 0.326 * v * Math.sin(Math.PI * t) - 0.881 * Math.max(0, v) * t * t * t,
      -0.088 + 0.352 * t - 0.218 * t * t + 0.117 * Math.sin(theta),
    ];
  }
  g.pile(plume ? 18 : 0);
  g.sweep(
    Array.from({ length: 18 }, (_, i): Stop => [
      ...spine(i / 17),
      w * (1 - (plume ? 0.462 : 0.82) * (i / 17) ** 3),
    ]),
    (t) => combine(a.color, a.trim ?? a.color, t * t),
    plume ? plush : matte,
    13,
    35,
  );
  if (plume)
    for (const side of [-1, 1])
      for (let i = 0; i < 11; i++) {
        const t = 0.16 + i * 0.067;
        const [x, y, z] = spine(t),
          [u, v, b] = spine(t + 0.095);
        const r = 0.095 * Math.sin((t - 0.036) * Math.PI);
        g.sweep(
          [
            [x, y, z, 0.023],
            [u + 0.044 * side, (v + y) * 0.5, b + 0.021, 0.03],
            [u + side * r, v + 0.047, b + 0.018, 0.002],
          ],
          (j) => tint(a.color, 0.769 + 0.293 * j),
          plush,
          7,
          7,
        );
      }
  g.pile(0);
  if (!plume) g.ellipsoid(spine(1), [0.073, 0.089, 0.073], a.trim ?? a.color, velvet, 18, 14);
}

// A shallow double-sided fabric wing with a scalloped hem, a raised
// leading edge and radiating ribs. The same template can be worn as a fin.
export function membrane(g: Builder, a: Accessory, fin: boolean) {
  const spokes = fin ? 4 : 6;
  const n = spokes * 10,
    m = 24;
  const bend = curl(a);
  const dark = a.trim ?? tint(a.color, 0.38);
  const point = (u: number, t: number, side: number): Vec => {
    const scallop = 0.5 + 0.5 * Math.cos(tau * spokes * u);
    const angle = mix(-0.734, 0.507, u);
    const taper = fin ? 0.625 + 0.443 * u : 0.568 + 0.492 * Math.sin(u * 1.86);
    const corner = Math.abs(2 * u - 1);
    const rounding = 1 - (fin ? 0.045 : 0.178) * corner ** 5;
    const r =
      (0.926 + (fin ? 0.044 : 0.025) * scallop - 0.085 * clamp((u - 0.754) * 4)) *
      t *
      taper *
      rounding;
    const x = t * 0.117 + r * Math.cos(angle);
    const y = r * Math.sin(angle) + 0.26 * t * t * bend - 0.091 * t;
    const z =
      0.088 * Math.sin(Math.PI * t) -
      0.052 * t +
      0.165 * bend * t * t +
      0.054 * t * u +
      side *
        (0.002 + 0.027 * Math.sin(t * Math.PI) + 0.002 * scallop) *
        Math.sin(u * Math.PI) ** 0.45;
    return [x, y, z];
  };
  let outer: number[] = [];
  for (const side of [1, -1]) {
    let prev: number[] = [];
    for (let i = 0; i <= m; i++) {
      const t = i / m;
      const row: number[] = [];
      for (let j = 0; j <= (i ? n : 0); j++) {
        const u = j / n;
        const margin = i >= m - 1 || !j || j === n;
        const vein = j % 10 === 0 || i === m - 6;
        const eye =
          !fin && Math.hypot((t - 0.856) * 10, Math.abs(((u * spokes) % 1) - 0.5) * 3.63) < 0.701;
        const ink = tint(
          combine(
            a.color,
            dark,
            margin ? 1 : vein ? 0.439 : eye ? 0.079 : 0.525 * smooth((0.575 - t) * 2),
          ),
          0.827 + 0.133 * t + 0.049 * Math.sin(u * tau * spokes) + (eye ? 0.366 : 0),
        );
        row.push(g.vertex(...point(u, t, side), ink, velvet));
      }
      if (i) {
        if (side > 0) g.band(row, prev, false);
        else g.band(prev, row, false);
      }
      prev = row;
    }
    if (side > 0) outer = prev;
    else g.band(prev, outer, false);
  }
  g.sweep(
    Array.from({ length: 10 }, (_, i): Stop => [
      ...point(1, i / 9, 1),
      0.035 * (1 - (0.77 * i) / 9),
    ]),
    dark,
    velvet,
    9,
    16,
  );
}

export function glasses(g: Builder, a: Accessory) {
  const square = 0.674 - curl(a) * 0.33;
  const bend = (v: number) => Math.sign(v) * Math.abs(v) ** square;
  for (const s of [-1, 1]) {
    const x = s * 0.272;
    const frame = Array.from({ length: 49 }, (_, i): Stop => {
      const t = (tau * i) / 48,
        dx = bend(Math.sin(t)),
        dy = bend(Math.cos(t));
      const u = x + dx * 0.224;
      return [
        u,
        0.022 + dy * 0.193 + 0.021 * dx * s,
        0.095 - 0.356 * u * u,
        0.016 + 0.007 * clamp(dy),
      ];
    });
    g.sweep(frame, a.color, velvet, 10, 52);
    g.sweep(
      [
        [s * 0.487, 0.113, 0.001, 0.024],
        [s * 0.549, 0.1, -0.027, 0.023],
        [s * 0.587, 0.067, -0.209, 0.017],
        [s * 0.592, 0.018, -0.53, 0.014],
        [s * 0.586, -0.056, -0.614, 0.009],
      ],
      a.color,
      velvet,
      9,
      15,
    );
    g.ellipsoid([s * 0.51, 0.113, 0.006], [0.019, 0.011, 0.007], a.trim ?? "#d99f55", metal, 9, 7);
  }
  g.sweep(
    [
      [-0.064, 0.049, 0.089, 0.017],
      [0, 0.068, 0.117, 0.017],
      [0.064, 0.049, 0.089, 0.017],
    ],
    a.color,
    velvet,
    10,
    12,
  );
}

export function beads(g: Builder, a: Accessory) {
  const offset = curl(a) * 0.21;
  const color = a.trim ?? "#eed292";
  const point = (t: number): Vec => [
    0.431 * Math.sin(t),
    (0.265 + offset) * (1 - Math.cos(t)) + 0.087 * Math.sin(t) ** 2,
    0.077 - 0.437 * (1 - Math.cos(t)),
  ];
  g.sweep(
    Array.from({ length: 21 }, (_, i): Stop => [...point((i / 10 - 1) * Math.PI), 0.028]),
    color,
    velvet,
    8,
    36,
  );
  for (let i = -5; i < 5; i++) {
    const t = (i * Math.PI) / 5,
      p = point(t);
    const r = 0.097 + 0.062 * Math.cos((i * Math.PI) / 5);
    const c = Math.cos(t),
      s = Math.sin(t);
    // Fluted beads with a narrow polished shoulder and brass cord ends.
    g.ellipsoid(
      p,
      [r, r, r],
      (u, x, z) => tint(a.color, 0.818 + 0.263 * u + 0.175 * z + 0.145 * Math.cos(x * 19)),
      velvet,
      c > 0 ? 36 : 26,
      c > 0 ? 20 : 14,
      (x, y, z) => {
        const k = 1 + 0.043 * Math.cos(x * 19);
        return [x * c + z * s * k, y * k, z * c * k - x * s];
      },
    );
    const h = point(t + Math.PI / 10);
    g.ellipsoid(h, [0.046, 0.044, 0.047], color, metal, 12, 9);
  }
}
export function ring(g: Builder, a: Accessory) {
  g.sweep(
    Array.from({ length: 49 }, (_, i): Stop => {
      const t = (i * tau) / 48;
      return [0.456 * Math.cos(t), -0.449 + 0.457 * Math.sin(t), 0.047, 0.063 + 0.029 * curl(a)];
    }),
    a.color,
    metal,
    12,
    48,
  );
}
