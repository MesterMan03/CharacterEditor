// Loft compatible section loops and extrude real openings in the shoulder,
// pelvis and back. There are no intersecting limb shells or hidden end caps.
// All variants use the same face order, including the flush tail socket.
import { shapeChains, type Rings } from "./chain.ts";
import { fitSleeves, fitTail } from "./sleeves.ts";
import { tailorTrunk, tailorLeg } from "./tailoring.ts";
import { articulation, elbowPose, neckJoint, palmTurn } from "./articulation.ts";
import { clamp, mix, rad, smooth } from "../math.ts";
import {
  baseOf,
  openShell,
  profile,
  option,
  socket,
  type Part,
  type Body,
  type Side,
  type Socket,
  type Profile,
} from "./catalog.ts";
import type { Vec } from "../model/sheet.ts";

export type Quad = [number, number, number, number];
export type Chart = {
  corners: Quad;
  part: Part;
  side: Side;
  across: number;
  along: number;
  span: number;
  step: number;
};
export type Node = {
  p: Vec;
  pile: number;
  flow: Vec;
  lateral: number;
  front: number;
  slope?: number;
};
export type Cage = ReturnType<typeof buildCage>;
export type Bone = {
  id: Socket;
  parent?: Socket;
  part: Part;
  side: Side;
  // Rest pose in the same model coordinates as the subdivided vertices.
  root: Vec;
  tip: Vec;
  path: Vec[];
};
const tau = 2 * Math.PI;
const down: Vec = [0, -1, 0];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
function section(f: Profile, t: number) {
  const values = baseSection(f, t);
  // A smooth lobe widens a muscle all the way around its axis, fading
  // at both joints so adjacent sleeves keep their original cuffs.
  if (f.volume) {
    const peak = (f.peak ?? 45) * 0.01;
    const u = (t - peak) / (t < peak ? peak : 1 - peak);
    const k = 1 + f.volume * 0.01 * (1 - u * u) ** 2;
    values[0] *= k;
    values[1] *= k;
  }
  return values;
}
function baseSection(f: Profile, t: number) {
  const rows = f.sections;
  if (!rows?.length) return [1, 1, 0, 0];
  let k = 0;
  while (k < rows.length - 1 && t > rows[k][0]) k++;
  const a = rows[Math.max(0, k - 1)],
    b = rows[k],
    u = clamp((t - a[0]) / (b[0] - a[0] || 1));
  return a.slice(1).map((v, i) => mix(v, b[i + 1], u));
}
export function buildCage(body: Body) {
  const head = profile(body, "head"),
    neck = profile(body, "neck"),
    chest = profile(body, "chest"),
    waist = profile(body, "waist"),
    hips = profile(body, "hips"),
    selection = profile(body, "tail");
  const suit = baseOf(body.family) === "Fursuit";
  // A measured tail includes absolute offsets in its original frame.
  // Assemble that frame first, then resize and pose the whole pattern.
  const tailBase = option("tail", selection.id);
  const fittedTail = suit && !!selection.sculpt;
  const tail = fittedTail ? { ...tailBase, pile: selection.pile } : selection;
  const lined = suit && !openShell(body) && head.pattern?.panels.some((p) => p.role === "crown");
  const rotations: Array<(v: Vec) => Vec> = [];
  const nodes: Node[] = [],
    faces: Chart[] = [],
    mirror: number[] = [];
  const topHip = hips.length,
    topWaist = topHip + waist.length,
    topChest = topWaist + chest.length;
  const chin = topChest + neck.length,
    crown = chin + head.length;
  const front = suit ? head.bend : 2 + neck.depth * 0.09;
  // A step moves the foot and knee together. Flexion pushes only the
  // knee forward, lowering the pelvis while keeping both soles grounded.
  const legPose = (s: Side) => {
    const upper = profile(body, "thigh", s),
      lower = profile(body, "shin", s);
    const step = clamp(upper.pitch ?? 0, -32, 32) * rad;
    const spread = clamp(upper.angle ?? 0, -9, 38) * rad;
    const bend = clamp(lower.pitch ?? 0, 0, 44) * rad;
    const stance = clamp(lower.angle ?? 0, -28, 32) * rad;
    const L = upper.length + lower.length;
    return {
      kneeOut: Math.sin(spread) * upper.length,
      kneeStep: upper.length * (Math.sin(step) * 0.86 + Math.sin(bend)),
      ankleOut: Math.sin(spread) * upper.length + Math.sin(stance) * lower.length,
      step: Math.sin(step) * L,
      height:
        L *
        Math.cos(bend) *
        Math.cos(step) *
        (0.5 + 0.25 * Math.cos(spread) + 0.25 * Math.cos(stance)),
    };
  };
  const legHeight = (s: Side) => legPose(s).height + profile(body, "foot", s).depth;
  const restingHeight = (s: Side) =>
    profile(body, "thigh", s).length +
    profile(body, "shin", s).length +
    profile(body, "foot", s).depth;
  // Flexion shares the same floor. An intentionally shortened leg remains
  // shorter, including when a single foot is lifted with symmetry off.
  const longest = Math.max(restingHeight(1), restingHeight(-1));
  const floor = -Math.max(legHeight(1), legHeight(-1));
  const center = (crown + floor) * 0.5;
  function point(
    x: number,
    y: number,
    z: number,
    pile: number,
    lateral: number,
    front: number,
    flow: Vec = down,
  ) {
    const id = nodes.length;
    nodes.push({ p: [x * 0.01, (y - center) * 0.01, z * 0.01], pile, lateral, front, flow });
    return id;
  }
  function pair(a: number, b: number) {
    mirror[a] = b;
    mirror[b] = a;
  }
  function quad(
    corners: Quad,
    part: Part,
    side: Side,
    across: number,
    along: number,
    span: number,
    step: number,
  ) {
    if (side === -1) corners = [corners[1], corners[0], corners[3], corners[2]];
    faces.push({ corners, part, side, across, along, span, step });
  }
  function loft(
    a: number[],
    b: number[],
    part: Part,
    side: Side,
    t: number,
    h: number,
    remove?: (i: number) => boolean,
  ) {
    const n = a.length;
    for (let i = 0; i < n; i++) {
      if (remove?.(i)) continue;
      const j = (i + 1) % n;
      quad([a[i], a[j], b[j], b[i]], part, side, i / n, t, 1 / n, h);
    }
  }
  function cap(ring: number[], c: number, part: Part, side: Side, flip = false) {
    const n = ring.length;
    for (let i = 0; i < n; i += 2) {
      const a = ring[i],
        b = ring[(i + 1) % n],
        d = ring[(i + 2) % n];
      quad(flip ? [d, b, a, c] : [a, b, d, c], part, side, i / n, 1, 2 / n, 0);
    }
  }
  const bones: Bone[] = [];
  const rings: Rings = {};
  function track(part: Part, side: Side, t: number, keys: number[]) {
    (rings[socket(part, side)] ??= []).push({ keys, t });
  }
  const joint = (x: number, y: number, z = 0): Vec => [x * 0.01, (y - center) * 0.01, z * 0.01];
  function bone(part: Part, side: Side, root: Vec, tip: Vec, parent?: Part) {
    bones.push({
      id: socket(part, side),
      part,
      side,
      root,
      tip,
      path: [root, tip],
      ...(parent ? { parent: socket(parent, side) } : {}),
    });
  }
  const pelvis = joint(0, 0),
    belt = joint(0, topHip),
    ribs = joint(0, topWaist),
    clavicle = joint(0, topChest),
    jaw = joint(0, chin, front);
  bone("hips", 0, pelvis, belt);
  bone("waist", 0, belt, ribs, "hips");
  bone("chest", 0, ribs, clavicle, "waist");
  bone("neck", 0, clavicle, jaw, "chest");
  bone("head", 0, jaw, joint(0, crown, front), "neck");
  const trunk: number[][] = [];
  function torso(
    f: Profile,
    part: Part,
    t: number,
    y: number,
    w: number,
    d: number,
    cz: number,
    pile = f.pile,
  ) {
    // The waist has just one internal ring. Shape the entire panel below
    // instead of putting the full bias and fullness on that single row.
    const shaped = suit && (part === "chest" || (part === "waist" && !f.sculpt));
    const [sw, sd, , dz] = shaped ? baseSection(f, t) : section(f, t);
    if (shaped && part === "chest" && f.volume) {
      const offset = (t - (f.peak ?? 45) * 0.01) / 0.42;
      const pad = (0.19 + 0.81 * Math.exp(-offset * offset)) * f.volume * 0.01;
      w *= 1 + pad * 0.62;
      d *= 1 + pad * 0.85;
    }
    const ring = range(16).map((i) => {
      const theta = (i * tau) / 16,
        x = Math.sin(theta),
        z = Math.cos(theta);
      let py = y,
        px = x * w * 0.5 * sw,
        pz = cz + dz + z * d * 0.5 * sd;
      if (part === "hips" && t === 0) py -= Math.abs(z) ** 6 * 2;
      if (part === "chest" && t >= 0.94) {
        const relaxed = suit && !f.sculpt;
        py -= Math.abs(x) ** 2.4 * (relaxed ? (t === 1 ? 2.45 : 3.85) : 1.4);
        if (relaxed && t !== 1) px *= 1 - 0.048 * x * x;
      }
      if (part === "neck" && suit && !f.sculpt) {
        py -= Math.abs(x) ** 2.4 * (t < 1 ? 1.06 : 0.34);
      }
      if (part === "head" && suit) {
        // Leave space for the plush cheek arc, with a slightly flatter eye plane.
        const cheeks = Math.exp(-(((t - 0.39) / 0.22) ** 2));
        px *= 1 + 0.053 * cheeks;
        // The helmet tucks back in just above the neck opening. The nape
        // flares out again into the loose collar at the shoulder.
        if (z < 0) {
          const rear = -z,
            top = clamp((t - 0.64) * 3.4);
          const nape = clamp((0.463 - t) * 3.81);
          const wall = 1 - 0.019 * cheeks - 0.052 * top - 0.245 * nape;
          pz = cz + dz + z * d * 0.5 * sd * wall * (1 - 0.127 * (1 - rear));
          px *= 1 - rear * (0.069 + 0.177 * nape);
          py += rear * head.length * (0.011 * top + 0.022 * (1 - top));
        }
        if (z > 0) pz += (1 - z) * z * head.depth * 0.181 - z * head.depth * 0.043;
        if (lined) {
          const lower = clamp((0.52 - t) * 3);
          px *= 0.863 - lower * 0.133;
          pz = cz + (pz - cz) * (z < 0 ? 0.834 : 0.876);
          py -= 0.063 * head.length * clamp((t - 0.5) * 2);
        } else {
          // A narrow jaw under the cheek pads, a temple hollow over them
          // and a flatter occiput. Keep the centre of the eye plane stable.
          const rear = smooth((0.42 - z) / 1.16);
          const temple = Math.exp(-(((t - 0.64) / 0.16) ** 2));
          const jaw = smooth((0.38 - t) / 0.29);
          const mane = Math.exp(-(((t - 0.39 + 0.15 * z) / 0.174) ** 2));
          px *= 1 - 0.118 * temple - 0.135 * jaw + rear * 0.073 * mane;
          pz +=
            head.depth *
            rear *
            (0.079 + 0.043 * jaw - 0.047 * mane - 0.051 * temple) *
            smooth((1 - t) * 5) *
            smooth(t * 8);
          py -= head.length * 0.052 * rear * jaw;
        }
      }
      return point(px, py, pz, pile, x, z);
    });
    for (let i = 0; i < 16; i++) pair(ring[i], ring[(16 - i) % 16]);
    const k = trunk.length;
    const before = trunk[k - 1];
    if (before)
      loft(
        before,
        ring,
        part,
        0,
        prevPart === part ? prevT : 0,
        t - (prevPart === part ? prevT : 0),
        (i) =>
          (k <= 2 && (i === 7 || i === 8)) ||
          ((k === 7 || k === 8) && ((i >= 2 && i < 6) || (i >= 10 && i < 14))),
      );
    track(part, 0, t, ring);
    trunk.push(ring);
    prevPart = part;
    prevT = t;
  }
  let prevPart: Part = "hips",
    prevT = 0;
  const legW = Math.max(profile(body, "thigh", 1).width, profile(body, "thigh", -1).width);
  const seat = Math.max(hips.width, legW * 1.65);
  torso(hips, "hips", 0, 2.8, seat, hips.depth * 0.86, -0.2);
  torso(hips, "hips", 0.52, topHip * 0.52, seat * 1.035, hips.depth * 1.02, -1.1);
  torso(
    hips,
    "hips",
    1,
    topHip,
    seat * 0.9,
    hips.depth * 0.93,
    -0.5,
    (hips.pile + waist.pile) * 0.5,
  );
  torso(
    waist,
    "waist",
    0.46,
    topHip + waist.length * 0.46,
    waist.width * (1 - waist.bias * (suit && !waist.sculpt ? 0.3 : 1)),
    waist.depth * (1 - waist.bias * (suit && !waist.sculpt ? 0.3 : 1)),
    0.8,
  );
  torso(
    waist,
    "waist",
    1,
    topWaist,
    mix(waist.width, chest.width, 0.25),
    mix(waist.depth, chest.depth, 0.28),
    0,
    (waist.pile + chest.pile) * 0.5,
  );
  torso(
    chest,
    "chest",
    0.24,
    topWaist + chest.length * 0.24,
    chest.width * (0.89 - 0.26 * chest.bias),
    chest.depth * 0.96,
    0.6,
  );
  torso(chest, "chest", 0.43, topWaist + chest.length * 0.43, chest.width * 0.99, chest.depth, 1);
  torso(
    chest,
    "chest",
    0.71,
    topWaist + chest.length * 0.71,
    chest.width * (1 + chest.bias * 0.3),
    chest.depth,
    0.75,
  );
  torso(chest, "chest", 0.94, topWaist + chest.length * 0.94, chest.width, chest.depth * 0.78, 0);
  // Match the slopes at the shoulder and collar. A wide neck on a short
  // torso used to reverse direction twice and leave a hard horizontal lip.
  const blendNeck = suit && !chest.sculpt && !neck.sculpt;
  const collarW = blendNeck
    ? mix(chest.width, neck.width, 0.641)
    : Math.max(chest.width * 0.69, neck.width * 1.12);
  const collarD = blendNeck
    ? mix(chest.depth * 0.78, neck.depth, 0.607)
    : Math.max(neck.depth * 0.94, chest.depth * 0.62);
  torso(chest, "chest", 1, topChest, collarW, collarD, 0);
  torso(
    neck,
    "neck",
    0.44,
    topChest + neck.length * 0.44,
    blendNeck ? mix(collarW, neck.width, 0.815) : neck.width,
    blendNeck ? mix(collarD, neck.depth, 0.814) : neck.depth,
    blendNeck ? 0.12 : 0.6,
  );
  torso(
    neck,
    "neck",
    1,
    chin,
    neck.width * 0.92,
    neck.depth * 0.92,
    suit ? -0.42 : 1.6,
    (neck.pile + head.pile) * 0.5,
  );
  if (suit) tailorTrunk(nodes, trunk, hips, waist, chest, neck);
  for (const [t, s] of [
    [0.038, 0.61],
    [0.14, 0.85],
    [0.33, 1],
    [0.54, 1],
    [0.75, 0.92],
    [0.9, 0.67],
    [0.975, 0.37],
  ]) {
    const w = s * head.width * (1 + (t - 0.5) * head.bias * 1.6);
    torso(
      head,
      "head",
      t,
      chin + t * head.length,
      suit && t < 0.1 ? Math.max(neck.width * 0.964, w) : w,
      head.depth * s,
      front + 0.9 - t * 1.5,
      head.pile,
    );
  }
  const top = point(0, crown - (lined ? 0.063 * head.length : 0), front, head.pile, 0, 0);
  track("head", 0, 1, [top]);
  pair(top, top);
  cap(trunk.at(-1)!, top, "head", 0);

  // The four medial edges are common to both thigh loops. The center line
  // drops below the pelvis, preserving a saddle even on very wide haunches.
  const bridge = [-1, 0, 1].map((i) => {
    const k = point(0, -1.3 + Math.abs(i) * 0.83, i * hips.depth * 0.246, hips.pile, 0, i * 0.46);
    pair(k, k);
    return k;
  });
  const sockets: { hands: Vec[]; feet: Vec[] } = { hands: [], feet: [] };
  const pairedRings: number[][] = [];
  for (const side of [1, -1] as const) {
    let cursor = 0;
    function mirrorRing(r: number[]) {
      if (side === 1) pairedRings.push(r);
      else {
        const other = pairedRings[cursor++];
        r.forEach((k, i) => pair(k, other[i]));
      }
    }
    const thigh = profile(body, "thigh", side),
      shin = profile(body, "shin", side),
      foot = profile(body, "foot", side);
    let loop = [...range(9).map((i) => trunk[0][(side * i + 16) % 16]), ...bridge];
    const hipOffset = Math.max(seat * 0.25, thigh.width * 0.46);
    const stance = legPose(side);
    const natural = Math.max(hipOffset * 1.02, shin.width * 0.58 + 1);
    const kneeX = Math.max(natural + stance.kneeOut, shin.width * 0.475);
    // Digitigrade padding pushes the front contour forward even on
    // a straight leg. Keep the standing joint nearer the hip axis.
    const softLeg = suit && !thigh.sculpt && !shin.sculpt;
    const kneeZ =
      (softLeg ? 0.556 : 1) * thigh.bend + shin.bend * (softLeg ? 0.097 : 0.26) + stance.kneeStep;
    const ankleX = Math.max(natural + 2.4 + stance.ankleOut, foot.width * 0.537 + 1);
    const ankleZ = shin.bend * (softLeg ? -0.137 : 0.12) + stance.step;
    const legFloor = floor + longest - restingHeight(side);
    const ankleY = legFloor + foot.depth;
    const kneeY = (ankleY * thigh.length) / (thigh.length + shin.length);
    const bend = shin.bend * (softLeg ? 0.842 : 1);
    const knee = joint(side * kneeX, kneeY, kneeZ);
    const ankle = joint(side * ankleX, ankleY, ankleZ);
    bone("thigh", side, joint(side * hipOffset, 0), knee, "hips");
    bone("shin", side, knee, ankle, "thigh");
    const splay = articulation((foot.turn ?? 0) * side, 0);
    bone(
      "foot",
      side,
      ankle,
      splay.position(
        joint(side * ankleX, legFloor + foot.depth * 0.28, ankleZ + foot.length * 0.72),
        ankle,
      ),
      "shin",
    );
    let q0 = 0;
    function leg(
      f: Profile,
      part: Part,
      t: number,
      cx: number,
      y: number,
      z: number,
      w: number,
      d: number,
      pile = f.pile,
    ) {
      const [sw, sd, dx, dz] = section(f, t);
      const ring = range(12).map((i) => {
        const a = ((i - 1) * tau) / 12,
          lat = Math.sin(a),
          face = Math.cos(a);
        const toe =
          part === "foot" ? Math.max(face, 0) * 0.07 * foot.length * (1 - Math.abs(lat)) : 0;
        return point(
          side * (cx + dx + lat * w * sw * 0.5),
          y,
          z + dz + face * d * sd * 0.5 + toe,
          pile,
          lat,
          face,
        );
      });
      if (part === "foot" && foot.turn)
        for (const k of ring) {
          nodes[k].p = splay.position(nodes[k].p, ankle);
          rotations[k] = (v) => splay.vector(...v);
        }
      mirrorRing(ring);
      track(part, side, t, ring);
      loft(ring, loop, part, side, t, q0 - t);
      q0 = t;
      loop = ring;
    }
    const kneeW = Math.min(thigh.width * 0.84, Math.max(thigh.width * 0.58, shin.width * 0.86));
    leg(
      thigh,
      "thigh",
      0.12,
      hipOffset,
      kneeY * 0.12,
      kneeZ * 0.16,
      thigh.width * 0.97,
      thigh.depth,
    );
    leg(
      thigh,
      "thigh",
      0.38,
      Math.max(hipOffset + 0.6 + stance.kneeOut * 0.36, thigh.width * 0.52),
      kneeY * 0.38,
      kneeZ * 0.39,
      thigh.width * (1 + thigh.bias * 0.23),
      thigh.depth * (1 + thigh.bias * 0.28),
    );
    leg(
      thigh,
      "thigh",
      0.75,
      kneeX,
      kneeY * 0.75,
      kneeZ * 0.81,
      mix(thigh.width, kneeW, 0.59),
      mix(thigh.depth, shin.depth, 0.53),
    );
    leg(
      thigh,
      "thigh",
      1,
      kneeX,
      kneeY,
      kneeZ,
      kneeW,
      Math.max(shin.depth * 0.84, kneeW) * 0.98,
      (thigh.pile + shin.pile) * 0.5,
    );
    q0 = 0;
    const ankleD = Math.min(foot.depth, shin.depth * 0.62 * shin.end);
    const ankleW = Math.min(foot.width * 0.88, shin.width * 0.67 * shin.end);
    for (const [t, width, depth, back] of [
      [0.17, 0.94, 0.97, 0.25],
      [0.39, 1, 1.04, 0.75],
      [0.59, 0.89, 0.92, 1],
      [0.77, 0.68, 0.75, 0.82],
      [1, 0, 0, 0],
    ]) {
      const k = Math.min(1, Math.abs(bend) / 10);
      leg(
        shin,
        "shin",
        t,
        mix(kneeX, ankleX, t),
        mix(kneeY, ankleY, t),
        mix(kneeZ, ankleZ, t) - bend * back,
        t === 1 ? ankleW : shin.width * width * (1 + shin.bias * (0.5 - t)),
        t === 1 ? ankleD : shin.depth * depth * (1 + k * 0.06),
        t === 1 ? (shin.pile + foot.pile) * 0.5 : shin.pile,
      );
    }
    q0 = 0;
    for (const [t, w, d] of [
      [0.26, 0.83, 0.65],
      [0.53, 1, 0.94],
      [0.83, 1, 1],
      [0.99, 0.91, 0.94],
    ]) {
      leg(
        foot,
        "foot",
        t,
        ankleX,
        ankleY - foot.depth * t,
        ankleZ + foot.length * (d * 0.5 - 0.29),
        foot.width * w,
        foot.length * d,
      );
    }
    const sole = point(side * ankleX, legFloor, ankleZ + foot.length * 0.16, foot.pile * 0.4, 0, 0);
    if (foot.turn) {
      nodes[sole].p = splay.position(nodes[sole].p, ankle);
      rotations[sole] = (v) => splay.vector(...v);
    }
    mirrorRing([sole]);
    cap(loop, sole, "foot", side, true);
    track("foot", side, 1, [sole]);
    if (suit && !thigh.sculpt && !hips.sculpt) tailorLeg(nodes, rings, side);
    function edge(j: number, i: number) {
      return trunk[j][(16 + i * side) % 16];
    }
    loop = [
      ...range(5).map((i) => edge(6, 2 + i)),
      edge(7, 6),
      ...range(5).map((i) => edge(8, 6 - i)),
      edge(7, 2),
    ];
    track("arm", side, 0, loop);
    const upper = profile(body, "arm", side),
      lower = profile(body, "forearm", side),
      hand = profile(body, "hand", side);
    // The seam may be wider than the nominal cut after adding stuffing.
    const shoulder = Math.max(
      chest.width * 0.45,
      suit ? 100 * side * nodes[loop[2]].p[0] - 2.45 : 0,
    );
    const armTop = topWaist + chest.length * 0.68;
    const reach = Math.max(waist.width, seat) * 0.5 + Math.max(lower.width, hand.width) * 0.55 + 5;
    const upperTilt = (upper.angle ?? 0) * rad;
    const lowerTilt = ((lower.angle ?? 0) + (upper.angle ?? 0)) * rad;
    const extension = (dx: number, dy: number, angle: number) => [
      dx * Math.cos(angle) + dy * Math.sin(angle),
      dy * Math.cos(angle) - dx * Math.sin(angle),
    ];
    const [ex, ey] = extension(upper.length * 0.47 + upper.bend, upper.length * 0.87, upperTilt);
    const [wx, wy] = extension(lower.length * 0.34 + lower.bend, lower.length * 0.94, lowerTilt);
    const elbow = Math.max(shoulder + ex, reach - 6);
    const wrist = Math.max(
      elbow + wx,
      reach -
        1 -
        clamp(((lower.pitch ?? 0) + (upper.pitch ?? 0)) / 40) * Math.min(25, reach * 0.69),
    );
    const elbowHeight = armTop - ey;
    const wristHeight = elbowHeight - wy;
    const twistAngle = palmTurn(hand);
    const { turn: aim = 0, pitch: flex = 0 } = suit ? elbowPose(lower) : lower;
    const swing = hand.length * 0.24 + hand.bend;
    const elbowJoint = joint(side * elbow, elbowHeight, -0.5);
    const wristJoint = joint(side * wrist, wristHeight, 4.5);
    const shoulderJoint = joint(side * shoulder, armTop);
    function pose(v: Vec, part: Part, t: number, vector = false): Vec {
      const turns = [
        [
          hand.pitch ?? 0,
          part === "hand"
            ? Math.min(1, 0.5 + 2.6 * t)
            : part === "forearm"
              ? clamp((t - 0.76) / 0.48)
              : 0,
          wristJoint,
        ],
        [
          flex,
          part === "arm"
            ? clamp((t - 0.7) / 0.6)
            : part === "forearm"
              ? Math.min(1, 0.5 + 2.3 * t)
              : 1,
          elbowJoint,
        ],
        [
          side * aim,
          part === "arm"
            ? clamp((t - 0.7) / 0.6)
            : part === "forearm"
              ? Math.min(1, 0.5 + 2.3 * t)
              : 1,
          elbowJoint,
          true,
        ],
        [upper.pitch ?? 0, part === "arm" ? Math.min(1, t / 0.35) : 1, shoulderJoint],
      ] as const;
      for (const [angle, amount, center, yaw] of turns)
        if (angle && amount) {
          const r = yaw ? articulation(angle * amount, 0) : articulation(0, angle * amount);
          v = vector ? r.vector(...v) : r.position(v, center);
        }
      return v;
    }
    const posedElbow = pose(elbowJoint, "arm", 1),
      posedWrist = pose(wristJoint, "forearm", 1);
    bone("arm", side, shoulderJoint, posedElbow, "chest");
    bone("forearm", side, posedElbow, posedWrist, "arm");
    bone(
      "hand",
      side,
      posedWrist,
      pose(joint(side * (wrist + swing), wristHeight - hand.length, 7.5), "hand", 1),
      "forearm",
    );
    q0 = 0;
    function arm(
      f: Profile,
      part: Part,
      t: number,
      cx: number,
      y: number,
      z: number,
      w: number,
      d: number,
      angle: number,
      pile = f.pile,
    ) {
      const [sw, sd, dx, dz] = section(f, t);
      const rotation =
        angle * rad +
        (part === "arm"
          ? upperTilt * t
          : part === "forearm"
            ? mix(upperTilt, lowerTilt, t)
            : lowerTilt * (1 - t));
      const cs = Math.cos(rotation),
        sn = Math.sin(rotation);
      const ring = range(12).map((i) => {
        const a = ((i - 2) * tau) / 12,
          x = -Math.cos(a),
          front = -Math.sin(a);
        return point(
          side * (cx + dx + x * w * 0.5 * cs * sw),
          y + x * w * 0.5 * sn * sw,
          z + front * d * 0.5 * sd + dz,
          pile,
          x,
          front,
          [side * sn, -cs, 0],
        );
      });
      const twist =
        twistAngle && (part === "hand" || part === "forearm")
          ? articulation(
              side *
                twistAngle *
                (part === "hand" ? Math.min(1, 0.86 + 0.79 * t) : t * t * (3 - 2 * t) * 0.86),
              0,
            )
          : undefined;
      const center = joint(side * (cx + dx), y, z + dz);
      const rotate = (v: Vec) => pose(twist ? twist.vector(...v) : v, part, t, true);
      if (twist || lower.pitch || lower.turn || upper.pitch || hand.pitch)
        for (const k of ring) rotations[k] = rotate;
      for (const k of ring) {
        const n = nodes[k];
        if (twist) {
          n.p = twist.position(n.p, center);
          n.flow = twist.vector(...n.flow);
        }
        if (upper.pitch || lower.pitch || hand.pitch || lower.turn) {
          n.p = pose(n.p, part, t);
          n.flow = pose(n.flow, part, t, true);
        }
      }
      mirrorRing(ring);
      track(part, side, t, ring);
      loft(loop, ring, part, side, q0, t - q0);
      q0 = t;
      loop = ring;
    }
    const relaxed = suit && !upper.sculpt;
    arm(
      upper,
      "arm",
      0.12,
      shoulder + upper.width * (relaxed ? 0.277 : 0.31),
      armTop - (relaxed ? 3.28 : 0.6),
      0,
      upper.width * (relaxed ? 0.964 : 1.1),
      upper.depth * 1.04,
      relaxed ? 42 : 56,
    );
    arm(
      upper,
      "arm",
      0.34,
      mix(shoulder, elbow, relaxed ? 0.458 : 0.51),
      mix(armTop, elbowHeight, relaxed ? 0.354 : 0.26),
      0,
      upper.width * (1 + upper.bias * 0.28),
      upper.depth,
      32,
    );
    arm(
      upper,
      "arm",
      0.7,
      mix(shoulder, elbow, 0.78),
      mix(armTop, elbowHeight, 0.69),
      0.3,
      upper.width * 0.92,
      upper.depth * 0.92,
      22,
    );
    arm(
      upper,
      "arm",
      1,
      elbow,
      elbowHeight,
      -0.5,
      mix(upper.width, lower.width, 0.6) * 0.8,
      mix(upper.depth, lower.depth, 0.6) * 0.79,
      22,
      (upper.pile + lower.pile) * 0.5,
    );
    q0 = 0;
    for (const [t, k] of [
      [0.21, 0.98],
      [0.44, 1],
      [0.76, 0.86],
      [1, 0.66],
    ]) {
      const s = k * (1 + lower.bias * (0.5 - t)) * (1 + t * (lower.end - 1));
      arm(
        lower,
        "forearm",
        t,
        mix(elbow, wrist, t),
        mix(elbowHeight, wristHeight, t),
        -0.5 + 5 * t,
        lower.width * s,
        lower.depth * s,
        20,
        t === 1 ? (lower.pile + hand.pile) * 0.5 : lower.pile,
      );
    }
    q0 = 0;
    for (const [t, k] of [
      [0.19, 0.78],
      [0.44, 1],
      [0.77, 0.96],
      [0.94, 0.66],
    ]) {
      const s = k * (1 + hand.bias * (0.5 - t));
      arm(
        hand,
        "hand",
        t,
        wrist + swing * t,
        wristHeight - hand.length * t,
        4.5 + t * 3,
        hand.width * s,
        hand.depth * s,
        11,
      );
    }
    const [, , sx, sz] = section(hand, 1);
    const tip = point(
      side * (wrist + swing + sx),
      wristHeight - hand.length,
      7.5 + sz,
      hand.pile * 0.6,
      0,
      0,
    );
    const tipTurn = articulation(side * twistAngle, 0);
    rotations[tip] = (v) => pose(tipTurn.vector(...v), "hand", 1, true);
    nodes[tip].p = pose(nodes[tip].p, "hand", 1);
    nodes[tip].flow = pose(nodes[tip].flow, "hand", 1, true);
    mirrorRing([tip]);
    cap(loop, tip, "hand", side);
    track("hand", side, 1, [tip]);
  }
  const start = [
    trunk[0][7],
    trunk[0][8],
    trunk[0][9],
    trunk[1][9],
    trunk[2][9],
    trunk[2][8],
    trunk[2][7],
    trunk[1][7],
  ];
  // Parallel cross sections rotate with the spine of the tail. A gradual
  // lateral sweep keeps its silhouette readable from the front.
  let ring = start;
  let x = 0,
    y = topHip * 0.55,
    z = -hips.depth * 0.43;
  const bare = tail.length === 0;
  const sweep = suit && !tail.sculpt;
  // The missing middle of the hip grid is also the tail socket. It
  // follows the finished seat (including contour, body size and fullness).
  const seatCenter = nodes[trunk[1][8]].p;
  if (sweep || bare) {
    y = seatCenter[1] * 100 + center;
    z = seatCenter[2] * 100;
  }
  // A bob or puff has almost no free spine between its two ends.
  // Limit curvature before the rings fold through their neighbours.
  const compact = sweep
    ? smooth((Math.max(tail.width, tail.depth) / Math.max(1, tail.length) - 0.25) / 0.42)
    : 0;
  const drape = (tail.drape ?? 0) * 0.01;
  const tailStart = joint(x, y, z);
  let dx = 0,
    dy = 0,
    dz = -1;
  for (let j = 1; j <= 9; j++) {
    const t = j / 10;
    const [sw, sd, ox, oz] = section(tail, t);
    const offset = sweep ? Math.min(1, tail.length / Math.max(1, tailBase.length)) : 1;
    let a =
      (-35 +
        (tail.angle ?? 0) +
        tail.bend * (t * 1.7 - 0.26) +
        22 * Math.sin((t - 0.62) * Math.PI * 2)) *
      rad;
    const turn = (15 + 37 * Math.sin(t * 2.55) + (tail.swing ?? 0)) * rad;
    // Let the first rings clear the rump before the bend starts. A full
    // swing from the base swept the inner half of the brush into the leg.
    const clearance = sweep ? smooth(t * 2.824) : 1;
    const limit = (57 + 32 * smooth((t - 0.24) * 2.1)) * rad;
    const bank = sweep ? clamp(turn, -limit, limit) : turn;
    const lateral = bank * (0.24 + 0.76 * clearance) * (1 - 0.91 * compact);
    const len = tail.length * 0.097;
    const r = (0.22 + 0.91 * Math.sin(Math.PI * t) ** 0.63) * (1 + tail.bias * (0.52 - t) * 2);
    if (drape && len > 0) {
      // Transfer the length that would have passed below the soles
      // into a trailing segment. The section tangent follows the floor.
      const radius = 0.5 * sd * tail.depth * r;
      const drop = -(36 + 43 * clamp(t / 0.26)) * rad;
      const angle = mix(a, drop, drape);
      const minSlope = clamp((floor + radius - y) / len, -1, 1);
      const slope = Math.max(Math.sin(angle), minSlope);
      a = Math.asin(slope);
    }
    if (sweep)
      a = mix(
        clamp(a, -1.286, 1.968) * (0.29 + 0.71 * clearance),
        clamp((tail.angle ?? 0) * 0.46 + tail.bend * 0.17 - 7, -23, 34) * rad,
        compact,
      );
    dx = Math.cos(a) * Math.sin(lateral);
    dy = Math.sin(a);
    dz = -Math.cos(a) * Math.cos(lateral);
    x += len * dx;
    y += len * dy;
    z += len * dz;
    const ring2 = range(8).map((i) => {
      const angle = ((i - 1) * tau) / 8;
      const rx = -Math.sin(angle),
        ry = -Math.cos(angle);
      if (bare) {
        // Fill the old socket with a fair continuation of the hips.
        // Keep its chart and topology so saved brush strokes still load.
        const edge = nodes[start[i]],
          s = edge.p;
        return point(
          s[0] * 100 * (1 - t),
          mix(s[1] * 100 + center, y, t),
          mix(s[2] * 100, z, t * (2 - t)),
          mix(edge.pile, hips.pile, t),
          edge.lateral * (1 - t),
          mix(edge.front, -1, t * (2 - t)),
        );
      }
      const h = ry * sd * tail.depth * 0.5 * r;
      const w = rx * sw * tail.width * 0.5 * r;
      return point(
        x + ox * offset + w * Math.cos(lateral) - h * Math.sin(a) * Math.sin(lateral),
        y + h * Math.cos(a),
        z + oz * offset + w * Math.sin(lateral) + h * Math.sin(a) * Math.cos(lateral),
        mix(hips.pile, tail.pile, clamp(t * 5)),
        rx,
        ry,
        [dx, dy, dz],
      );
    });
    for (let i = 0; i < 8; i++) pair(ring2[i], ring2[(10 - i) % 8]);
    if (!bare) track("tail", 0, t, ring2);
    loft(ring, ring2, "tail", 0, t - 0.1, 0.1);
    ring = ring2;
  }
  if (drape && tail.length > 0 && y + dy * tail.length * 0.1 < floor) {
    const old = Math.hypot(dx, dz) || 1;
    dy = clamp((floor - y) / (tail.length * 0.1), -1, 1);
    const length = Math.sqrt(1 - dy * dy) / old;
    dx *= length;
    dz *= length;
  }
  const [, , endX, endZ] = section(tail, 1);
  const endShift = sweep && !bare ? Math.min(1, tail.length / Math.max(1, tailBase.length)) : 0;
  const tip = bare
    ? point(0, y, z, hips.pile, 0, -1)
    : point(
        x + dx * tail.length * 0.1 + endX * endShift,
        y + dy * tail.length * 0.1,
        z + dz * tail.length * 0.1 + endZ * endShift,
        tail.pile,
        0,
        0,
        [dx, dy, dz],
      );
  if (!bare) track("tail", 0, 1, [tip]);
  pair(tip, tip);
  cap(ring, tip, "tail", 0);
  applyPatterns(body, faces, nodes, mirror, rotations);
  if (suit) {
    fitSleeves(nodes, rings, body);
    if (!bare) fitTail(nodes, rings, selection, tailBase, tailStart, start);
  }
  if (!bare) bone("tail", 0, tailStart, nodes[tip].p, "hips");
  const skull = {
    width: head.width * 0.01,
    depth: head.depth * 0.01,
    height: head.length * 0.01,
    chin: (chin - center) * 0.01,
    z: front * 0.01,
  };
  const pose = neckJoint(skull, head);
  const neutral =
    pose || bones.some((b) => !b.side && b.part !== "tail" && body.parts[b.id].links?.length)
      ? nodes.map((n) => n.p)
      : undefined;
  if (pose) {
    const affected = new Set<number>();
    for (const f of faces) if (f.part === "head") for (const k of f.corners) affected.add(k);
    // Keep the collar anchored to the sternum. Blend up over the two
    // neck rings, sharing the top ring with the first skull section.
    function move(k: number, blend: number) {
      const n = nodes[k],
        p = pose!.world(n.p),
        d = pose!.vector(...n.flow);
      n.p = n.p.map((a, j) => mix(a, p[j], blend)) as Vec;
      // The uncombed nodes share the same default down vector.
      n.flow = n.flow.map((a, j) => mix(a, d[j], blend)) as Vec;
    }
    const collar = new Set(trunk[11]);
    for (const k of affected) move(k, collar.has(k) ? (suit ? 0.894 : 0.65) : 1);
    for (const k of trunk[10]) move(k, suit ? 0.411 : 0.2);
    const headBone = bones.find((b) => b.part === "head")!,
      neckBone = bones.find((b) => b.part === "neck")!;
    headBone.root = neckBone.tip = pose.world(headBone.root);
    headBone.tip = pose.world(headBone.tip);
    headBone.path = [headBone.root, headBone.tip];
    neckBone.path = [neckBone.root, neckBone.tip];
  }
  const chain = shapeChains(body, bones, rings, nodes, pose);
  for (const [j, side] of ([1, -1] as const).entries()) {
    sockets.hands[j] = nodes[rings[socket("hand", side)]!.at(-1)!.keys[0]].p;
    sockets.feet[j] = nodes[rings[socket("foot", side)]!.at(-1)!.keys[0]].p;
  }
  return {
    nodes,
    bones,
    faces,
    mirror,
    ...chain,
    neutral,
    head: skull,
    sockets,
    floor: (floor - center) * 0.01,
    top: (crown - center) * 0.01,
  };
}

// Work in the canonical (+X) order for both limbs, so the same component
// can be installed independently on either side of a welded junction.
function applyPatterns(
  body: Body,
  faces: Chart[],
  nodes: Node[],
  mirror: number[],
  rotations: Array<(v: Vec) => Vec>,
) {
  if (
    !Object.entries(body.parts).some(([key, sel]) => {
      const p = option(key.replace(/[LR]$/, "") as Part, sel.style);
      return p.sculpt || p.groom;
    })
  )
    return;
  const groups = new Map<string, { s: Side; part: Part; keys: Set<number> }>();
  for (const f of faces) {
    const id = socket(f.part, f.side);
    let part = groups.get(id);
    if (!part) {
      part = { s: f.side, part: f.part, keys: new Set() };
      groups.set(id, part);
    }
    for (const k of f.corners) part.keys.add(f.side < 0 ? mirror[k] : k);
  }
  const delta = new Float64Array(nodes.length * 8);
  for (const { part, s, keys } of groups.values()) {
    const f = profile(body, part, s),
      { sculpt, groom } = f;
    if (part === "head" && openShell(body)) continue;
    const base = option(part, f.id);
    const sign = s || 1;
    const factor = f.pile / Math.max(base.pile, 0.01);
    let j = 0;
    for (const k of Array.from(keys).sort((a, b) => a - b)) {
      const i = (s < 0 ? mirror[k] : k) * 8;
      if (sculpt) {
        const scale = part === "tail" && baseOf(body.family) === "Fursuit" ? base : f;
        delta[i] += sculpt[j] * scale.width * sign * 0.00001;
        delta[i + 1] += sculpt[j + 1] * scale.length * 0.00001;
        delta[i + 2] += sculpt[j + 2] * scale.depth * 0.00001;
      }
      delta[i + 3]++;
      if (groom) {
        delta[i + 4] += groom[j] * factor * sign;
        delta[i + 5] += groom[j + 1] * factor;
        delta[i + 6] += groom[j + 2] * factor;
        delta[i + 7]++;
      }
      j += 3;
    }
  }
  for (let k = 0; k < nodes.length; k++) {
    const i = k * 8,
      n = nodes[k],
      total = delta[i + 3];
    if (!total) continue;
    // The fitted displacement and comb were authored on a relaxed arm.
    // Rotating only the underlying cuff folds the relief back through it
    // when an atelier glove is turned independently of its sleeve.
    const orient = rotations[k];
    if (orient)
      for (const j of [i, i + 4]) {
        const v = orient([delta[j], delta[j + 1], delta[j + 2]]);
        for (let a = 0; a < 3; a++) delta[j + a] = v[a];
      }
    for (let a = 0; a < 3; a++) n.p[a] += delta[i + a] / total;
    const guides = delta[i + 7];
    if (guides) {
      const x = delta[i + 4] / guides,
        y = delta[i + 5] / guides,
        z = delta[i + 6] / guides;
      n.pile = Math.hypot(x, y, z);
      if (n.pile > 0) n.flow = [x / n.pile, y / n.pile, z / n.pile];
      n.slope = 0;
    }
  }
  // Project the measured comb into the local frame shared by CPU brushes
  // and the GPU. Smooth the lift across the control ring, including seams.
  const normals = new Float64Array(nodes.length * 3);
  for (const {
    corners: [a, b, c, d],
  } of faces) {
    const A = nodes[a].p,
      B = nodes[b].p,
      C = nodes[c].p,
      D = nodes[d].p;
    const x = C[0] - A[0],
      y = C[1] - A[1],
      z = C[2] - A[2],
      u = D[0] - B[0],
      v = D[1] - B[1],
      w = D[2] - B[2];
    for (const i of [a, b, c, d]) {
      normals[i * 3] += y * w - z * v;
      normals[i * 3 + 1] += z * u - x * w;
      normals[i * 3 + 2] += x * v - y * u;
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.slope === undefined) continue;
    const x = normals[i * 3],
      y = normals[i * 3 + 1],
      z = normals[i * 3 + 2];
    const lift = clamp(
      (x * n.flow[0] + y * n.flow[1] + z * n.flow[2]) / (Math.hypot(x, y, z) || 1),
      0.201,
      0.997,
    );
    n.slope = Math.sqrt(1 - lift * lift) / lift;
  }
}
