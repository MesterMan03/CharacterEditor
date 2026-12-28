import type { FaceRegion, FaceFit } from "@mods/fur";
import { fitBacking } from "./backing.ts";
import { clamp } from "../math.ts";
import { cross, sub, unit, type Surface, type Vertex } from "../model/sheet.ts";
import { dual, openShell, option, type Body, type Face, type Side } from "./catalog.ts";
import { faceRegion, packed, plush, matte, type DetailMesh } from "./geometry.ts";
import { placeFace, type Piece } from "./placement.ts";
import type { Inserts } from "./panels.ts";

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

function material(
  p: Vertex,
  key: FaceRegion,
  fit: FaceFit,
  fur: Face["fur"],
  side: number,
  multitone = false,
) {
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
    p[4] = -Math.min(2097151, 8 + (old & ~262143) + u + 512 * v) - (old % 1);
    if (fit.color) p[3] = packed(fit.color);
    return;
  }
  const fabric = p[4] === plush || p[4] <= -2097152;
  if (
    fit.color &&
    !multitone &&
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
export function finishFace(mesh: DetailMesh, b: Body, surface: Surface, pieces: Inserts) {
  finishFaceSteps(mesh, b, surface, pieces, false).next();
}
export function* finishFaceSteps(
  mesh: DetailMesh,
  b: Body,
  surface: Surface,
  pieces: Inserts,
  incremental: boolean,
) {
  const f = b.face;
  const fitted = !openShell(b) && !!option("head", b.parts.head.style).pattern;
  const batches = new Map<string, Piece>();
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
    }
    for (let i = 0; i < 3; i++) {
      g.box.low[i] = Math.min(p[i], g.box.low[i]);
      g.box.high[i] = Math.max(p[i], g.box.high[i]);
    }
    g.points.push(p);
    if (
      !(key === "nose" && f.nose >= 8) &&
      (!f.visor || !["eyes", "brows", "nose", "mouth", "visor"].includes(key))
    )
      material(
        p,
        key,
        g.fit,
        f.fur,
        side,
        (key === "fringe" && f.fringe >= 8) ||
          (key === "crown" && !!f.crown) ||
          (key === "ruff" && !!f.ruff),
      );
  }
  const rest = new Float64Array(fitted ? mesh.vertices.length * 3 : 0);
  if (fitted)
    for (let i = 0; i < mesh.vertices.length; i++)
      for (let k = 0; k < 3; k++) rest[3 * i + k] = mesh.vertices[i][k];
  if (incremental) yield;
  const moved = placeFace(mesh, b, surface, pieces, batches);
  if (incremental) yield;
  const blend = fitBacking(surface, mesh, b, pieces.has("cheek"));
  if (incremental) yield;
  if (fitted && (moved || blend)) stitch(mesh, rest);
  if (moved || blend) normals(mesh);
  blend?.();
}
