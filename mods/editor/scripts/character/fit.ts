import type { FaceRegion, FaceFit } from "@mods/fur";
import { fitBacking } from "./backing.ts";
import { clamp, smooth } from "../math.ts";
import { cross, sub, unit, type Surface, type Vec, type Vertex } from "../model/sheet.ts";
import { dual, openShell, option, type Body, type Face, type Side } from "./catalog.ts";
import { faceRegion, packed, plush, matte, type DetailMesh } from "./geometry.ts";
import { panel } from "./padding.ts";
import type { Cage } from "./cage.ts";

const roleMap: Record<string, FaceRegion> = {
  ear: "ears",
  cheek: "cheeks",
  collar: "ruff",
  temple: "forehead",
  orbital: "forehead",
  bridge: "muzzle",
  upper: "muzzle",
  snout: "muzzle",
  jaw: "mouth",
  lining: "mouth",
  lens: "eyes",
  socket: "forehead",
  brow: "brows",
  fringe: "fringe",
  eyes: "eyes",
  nose: "nose",
  tongue: "tongue",
  teeth: "teeth",
  whiskers: "whiskers",
  forehead: "forehead",
  crown: "crown",
};
export function tagPanel(vertices: Vertex[], start: number, end: number, id: string) {
  const key = roleMap[id.replace(/^-?\d+|\d+$/g, "")];
  if (!key) return;
  for (let i = start; i < end; i++)
    if (!faceRegion.has(vertices[i])) faceRegion.set(vertices[i], key);
}
export function faceFit(f: Face, key: FaceRegion, side: Side = 1): FaceFit {
  const base = f.fit?.[key],
    specific = dual(key) ? (side === -1 ? f.right : f.left)?.[key] : undefined;
  const fit = specific ? { ...base, ...specific } : (base ?? {});
  if (f.fur === "bare" || f.fur === "short")
    return { ...fit, pile: f.fur === "bare" ? fit.barePile : fit.shortPile };
  return fit;
}
export function changeFit(
  f: Face,
  key: FaceRegion,
  side: Side,
  link: boolean,
  patch: Partial<FaceFit> | null,
) {
  if (patch && "pile" in patch && (f.fur === "bare" || f.fur === "short")) {
    const { pile, ...rest } = patch;
    patch = { ...rest, [f.fur === "bare" ? "barePile" : "shortPile"]: pile };
  }
  const next = { ...f };
  const paired = dual(key),
    own = side === -1 ? "right" : "left";
  const props = Object.keys(patch ?? {}) as (keyof FaceFit)[];
  for (const group of ["fit", "left", "right"] as const) {
    const main = group === "fit";
    const write = paired && !link ? group === own : main;
    if (!write && (main || !link || !paired || !f[group]?.[key])) continue;
    const overrides = { ...f[group] };
    const fit = { ...overrides[key] };
    if (patch) {
      for (const prop of props) delete fit[prop];
      if (write)
        for (const [prop, value] of Object.entries(patch)) {
          if (value !== undefined) Object.assign(fit, { [prop]: value });
        }
    }
    if (!patch || !Object.keys(fit).length) delete overrides[key];
    else overrides[key] = fit;
    if (Object.keys(overrides).length) next[group] = overrides;
    else delete next[group];
  }
  return next;
}
type Box = { low: Vec; high: Vec };
type Head = Cage["head"];
function transform(key: FaceRegion, side: number, fit: FaceFit, box: Box, h: Head, seat: boolean) {
  const { low, high } = box;
  const ox = dual(key) ? (low[0] + high[0]) / 2 : 0,
    oy = key === "ears" ? low[1] * 0.79 + high[1] * 0.21 : (low[1] + high[1]) / 2,
    oz = key === "muzzle" ? h.z + h.depth * 0.42 : (low[2] + high[2]) / 2;
  const rx = ((fit.pitch ?? 0) * Math.PI) / 180,
    ry = ((fit.yaw ?? 0) * side * Math.PI) / 180,
    rz = (-(fit.roll ?? 0) * side * Math.PI) / 180;
  const c = Math.cos,
    s = Math.sin;
  const horizontal = key === "muzzle" || key === "nose" || key === "tongue" || key === "whiskers";
  const reach = (i: number) => Math.max((high[i] - low[i]) / 2, 0.001);
  const tilt = (fit.taper ?? 0) * 0.01;
  const bend = (fit.curve ?? 0) * 0.001;
  const xScale = (fit.width ?? 100) / 100,
    yScale = (fit.height ?? 100) / 100,
    zScale = (fit.depth ?? 100) / 100;
  const dx = (fit.x ?? 0) * side * 0.001,
    dy = (fit.y ?? 0) * 0.001,
    dz = (fit.z ?? 0) * 0.001;
  const fold = key === "ears" ? ((fit.fold ?? 0) * Math.PI) / 180 : 0;
  const arc = (high[1] - low[1]) * yScale * 0.185;
  const hinge = (low[1] - oy + (high[1] - low[1]) * (fit.hinge ?? 54) * 0.01) * yScale;
  const elevation = (x: number, y: number) =>
    h.depth *
    0.5 *
    panel(clamp((2 * x) / h.width, -0.94, 0.94), clamp((2 * (y - h.chin)) / h.height - 1, -1, 1));
  return (p: number[]) => {
    const px = p[0],
      py = p[1],
      pz = p[2];
    const t = horizontal ? clamp((pz - oz) / reach(2), -1, 1) : clamp((py - oy) / reach(1), -1, 1);
    const x = (px - ox) * xScale * (1 - tilt * t);
    let y = (py - oy) * yScale + bend * (horizontal ? t : clamp((px - ox) / reach(0), -1, 1)) ** 2;
    let z = (pz - oz) * zScale;
    if (fold && y > hinge && arc > 0) {
      // Replace a slice of the ear axis with a circular arc, then carry
      // the rest of the ear along its final tangent without shrinking it.
      const delta = y - hinge;
      const theta = fold * clamp(delta / arc);
      const radius = arc / fold;
      const extra = Math.max(0, delta - arc);
      y = hinge + (radius - z) * s(theta) + extra * c(theta);
      z = radius * (1 - c(theta)) + z * c(theta) + extra * s(theta);
    }
    const a = y * c(rx) - z * s(rx),
      b = y * s(rx) + z * c(rx);
    const r = x * c(ry) + b * s(ry);
    // Blend the root of a projecting ear or snout into its support.
    const w =
      key === "muzzle"
        ? smooth((pz - h.z - h.depth * 0.24) / (h.depth * 0.26))
        : key === "ears"
          ? smooth(((py - low[1]) / reach(1)) * 1.87)
          : 1;
    p[0] += w * (ox + r * c(rz) - a * s(rz) + dx - px);
    p[1] += w * (oy + r * s(rz) + a * c(rz) + dy - py);
    p[2] += w * (oz + b * c(ry) - x * s(ry) + dz - pz);
    if (seat) p[2] += elevation(p[0], p[1]) - elevation(px, py);
  };
}
// Patterns duplicate the points on cut edges. Weld displacements in
// rest space, then carry the seam correction inward over adjacent rings.
function stitch({ vertices: v, indices }: DetailMesh, rest: Float64Array) {
  const groups = new Map<number, number>();
  const pairs = new Map<number, number[]>();
  for (let i = 0; i < v.length; i++) {
    const k = 3 * i;
    const hash =
      (Math.round(rest[k] * 50000) * 131072 + Math.round(rest[k + 1] * 50000)) * 131072 +
      Math.round(rest[k + 2] * 50000);
    const first = groups.get(hash);
    if (first === undefined) groups.set(hash, i);
    else {
      const p = pairs.get(first);
      if (p) p.push(i);
      else pairs.set(first, [first, i]);
    }
  }
  const corrections = new Float32Array(rest.length),
    locked = new Uint8Array(v.length);
  let count = 0;
  for (const arr of pairs.values()) {
    // Lock even duplicates that belong to the same control. Otherwise
    // the four-ring correction can reach one copy of a cut edge first
    // through its neighbouring panel, opening a slit on the other side.
    for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (const i of arr) sum += v[i][j];
      const mean = sum / arr.length;
      for (const i of arr) {
        corrections[3 * i + j] = mean - v[i][j];
        locked[i] = 1;
        v[i][j] = mean;
      }
    }
    count++;
  }
  if (!count) return;
  const weight = new Uint16Array(v.length),
    acc = new Float32Array(rest.length);
  for (let pass = 0; pass < 4; pass++) {
    acc.fill(0);
    weight.fill(0);
    for (let k = 0; k < indices.length; k += 3)
      for (let q = 0; q < 3; q++) {
        const a = indices[k + q],
          b = indices[k + ((q + 1) % 3)];
        if (locked[a] === locked[b]) continue;
        const i = locked[a] ? b : a,
          j = locked[a] ? a : b;
        weight[i]++;
        for (let l = 0; l < 3; l++) acc[3 * i + l] += corrections[3 * j + l];
      }
    for (let i = 0; i < v.length; i++)
      if (weight[i]) {
        locked[i] = 1;
        for (let j = 0; j < 3; j++)
          v[i][j] += corrections[3 * i + j] =
            (acc[3 * i + j] * (4 - pass)) / (5 - pass) / weight[i];
      }
  }
}
function normals({ vertices: v, indices }: DetailMesh) {
  const sum = new Float64Array(3 * v.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2];
    const n = cross(sub(v[b], v[a]), sub(v[c], v[a]));
    for (let j = 0; j < 3; j++) {
      sum[3 * a + j] += n[j];
      sum[3 * b + j] += n[j];
      sum[3 * c + j] += n[j];
    }
  }
  for (let i = 0; i < v.length; i++) {
    const p = v[i],
      n = unit([sum[3 * i], sum[3 * i + 1], sum[3 * i + 2]], [p[5], p[6], p[7]]);
    p[5] = n[0];
    p[6] = n[1];
    p[7] = n[2];
  }
}

function material(p: Vertex, key: FaceRegion, fit: FaceFit, fur: Face["fur"], side: number) {
  const lens = p[4] <= -8 && p[4] > -2097152;
  if (lens && key === "eyes") {
    const scale = 100 / (fit.irisSize ?? 100);
    const old = -p[4] - 8,
      x = old & 511,
      y = (old >> 9) & 511;
    let ax = (x - 255.5 - (fit.gazeX ?? 0) * 1.6 * (old >= 1048576 ? 1 : side)) * scale;
    let ay = (y - 255.5 - (fit.gazeY ?? 0) * 1.6) * scale;
    // Warp only the middle of the iris. The outer limbus, whites, gasket
    // and opening stay put while changing pupil diameter independently.
    if ((fit.pupil ?? 100) !== 100 || fit.slit) {
      const kind = old >>> 18,
        dome = kind === 4 || kind === 7,
        inset = kind === 2 || kind === 3;
      const r =
        Math.hypot(
          ax * (inset ? 1 : dome ? 1.06 : kind > 4 ? 1.34 : 1.22),
          ay * (dome || inset ? 1 : 0.9),
        ) / (inset ? 73 : 255.5);
      const edge = inset ? 1 : dome ? 0.989 : kind > 4 ? 0.81 : 0.713;
      const pupil = inset ? 0.518 : dome ? (kind === 7 ? 0.842 : 0.664) : kind > 4 ? 0.519 : 0.41;
      const slit = (fit.slit ?? 0) * 0.01;
      const axis = (slit < 0 ? ay : ax) / (Math.hypot(ax, ay) || 1);
      const compress = 1 - Math.abs(slit) * 0.885;
      const span = 1 / Math.sqrt(1 + axis * axis * (1 / (compress * compress) - 1));
      const target = Math.min(edge - 0.036, pupil * (fit.pupil ?? 100) * 0.01 * span);
      if (r > 0 && r < edge) {
        const k =
          (r < target
            ? (pupil * r) / target
            : pupil + ((r - target) * (edge - pupil)) / (edge - target)) / r;
        ax *= k;
        ay *= k;
      }
    }
    const u = clamp(Math.round(255.5 + ax), 0, 511);
    const v = clamp(Math.round(255.5 + ay), 0, 511);
    p[4] = -Math.min(2097151, 8 + (old & ~262143) + u + 512 * v);
    if (fit.color) p[3] = packed(fit.color);
    return;
  }
  const fabric = p[4] === plush || p[4] <= -2097152;
  if (
    fit.color &&
    key !== "eyes" &&
    (fabric ||
      key === "nose" ||
      key === "tongue" ||
      (key === "mouth" && p[4] !== matte) ||
      key === "brows" ||
      key === "teeth" ||
      key === "whiskers" ||
      key === "muzzle")
  ) {
    const c = packed(fit.color),
      a = p[3];
    const k = 0.76 + (((a >> 16) & 255) + 2 * ((a >> 8) & 255) + (a & 255)) * 0.00031;
    const channel = (shift: number) => Math.min(255, Math.round(((c >> shift) & 255) * k));
    p[3] = (channel(16) << 16) | (channel(8) << 8) | channel(0);
  }
  if (!fabric) return;
  const flow = fit.flow ?? (fur === "short" ? "down" : "pattern");
  if (fit.pile === undefined && flow === "pattern" && (!fur || fur === "pattern")) return;
  const encoded = Math.max(0, -p[4] - 2097152);
  const mm = encoded >>> 16;
  const length = fit.pile ?? (fur === "bare" ? 0 : fur === "short" ? 4 : mm >= 96 ? mm - 96 : mm);
  if (!length) {
    p[4] = plush;
    return;
  }
  // Octahedral directions in head space. A replaced nap is a regular
  // tangent comb, not the tip vector encoded in a fitted panel.
  const direction =
    flow === "down"
      ? 128
      : flow === "up"
        ? 65408
        : flow === "out"
          ? p[0] >= 0
            ? 33023
            : 32768
          : flow === "back"
            ? 65535
            : mm
              ? encoded & 65535
              : 128;
  const code = flow === "pattern" && mm >= 96 ? 96 + Math.min(127, length) : Math.min(95, length);
  p[4] = -(2097152 + Math.round(code) * 65536 + direction);
}
export function finishFace(mesh: DetailMesh, b: Body, h: Head, surface: Surface) {
  const f = b.face;
  if (!f.fit && !f.left && !f.right && (!f.fur || f.fur === "pattern")) {
    const blend = fitBacking(surface, mesh, b);
    if (blend) {
      normals(mesh);
      blend();
    }
    return;
  }
  const fitted = !openShell(b) && !!option("head", b.parts.head.style).pattern;
  type Group = { key: FaceRegion; side: Side; fit: FaceFit; box: Box; points: Vertex[] };
  const batches = new Map<string, Group>();
  let moved = false;
  for (const p of mesh.vertices) {
    const key = faceRegion.get(p);
    if (!key) continue;
    const side = dual(key) && p[0] < 0 ? -1 : 1;
    const id = key + side;
    let g = batches.get(id);
    if (!g) {
      const fit = faceFit(f, key, side);
      g = {
        key,
        side,
        fit,
        box: { low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] },
        points: [],
      };
      batches.set(id, g);
      if (
        Object.keys(fit).some(
          (k) =>
            ![
              "color",
              "pile",
              "shortPile",
              "barePile",
              "flow",
              "pupil",
              "slit",
              "lashes",
              "slant",
              "lid",
              "lash",
              "irisSize",
              "gazeX",
              "gazeY",
              "inner",
              "patch",
              "coverage",
              "form",
            ].includes(k),
        )
      )
        moved = true;
    }
    for (let i = 0; i < 3; i++) {
      g.box.low[i] = Math.min(p[i], g.box.low[i]);
      g.box.high[i] = Math.max(p[i], g.box.high[i]);
    }
    g.points.push(p);
    if (!f.visor || !["eyes", "brows", "nose", "mouth", "visor"].includes(key))
      material(p, key, g.fit, f.fur, side);
  }
  if (!moved) {
    const blend = fitBacking(surface, mesh, b);
    if (blend) {
      normals(mesh);
      blend();
    }
    return;
  }
  const rest = new Float64Array(mesh.vertices.length * 3);
  if (fitted)
    for (let i = 0; i < mesh.vertices.length; i++)
      for (let k = 0; k < 3; k++) rest[3 * i + k] = mesh.vertices[i][k];
  const motions = new Map<string, (p: number[]) => void>();
  for (const [id, g] of batches) {
    if (!Object.keys(g.fit).length) continue;
    motions.set(
      id,
      transform(g.key, g.side, g.fit, g.box, h, !fitted && (g.key === "eyes" || g.key === "brows")),
    );
  }
  // A tongue follows the jaw, then the whole assembly follows its muzzle.
  // The motions remain local edits and never bake into the brush offsets.
  for (const [id, g] of batches) {
    if (f.visor && ["eyes", "brows", "nose", "mouth"].includes(g.key)) {
      const lens = motions.get("visor1");
      if (lens) for (const p of g.points) lens(p);
      continue;
    }
    const move = motions.get(id);
    const jaw = g.key === "tongue" || g.key === "teeth" ? motions.get("mouth1") : undefined;
    const snout = ["mouth", "nose", "tongue", "teeth", "whiskers"].includes(g.key)
      ? motions.get("muzzle1")
      : undefined;
    if (move || jaw || snout)
      for (const p of g.points) {
        move?.(p);
        jaw?.(p);
        snout?.(p);
      }
  }
  const blend = fitBacking(surface, mesh, b);
  if (fitted) stitch(mesh, rest);
  normals(mesh);
  blend?.();
}
