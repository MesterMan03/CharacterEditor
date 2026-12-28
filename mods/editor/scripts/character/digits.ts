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
import { clamp, smooth } from "../math.ts";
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

// Intersect the actual cutting pattern before curling the digit. The palm
// faces -Z and the sole -Y. A single fixed height leaves small pads either
// suspended above a narrow toe or completely buried in a wider one.
function padSeat(
  mesh: DetailMesh,
  first: number,
  p: Profile,
  side: number,
  foot: boolean,
  x: number,
  y: number,
) {
  const u = side * p.width * 0.01,
    v = p.length * 0.01;
  const { indices, vertices } = mesh;
  const a = foot ? 2 : 1,
    depth = foot ? 1 : 2;
  const tx = x * u,
    ty = y * v;
  let best = Infinity,
    front = Infinity;
  let sx = x,
    sy = y;
  const consider = (px: number, py: number, pz: number) => {
    const d = (px - tx) ** 2 + (py - ty) ** 2;
    if (d > best + 1e-14 || (d >= best - 1e-14 && pz >= front)) return;
    best = d;
    front = pz;
    sx = px / u;
    sy = py / v;
  };
  for (let i = first; i < indices.length; i += 3) {
    const l = vertices[indices[i]],
      r = vertices[indices[i + 1]],
      t = vertices[indices[i + 2]];
    const rx = r[0] - l[0],
      ry = r[a] - l[a],
      ux = t[0] - l[0],
      uy = t[a] - l[a];
    const det = rx * uy - ry * ux;
    const dx = tx - l[0],
      dy = ty - l[a];
    const f = (dx * uy - dy * ux) / det,
      g = (dy * rx - dx * ry) / det;
    if (Math.abs(det) > 1e-16 && f >= 0 && g >= 0 && f + g <= 1) {
      consider(tx, ty, l[depth] + f * (r[depth] - l[depth]) + g * (t[depth] - l[depth]));
    } else if (best > 0) {
      // A wide splay can put the requested centre past the outer edge.
      for (let j = 0; j < 3; j++) {
        const a0 = vertices[indices[i + j]],
          a1 = vertices[indices[i + ((j + 1) % 3)]];
        const dx = a1[0] - a0[0],
          dy = a1[a] - a0[a];
        const k = clamp(((tx - a0[0]) * dx + (ty - a0[a]) * dy) / (dx * dx + dy * dy || 1));
        consider(a0[0] + k * dx, a0[a] + k * dy, a0[depth] + k * (a1[depth] - a0[depth]));
      }
    }
  }
  return [sx, sy, (front * (foot ? 1 : -1) * 100) / p.depth] as Vec;
}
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
    const first = mesh.indices.length;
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
    if (pads) {
      const [px, py, top] = padSeat(mesh, first, p, side, false, x * 0.99, y * 0.53);
      // Rounded bean with a lowered lip where it meets the fur. Stretch
      // along the digit and bank the outer pads toward the palm centre.
      const rise = (long ? 0.078 : 0.097) * Math.min(1.09, pads);
      const length = (long ? 0.104 : 0.118) * pads * clamp((-y + 0.12) * 2, 0.68, 1.14);
      g.ellipsoid(
        [px, py, top - rise * 0.119],
        [r * 0.717 * pads, length, rise],
        (t, x, z) => tint(pad, 0.78 + 0.148 * t + 0.101 * z + 0.052 * (1 - x * x)),
        velvet,
        20,
        13,
        (a, b, c) => [
          a * (1 - 0.137 * b) + 0.167 * b * u,
          b - 0.064 * a * a,
          c - 0.271 * b * b - 0.061 * a * a,
        ],
      );
    }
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
  const thumbStart = mesh.indices.length;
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
      padSeat(mesh, thumbStart, p, side, false, -0.448 - reach, 0.249),
      [r * 0.683 * pads, 0.109 * pads, 0.074 * pads],
      cushion(pad),
      velvet,
      12,
      8,
    );
  }
  mark(thumb, "thumb");
  // Sew one broad cushion across the knuckles. It bridges the webs
  // even when adjacent fingers have different lengths and flexion.
  const padStart = mesh.indices.length;
  g.pile(fur, [0, -1, -0.61]);
  g.ellipsoid(
    [-0.031, 0.333, 0.07],
    [0.432, 0.361, 0.302],
    cushion(glove),
    plush,
    26,
    16,
    (x, y, z) => [x * (1 - 0.14 * y), y - 0.083 * x, z + 0.184 * x * x - 0.068 * y],
  );
  g.pile(0);
  if (pads) {
    const [x0, y0, height] = padSeat(mesh, padStart, p, side, false, -0.052, 0.342);
    g.ellipsoid(
      [x0, y0, height - 0.024 * pads],
      [0.252 * pads, 0.188 * pads, 0.139 * pads],
      cushion(pad),
      velvet,
      36,
      19,
      (x, y, z) => {
        const lobes = Math.cos(x * 7.42);
        return [
          x * (1 + 0.234 * y),
          y - 0.37 * x * x - 0.164 * lobes * Math.max(0, y),
          z - 0.23 * x * x - 0.13 * y * y - 0.084 * lobes * smooth(y * 2),
        ];
      },
    );
  }
  g.finish();
  for (let i = 0; i < count; i++)
    flexDigits(mesh, joints[i], joints[i + 1], p, long, p.paw?.curls?.[i]);
  flexDigits(mesh, joints[count], mesh.vertices.length, p, long);
}

// A continuous rubber edge under a custom shoe. Find a convex footprint
// from the actual toes so the binding follows independent length and spread
// edits. Round the corners and bevel the top and bottom as one closed mesh.
function bindSole(g: Builder, footprint: number[][], ink: string, pads: number) {
  function half(points: number[][]) {
    const line: number[][] = [];
    for (const p of points) {
      while (line.length >= 2) {
        const a = line.at(-2)!,
          b = line.at(-1)!;
        if ((b[0] - a[0]) * (p[1] - b[1]) > (b[1] - a[1]) * (p[0] - b[0])) break;
        line.pop();
      }
      line.push(p);
    }
    line.pop();
    return line;
  }
  footprint.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const hull = half(footprint).concat(half(footprint.reverse())).reverse();
  const rim = hull.flatMap(([x, z], i) => {
    const [u, v] = hull[(i + 1) % hull.length];
    return [
      [0.81 * x + 0.19 * u, 0.81 * z + 0.19 * v],
      [0.19 * x + 0.81 * u, 0.19 * z + 0.81 * v],
    ];
  });
  const rubber = combine("#201d2c", ink, 0.049);
  let prev = [g.vertex(0, -0.01, 0, rubber, matte)];
  for (const [y, w, light] of [
    [-0.01, 0.944, 0.91],
    [-0.009, 0.993, 0.77],
    [0.007, 1, 1.32],
    [0.036, 1, 1.08],
    [0.049, 0.992, 0.74],
    [0.054, 0.993, 0.73],
    [0.063, 1, 1.66],
    [0.086, 1, 1.76],
    [0.103, 0.985, 1.03],
    [0.111, 0.961, 0.87],
  ]) {
    const row = rim.map(([x, z]) =>
      g.vertex(
        x * w,
        y + 0.019 * smooth((z - 0.44) * 4) * smooth(y * 10),
        z * w,
        tint(rubber, light),
        matte,
      ),
    );
    g.band(prev, row);
    prev = row;
  }
  g.band(prev, [g.vertex(0, 0.117, 0, rubber, matte)]);
  // Low chevrons provide a tread on the heel. Shorten it when there
  // are separately coloured toe pads inset into the rubber.
  for (let i = 0; i < (pads ? 3 : 12); i++) {
    const z = -0.366 + i * 0.065;
    const w = i === 0 ? 0.158 : i === 1 ? 0.247 : i < 10 ? 0.316 : 0.23;
    const hue = tint(rubber, i % 2 ? 1.38 : 1.55);
    g.sweep(
      [
        [-w, -0.009, z, 0.017, 0.009],
        [-0.74 * w, -0.01, z + 0.003, 0.021, 0.014],
        [0, -0.01, z + 0.036, 0.018, 0.014],
        [0.74 * w, -0.01, z + 0.003, 0.021, 0.014],
        [w, -0.009, z, 0.017, 0.009],
      ],
      hue,
      matte,
      8,
      12,
      [0, 1, 0],
      [1, 0, 0],
    );
  }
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
  const outdoor = p.paw!.outsole;
  const outline: number[][] = [];
  if (outdoor) {
    for (let i = 0; i < 34; i++) {
      const a = (i * Math.PI) / 17;
      outline.push([0.439 * Math.sin(a), 0.41 * Math.cos(a) - 0.04]);
    }
  }
  // Bound sole with a broad, softly squared heel. The pile overhangs its
  // edge, leaving a continuous fabric footbed when viewed from below.
  g.ellipsoid(
    [0, outdoor ? 0.092 : 0.062, -0.047],
    [0.447, 0.073, 0.347],
    (t, x, z) => tint(sole, 0.72 + 0.12 * z + 0.17 * t + 0.06 * x * x),
    matte,
    32,
    14,
    (x, y, z) => [
      x * (1 + 0.135 * z + 0.147 * z * z),
      Math.max(-0.989, y - 0.123 * x * x),
      z - 0.101 * x * x,
    ],
  );
  if (pads)
    g.ellipsoid(
      [0, outdoor ? 0.017 : 0.031, 0.003],
      [0.301 * Math.min(1.11, pads), 0.065, 0.212 * Math.min(1.13, pads)],
      (t, x, z) => tint(pad, 0.79 + 0.08 * t + 0.109 * z + 0.053 * x * x),
      velvet,
      38,
      19,
      (x, y, z) => [
        x * (1.042 - 0.216 * z),
        Math.max(-0.734, y + 0.202 * x * x + 0.149 * z * z),
        z + 0.426 * x * x + 0.129 * Math.cos(8 * x) * Math.min(z, 0),
      ],
    );

  for (let i = 0; i < count; i++) {
    const u = axis(i, count);
    const x = u * (0.502 - rootWidth) * spread;
    const r = rootWidth * ends(u) * (long ? 0.862 : 1.142);
    const end = (long ? 0.796 : 0.651) - 0.093 * u * u - 0.021 * u;
    const z = 0.31 + (end - 0.31) * (p.paw!.lengths?.[i] ?? 100) * 0.01;
    const h = (long ? 0.221 : 0.342) * ends(u);
    const slope = spread * 0.136 * u;
    g.pile(Math.min(10, p.pile * 0.8), [slope, -0.42, 1]);
    const first = mesh.indices.length;
    // Each station is a fraction of this toe's own length. The
    // old fixed offsets reversed two rings on a short outside toe.
    const start = long ? -0.036 : -0.141;
    const ring = (
      t: number,
      side: number,
      extent: number,
      height: number,
      under: number,
    ): [number, number, number, number, number] => {
      const radius = height * h;
      return [
        x * side + slope * smooth((t - 0.66) * 2.83) * (long ? 0.215 : 0.137),
        radius + under + (outdoor ? 0.034 : 0),
        start + t * (z - start),
        r * extent,
        radius,
      ];
    };
    const path = long
      ? [
          ring(0, 0.379, 0.73, 0.807, 0.233),
          ring(0.231, 0.547, 1.237, 1.265, 0.104),
          ring(0.468, 0.735, 1.164, 1.124, 0.061),
          ring(0.662, 0.923, 1.087, 1.109, 0.043),
          ring(0.796, 0.981, 1.012, 1.026, 0.032),
          ring(0.917, 1, 0.773, 0.819, 0.038),
          ring(0.975, 1, 0.456, 0.473, 0.073),
          ring(1, 1, 0, 0, 0.155),
        ]
      : [
          ring(0, 0.443, 0.622, 0.681, 0.271),
          ring(0.223, 0.585, 0.941, 0.94, 0.135),
          ring(0.451, 0.799, 1.034, 1.026, 0.068),
          ring(0.657, 0.953, 1.09, 1.103, 0.051),
          ring(0.771, 0.989, 1.067, 1.071, 0.047),
          ring(0.879, 1, 0.947, 0.954, 0.058),
          ring(0.947, 1, 0.71, 0.71, 0.113),
          ring(0.988, 1, 0.381, 0.391, 0.198),
          ring(1, 1, 0, 0, h * 0.971),
        ];
    if (outdoor)
      for (const [x, , z, w] of path) {
        for (const sign of [-1, 1]) outline.push([x + sign * (w + 0.009), z + 0.012]);
      }
    const core = g.sweep(
      path,
      (t, a, c) =>
        tint(
          t > (long ? 0.344 : 0.473) + 0.031 * a ? tip : ink,
          0.878 + 0.121 * c - 0.165 * a * a + 0.079 * t,
        ),
      plush,
      long ? 18 : 24,
      long ? 23 : 28,
      [0, 1, 0],
      [0, 0, 1],
    );
    g.pile(0);
    if (pads) {
      const [px, pz, under] = padSeat(
        mesh,
        first,
        p,
        side,
        true,
        x + slope * 0.053,
        start + (z - start) * (long ? 0.796 : 0.734),
      );
      const height = outdoor
        ? 0.073 * Math.min(1.1, pads)
        : Math.max(0.095 * Math.min(1.12, pads), under * 0.95);
      // The centre always straddles the sole of its own toe. Round the
      // heel and flatten only the small patch which touches the floor.
      g.ellipsoid(
        [px, outdoor ? -0.01 + 0.1 * height : under + 0.129 * height, pz],
        [r * 0.718 * pads, height, (long ? 0.106 : 0.123) * pads],
        (t, x, z) => tint(pad, 0.806 + 0.124 * z + 0.09 * (1 - t) - 0.073 * x * x),
        velvet,
        22,
        14,
        (a, b, c) => [
          a * (1 - 0.139 * c) + 0.162 * u * c,
          Math.max(outdoor ? -0.52 : -under / height - 0.264, b + 0.127 * c * c + 0.153 * a * a),
          c,
        ],
      );
    }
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
  if (outdoor) bindSole(g, outline, ink, pads);
  g.finish();
}
