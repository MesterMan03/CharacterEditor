import { markDigits, type DigitPart, type MarkDigit } from "./digit-shapes.ts";
import { linkRotation } from "./chain.ts";
import { articulation, rotateNap, palmTurn, elbowPose, handRotation } from "./articulation.ts";
import { endColor } from "./coat.ts";
import { fingers, toes as frontToes } from "./digits.ts";
import type { Surface, Vec } from "../model/sheet.ts";
import { baseOf, profile, type Profile } from "./catalog.ts";
import { builder, blank, place, plush, matte, tint, velvet, type DetailMesh } from "./geometry.ts";

// Displacement of a small neighborhood around the end cap. This keeps
// articulated-looking toe pads in the same place through a local remesh.
function joint(s: Surface, o: Vec, r: number): Vec {
  const p: Vec = [...o];
  if (!Object.keys(s.shape.offsets).length) return p;
  const sum = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < s.vertices.length; i++) {
    const q = s.body!.rest[i];
    const d = ((q[0] - o[0]) ** 2 + (q[1] - o[1]) ** 2 + (q[2] - o[2]) ** 2) / (r * r);
    if (d >= 1) continue;
    const w = (1 - d) ** 2;
    total += w;
    for (let c = 0; c < 3; c++) sum[c] += (s.vertices[i][c] - q[c]) * w;
  }
  for (let c = 0; c < 3; c++) p[c] += sum[c] / (total || 1);
  return p;
}

// Work in a proportioned local last. This leaves the entire thumb and the
// pads free to extend outside the editable palm without adding open edges
// to its sculpt cage. Both pieces follow their own socket and dimensions.
function mitten(
  mesh: DetailMesh,
  anchor: Vec,
  side: number,
  hand: Profile,
  mark: MarkDigit,
  ink: string,
  tip: string,
) {
  const trim = hand.paw!;
  const g = builder(
    mesh,
    place(
      anchor,
      [(side * hand.width) / 1320, 0, 0],
      [0, hand.length / 1580, 0],
      [0, 0, hand.depth / 1180],
    ),
    side < 0,
  );
  const curl = trim.curl ?? 1,
    mm = Math.min(hand.pile * 0.48, 7);
  const claw = trim.clawMm * 0.1;
  // The digits turn in toward the palm. The outside finger is shorter and
  // the thumb curves past the palm on the opposite side of the seam.
  for (const [x, y, z, r, shift] of [
    [1.1, -1.9, -3.68, 1.91, -0.98],
    [3.54, -2.8, -1.17, 2.04, -0.34],
    [3.28, -1.69, 1.36, 1.78, 0.22],
  ]) {
    const u = x + shift * curl;
    g.pile(mm);
    const core = g.sweep(
      [
        [x - 4.7, 12, z - 0.28, 0.78],
        [x - 1.54, 8.86, z + 0.07, r * 1.27, r * 1.26],
        [x + 0.24, 4.75, z + 0.17, r * 1.18, r * 1.1],
        [x + 0.246, 1.59, z, r, r * 0.976],
        [u, y + 0.99, z - 0.08, r * 0.823],
        [u - 0.55, y + 0.16, z - 0.19, r * 0.345],
        [u - 0.687, y, z - 0.191, 0],
      ],
      (t, dx, dz) =>
        tint(t + dz * 0.11 > 0.416 ? tip : ink, 0.627 + 0.343 * Math.max(dx, dz) + 0.22 * t),
      plush,
      13,
      18,
    );
    if (claw) {
      g.pile(0);
      g.sweep(
        [
          [u + 0.44, y + 1.45, z, 0.752],
          [u + 0.025, y + 0.31, z - 0.01, 0.768],
          [u - 0.566, y + 0.1 - claw * 0.417, z - 0.04, 0.454],
          [u - 1.19, y + 0.68 - claw, z - 0.116, 0],
        ],
        trim.claw,
        velvet,
        9,
        9,
      );
    }
    mark(core, "digit", core.end);
  }
  g.pile(mm);
  const thumb = g.sweep(
    [
      [-5.67, 13.56, -0.27, 0.1],
      [-4.47, 11.27, 2.32, 2.61, 2.51],
      [-2.67, 8.27, 4.76, 2.77, 2.16],
      [-2.47, 5.61, 5.91, 2.25, 2.04],
      [-2.08, 3.16, 6.75, 1.85, 1.71],
      [-1.57, 1.77, 7.34, 0],
    ],
    (t, _dx, dz) => tint(t > 0.26 ? tip : ink, 0.588 + 0.144 * dz + 0.126 * t),
    plush,
    13,
    15,
  );
  if (claw) {
    g.pile(0);
    g.sweep(
      [
        [-1.76, 3.51, 7.06, 0.918],
        [-1.98, 1.95, 7.45, 0.687],
        [-2.12, 1.91 - 0.51 * claw, 7.67, 0.413],
        [-2.39, 2.36 - claw, 7.87, 0],
      ],
      trim.claw,
      velvet,
      9,
      9,
    );
  }
  mark(thumb, "thumb", thumb.end);
  g.finish();
}
function slipper(
  mesh: DetailMesh,
  anchor: Vec,
  side: number,
  foot: Profile,
  mark: MarkDigit,
  ink: string,
  tip: string,
  pads: string,
) {
  const g = builder(
    mesh,
    place(
      anchor,
      [(side * foot.width) / 2050, 0, 0],
      [0, foot.depth / 1700, 0],
      [0, 0, foot.length / 3300],
    ),
    side < 0,
  );
  const trim = foot.paw!,
    claw = trim.clawMm * 0.1;
  const nap = Math.min(foot.pile * 0.91, 13);
  const sole = tint(ink, 0.66);
  g.pile(0);
  g.ellipsoid([0.31, 0.777, 1.31], [7.51, 0.373, 12.29], sole, matte, 23, 7);
  // A continuous arch covers the roots of the splayed toes.
  g.pile(nap, [0, -1, 1.31]);
  g.ellipsoid(
    [0.42, 6.47, 5.37],
    [8.88, 5.73, 6.61],
    (t) => tint(ink, 0.32 + t * 0.493),
    plush,
    24,
    12,
  );
  for (const [x, z, r, yaw, h] of [
    [-6.914, 10.74, 3.093, -0.29, 4.47],
    [-1.49, 13.78, 3.11, -0.12, 4.86],
    [3.47, 13.35, 2.85, 0.08, 4.55],
    [7.62, 10.58, 2.66, 0.26, 3.95],
  ]) {
    g.pile(nap, [yaw, -0.826, 1.07]);
    const d = 4.65 + 0.92 * (r - 2.73);
    const core = g.ellipsoid(
      [x, h + 0.69, z],
      [r, h, d],
      (t, u, w) => tint(w < -0.24 ? ink : tip, 0.244 + 0.393 * t + 0.17 * w + 0.109 * (1 - u * u)),
      plush,
      15,
      12,
      (u, v, w) => [u * (1 + 0.044 * v) + yaw * w, v - 0.167 * w + 0.061 * v * v, w - 0.19 * v],
    );
    g.pile(0);
    g.ellipsoid([x, 0.74, z], [r * 0.796, 0.32, d * 0.735], pads, velvet, 11, 6);
    const nailStart = mesh.vertices.length;
    if (!claw) {
      mark(core);
      continue;
    }
    const base = z + d * 0.487;
    const width = r * 0.495,
      drop = Math.min(1, claw * 0.324);
    const angle = yaw * claw;
    g.sweep(
      [
        [x, 3.86, base - 0.411, width * 0.77],
        [x + yaw, 3.35, base + 0.742, width, width * 0.96],
        [x + yaw * 1.64, 2.41, base + 0.57 * claw, width * 0.788, width * 0.736],
        [x + angle * 0.793, 1.13, base + 0.884 * claw, width * 0.45, width * 0.38],
        [x + angle, 1.11 - drop, base + claw, 0],
      ],
      (t) => tint(trim.claw, 0.481 + 0.562 * t),
      velvet,
      11,
      12,
      [0, 1, 0],
    );
    mark(core, "digit", nailStart);
  }
  g.finish();
}

type Paws = {
  mesh: DetailMesh;
  groups: { start: number; foot: boolean; index: number; radius: number; parts: DigitPart[] }[];
};
function template(s: Surface): Paws {
  const groups: Paws["groups"] = [];
  const mesh = blank();
  const b = s.shape.body!;
  const human = baseOf(b.family) === "Human",
    suit = baseOf(b.family) === "Fursuit";
  const [coat, bib, , , pads] = b.colors;
  const baseInk = human ? coat : b.colors[endColor(b.marking, b.markingFit?.socks)];
  const material = human ? matte : plush;
  const toe = tint(baseInk, 0.961);
  for (const side of [1, -1] as const) {
    const index = side === 1 ? 0 : 1;
    const hand = profile(b, "hand", side),
      foot = profile(b, "foot", side);
    const hands: DigitPart[] = [],
      fingersHere = markDigits(mesh, hands);
    groups.push({
      start: mesh.vertices.length,
      foot: false,
      index,
      radius: hand.width * 0.006,
      parts: hands,
    });
    const anchor: Vec = [0, 0, 0];
    const handColor = b.parts[side === 1 ? "handL" : "handR"].fabricColor;
    const footColor = b.parts[side === 1 ? "footL" : "footR"].fabricColor;
    let ink = handColor === undefined ? baseInk : b.colors[handColor];
    if (hand.paw?.kind) fingers(mesh, hand, side, b, ink, fingersHere);
    else if (hand.paw) {
      const tip = hand.paw.contrast;
      mitten(
        mesh,
        anchor,
        side,
        hand,
        fingersHere,
        ink,
        tip === undefined || tip < 0 ? ink : b.colors[tip],
      );
    } else {
      const g = builder(
        mesh,
        place(
          anchor,
          [side * hand.width * 0.01, 0, 0],
          [0, hand.length * 0.01, 0],
          [0, 0, hand.depth * 0.01],
        ),
        side < 0,
      );
      const count = human ? 4 : 3;
      const size = human ? 0.122 : suit ? 0.182 : 0.171;
      const end = b.marking === 7 ? bib : ink;
      for (let i = 0; i < count; i++) {
        const u = (i / (count - 1)) * 2 - 1;
        const x = u * (human ? 0.338 : 0.306),
          y = 0.035 * u + 0.058 * u * u;
        const cy = human ? -0.287 : -0.187;
        g.pile(human ? 0 : 5);
        const core = g.sweep(
          [
            [x * 0.69, 0.415, 0.11, 0.056],
            [x * 0.927, 0.231 + y, 0.141, size, 0.245],
            [x, 0.092 + y, 0.208, size * 1.051, 0.254],
            [x * 0.94, cy * 0.473 + y, 0.18, size, 0.239],
            [x * 0.834, cy * 0.857 + y, 0.091, size * 0.722, 0.155],
            [x * 0.781, cy + y, 0.034, 0],
          ],
          (t) => (t > 0.54 ? end : tint(ink, 0.921)),
          material,
          10,
          13,
        );
        let nailStart = core.end;
        if (!human) {
          g.pile(0);
          g.ellipsoid(
            [x * 0.86, cy * 0.493 + y, -0.026],
            [size * 0.627, 0.078, 0.075],
            pads,
            velvet,
            9,
            7,
          );
          nailStart = mesh.vertices.length;
          if (!suit)
            g.sweep(
              [
                [x * 0.92, cy * 0.66 + y, 0.229, 0.031],
                [x * 0.911, cy + y, 0.206, 0.044],
                [x * 0.857, cy - 0.069 + y, 0.139, 0],
              ],
              "#392833",
              velvet,
              8,
              7,
            );
        }
        fingersHere(core, "digit", nailStart);
      }
      g.pile(human ? 0 : 6);
      const thumb = g.sweep(
        [
          [-0.197, 0.729, -0.011, 0.048],
          [-0.387, 0.563, 0.117, size, 0.269],
          [-0.515, 0.402, 0.204, size * 0.886, 0.192],
          [-0.534, 0.281, 0.267, size * 0.666, 0.127],
          [-0.497, 0.218, 0.268, 0],
        ],
        (t) => (t > 0.664 ? end : ink),
        material,
        11,
        14,
      );
      fingersHere(thumb, "thumb");
      if (!human) {
        g.pile(0);
        g.ellipsoid(
          [-0.056, 0.389, -0.415],
          [0.239, 0.168, 0.107],
          pads,
          velvet,
          14,
          9,
          (x, y, z) => [x * (1 - 0.163 * y), y - 0.242 * x * x, z],
        );
      }
      g.finish();
    }
    if (human && !foot.paw) continue;
    const feet: DigitPart[] = [],
      toesHere = markDigits(mesh, feet);
    groups.push({
      start: mesh.vertices.length,
      foot: true,
      index,
      radius: foot.width * 0.01,
      parts: feet,
    });
    const sole: Vec = [0, 0, 0];
    ink = footColor === undefined ? baseInk : b.colors[footColor];
    if (foot.paw?.kind) {
      frontToes(mesh, foot, side, b, ink, toesHere);
      continue;
    }
    if (foot.paw) {
      const tip = foot.paw.contrast;
      slipper(
        mesh,
        sole,
        side,
        foot,
        toesHere,
        ink,
        tip === undefined || tip < 0 ? ink : b.colors[tip],
        pads,
      );
      continue;
    }
    const toes = builder(
      mesh,
      place(
        sole,
        [side * foot.width * 0.01, 0, 0],
        [0, foot.depth * 0.01, 0],
        [0, 0, foot.length * 0.01],
      ),
      side < 0,
    );
    for (const u of [-1, 0, 1]) {
      const x = 0.309 * u,
        z = 0.527 - 0.063 * u * u;
      toes.pile(Math.min(8, foot.pile), [u * 0.14, -0.295, 1]);
      const core = toes.ellipsoid(
        [x, 0.231, z],
        [0.216, 0.253, 0.211],
        (t, lat) => tint(toe, 0.746 + 0.283 * t + 0.1 * (1 - Math.abs(lat))),
        plush,
        15,
        10,
        (x, y, z) => [x, Math.max(-0.912, y - 0.087 * z), z],
      );
      toes.pile(0);
      toes.ellipsoid([x, 0.019, z], [0.14, 0.025, 0.112], pads, velvet, 10, 6);
      const nailStart = mesh.vertices.length;
      if (!suit)
        toes.sweep(
          [
            [x, 0.242, z + 0.167, 0.059],
            [x, 0.212, z + 0.21, 0.057],
            [x, 0.161, z + 0.254, 0],
          ],
          "#433239",
          velvet,
          8,
          8,
          [0, 1, 0],
        );
      toesHere(core, "digit", nailStart);
    }
    toes.finish();
  }
  return { mesh, groups };
}

// A distal link resizes and rotates its attached digits around their socket.
// Build each last at the origin so successive drags cannot accumulate drift.
const templates = new WeakMap<object, { key: string; value: Paws }>();
export function paws(s: Surface) {
  const b = s.shape.body!,
    p = b.parts;
  const key = JSON.stringify([
    b.family,
    p.handL,
    p.handR,
    p.footL,
    p.footR,
    b.colors,
    b.marking,
    b.markingFit?.socks,
  ]);
  const prev = templates.get(b.colors);
  const value = prev?.key === key ? prev.value : template(s);
  if (prev?.value !== value) templates.set(b.colors, { key, value });
  const { mesh, groups } = value,
    socket = s.body!.cage.sockets;
  const result: DetailMesh = { vertices: [], indices: mesh.indices };
  const posed = [];
  for (let j = 0; j < groups.length; j++) {
    const { start, foot, index, radius } = groups[j],
      end = groups[j + 1]?.start ?? mesh.vertices.length;
    const q = joint(s, (foot ? socket.feet : socket.hands)[index], radius);
    const hand = index ? p.handR : p.handL;
    const turn = foot
      ? ((index ? p.footR : p.footL).turn ?? 0)
      : palmTurn(profile(b, "hand", index ? -1 : 1));
    const arm = index ? p.armR : p.armL,
      lower = index ? p.forearmR : p.forearmL,
      elbow = baseOf(b.family) === "Fursuit" ? elbowPose(lower) : lower;
    const rest = foot
      ? turn
        ? articulation(index ? -turn : turn, 0)
        : undefined
      : handRotation(
          index ? -1 : 1,
          turn,
          (hand.pitch ?? 0) + (elbow.pitch ?? 0),
          elbow.turn ?? 0,
          arm.pitch ?? 0,
        );
    const extra = linkRotation(
      s.body!.cage.frames.get(foot ? (index ? "footR" : "footL") : index ? "handR" : "handL"),
    );
    const frame =
      extra && rest
        ? { vector: (x: number, y: number, z: number) => extra.vector(...rest.vector(x, y, z)) }
        : (extra ?? rest);
    const place = (v: number[], i: number, normal = false) => {
      const local: Vec = [v[i], v[i + 1], v[i + 2]];
      const r = rest ? rest.vector(...local) : local;
      return extra ? extra.scale(r, normal) : r;
    };
    const side = index ? -1 : 1;
    const last = profile(b, "hand", index ? -1 : 1).paw;
    const mitten = !foot && last && !last.kind;
    const forward = foot ? place([0, 0, 1], 0) : place([0, -1, 0], 0);
    const palm = foot
      ? place([0, -1, 0], 0)
      : mitten
        ? place([-side, 0, 0], 0)
        : place([0, 0, -1], 0);
    const outward = mitten ? place([0, 0, 1], 0) : place([side, 0, 0], 0);
    posed.push({ ...groups[j], forward, palm, outward });
    for (let i = start; i < end; i++) {
      const v = mesh.vertices[i];
      if (frame) {
        const [x, y, z] = place(v, 0);
        result.vertices.push([
          x + q[0],
          y + q[1],
          z + q[2],
          v[3],
          rotateNap(v[4], frame),
          ...place(v, 5, true),
        ]);
      } else
        result.vertices.push([v[0] + q[0], v[1] + q[1], v[2] + q[2], v[3], v[4], v[5], v[6], v[7]]);
    }
  }
  return { ...result, groups: posed };
}
