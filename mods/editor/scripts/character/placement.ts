import type { FaceFit, FaceRegion } from "@mods/fur";
import { clamp, mix, rad, smooth } from "../math.ts";
import type { Surface, Vec, Vertex } from "../model/sheet.ts";
import { dual, faceLimits, type Body, type Side } from "./catalog.ts";
import { foundation } from "./backing.ts";
import { panel } from "./padding.ts";
import type { Cage } from "./cage.ts";
import { faceRegion, plush, type DetailMesh } from "./geometry.ts";
import { trianglePicker } from "../model/picking.ts";
import type { Inserts } from "./panels.ts";

// File limits are deliberately more permissive than the physical travel of
// the pieces. Old recipes stay readable. The controls and the actual fitting
// both use the same stops, including for a drag started in the viewport.
type Setting = keyof typeof faceLimits;
type Travel = Partial<Record<Setting, number | [number, number]>>;
const travel: Record<FaceRegion, Travel> = {
  eyes: {
    width: [56, 148],
    height: [50, 153],
    depth: [60, 164],
    x: 41,
    y: 48,
    z: [-6, 13],
    pitch: 25,
    yaw: 25,
    roll: 56,
    curve: 21,
    taper: 43,
  },
  brows: { x: 53, y: 60, z: [-5, 10], pitch: 28, yaw: 28, roll: 68, curve: 34, taper: 55 },
  forehead: {
    width: [77, 132],
    height: [78, 136],
    depth: [81, 135],
    x: 29,
    y: 29,
    z: [-15, 23],
    pitch: 15,
    yaw: 17,
    roll: 24,
    curve: 23,
    taper: 26,
  },
  crown: {
    width: [76, 134],
    height: [75, 141],
    depth: [80, 145],
    x: 31,
    y: 42,
    z: 42,
    pitch: 26,
    yaw: 25,
    roll: 29,
    curve: 24,
    taper: 31,
  },
  ruff: {
    width: [65, 155],
    height: [66, 161],
    depth: [68, 153],
    x: 28,
    y: 51,
    z: 34,
    pitch: 24,
    yaw: 33,
    roll: 26,
    curve: 32,
    taper: 39,
  },
  fringe: { x: 64, y: 51, z: 47, pitch: 55, yaw: 58, roll: 71, curve: 44, taper: 52 },
  cheeks: {
    width: [55, 158],
    height: [53, 162],
    depth: [61, 152],
    x: [-43, 52],
    y: 54,
    z: 50,
    pitch: 30,
    yaw: 39,
    roll: 38,
    curve: 31,
    taper: 35,
  },
  ears: {
    width: [51, 185],
    height: [47, 195],
    depth: [53, 182],
    x: 52,
    y: 56,
    z: 58,
    pitch: 57,
    yaw: 61,
    roll: 72,
    curve: 44,
    taper: 45,
  },
  muzzle: {
    width: [61, 155],
    height: [65, 145],
    depth: [59, 174],
    x: 31,
    y: 33,
    z: [-24, 53],
    pitch: 24,
    yaw: 25,
    roll: 22,
    curve: 24,
    taper: 37,
  },
  nose: {
    width: [48, 177],
    height: [42, 168],
    depth: [51, 167],
    x: 21,
    y: 25,
    z: [-15, 22],
    pitch: 31,
    yaw: 30,
    roll: 39,
    curve: 14,
    taper: 35,
  },
  mouth: {
    width: [64, 144],
    height: [62, 148],
    depth: [68, 141],
    x: 19,
    y: [-33, 22],
    z: 24,
    pitch: 21,
    yaw: 19,
    roll: 20,
    curve: 31,
    taper: 33,
  },
  tongue: {
    width: [56, 163],
    height: [52, 164],
    depth: [60, 180],
    x: 26,
    y: 22,
    z: 39,
    pitch: 33,
    yaw: 31,
    roll: 30,
    curve: 21,
    taper: 39,
  },
  teeth: {
    width: [68, 144],
    height: [54, 163],
    depth: [66, 159],
    x: 17,
    y: 15,
    z: 18,
    pitch: 24,
    yaw: 21,
    roll: 24,
    curve: 16,
    taper: 31,
  },
  whiskers: {
    width: [54, 169],
    height: [54, 182],
    depth: [51, 175],
    x: 24,
    y: 24,
    z: 24,
    pitch: 33,
    yaw: 39,
    roll: 41,
    curve: 30,
    taper: 38,
  },
  visor: {
    width: [80, 132],
    height: [77, 144],
    depth: [75, 145],
    x: 28,
    y: 34,
    z: [-26, 39],
    pitch: 21,
    yaw: 24,
    roll: 26,
    curve: 23,
    taper: 24,
  },
};
export function fitRange(
  key: FaceRegion,
  control: Setting,
  signal = false,
): [number, number, number] {
  const limits = faceLimits[control];
  const stop = signal ? undefined : travel[key][control];
  if (stop === undefined) return limits;
  return typeof stop === "number" ? [-stop, stop, limits[2]] : [stop[0], stop[1], limits[2]];
}

type Head = Cage["head"];
export type Piece = {
  key: FaceRegion;
  side: Side;
  fit: FaceFit;
  box: { low: Vec; high: Vec };
  points: Vertex[];
};
const motionKeys = [
  "x",
  "y",
  "z",
  "width",
  "height",
  "depth",
  "pitch",
  "roll",
  "yaw",
  "curve",
  "taper",
  "fold",
] as const;
function motion(g: Piece, h: Head, f: Body["face"], sewnEar = false) {
  const {
    key,
    side,
    box: { low, high },
  } = g;
  // Several simultaneous edits may compete for the same seam allowance.
  // Limit their combined excursion rather than clipping individual points.
  const fit: FaceFit = {};
  let cost = 0;
  for (const k of motionKeys) {
    if (g.fit[k] === undefined || (k === "fold" && key !== "ears")) continue;
    const [min, max, base] = fitRange(key, k);
    const v = clamp(g.fit[k]!, min, max);
    fit[k] = v;
    if (k !== "fold") cost += ((v - base) / (v < base ? base - min : max - base)) ** 2;
  }
  if (!cost && !fit.fold) return;
  const gain = Math.min(
    1,
    Math.sqrt((sewnEar ? 1.12 : key === "ears" || key === "brows" ? 3.6 : 2.4) / cost),
  );
  const span = (k: number) => Math.max(0.001, high[k] - low[k]);
  const hanging = key === "ears" && [2, 11].includes(g.fit.form ?? f.ears);
  const ox = dual(key) ? (low[0] + high[0]) / 2 : 0,
    oy = mix(low[1], high[1], key === "ears" ? (hanging ? 0.79 : 0.21) : 0.5),
    oz = key === "muzzle" ? h.z + h.depth * 0.42 : (low[2] + high[2]) / 2;
  const radius = Math.min(h.depth, h.width, h.height);
  const mm = 0.001 * Math.min(1, radius / 0.297);
  const horizontal = key === "muzzle" || key === "nose" || key === "tongue" || key === "whiskers";
  const chart = key === "eyes" || key === "brows";
  const xr = rad * (fit.pitch ?? 0),
    yr = rad * (fit.yaw ?? 0) * side,
    zr = -rad * (fit.roll ?? 0) * side;
  const tilt = (fit.taper ?? 0) * 0.01;
  const bend = (fit.curve ?? 0) * mm;
  const xs = (fit.width ?? 100) / 100 - 1,
    ys = (fit.height ?? 100) / 100 - 1,
    zs = (fit.depth ?? 100) / 100 - 1;
  const dx = (fit.x ?? 0) * mm * side,
    dy = (fit.y ?? 0) * mm,
    dz = (fit.z ?? 0) * (key === "visor" ? 0.001 : mm);
  const fold = rad * (fit.fold ?? 0);
  const hinge = (hanging ? oy - high[1] : low[1] - oy) + span(1) * (g.fit.hinge ?? 54) * 0.01;
  const elev = (x: number, y: number) =>
    h.z +
    h.depth *
      0.5 *
      panel(clamp((x * 2) / h.width, -0.98, 0.98), clamp(((y - h.chin) * 2) / h.height - 1, -1, 1));
  const center = chart ? elev(ox, oy) : oz;
  function apply(p: Vertex, weight: number) {
    const w = gain * weight;
    if (w <= 0) return;
    if (key === "tongue" && f.muzzle >= 6) {
      // Push the tongue along its own length. A coordinate-dependent
      // rigid rotation can turn the tip inside out against a fixed root.
      // Keep successive sections in order and allow the free end to
      // drop only after clearing the far side of the lower lip.
      const out = f.mouth === 4;
      const u = clamp((p[2] - low[2]) / span(2));
      const free = out ? smooth((u - 0.58) * 2.5) : 0;
      const t = out ? smooth((u - 0.106) * 1.091) : smooth((u - 0.283) * 1.406);
      const k = w * t;
      const long = zs * span(2) * 0.727 + dz;
      const travel = span(2) * (out ? 0.206 : f.teeth === 5 ? 0.124 : 0.193);
      const forward = long < 0 ? travel * Math.tanh(long / travel) : long;
      p[2] += k * forward;
      const twist = k * zr * (out ? 0.68 : 0.38);
      const x = p[0] * (1 + k * xs) * (1 - tilt * k);
      const y = (p[1] - oy) * (1 + k * ys);
      const shift = k * (dy - xr * span(2) * u + bend * u * u);
      const lift = h.height * ((out || shift > 0 ? 0.011 : 0.005) + 0.094 * free);
      const side = k * (dx + yr * span(2) * u);
      const travelX = h.width * (0.029 + 0.084 * free);
      p[0] = x * Math.cos(twist) - y * Math.sin(twist) + travelX * Math.tanh(side / travelX);
      const rise = y * Math.cos(twist) + x * Math.sin(twist) + lift * Math.tanh(shift / lift);
      p[1] = oy + rise;
      return;
    }
    const yScale = 1 + w * ys;
    const t = clamp(horizontal ? ((p[2] - oz) * 2) / span(2) : ((p[1] - oy) * 2) / span(1), -1, 1);
    const x = (p[0] - ox) * (1 + w * xs) * (1 - w * tilt * t);
    let y =
      (p[1] - oy) * yScale +
      w * bend * (horizontal ? t : clamp(((p[0] - ox) * 2) / span(0), -1, 1)) ** 2;
    let z = (p[2] - (chart ? elev(p[0], p[1]) : oz)) * (1 + w * zs);
    const along = hanging ? -y : y;
    if (fold && along > hinge * yScale) {
      // The centre line bends along a circular arc. Keep its radius larger
      // than the local thickness, even on a short, thick folded ear.
      const delta = along - hinge * yScale;
      const arc = Math.max(
        span(1) * yScale * 0.185,
        Math.abs(fold) * span(2) * (sewnEar ? 0.79 : 0.31),
      );
      const theta = fold * clamp(delta / arc);
      const radius = arc / fold;
      const extra = Math.max(0, delta - arc);
      y = hinge * yScale + (radius - z) * Math.sin(theta) + extra * Math.cos(theta);
      if (hanging) y = -y;
      z = radius * (1 - Math.cos(theta)) + z * Math.cos(theta) + extra * Math.sin(theta);
    }
    const a = y * Math.cos(w * xr) - z * Math.sin(w * xr);
    const b = y * Math.sin(w * xr) + z * Math.cos(w * xr);
    const r = x * Math.cos(w * yr) + b * Math.sin(w * yr);
    p[0] = ox + r * Math.cos(w * zr) - a * Math.sin(w * zr) + w * dx;
    p[1] = oy + r * Math.sin(w * zr) + a * Math.cos(w * zr) + w * dy;
    const depth = b * Math.cos(w * yr) - x * Math.sin(w * yr) + w * dz;
    p[2] = (chart ? elev(p[0], p[1]) : center) + depth;
  }
  return Object.assign(apply, { cost: Math.min(1, cost / 2.4) });
}
// Preserve the cross section of a stitched eyebrow while bending the strip
// around a different forehead. Its original path can be much steeper than
// the analytical eye panel, so subtract the local centre of the ribbon.
function browPath(g: Piece, relief: (p: Vertex) => number) {
  const sums = new Float64Array(11),
    weights = new Float64Array(11);
  const u = (x: number) =>
    ((x - g.box.low[0]) * 10) / Math.max(0.001, g.box.high[0] - g.box.low[0]);
  for (const p of g.points) {
    const t = u(p[0]),
      d = relief(p);
    for (let i = 0; i < 11; i++) {
      const w = Math.max(0, 1 - Math.abs(t - i) * 0.58) ** 2;
      sums[i] += w * d;
      weights[i] += w;
    }
  }
  for (let i = 0; i < 11; i++) sums[i] /= weights[i] || 1;
  return (x: number) => {
    const t = u(x),
      i = clamp(Math.floor(t), 0, 9);
    return mix(sums[i], sums[i + 1], t - i);
  };
}

// Shave a narrow seam allowance into the cloth directly under the
// finished brow. Work in millimetres after placement, so the trim
// follows an asymmetric edit and doesn't leave a bald spot behind.
function trimBrow(brow: Piece, groups: Map<string, Piece>) {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const p of brow.points) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  }
  for (const id of ["forehead1", "eyes" + brow.side, "fringe1"]) {
    const support = groups.get(id);
    if (!support) continue;
    for (const p of support.points) {
      if (
        p[4] > -2097152 ||
        p[0] < x0 - 0.022 ||
        p[0] > x1 + 0.022 ||
        p[1] < y0 - 0.022 ||
        p[1] > y1 + 0.022
      )
        continue;
      const code = -p[4] - 2097152;
      const length = code >>> 16;
      // Preserve the groomed guides of the fitted cutting patterns.
      if (length <= 1 || length >= 96) continue;
      let d = 0.024 ** 2;
      for (const q of brow.points) {
        const dz = p[2] - q[2];
        if (dz > 0.004 || dz < -0.035) continue;
        d = Math.min(d, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + 0.16 * dz * dz);
        if (d < 0.008 ** 2) break;
      }
      const close = smooth((0.024 - Math.sqrt(d)) / 0.016);
      if (close > 0) p[4] += 65536 * Math.round((length - 1) * close);
    }
  }
}

// Work in the tangent chart of the face rather than rotating a flat decal
// around a world-space box. The relief (including the lens return and the
// underside of the piping) is reapplied to the new seat. Near a temple the
// chart rolls away instead of letting the pattern slide off the head.
function mount(
  g: Piece,
  move: ReturnType<typeof motion>,
  h: Head,
  depth: ReturnType<typeof foundation>,
) {
  const brow = g.key === "brows";
  const rx = h.width / 2,
    ry = h.height / 2,
    rz = h.depth / 2,
    cy = h.chin + ry;
  const relief = (p: Vertex) =>
    (p[2] - h.z) / rz - panel(clamp(p[0] / rx, -0.98, 0.98), clamp((p[1] - cy) / ry, -1, 1));
  const stroke = brow || !g.points.some((p) => p[4] <= -8 && p[4] > -2097152);
  const path = stroke ? browPath(g, relief) : undefined;
  const scale = clamp((g.fit.depth ?? 100) / 100, 0.52, 1.66);
  let moveX = 0,
    moveY = 0;
  if (move && brow) {
    // At a temple translate the *whole* ribbon inwards first. Projecting
    // each point independently would crush a radial brow into a hairline.
    const { low, high } = g.box;
    const center: Vertex = [
      (low[0] + high[0]) / 2,
      (low[1] + high[1]) / 2,
      (low[2] + high[2]) / 2,
      0,
      0,
      0,
      0,
      1,
    ];
    move(center, 1);
    const x = center[0] / rx,
      y = (center[1] - cy) / ry;
    const r = Math.hypot(x, y);
    if (r > 0.725) {
      const inset = 1 - (0.725 + 0.073 * Math.tanh((r - 0.725) / 0.073)) / r;
      moveX = x * inset;
      moveY = y * inset;
    }
  }
  for (const p of g.points) {
    const raw = relief(p);
    const section = raw - (path?.(p[0]) ?? 0);
    move?.(p, 1);
    const lift = relief(p) - raw * scale;
    let x = p[0] / rx - moveX,
      y = (p[1] - cy) / ry - moveY;
    // Keep an inside edge on each side of the nose even at maximum width.
    const inside = x * g.side;
    if (inside < 0.064) x = g.side * (0.012 + 0.052 * Math.exp((inside - 0.064) / 0.052));
    const r = Math.hypot(x, y);
    const roll = brow ? 0.773 : 0.72;
    if (r > roll) {
      const k = (roll + 0.115 * Math.tanh((r - roll) / 0.115)) / r;
      x *= k;
      y *= k;
    }
    p[0] = rx * x;
    p[1] = cy + ry * y;
    const rest = h.z + rz * panel(x, y);
    const support = Math.max(depth(p[0], p[1]) ?? rest, rest - (stroke ? 0.39 : 0.235) * rz);
    // Keep the back embedded. A forward edit gives the material loft,
    // a backward edit flattens it without swallowing the eye.
    const offset = stroke
      ? (brow ? 0.019 : 0.007) +
        section * (0.431 + 0.569 * scale) +
        (brow ? 0.014 : 0.005) * Math.tanh(lift * 22)
      : section * (0.42 + 0.58 * scale) + (lift < 0 ? 0.015 : 0.048) * Math.tanh(lift * 18);
    p[2] = support + rz * offset;
  }
}

// Support planes around the finished aperture give a soft distance field
// even for very slanted, half-closed and asymmetric eyes. Leave a channel
// for the return of the eyelid. Press only the replaceable cheek foam,
// along the depth axis, so changing the nap does not shrink the opening.
const directions = Array.from({ length: 16 }, (_, i) => [
  Math.cos((i * Math.PI) / 8),
  Math.sin((i * Math.PI) / 8),
]);
function eyeRelief(
  g: Piece,
  pads: Piece | undefined,
  depth: ReturnType<typeof foundation>,
  h: Head,
) {
  if (!pads?.points.length) return;
  const lens = g.points.filter((p) => p[4] <= -8 && p[4] > -2097152);
  if (!lens.length) return;
  const edges = directions.map(([x, y]) => {
    let d = -Infinity;
    for (const p of lens) d = Math.max(d, x * p[0] + y * p[1]);
    return d;
  });
  const falloff = Math.min(h.width, h.height) * 0.154;
  for (const p of pads.points) {
    if (p[2] < h.z + h.depth * 0.15) continue;
    let distance = -Infinity;
    for (let i = 0; i < edges.length; i++) {
      const [x, y] = directions[i];
      distance = Math.max(distance, x * p[0] + y * p[1] - edges[i]);
      if (distance > falloff) break;
    }
    if (distance >= falloff) continue;
    const support = depth(p[0], p[1]);
    if (support === undefined) continue;
    const code = Math.max(0, -p[4] - 2097152) >>> 16;
    const nap = Math.min(0.029, (code >= 96 ? code - 96 : code) * 0.00087);
    const stop = support - nap - 0.007;
    const allowance = 0.024;
    const out = p[2] - stop + allowance;
    if (out <= 0) continue;
    const blend = smooth((falloff - distance) / (falloff * 0.82));
    p[2] -= blend * (out - allowance * Math.tanh(out / allowance));
  }
}

export function placeFace(
  mesh: DetailMesh,
  b: Body,
  surface: Surface,
  pieces: Inserts,
  groups: Map<string, Piece>,
) {
  const h = surface.body!.cage.head,
    f = b.face;
  const moves = new Map<string, NonNullable<ReturnType<typeof motion>>>();
  for (const [id, g] of groups) {
    const m = motion(
      g,
      h,
      f,
      g.key === "ears" && pieces.has("ear") && (g.fit.form ?? f.ears) === f.ears,
    );
    if (m) moves.set(id, m);
  }
  const lens = (side: Side) => {
    const form = groups.get("eyes" + side)?.fit.form ?? f.eyes;
    return form === f.eyes && form < 6 && pieces.has("lens");
  };
  const cheek = (side: Side) =>
    pieces.has("cheek") && (groups.get("cheeks" + side)?.fit.form ?? f.cheeks) === f.cheeks;
  const onScreen = (key: FaceRegion) =>
    f.visor && ["visor", "eyes", "brows", "nose", "mouth"].includes(key);
  const hz = h.depth / 2,
    hx = h.width / 2,
    hy = h.height / 2,
    cy = h.chin + hy;
  const lip = groups.get("mouth1")?.box;
  const tip = groups.get("nose1")?.box;
  const noseY = tip ? (tip.low[1] + tip.high[1]) / 2 : cy - hy * 0.33;
  const noseZ = tip ? (tip.low[2] + tip.high[2]) / 2 : h.z + hz * 1.52;
  const mouthY = lip ? (lip.high[1] - cy) / hy : -0.44;
  const after: Piece[] = [];
  const pressure = (side: Side) =>
    cheek(side) ? 1 - (groups.get("cheeks" + side)?.fit.padding ?? 55) / 55 : 0;
  const squeeze = [pressure(-1), 0, pressure(1)];
  const active = !!moves.size || squeeze.some(Boolean);
  // A joint edit of several overlapping sections must leave as much room
  // for the turn of the cloth as an edit to one section in isolation.
  const cost = (key: FaceRegion, side = 1) => moves.get(key + side)?.cost ?? 0;
  let load = cost("forehead") + cost("ruff") + cost("crown");
  for (const s of [-1, 1] as const) {
    if (cheek(s)) load += cost("cheeks", s);
    if (lens(s)) load += cost("eyes", s);
  }
  const mouthLoad = cost("muzzle") + cost("mouth") + cost("nose");
  const together = pieces.has("upper");
  const share = Math.min(1, Math.sqrt(2.62 / Math.max(1, load + (together ? mouthLoad : 0))));
  const jawShare = together ? share : Math.min(1, Math.sqrt(1.86 / Math.max(1, mouthLoad)));
  for (const [id, g] of groups) {
    const { key, side, box } = g;
    const own = moves.get(id);
    if (onScreen(key)) {
      const visor = moves.get("visor1");
      if (visor) for (const p of g.points) visor(p, 1);
      continue;
    }
    if (key === "brows" || (key === "eyes" && !lens(side))) {
      after.push(g);
      continue;
    }
    if (!active) continue;
    // A sewn face is one continuous piece of cloth cut up for colour,
    // pile and UVs. Sample deformations in rest space on *both* sides
    // of the seam. A shared point has the same weights in every panel.
    const shell =
      key === "forehead" ||
      key === "crown" ||
      key === "ruff" ||
      key === "eyes" ||
      (key === "cheeks" && cheek(side)) ||
      key === "ears";
    const oral = ["mouth", "nose", "muzzle", "tongue", "teeth", "whiskers"].includes(key);
    for (const p of g.points) {
      const x = p[0] / hx,
        u = Math.abs(x),
        y = (p[1] - cy) / hy,
        z = (p[2] - h.z) / hz;
      const s = x < 0 ? -1 : 1;
      if (key === "ears") {
        // Retain a socket at the base, even on a folded ear. The cap that
        // closes a replaced ear is part of the socket, not part of the tip.
        const form = g.fit.form ?? f.ears;
        const t = (p[1] - box.low[1]) / (box.high[1] - box.low[1] || 1);
        const level =
          form === 2 || form === 11
            ? 1 - t
            : form === 8 || form === 18 || form === 19
              ? (u - 0.48) * 0.98
              : t;
        const sewn = pieces.has("ear") && form === f.ears;
        const radius = Math.hypot(x, y, z);
        const base = sewn ? smooth((radius - 1.071) / 0.453) : smooth((radius - 0.73) / 0.447);
        own?.(p, (sewn ? 0.73 : 1) * base * smooth((level + 0.058) / 0.508));
        if (own && sewn && p[0] * s < 0.124 * hx) {
          p[0] = s * hx * (0.047 + 0.077 * Math.exp(((p[0] * s) / hx - 0.124) / 0.077));
        }
      } else if (key === "cheeks" && !shell) {
        const radius = Math.hypot(x, y, z * 0.91);
        own?.(p, smooth((radius - 0.55) / 0.57));
      } else if (key === "fringe") {
        own?.(p, smooth((Math.hypot(x, y, z) - 0.73) / 0.46));
      } else if (key === "whiskers" || key === "teeth" || key === "tongue") {
        const k =
          key === "whiskers"
            ? u
            : key === "tongue"
              ? (p[2] - box.low[2]) / (box.high[2] - box.low[2] || 1)
              : (box.high[1] - p[1]) / (box.high[1] - box.low[1] || 1);
        const weight =
          key === "whiskers"
            ? smooth((k - 0.28) / 0.62)
            : key === "tongue" && f.mouth !== 4 && !pieces.has("tongue")
              ? smooth((k - 0.59) / 0.4)
              : smooth((k - 0.1) / 0.83);
        own?.(p, key === "tongue" && f.muzzle >= 6 ? 1 : weight);
      }
      if (shell || (oral && pieces.has("upper"))) {
        const top = moves.get("crown1");
        if (top)
          top(
            p,
            share * 0.71 * smooth((y - 0.04) * 1.17 + 0.36 - 0.76 * z) * smooth((y + 1.01) * 1.42),
          );
        const collar = moves.get("ruff1");
        if (collar) collar(p, share * smooth((-y - 0.53) * 1.49) * smooth((1.01 - z) * 1.77));
        const pad = moves.get("cheeks" + s);
        if ((pad || squeeze[s + 1]) && cheek(s)) {
          const t = Math.hypot((u - 0.9) / 0.71, (y + 0.31) / 0.68, (z - 0.24) / 1.16);
          const w = smooth((1.24 - t) * 1.14) * smooth((u - 0.128) * 2.09);
          pad?.(p, share * 0.77 * w);
          // A sewn cheek is the skin itself. Compress the whole cut
          // toward the cheekbone without projecting through the shell.
          const press = w * squeeze[s + 1];
          p[0] -= 0.178 * hx * s * press;
          p[1] += 0.043 * hy * press;
          p[2] -= 0.121 * hz * press * smooth((z + 0.22) * 1.37);
        }
        const eye = moves.get("eyes" + s);
        if (eye && lens(s)) {
          const t = Math.hypot((u - 0.45) / 0.63, (y - 0.113) / 0.64, (z - 0.876) / 0.899);
          eye(p, share * 0.68 * smooth((1.15 - t) * 1.48) * smooth(u * 5.96));
        }
        const front = moves.get("forehead1");
        if (front) {
          const footprint = pieces.has("temple") ? 1 : smooth((0.93 - Math.hypot(x, y)) * 3.51);
          front(
            p,
            share *
              0.7 *
              footprint *
              smooth((z - 0.01) * 1.31) *
              smooth((1.32 - z) * 2.92) *
              smooth((y + 0.326) * 1.53) *
              smooth((1.13 - y) * 2.57),
          );
        }
      }
      if (oral || (shell && pieces.has("upper"))) {
        // Move the foam under a nose with the nose. Fade the jaw across
        // the lip instead of stretching a single strip of mouth lining.
        const nose = moves.get("nose1");
        if (nose && tip) {
          const d = Math.hypot(
            x / 0.57,
            (cy + hy * y - noseY) / (hy * 0.466),
            (h.z + hz * z - noseZ) / (hz * 0.532),
          );
          nose(
            p,
            jawShare *
              (f.muzzle >= 6 && !together && key !== "nose" ? 0.47 : 1) *
              smooth((1.224 - d) * 1.17),
          );
        }
        if (f.muzzle >= 6 && !together) {
          // A cut with its own continuous mandible can move as a unit.
          // The hinge is behind the cheek. Use long, single-axis fades
          // so the inside and outside of the lips cannot slide past one
          // another when the jaw is also rotated.
          const mouth = moves.get("mouth1");
          // Evaluate a freely moving tip in its new position. Rest
          // weights sheared thin sections when the tongue was raised
          // at the same time as the mouth was being shortened.
          const level = key === "tongue" ? (p[1] - cy) / hy : y;
          if (mouth) mouth(p, jawShare * 0.84 * smooth((mouthY + 0.333 - level) * 1.434));
          const snout = moves.get("muzzle1");
          if (snout) snout(p, jawShare * smooth((z - 0.327) * 1.154));
          continue;
        }
        const mouth = moves.get("mouth1");
        if (mouth)
          mouth(
            p,
            jawShare *
              smooth((mouthY + 0.213 - y) * 2.19) *
              smooth((z - 0.4) * 1.42) *
              smooth((0.93 - u) * 2.27),
          );
        const snout = moves.get("muzzle1");
        if (snout)
          snout(
            p,
            jawShare *
              smooth((z - 0.717) * 1.91) *
              smooth((0.886 - u) * 2.63) *
              smooth((0.056 - y + 0.5 * (z - 0.97)) * 3.61),
          );
      }
    }
  }
  if (after.length) {
    const depth = foundation(surface, mesh);
    for (const g of after) if (g.key === "eyes") mount(g, moves.get(g.key + g.side), h, depth);
    // The top of a socket is a second layer of padded fabric. Mount
    // brows on the finished roll, keeping the opening and lash free.
    if (after.some((g) => g.key === "brows")) {
      const { vertices, indices } = mesh;
      const cloth: number[] = [];
      for (let i = 0; i < indices.length; i += 3) {
        const p = vertices[indices[i]];
        if (faceRegion.get(p) === "eyes" && (p[4] === plush || p[4] <= -2097152))
          cloth.push(indices[i], indices[i + 1], indices[i + 2]);
      }
      const rolls = cloth.length
        ? trianglePicker({ vertices, indices: cloth }, (x, y, z) => [x, y, z], 100000)
        : null;
      const sample: number[] = [];
      const seat = (x: number, y: number) => {
        const brow = rolls?.hit(x, y, sample)?.[2],
          base = depth(x, y);
        return base === undefined ? brow : brow === undefined ? base : Math.max(base, brow);
      };
      for (const g of after)
        if (g.key === "brows") {
          mount(g, moves.get(g.key + g.side), h, seat);
          // Close-clipped coats keep the user's independent short and
          // bare lengths. Only clear the long patterned coat here.
          if (f.fur !== "short" && f.fur !== "bare") trimBrow(g, groups);
        }
    }
    for (const g of after)
      if (g.key === "eyes" && !cheek(g.side)) eyeRelief(g, groups.get("cheeks" + g.side), depth, h);
  }
  return active || !!after.length;
}
