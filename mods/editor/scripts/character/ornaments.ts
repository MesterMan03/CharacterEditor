import { rod, branch, blade, vanes } from "./extensions.ts";
import { plate, flare, crook, ridges, sail } from "./shellwork.ts";
import { port } from "./display.ts";
import { antenna, beads, coil, glasses, membrane, ring } from "./trims.ts";
import type { Accessory } from "./catalog.ts";
import type { BodyAttachment } from "@mods/fur";
import { clamp, mix } from "../math.ts";
import { combine, matte, metal, plush, tint, velvet, type Builder } from "./geometry.ts";

const tau = Math.PI * 2;
type Point = [number, number];
// Convex or star-shaped enamel charms. Build a rounded, beveled edge and
// a contrasting setting behind the front face from a single outline.
function badge(g: Builder, points: Point[], color: string) {
  const gold = "#ffcd74";
  let prev: number[] = [];
  for (const [scale, z, c, m] of [
    [0, -0.052, tint(gold, 0.63), metal],
    [0.94, -0.047, gold, metal],
    [1, 0.008, gold, metal],
    [0.992, 0.093, gold, metal],
    [0.917, 0.137, gold, metal],
    [0.858, 0.122, color, velvet],
    [0.794, 0.149, color, velvet],
    [0.45, 0.184, tint(color, 1.1), velvet],
    [0, 0.191, color, velvet],
  ] as const) {
    const row = points
      .slice(0, scale ? points.length : 1)
      .map(([x, y]) => g.vertex(scale * x, scale * y, z, c, m));
    if (prev.length) g.band(row, prev);
    prev = row;
  }
}
function charm(g: Builder, color: string, heart: boolean) {
  const points: Point[] = [];
  for (let i = 0; i < 80; i++) {
    const a = (tau * i) / 80;
    if (heart) {
      points.push([
        0.491 * Math.sin(a) ** 3,
        0.054 +
          0.03 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)),
      ]);
    } else {
      const k = Math.floor(i / 8),
        s = i / 8 - k;
      const point = (i: number) => Math.sin((i * tau) / 10) * (i % 2 ? 0.258 : 0.52);
      const top = (i: number) => Math.cos((i * tau) / 10) * (i % 2 ? 0.258 : 0.52);
      points.push([mix(point(k), point(k + 1), s), mix(top(k), top(k + 1), s)]);
    }
  }
  badge(g, points, color);
}
function leaf(g: Builder, x: number, y: number, z: number, w: number, color: string) {
  g.sweep(
    [
      [0, 0, 0.018, 0.018],
      [x * 0.49, y * 0.47, z * 0.55 + 0.099, w, 0.058],
      [x * 0.808, y * 0.86, z * 0.84 + 0.063, w * 0.639, 0.039],
      [x, y, z, 0],
    ],
    (t, l, r) => tint(color, 0.78 + 0.16 * t + 0.11 * r - 0.13 * l),
    plush,
    12,
    13,
  );
}
function bow(g: Builder, color: string) {
  for (const side of [-1, 1]) {
    g.sweep(
      [
        [0, 0.012, 0.009, 0.048],
        [0.121 * side, -0.116, 0.016, 0.082, 0.041],
        [0.18 * side, -0.277, 0.011, 0.128, 0.036],
        [0.275 * side, -0.387, 0.107, 0.124, 0.025],
      ],
      (t) => tint(color, 0.7 + 0.26 * t),
      plush,
      10,
      10,
    );
    g.sweep(
      [
        [0, 0, 0.117, 0.063, 0.071],
        [side * 0.174, 0.019, 0.12, 0.145, 0.112],
        [side * 0.384, 0.063, 0.129, 0.209, 0.142],
        [side * 0.482, 0.074, 0.139, 0.171, 0.118],
        [side * 0.515, 0.085, 0.145, 0],
      ],
      (t, x) => tint(color, 0.767 + 0.191 * t + 0.129 * Math.cos(x * 7.2)),
      plush,
      18,
      19,
    );
    g.sweep(
      [
        [0, 0, 0.14, 0.038],
        [side * 0.207, 0.037, 0.217, 0.063, 0.021],
        [side * 0.361, 0.076, 0.262, 0.032, 0.011],
        [side * 0.467, 0.061, 0.243, 0],
      ],
      tint(color, 1.061),
      velvet,
      9,
      12,
    );
  }
  g.ellipsoid([0, 0.019, 0.152], [0.129, 0.155, 0.151], tint(color, 1.12), velvet, 16, 13);
  g.ellipsoid([0, 0.016, 0.273], [0.083, 0.088, 0.061], "#fdd076", metal);
  g.ellipsoid([0, 0.016, 0.311], [0.056, 0.061, 0.055], combine(color, "#ffddcb", 0.37), velvet);
}
function wing(g: Builder, color: string) {
  const underside = tint(color, 0.79);
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const x = 0.26 + 0.525 * t,
      y = -0.206 + 0.87 * t,
      z = 0.242 + 0.197 * t;
    g.sweep(
      [
        [0, 0, 0.016, 0.064],
        [x * 0.34, y * 0.25 + 0.043, z * 0.38, 0.126, 0.098],
        [x * 0.72, y * 0.675 - 0.041, z * 0.837, 0.104, 0.064],
        [x, y, z, 0],
      ],
      (u) => combine(underside, color, clamp(0.24 + u + t * 0.31)),
      plush,
      11,
      14,
    );
  }
  for (let i = 0; i < 4; i++)
    leaf(
      g,
      0.264 + 0.054 * i,
      -0.158 + 0.169 * i,
      0.371 + 0.042 * i,
      0.095,
      tint(color, 0.93 + 0.032 * i),
    );
  g.sweep(
    [
      [-0.058, 0, -0.11, 0.026],
      [0, 0, 0.094, 0.155],
      [0.089, 0.249, 0.196, 0.177, 0.143],
      [0.366, 0.42, 0.349, 0.113, 0.095],
      [0.579, 0.479, 0.371, 0],
    ],
    color,
    plush,
    13,
    17,
  );
}
function antler(g: Builder, color: string, horn: boolean) {
  const ink = (t: number) => tint(color, 0.579 + 0.49 * t);
  if (horn) {
    g.sweep(
      [
        [0, 0, -0.112, 0.132],
        [0, 0, 0.037, 0.228],
        [0, 0.151, 0.262, 0.18],
        [0.046, 0.36, 0.513, 0.11],
        [0.086, 0.613, 0.634, 0.06],
        [0.071, 0.757, 0.652, 0],
      ],
      (t) => tint(ink(t), 0.971 + 0.047 * Math.cos(t * 16 * Math.PI)),
      velvet,
      17,
      40,
    );
    g.ellipsoid([0, 0, 0.012], [0.235, 0.248, 0.074], "#c5984c", metal);
  } else {
    g.sweep(
      [
        [0, -0.081, -0.114, 0.061],
        [0.044, 0.166, 0.116, 0.102],
        [0.214, 0.401, 0.199, 0.083],
        [0.328, 0.662, 0.229, 0.059],
        [0.342, 0.871, 0.124, 0.034],
        [0.33, 0.996, 0.043, 0],
      ],
      ink,
      matte,
      13,
      19,
    );
    for (let i = 0; i < 3; i++) {
      const x = [0.052, 0.207, 0.311][i],
        y = [0.182, 0.377, 0.594][i],
        d = [-0.21, 0.264, -0.239][i];
      g.sweep(
        [
          [x, y, 0.141, 0.049],
          [x + d * 0.525, y + 0.11, 0.227, 0.061],
          [x + d * 0.863, y + 0.223, 0.31, 0.035],
          [x + d, y + 0.368, 0.336, 0],
        ],
        (t) => ink(0.34 + 0.643 * t),
        matte,
        11,
        15,
      );
    }
  }
}
function bell(g: Builder, color: string) {
  g.ellipsoid([0, -0.068, 0.172], [0.389, 0.39, 0.376], color, metal, 24, 17);
  g.ellipsoid([0, -0.103, 0.17], [0.423, 0.051, 0.401], tint(color, 0.929), metal, 26, 7);
  const ink = tint(color, 0.245);
  for (const x of [-0.134, 0.134])
    g.ellipsoid([x, -0.232, 0.487], [0.05, 0.051, 0.024], ink, matte);
  g.sweep(
    [
      [-0.14, -0.232, 0.482, 0.012],
      [0, -0.247, 0.504, 0.021],
      [0.14, -0.232, 0.482, 0.012],
    ],
    ink,
    matte,
    8,
    9,
  );
  const loop = Array.from({ length: 18 }, (_, i): [number, number, number, number] => [
    0.105 * Math.sin((i * tau) / 17),
    0.361 + 0.111 * Math.cos((i * tau) / 17),
    0.13,
    0.034,
  ]);
  g.sweep(loop, color, metal, 10, 20);
}
export function ornament(g: Builder, d: BodyAttachment, c: string, a: Accessory) {
  switch (d.shape) {
    case "Rod":
      return rod(g, a);
    case "Branch":
      return branch(g, a);
    case "Vaned":
      return vanes(g, a);
    case "Sickle":
    case "Fork":
      return blade(g, a, d.shape === "Fork");
    case "Plate":
      return plate(g, a);
    case "Flare":
      return flare(g, a);
    case "Sweep":
    case "Spur":
      return crook(g, a, d.shape === "Spur");
    case "Spine":
    case "Ridge":
      return ridges(g, a, d.shape === "Spine");
    case "Sail":
    case "Fluke":
      return sail(g, a, d.shape === "Fluke");
    case "Port":
      return port(g, c, a.trim ?? "#77e7ff", a.bend ?? 0);
    case "Spiral":
      return coil(g, a);
    case "Antenna":
    case "Feelers":
      return antenna(g, a, d.shape === "Feelers");
    case "Fan":
    case "Fin":
      return membrane(g, a, d.shape === "Fin");
    case "Glasses":
      return glasses(g, a);
    case "Beads":
      return beads(g, a);
    case "Ring":
      return ring(g, a);
    case "Heart":
      return charm(g, c, true);
    case "Star":
      return charm(g, c, false);
    case "Bow":
      return bow(g, c);
    case "Wing":
      return wing(g, c);
    case "Bell":
      return bell(g, c);
    case "Antler":
    case "Horn":
      return antler(g, c, d.shape === "Horn");
    case "Moon": {
      const path = Array.from({ length: 25 }, (_, i): [number, number, number, number, number] => {
        const a = (i / 24 - 0.5) * Math.PI * 1.43;
        return [
          0.018 - 0.311 * Math.cos(a),
          0.476 * Math.sin(a),
          0.062,
          0.177 * Math.sin((i / 24) * Math.PI) ** 0.89,
          0.104 * Math.sin((i / 24) * Math.PI),
        ];
      });
      g.sweep(path, c, metal, 18, 30);
      // The satellite is set on a small bail behind the crescent.
      g.sweep(
        [
          [-0.196, -0.029, 0.008, 0.043],
          [-0.029, -0.046, -0.006, 0.026],
          [0.131, 0.036, 0.029, 0.041],
        ],
        tint(c, 0.755),
        metal,
      );
      g.ellipsoid([0.139, 0.058, 0.081], [0.108, 0.109, 0.099], "#fff0da", velvet);
      return;
    }
    case "Sprout":
      g.sweep(
        [
          [0, -0.2, -0.102, 0.039],
          [0, -0.08, 0.034, 0.034],
          [0, 0.018, 0.052, 0.023],
        ],
        tint(c, 0.65),
        plush,
      );
      leaf(g, -0.433, 0.262, 0.141, 0.141, tint(c, 0.842));
      leaf(g, 0.427, 0.471, 0.084, 0.158, c);
      return;
    case "Blossom":
      for (let i = 0; i < 6; i++) {
        const a = (tau * i) / 6;
        leaf(g, 0.492 * Math.cos(a), 0.492 * Math.sin(a), 0.16, 0.167, tint(c, 1 - 0.08 * (i % 2)));
      }
      g.ellipsoid([0, 0, 0.156], [0.159, 0.16, 0.126], "#ffd06b", velvet);
      return;
    case "Feather":
      g.sweep(
        [
          [0, -0.114, -0.043, 0.018],
          [0.089, 0.231, 0.094, 0.114, 0.054],
          [0.136, 0.579, 0.122, 0.143, 0.041],
          [0.327, 0.94, 0.112, 0],
        ],
        (t, x) => tint(c, 0.68 + 0.23 * t + 0.11 * x + 0.08 * Math.sin(t * 42 + Math.abs(x) * 2)),
        plush,
        19,
        27,
      );
      g.sweep(
        [
          [0, -0.154, 0.013, 0.021],
          [0.09, 0.234, 0.147, 0.021],
          [0.136, 0.576, 0.169, 0.013],
          [0.278, 0.888, 0.134, 0],
        ],
        tint(c, 1.21),
        velvet,
        8,
        17,
      );
      return;
    case "Tuft":
      g.pile(10);
      for (const side of [-1, 1, 0])
        leaf(
          g,
          0.324 * side,
          0.622 - 0.252 * Math.abs(side),
          0.523 + 0.134 * side,
          0.179,
          tint(c, 1 - 0.091 * side),
        );
      return;
    default: {
      // Vertices share smooth normals within a swatch, split at color seams.
      const cache = new Map<string, number>();
      for (const [a, b, d0, ink] of d.triangles!) {
        const id = (i: number) => {
          const k = i + (ink ?? c);
          if (!cache.has(k)) cache.set(k, g.vertex(...d.vertices![i], ink ?? c, matte));
          return cache.get(k)!;
        };
        g.face(id(a), id(b), id(d0));
      }
    }
  }
}
