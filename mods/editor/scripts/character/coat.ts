import { baseOf, headColors, option, socket, textures, type Body } from "./catalog.ts";
import { stampMask } from "./pattern.ts";
import { textureColor } from "./library.ts";
import type { Cage } from "./cage.ts";
import { atlasWidth, atlasHeight } from "./surface.ts";
import { clamp, mix, rgb } from "../math.ts";
import { count, slots, stride } from "../model/recipe.ts";

const digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const guideDigits = new Uint8Array(128);
for (let i = 0; i < 64; i++) guideDigits[digits.charCodeAt(i)] = i;
function combGrid(text: string) {
  const grid = new Float32Array(256);
  for (let i = 0; i < 256; i += 4) {
    grid[i] = (guideDigits[text.charCodeAt(i)] - 32) * 2;
    grid[i + 1] = guideDigits[text.charCodeAt(i + 1)] * 2;
    grid[i + 2] = (guideDigits[text.charCodeAt(i + 2)] - 6) * 3;
    grid[i + 3] = guideDigits[text.charCodeAt(i + 3)] / 63;
  }
  return grid;
}

// The control cage, not the triangulation or current body size, parameterizes
// the markings. Cross-section coordinates are continuous over a welded seam.
export function dyeField(body: Body, cage: Cage) {
  const colors = body.colors.map(rgb);
  const suit = baseOf(body.family) === "Fursuit";
  const lined =
    suit && option("head", body.parts.head.style).pattern?.panels.some((p) => p.role === "crown");
  const headPalette = headColors(body).map(rgb);
  const mark = body.marking,
    seed = (body.seed % 997) * 0.017;
  const stamps = body.stamps.map((a) => ({
    ...a,
    read: stampMask(textures.get(a.mask)!, a.angle ?? 0),
  }));
  const next = new Map<string, number>();
  const patches = cage.faces.map(({ part, side, corners, across, along, span, step }) => {
    const id = socket(part, side);
    const c = option(part, body.parts[id].style);
    const k = next.get(id) ?? 0;
    next.set(id, k + 1);
    const lining = c.lining?.marking === mark ? c.lining.charts[k] : undefined;
    const comb = c.guideMap ? combGrid(c.guideMap[k]) : undefined;
    const scale = (body.parts[id].pile ?? c.pile) / Math.max(0.01, c.pile);
    const tex = textures.get(c.texture ?? body.texture ?? "");
    const [a, b, d, e] = corners.map((i) => cage.nodes[i]);
    return {
      part,
      side,
      across,
      along,
      span,
      step,
      a,
      b,
      d,
      e,
      tex,
      lining,
      comb,
      scale,
      print: stamps.filter((t) => t.slot === part),
    };
  });
  return (id: number, u: number, v: number, out: number[]) => {
    const { part, side, across, along, span, step, a, b, d, e, tex, lining, comb, scale, print } =
      patches[id];
    const s = across + (side < 0 ? 1 - u : u) * span,
      t = along + v * step;
    const x = mix(mix(a.lateral, b.lateral, u), mix(e.lateral, d.lateral, u), v);
    const z = mix(mix(a.front, b.front, u), mix(e.front, d.front, u), v);
    const pile = mix(mix(a.pile, b.pile, u), mix(e.pile, d.pile, u), v);
    const ax = Math.abs(x);
    let shade = 0,
      p = pile;
    const leg = part === "thigh" || part === "shin";
    const arm = part === "arm" || part === "forearm";
    const palm = part === "foot" || part === "hand";
    const trunk = part === "chest" || part === "waist" || part === "hips" || part === "neck";
    const toe = leg || arm || palm;
    const section =
      part === "chest" ? 2 : part === "waist" ? 1 : part === "hips" ? 0 : part === "neck" ? 3 : 0;
    const h = trunk ? t + section : t + Number(part === "shin" || part === "forearm");
    const wave = 0.036 * Math.sin(13 * h + seed + 5 * ax) + 0.026 * Math.sin(7 * h - 11 * z);
    if (trunk) {
      const bib =
        part === "neck"
          ? 0.4
          : part === "chest"
            ? 0.54 - 0.14 * Math.sin(Math.PI * t)
            : part === "waist"
              ? 0.76 - 0.2 * t
              : 0.86 - 0.1 * t;
      if (z > bib + wave) shade = 1;
      if (part === "chest" && z > 0.52) p *= 1 + 0.17 * z;
      if (z < -0.66 + wave && !suit) shade = 3;
      if (suit && part === "chest" && z < 0.4 && t > 0.57 && ax > 0.63) shade = 2;
    }
    if (part === "head") {
      if (z > 0.12 && t < 0.31 + 0.12 * ax) shade = 1;
      if (suit && z > 0.33) p = Math.min(6, p * 0.41);
      if (suit && z > 0.57 && ax > 0.08 && ax < 0.84 && t > 0.39 && t < 0.79) p = Math.min(3, p);
      if (suit && z < 0.33) p *= 0.51 + 0.68 * clamp((t - 0.07) * 4.63);
    }
    if (part === "tail") {
      if (t > 0.71 + 0.035 * Math.cos(20 * s)) shade = 1;
      else if (t > 0.615 + wave && suit) shade = 2;
      else if (z < -0.5) shade = 3;
    }
    if (palm) shade = 2;
    if ((arm || leg) && h > (arm ? 1.42 : 1.58) + wave - 0.15 * z) shade = 2;
    if (leg && x < -0.65 && t < 0.9 && part === "thigh") shade = 1;
    if (mark === 1) {
      if (palm || ((arm || leg) && h > 1.58 + 0.11 * Math.cos(s * 19))) shade = 1;
      else if ((arm || leg) && h > 1.4 + wave) shade = 3;
      if (part === "tail" && t > 0.22) shade = Math.sin(t * 32) > 0 ? 2 : 1;
    }
    if (mark === 2 || mark === 3) {
      if ((toe || trunk || part === "tail") && shade !== 1 && !palm) {
        if (part === "tail") shade = Math.sin(t * 31 + wave) > -0.12 ? 2 : 0;
        else if (mark === 2) {
          const stripe = Math.sin(h * 16 + z * 2.8 + 0.47 * Math.sin(ax * 12 + seed) + seed);
          if (stripe > 0.36 + z * 0.53) shade = 2;
        } else {
          const a = s * (trunk ? 10 : 6),
            b = h * 3.2;
          const row = Math.floor(b),
            twist = a + 0.47 * (row & 1) + 0.07 * Math.sin(b * 4 + seed);
          const r =
            (twist - Math.floor(twist) - 0.5) ** 2 +
            (b - row - 0.5 + 0.075 * Math.sin(8 * twist + seed)) ** 2;
          if (r < 0.12 && r > 0.03) shade = 2;
          else if (r <= 0.03) shade = 3;
        }
      }
    }
    if (mark === 4) {
      if ((arm || leg) && h > 0.9) shade = Math.sin(h * 16 + seed) > 0.31 ? 3 : 2;
      if (palm) shade = 1;
      if (part === "tail") shade = t > 0.72 ? 1 : Math.sin(t * 27) > 0 ? 3 : 0;
      if (trunk && z < 0 && Math.sin(h * 8 + 3 * x) > 0) shade = 3;
    }
    if (mark === 5) {
      if (arm || leg || palm) shade = palm ? 2 : 0;
      if (trunk) shade = z > 0.84 + 0.08 * Math.cos(h * 2) ? 1 : z < -0.77 ? 2 : 0;
      if (part === "head" && !suit) shade = 1;
    }
    if (mark === 6) shade = 0;
    if (mark === 7) {
      shade = 0;
      if (
        trunk &&
        z >
          (part === "neck"
            ? 0.1
            : part === "hips"
              ? 0.93 - 0.41 * t
              : part === "chest"
                ? 0.455 - 0.24 * t
                : 0.538 - 0.1 * t) +
            0.32 * wave
      )
        shade = 1;
      if ((arm && h > 1.13 + wave * 0.3) || (leg && h > 1.32 + wave * 0.3) || palm) shade = 2;
      if (part === "tail") shade = t > 0.72 ? 1 : t > 0.655 ? 2 : 0;
      if (part === "head" && z > 0.1 && t < 0.34 + 0.035 * ax) shade = 1;
      if (part === "head" && z < -0.13 + wave && t < 0.9) shade = 3;
      if (part === "neck" && z < 0.15) shade = 3;
    }
    if (mark === 8) {
      shade =
        trunk &&
        z >
          (part === "neck"
            ? 0.66
            : part === "hips"
              ? 0.876 - 0.203 * t
              : part === "waist"
                ? 0.68 - 0.094 * t
                : 0.595 - 0.016 * t) +
            0.48 * wave
          ? 1
          : 0;
    }
    if (lining)
      shade =
        lining.charCodeAt(
          lining.length === 1
            ? 0
            : Math.min(7, Math.floor(v * 8)) * 8 +
                Math.min(7, Math.floor((side < 0 ? 1 - u : u) * 8)),
        ) - 48;
    if (lined && part === "head") p *= 0.13;
    if (lined && part === "neck") p *= 0.47;
    const color = tex
      ? textureColor(tex, s, t)
      : part === "head" && suit
        ? headPalette[shade]
        : colors[shade];
    out[0] = color[0];
    out[1] = color[1];
    out[2] = color[2];
    out[3] = p;
    if (z > 0.01)
      for (const a of print) {
        const down = leg || palm || arm;
        const w = a.read((1 + x - 2 * a.x) / a.width, (2 * ((down ? 1 - t : t) - a.y)) / a.height);
        if (w > 0) for (let q = 0; q < 3; q++) out[q] = mix(out[q], colors[a.color][q], w);
      }
    out[4] = Math.sin(h * 13 + seed + x * 3) * Math.cos(z * 2 + seed);
    out[5] = part === "tail" ? 1.2 : part === "hand" || part === "foot" ? 0.44 : 1;
    out[6] =
      a.slope === undefined &&
      b.slope === undefined &&
      e.slope === undefined &&
      d.slope === undefined
        ? -10
        : mix(
            mix(a.slope ?? 0.58, b.slope ?? 0.58, u),
            mix(e.slope ?? 0.58, d.slope ?? 0.58, u),
            v,
          );
    out[11] = 0;
    out[12] = 1;
    if (comb) {
      const i = clamp((side < 0 ? 1 - u : u) * 8 - 0.5, 0, 7),
        j = clamp(v * 8 - 0.5, 0, 7);
      const x = Math.floor(i),
        y = Math.floor(j),
        a = (y * 8 + x) * 4,
        b = a + (x === 7 ? 0 : 4),
        d = y === 7 ? 0 : 32;
      for (let q = 0; q < 4; q++)
        out[13 + q] = mix(
          mix(comb[a + q], comb[b + q], i - x),
          mix(comb[a + q + d], comb[b + q + d], i - x),
          j - y,
        );
      const across = out[13] * (side < 0 ? -1 : 1),
        along = out[15],
        normal = Math.max(out[14], 0.165 * Math.hypot(across, along), 0.001);
      out[3] = scale * Math.hypot(across, normal, along);
      out[6] = along / normal;
      out[11] = across / normal;
      out[12] = out[16];
    }
    if (suit) {
      // Roots in adjacent charts meet in the same rest frame. A few mm of
      // fleece shares dye value and lay even when a seam cuts across it.
      const px = mix(mix(a.p[0], b.p[0], u), mix(e.p[0], d.p[0], u), v);
      const py = mix(mix(a.p[1], b.p[1], u), mix(e.p[1], d.p[1], u), v);
      const pz = mix(mix(a.p[2], b.p[2], u), mix(e.p[2], d.p[2], u), v);
      const ix = Math.floor(69 * px + 17 * py),
        iy = Math.floor(47 * py - 26 * pz),
        iz = Math.floor(68 * pz - 15 * px);
      let h = Math.imul(ix, 1836311903) ^ Math.imul(iy, 2971215073) ^ Math.imul(iz, 971999);
      h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
      h ^= h >>> 15;
      out[7] = (h & 0xffff) / 65535 - 0.5;
      out[8] = (h >>> 16) / 65535 - 0.5;
      const split =
        trunk && part !== "neck" && z > 0.4 && lining ? clamp((0.053 - Math.abs(px)) / 0.04) : 0;
      out[9] = split * Math.sign(px) * (comb ? 0.41 : 1);
      out[10] = split * clamp(1 - Math.abs(px) * 91);
      if (split) out[3] *= 1 - 0.24 * out[10];
    }
    return out;
  };
}

// Guide identity is invariant across collections. A swap changes the
// defaults only. An authored groom and an authored dye are separate layers.
export function* dressSteps(
  body: Body,
  cage: Cage,
  roots: Float32Array,
  dye: Uint8Array,
  original: Float32Array,
  baseColor: Uint8Array,
  painted: Uint8Array,
  previous?: { body: Body; cage: Cage },
  batch = Infinity,
) {
  const field = dyeField(body, cage),
    sample: number[] = [];
  const suit = baseOf(body.family) === "Fursuit";
  const ink = new Uint32Array(baseColor.buffer),
    current = new Uint32Array(dye.buffer);
  const affected =
    previous &&
    cage.faces.map(({ corners, part, side }) => {
      const id = socket(part, side);
      return (
        previous.body.parts[id].pile !== body.parts[id].pile ||
        corners.some((k) => {
          const a = previous.cage.nodes[k],
            b = cage.nodes[k];
          return a.pile !== b.pile || a.slope !== b.slope;
        })
      );
    });
  for (let i = 0; i < count; i++) {
    if (i && i % batch === 0) yield;
    const k = i * stride;
    const x = clamp((roots[k] + 0.5) * atlasWidth, 0, atlasWidth - 1e-7),
      y = clamp((roots[k + 1] + 0.5) * atlasHeight, 0, atlasHeight - 1e-7);
    const chart = Math.floor(x) + Math.floor(y) * atlasWidth;
    if (affected && !affected[chart]) continue;
    field(chart, x % 1, y % 1, sample);
    const layer = roots[k + 3],
      j = roots[k + 16],
      v = roots[k + 17],
      noise = sample[4];
    const len = suit ? 0.93 + 0.083 * layer : 0.62 + 0.34 * layer;
    original[k + 2] = (sample[3] || 8) * len * (1 + v * (suit ? 0.11 : 0.24) + noise * 0.05);
    original[k + 4] = noise * 0.21 + j * (suit ? 0.34 : 0.23);
    original[k + 5] = sample[5] * ((suit ? 0.58 : 1.28) + noise * 0.25) + v * 0.32;
    if (sample[6] > -10) {
      original[k + 4] =
        sample[11] + original[k + 4] * 0.166 + (sample[8] ?? 0) * 0.105 + (sample[9] ?? 0) * 0.41;
      if (suit) original[k + 2] *= 1 + 0.15 * sample[7];
      original[k + 5] = sample[6] + noise * 0.107 + v * 0.122;
    }
    original[k + 6] = (suit ? 0.042 : 0.04) * (0.56 + roots[k + 19]);
    original[k + 7] = (suit ? 0.056 : 0.07) * (0.64 + roots[k + 18]);
    original[k + 8] = suit ? 0.07 : 0.19;
    original[k + 13] = sample[3] <= 0.0001 ? 0 : 1;
    original[k + 12] = roots[k + 12] = suit
      ? sample[7] * 0.565 +
        (roots[k + 18] - 0.5) * 0.19 +
        noise * 0.051 -
        0.291 * sample[10] -
        0.592 * (1 - sample[12])
      : j * 0.21 + noise * 0.075;
    if (!(painted[i] & 1)) {
      roots[k + 2] = original[k + 2];
      for (let q = 4; q < 9; q++) roots[k + q] = original[k + q];
      roots[k + 13] = original[k + 13];
    }
    if (affected) continue;
    const off = i * slots;
    if (suit) {
      const rgb = sample[0] | (sample[1] << 8) | (sample[2] << 16) | 0xff000000;
      ink.fill(rgb, off, off + slots);
    } else {
      const tip = layer === 2 && roots[k + 18] > 0.73;
      for (let q = 0; q < slots; q++) {
        const u = q / (slots - 1),
          c = (0.64 + 0.46 * Math.sqrt(u)) * (tip && q > 26 ? 0.68 : 1);
        ink[off + q] =
          Math.min(255, sample[0] * c) |
          (Math.min(255, sample[1] * c) << 8) |
          (Math.min(255, sample[2] * c) << 16) |
          0xff000000;
      }
    }
    if (!(painted[i] & 2)) for (let q = 0; q < slots; q++) current[off + q] = ink[off + q];
  }
}
