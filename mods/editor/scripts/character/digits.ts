import type { MarkDigit } from "./digit-shapes.ts";
import { articulation, rotateNap } from "./articulation.ts";
import type { Body, Profile } from "./catalog.ts";
import {
  builder,
  place,
  plush,
  matte,
  velvet,
  tint,
  combine,
  type Builder,
  type DetailMesh,
} from "./geometry.ts";
import type { Vec } from "../model/sheet.ts";

// One last for the left and right, with an independent finish on each side.
// The palm sockets sit on the tip of the control cage and the sole sockets
// on the floor. All distances below are in fractions of the selected last.
type Last = {
  g: Builder;
  p: Profile;
  ink: string;
  tip: string;
  pad: string;
  count: number;
  spread: number;
  pads: number;
  claw: number;
  nail: string;
};
function last(
  mesh: DetailMesh,
  p: Profile,
  side: number,
  foot: boolean,
  body: Body,
  ink: string,
): Last {
  const q = p.paw!;
  // +Z is the palmar surface in the sewing pattern, -Z in a prone
  // neutral wrist frame. Reflect the full glove (thumb, pads, claws
  // and winding together), then articulate it with the forearm.
  const glove = !foot && q.kind !== "fan" && q.kind !== "split";
  const g = builder(
    mesh,
    place(
      [0, 0, 0],
      [side * p.width * 0.01, 0, 0],
      [0, (foot ? p.depth : p.length) * 0.01, 0],
      [0, 0, (glove ? -1 : 1) * (foot ? p.length : p.depth) * 0.01],
    ),
    side < 0 !== glove,
  );
  const c = q.contrast ?? -1;
  return {
    g,
    p,
    ink,
    tip: c < 0 ? ink : body.colors[c],
    pad: q.padColor ?? body.colors[4],
    count: q.digits ?? 3,
    spread: (q.spread ?? 100) / 100,
    pads: (q.pads ?? 100) / 100,
    claw: q.clawMm / (p.length * 10),
    nail: q.claw,
  };
}
const axis = (i: number, n: number) => (2 * i) / (n - 1) - 1;
const toeWidth = (n: number) => 0.56 / n;
const ends = (u: number) => 1 - 0.105 * u * u;
const cushion = (color: string) => (t: number, x: number, z: number) =>
  tint(color, 0.73 + 0.22 * t + 0.13 * z + 0.07 * (1 - x * x));
const gloss = (color: string) => (t: number) => tint(color, 0.66 + 0.44 * t);

function fan(l: Last, mark: MarkDigit) {
  const { g, p, ink, tip, count, spread } = l;
  // Primary and covert rows overlap like shingles. Increase fan spread
  // without moving the roots away from their contact with the wrist.
  const row = (n: number, layer: number) => {
    for (let i = 0; i < n; i++) {
      const u = axis(i, n),
        len = (1.03 + 0.23 * u - 0.18 * u * u) * (layer ? 0.58 : 1);
      const x0 = -0.22 + 0.295 * u,
        z0 = layer ? 0.22 : 0.01;
      const x1 = x0 + (0.28 + 0.55 * u) * len * spread;
      const y0 = 0.56 + (layer ? 0.27 : 0) + 0.16 * u;
      const y1 = y0 - len - 0.32;
      const w = ((layer ? 0.88 : 1) * 0.92) / n;
      g.pile(Math.min(5, p.pile * 0.6));
      const core = g.sweep(
        [
          [x0, y0, z0, 0.04],
          [x0 * 0.72 + x1 * 0.28, y0 * 0.62 + y1 * 0.38, z0 + 0.05, w, 0.137],
          [x0 * 0.42 + x1 * 0.58, y0 * 0.34 + y1 * 0.66, z0 + 0.088, w * 1.12, 0.126],
          [x0 * 0.11 + x1 * 0.89, y0 * 0.09 + y1 * 0.91, z0 + 0.045, w * 0.72, 0.086],
          [x1, y1, z0 - 0.067, 0],
        ],
        (t, x, z) =>
          tint(layer || t < 0.46 ? ink : tip, 0.73 + 0.12 * z + 0.12 * t + 0.075 * (1 - x * x)),
        plush,
        13,
        16,
      );
      if (layer) mark(core, "cover", core.end, 1 + Math.round((i * (count - 1)) / (n - 1)));
      else mark(core, "feather");
    }
  };
  row(count, 0);
  row(Math.max(3, count - 1), 1);
  g.finish();
}

function split(l: Last, foot: boolean, mark: MarkDigit) {
  const { g, ink, nail, tip, spread, count } = l;
  const n = Math.min(4, count);
  const wall = (t: number, p: number) => Math.sign(t) * Math.abs(t) ** p;
  // A flattened wall turns back under the ground edge. The inner walls
  // of the two lobes leave the cleft visible all the way to the sole.
  for (let i = 0; i < n; i++) {
    const u = axis(i, n),
      r = 0.505 / n,
      x = u * (0.507 - r) * spread;
    const hoof = tip === ink ? nail : tip;
    if (foot) {
      const core = g.ellipsoid(
        [x, 0.39, 0.244],
        [r, 0.426, 0.398],
        (t, lat, z) =>
          tint(hoof, (t < 0.23 ? 0.63 : 0.9) + 0.13 * t + 0.09 * z - 0.055 * Math.abs(lat)),
        velvet,
        24,
        16,
        (a, b, c) => [
          wall(a, 0.524) * (1 - 0.14 * b) + 0.128 * u * c,
          Math.max(-0.893, wall(b, 0.741) - 0.118 * c),
          wall(c, 0.572) - 0.321 * b,
        ],
      );
      mark(core, "hoof");
      g.pile(Math.min(l.p.pile, 7), [u * 0.1, -1, 0.21]);
      g.ellipsoid([x * 0.659, 0.708, 0.012], [r * 1.23, 0.306, 0.316], cushion(ink), plush, 16, 10);
      g.pile(0);
    } else {
      const core = g.ellipsoid(
        [x, 0.138, 0.074],
        [r, 0.526, 0.462],
        cushion(hoof),
        velvet,
        26,
        18,
        (a, b, c) => [
          wall(a, 0.515) * (1 - 0.115 * b) - 0.201 * u * b,
          Math.max(-0.898, wall(b, 0.644) - 0.059 * c),
          wall(c, 0.646) - 0.168 * b,
        ],
      );
      mark(core, "hoof");
      g.pile(Math.min(l.p.pile, 7), [u * 0.1, -1, 0.21]);
      g.ellipsoid([x * 0.576, 0.615, 0], [r * 1.377, 0.327, 0.489], cushion(ink), plush, 16, 10);
      g.pile(0);
    }
  }
  g.finish();
}

function membrane(g: Builder, points: Vec[], foot: boolean, ink: string, mark: MarkDigit) {
  // Sew a thin scalloped web between adjacent long digits.
  const top = foot ? [0, 1, 0] : [0, 0, 1];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const c: Vec = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
    g.pile(0);
    const core = g.ellipsoid(
      c,
      [(b[0] - a[0]) * 0.83, foot ? 0.047 : 0.246, foot ? 0.198 : 0.063],
      cushion(ink),
      matte,
      16,
      8,
      (u, v, w) => [u, v + 0.25 * u * u * top[2], w - 0.18 * u * u * top[1]],
    );
    mark(core, "web", core.end, i);
  }
}

// Bend the completed fingers around the knuckles in physical units. The
// cushions, webbing, nail beds and pile all follow the same circular arc.
function flexDigits(
  mesh: DetailMesh,
  start: number,
  end: number,
  p: Profile,
  long: boolean,
  delta = 0,
) {
  const flex = Math.max(0, Math.min(1.6, (p.paw?.curl ?? 0.48) + delta));
  if (!flex) return;
  const hinge = p.length * 0.0014,
    center = -p.depth * 0.00022;
  const range = hinge + p.length * (long ? 0.00485 : 0.00348);
  const radius = Math.max(range / (flex * 1.04), p.depth * 0.0048);
  for (let i = start; i < end; i++) {
    const v = mesh.vertices[i],
      distance = hinge - v[1];
    if (distance <= 0) continue;
    const angle = Math.min(distance, range) / radius;
    const turn = articulation(0, (-angle * 180) / Math.PI);
    const shift = turn.vector(0, Math.min(0, range - distance), v[2] - center);
    v[1] = hinge - radius * Math.sin(angle) + shift[1];
    v[2] = center - radius * (1 - Math.cos(angle)) + shift[2];
    v[4] = rotateNap(v[4], turn);
    [v[5], v[6], v[7]] = turn.vector(v[5], v[6], v[7]);
  }
}

export function fingers(
  mesh: DetailMesh,
  p: Profile,
  side: number,
  body: Body,
  ink: string,
  mark: MarkDigit,
) {
  const l = last(mesh, p, side, false, body, ink);
  const kind = p.paw!.kind;
  if (kind === "fan") return fan(l, mark);
  if (kind === "split") return split(l, false, mark);
  const joints = [mesh.vertices.length];
  const { g, count, spread, tip, pad, pads, claw, nail } = l;
  const long = kind !== "round",
    web: Vec[] = [];
  const rootWidth = toeWidth(count);
  const fur = Math.min(p.pile * 0.63, long ? 5 : 9);
  const glove = combine(ink, tip, 0.06);
  for (let i = 0; i < count; i++) {
    const u = axis(i, count);
    const x = u * (0.51 - rootWidth) * spread + 0.01;
    const base =
      0.093 * u * u + 0.051 * u - (long ? 0.489 : 0.419) - 0.037 * Math.sin(2.6 * (u + 0.82));
    const y = 0.08 + (base - 0.08) * (p.paw!.lengths?.[i] ?? 100) * 0.01;
    const r = rootWidth * ends(u) * (long ? 0.89 : 1.029);
    const d = long ? 0.182 : 0.234,
      z = long ? 0.017 : 0.034;
    const root = u * (0.47 - rootWidth) * 0.836 - 0.031;
    g.pile(fur);
    const core = g.sweep(
      [
        [root - 0.034, 0.627, -0.012, r * 0.612, d * 0.832],
        [root, 0.308, -0.032, r * 1.05, d * 1.34],
        [x * 0.913, 0.081, z - 0.046, r * 1.077, d * 1.287],
        [x * 0.997, y * 0.496, z + 0.004, r, d * 1.067],
        [x * 0.992, y * 0.84, z + 0.026, r * 0.8, d * 0.86],
        [x * 0.966, y, z + 0.035, 0],
      ],
      (t, lat, z) =>
        tint(t > 0.45 + 0.04 * lat ? tip : glove, 0.91 + 0.11 * z - 0.18 * lat * lat + 0.052 * t),
      plush,
      16,
      19,
    );
    g.pile(0);
    if (pads)
      g.ellipsoid(
        [x * 0.99, y * 0.51, z + d * 0.979],
        [r * 0.667 * pads, (long ? 0.096 : 0.104) * pads, 0.069 * pads],
        cushion(pad),
        velvet,
        15,
        10,
        (a, b, c) => [a + 0.12 * b * u, b, c - 0.16 * b * b],
      );
    const nailStart = mesh.vertices.length;
    if (claw)
      g.sweep(
        [
          [x, y * 0.651, z - 0.057, r * 0.415, r * 0.33],
          [x, y * 0.91, z - 0.061, r * 0.405, r * 0.427],
          [x * 0.977, y - 0.414 * claw, z - 0.031, 0.316 * r],
          [x * 0.95, y - 0.88 * claw, z + 0.065, 0],
        ],
        gloss(nail),
        velvet,
        10,
        9,
      );
    mark(core, "digit", nailStart);
    web.push([x * 0.77, y * 0.08, z]);
    joints.push(mesh.vertices.length);
  }
  if (kind === "web") membrane(g, web, false, tip, mark);
  // Opposed thumb crosses in front of the side seam.
  const r = long ? 0.142 : 0.177;
  const reach = spread * 0.136;
  g.pile(fur);
  const thumb = g.sweep(
    [
      [-0.22, 0.727, 0.015, 0.069],
      [-0.369, 0.558, 0.107, r * 1.1, 0.207],
      [-0.419 - reach, 0.351, 0.189, r * 1.062, 0.204],
      [-0.453 - reach, 0.196, 0.232, r * 0.872, 0.178],
      [-0.401 - reach, 0.095, 0.259, 0],
    ],
    (t, x, z) => tint(t > 0.53 ? tip : ink, 0.85 + 0.16 * z - 0.083 * x * x),
    plush,
    15,
    15,
  );
  g.pile(0);
  if (pads) {
    g.ellipsoid(
      [-0.448 - reach, 0.247, 0.399],
      [r * 0.64 * pads, 0.089 * pads, 0.052 * pads],
      cushion(pad),
      velvet,
      12,
      8,
    );
  }
  mark(thumb, "thumb");
  if (pads) {
    g.ellipsoid(
      [-0.056, 0.344, 0.371],
      [0.24 * pads, 0.173 * pads, 0.131 * pads],
      cushion(pad),
      velvet,
      24,
      14,
      (x, y, z) => [
        x * (1 + 0.17 * y),
        y - 0.31 * x * x - 0.11 * Math.cos(7 * x) * Math.max(0, y),
        z - 0.22 * x * x,
      ],
    );
  }
  g.finish();
  for (let i = 0; i < count; i++)
    flexDigits(mesh, joints[i], joints[i + 1], p, long, p.paw?.curls?.[i]);
  flexDigits(mesh, joints[count], mesh.vertices.length, p, long);
}

export function toes(
  mesh: DetailMesh,
  p: Profile,
  side: number,
  body: Body,
  ink: string,
  mark: MarkDigit,
) {
  const l = last(mesh, p, side, true, body, ink);
  const kind = p.paw!.kind;
  if (kind === "split") return split(l, true, mark);
  const { g, count, spread, tip, pad, pads, claw, nail } = l;
  const long = kind !== "round",
    web: Vec[] = [];
  const rootWidth = toeWidth(count);
  const sole = tint(ink, 0.61);
  g.ellipsoid([0, 0.034, -0.026], [0.425, 0.024, 0.369], sole, matte, 21, 7);
  for (let i = 0; i < count; i++) {
    const u = axis(i, count);
    const x = u * (0.502 - rootWidth) * spread;
    const r = rootWidth * ends(u) * (long ? 0.862 : 1.142);
    const end = (long ? 0.796 : 0.651) - 0.093 * u * u - 0.021 * u;
    const z = 0.31 + (end - 0.31) * (p.paw!.lengths?.[i] ?? 100) * 0.01;
    const h = (long ? 0.221 : 0.342) * ends(u);
    const slope = spread * 0.136 * u;
    g.pile(Math.min(10, p.pile * 0.8), [slope, -0.42, 1]);
    let core: ReturnType<Builder["sweep"]>;
    if (long) {
      core = g.sweep(
        [
          [x * 0.396, 0.447, 0.016, r, 0.173],
          [x * 0.593, 0.359, 0.231, r * 1.21, h * 1.22],
          [x * 0.882, 0.254, z - 0.226, r * 1.058, h],
          [x, 0.217, z - 0.093, r * 0.913, h * 0.87],
          [x + slope * 0.17, 0.155, z - 0.024, r * 0.48, h * 0.53],
          [x + slope * 0.22, 0.133, z, 0],
        ],
        (t, lat, up) => tint(t > 0.34 ? tip : ink, 0.87 + 0.19 * up - 0.145 * lat * lat),
        plush,
        16,
        17,
        [0, 1, 0],
      );
    } else {
      // A long pad bridges the instep and nail. Flatten the sole, then
      // taper the stitched end. The heel disappears inside the shoe.
      const path: [number, number, number, number, number][] = [
        [x * 0.48, 0.474, -0.12, r * 0.69, h * 0.663],
        [x * 0.729, 0.433, 0.11, r * 1.12, h * 1.11],
        [x * 0.922, h + 0.054, z - 0.34, r * 1.095, h * 1.06],
        [x, h + 0.029, z - 0.224, r * 1.031, h],
        [x + slope * 0.091, h * 0.926 + 0.017, z - 0.12, r * 0.935, h * 0.895],
        [x + slope * 0.135, h * 0.886 + 0.017, z - 0.029, r * 0.601, h * 0.607],
        [x + slope * 0.148, h * 0.863 + 0.017, z, 0.001, 0.001],
      ];
      core = g.sweep(
        path,
        (t, a, c) => tint(t > 0.534 ? tip : ink, 0.919 + 0.119 * c - 0.138 * a * a + 0.057 * t),
        plush,
        22,
        23,
        [0, 1, 0],
      );
    }
    g.pile(0);
    if (pads)
      g.ellipsoid(
        [x, 0.023, z - 0.179],
        [r * 0.751 * pads, 0.027, 0.119 * pads],
        pad,
        velvet,
        12,
        7,
      );
    const nailStart = mesh.vertices.length;
    if (claw) {
      const size = r * (long ? 0.604 : 0.529);
      g.sweep(
        [
          [x, 0.249, z - 0.14, size * 0.7],
          [x + slope * 0.14, 0.215, z - 0.05, size, size * 1.16],
          [x + slope * 0.27, 0.172, z - 0.024 + claw * 0.53, size * 0.748, size * 0.821],
          [x + slope * 0.34, 0.086, z - 0.016 + claw * 0.918, size * 0.41],
          [x + slope * 0.35, 0.035, z + claw, 0],
        ],
        gloss(nail),
        velvet,
        12,
        13,
        [0, 1, 0],
      );
    }
    mark(core, "digit", nailStart);
    web.push([x * 0.82, 0.154, z - 0.267]);
  }
  if (kind === "web") membrane(g, web, true, tip, mark);
  g.finish();
}
