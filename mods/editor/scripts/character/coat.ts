import { baseOf, headColors, openShell, option, socket, textures, type Body } from "./catalog.ts";
import { stampMask } from "./pattern.ts";
import { textureColor } from "./library.ts";
import type { Cage } from "./cage.ts";
import { atlasWidth, atlasHeight } from "./surface.ts";
import { clamp, mix, rgb, smooth } from "../math.ts";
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

export function endColor(mark: number, socks?: number) {
  if (mark >= 9 && socks !== undefined) return socks > 0 ? 2 : 0;
  if (mark === 1 || mark === 4) return 1;
  if (mark === 6 || mark === 8 || (mark >= 9 && mark !== 10 && mark !== 11 && mark !== 17))
    return 0;
  return 2;
}
// The control cage, not the triangulation or current body size, parameterizes
// the markings. Cross-section coordinates are continuous over a welded seam.
export function dyeField(body: Body, cage: Cage) {
  const colors = body.colors.map(rgb);
  const suit = baseOf(body.family) === "Fursuit";
  const lined =
    suit &&
    !openShell(body) &&
    option("head", body.parts.head.style).pattern?.panels.some((p) => p.role === "crown");
  const headPalette = headColors(body).map(rgb);
  const mark = body.marking,
    seed = (body.seed % 997) * 0.017;
  const motifs = body.markingFit;
  const scalePattern = 100 / (motifs?.scale ?? 100);
  const bibWidth = (motifs?.bib ?? 100) * 0.01;
  const socks = (motifs?.socks ?? (mark === 10 ? 52 : mark === 11 ? 44 : 0)) * 0.01;
  const stamps = body.stamps.map((a) => ({
    ...a,
    read: stampMask(textures.get(a.mask)!, a.angle ?? 0),
  }));
  const next = new Map<string, number>();
  const bareTail = !option("tail", body.parts.tail.style).length;
  const patches = cage.faces.map(({ part: slot, side, corners, across, along, span, step }) => {
    const inset = slot === "tail" && bareTail;
    const part = inset ? "hips" : slot;
    const id = socket(part, side);
    const c = option(part, body.parts[id].style);
    const k = next.get(id) ?? 0;
    next.set(id, k + 1);
    const usePattern = !inset && (part !== "head" || !openShell(body));
    const lining = usePattern && c.lining?.marking === mark ? c.lining.charts[k] : undefined;
    const comb = usePattern && c.guideMap ? combGrid(c.guideMap[k]) : undefined;
    const scale = (body.parts[id].pile ?? c.pile) / Math.max(0.01, c.pile);
    const tex = textures.get(c.texture ?? body.texture ?? "");
    const [a, b, d, e] = corners.map((i) => cage.nodes[i]);
    return {
      inset,
      fabric: body.parts[id].fabricColor,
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
    const {
      inset,
      fabric,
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
      print,
    } = patches[id];
    let s = across + (side < 0 ? 1 - u : u) * span,
      t = along + v * step;
    // With no tail, extend hip coordinates across the socket, including
    // the colours, flow and texture of the adjoining fabric.
    if (inset) {
      const side = s * 8;
      const left = clamp(side - 1, -1, 1) - clamp(side - 4, 0, 2);
      s = 0.5 + (left * (1 - t)) / 16;
      t = mix(clamp((Math.min(side, 10 - side) - 2) * 0.5), 0.52, t);
    }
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
    if (!suit && leg && x < -0.65 && t < 0.9 && part === "thigh") shade = 1;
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
    // Each pattern uses the same longitudinal stations over adjoining
    // parts. Side-specific fabric overrides and painted guides sit above it.
    if (mark >= 9) {
      shade = 0;
      const front = trunk && z > 0;
      const dome = part === "head";
      const cap = mark === 10,
        dapple = mark === 11;
      const arc = Math.atan2(x, z) / Math.PI;
      const dip = mark === 9 ? 0.039 : mark === 16 ? 0.39 : 0.156;
      const base = clamp((h - dip) / (mark === 9 ? 1.32 : 1.04));
      const opening = Math.sqrt(base * (2 - base));
      let w = (0.593 + 0.157 * Math.cos((h - 0.94) * 2.34) + 0.18 * clamp(h - 2.37)) * opening;
      if (mark === 12) w = 0.88 + 0.16 * Math.cos(h * 1.52);
      if (mark === 13) w = (0.35 + 0.48 * clamp(h - 1.6)) * Math.sqrt(clamp((h - 0.96) * 1.5));
      if (mark === 14) w = 0.97 - 0.19 * Math.sin(h * 1.44);
      if (mark === 16) w = 0.69 + 0.09 * Math.sin(1.63 * h);
      if (mark === 9 && trunk && h > 2.42) w *= 1 - 0.371 * smooth((h - 2.42) * 1.27);
      w *= bibWidth;
      const light = front && ax < w + 0.15 * wave && w > 0.001;
      if (light) shade = 1;
      if (dome) {
        if (z > 0.041 && t < 0.402 + 0.041 * ax - 0.159 * ax ** 5 + 0.069 * z + 0.161 * wave)
          shade = 1;
        if (cap && z > -0.23 && t < 0.75 - 0.25 * ax) shade = 1;
      }
      if (cap) {
        if ((arm || leg || trunk) && z < -0.53 + 0.17 * Math.sin(3 * h + seed)) shade = 2;
        if (part === "tail") shade = t < 0.21 ? 2 : 4;
        if (!light && trunk && z > 0 && Math.abs(ax - w) < 0.061) shade = 3;
      }
      if (dapple || mark === 15) {
        if (!dome && !palm && !light) {
          const coarse = mark === 15;
          const across = Math.max(
            2,
            Math.round((trunk ? 6 : 3) * scalePattern * (coarse ? 0.49 : 0.727)),
          );
          const a = h * (coarse ? 1.45 : 2.26) * scalePattern + 0.53 + wave;
          const row = Math.floor(a);
          const b = arc * across + seed + 0.47 * (row & 1) + 0.14 * Math.sin(4 * a + seed);
          const noise = Math.sin(73 * row + 37 * Math.floor(b) + seed);
          const skew =
            noise * 0.256 * Math.sin(2.84 * b + seed) + 0.061 * Math.cos(16 * a + 14 * b);
          const r =
            (a - row - 0.5 - 0.185 * noise + skew) ** 2 +
            (b - Math.floor(b) - 0.5 + 0.091 * Math.sin(6 * a + b)) ** 2;
          if (r < (coarse ? 0.19 : 0.085) + noise * (coarse ? 0.129 : 0.086))
            shade = noise < -0.32 ? 3 : 2;
          else if (coarse && z < -0.52) shade = 1;
        }
        if (dapple && part === "tail") shade = t < 0.13 ? 2 : 4;
      }
      if (mark === 12 && !dome && !palm && part !== "tail") {
        // Separate tapered chevrons, larger on the breast than the flanks.
        const row = h * 3.48 * scalePattern + 0.143;
        const across = Math.max(2, Math.round((trunk ? 6 : 3) * scalePattern));
        const b = arc * across;
        const mid = Math.abs(b - Math.round(b));
        const r = row - Math.floor(row) - 0.172 - mid * 1.25;
        const rim = 0.172 - 0.213 * mid;
        if (mid < 0.344 && Math.abs(r) < rim && h > 0.318) shade = light || z < -0.72 ? 3 : 2;
      }
      if (mark === 13) {
        if (trunk && z < 0.48 && h > 2.91 - 0.63 * ax) shade = 2;
        if (front && h > 2.95 - 0.68 * ax && ax < w) shade = 3;
        if (arm && h < 0.83 + 0.28 * z) shade = 2;
        if (part === "tail" && t > 0.68) shade = 1;
      }
      if (mark === 14) {
        if (leg || arm) shade = x < -0.51 + 0.17 * z ? 1 : 0;
        if (part === "tail" && z < -0.15) shade = 1;
      }
      if (mark === 16) {
        if (trunk && z < 0.16 + 0.38 * Math.cos(2.42 * h) && h > 0.29 && h < 2.77) shade = 2;
        if (arm && h < 0.326) shade = 3;
        if (part === "tail") shade = t > 0.67 ? 1 : 2;
      }
      if (mark === 17 && !light && !dome && !palm) {
        const a = h * (part === "tail" ? 4.67 : 2.075) * scalePattern + 0.25 * ax - 0.1 * z;
        const v = a - Math.floor(a);
        if (v > 0.51) shade = v > (part === "tail" ? 0.67 : 0.82) ? 3 : 2;
      }
      if (mark === 18 && !palm && !dome) {
        // Tile around each section in integer columns so the last band
        // joins cleanly to the first, even on a mirrored pair of sleeves.
        const span = Math.round((trunk ? 11 : part === "tail" ? 5 : 4) * scalePattern);
        const row = Math.floor(h * (part === "tail" ? 17 : trunk ? 4 : 5) * scalePattern);
        const col = Math.floor((arc + 1) * span);
        const v = Math.sin(col * 21.73 + row * 14.19 + seed);
        if (
          !light &&
          ((arm && h > 0.286 && h < 1.6) ||
            (leg && h > 1.17) ||
            (part === "tail" && x > -0.48) ||
            (trunk && z < -0.361))
        ) {
          if (v > -0.22) shade = v > 0.746 ? 3 : v < 0.124 ? 4 : 2;
        }
        if (part === "tail" && t > 0.68) shade = z > 0.18 ? 2 : 3;
      }
      if (mark === 19 && !palm && !dome) {
        const row = h * (part === "tail" ? 21 : 4.7) * scalePattern;
        const col =
          arc * Math.max(2, Math.round((trunk ? 7 : 4) * scalePattern)) + 0.5 * Math.floor(row);
        const u = Math.abs(col - Math.round(col)),
          y = row - Math.floor(row);
        const line = y + 0.73 * u * u * 3.47;
        if (!light && line > 0.744 && line < 0.896) shade = z > -0.075 ? 3 : 2;
        if (light && h < 2.61 && Math.abs(Math.sin(Math.PI * (row + 0.4 * ax * ax))) < 0.166)
          shade = 4;
        if (part === "tail" && z < -0.43) shade = 1;
      }
      if (mark === 20 && !palm && !dome) {
        const lane = Math.abs(arc);
        const d = (lane - 0.4) * 1.46;
        const v = (h - 0.467) * 1.715 * scalePattern;
        if (leg || arm) {
          const cut = Math.hypot(d, v) < 0.547 && Math.hypot(d + 0.156, v - 0.109) > 0.486;
          if (cut) shade = 2;
          const r = h + 0.244 * ax - 0.149 * z;
          if (r > 1.41 && r < 1.77) shade = r > 1.57 && r < 1.65 ? 0 : 4;
        } else if (trunk && z < 0.42 && !light) shade = 2;
        else if (part === "tail") {
          shade = z < -0.291 ? 1 : z > 0.28 ? 2 : 0;
          if (t > 0.75) shade = t > 0.807 ? 3 : 4;
        }
      }
      if (mark === 21 && !palm && !dome) {
        const line = h * (part === "tail" ? 6.08 : 2.156) * scalePattern - 0.383 * z;
        const v = line - Math.floor(line),
          q = arc * Math.round(6 * scalePattern);
        if (!light && v > 0.68) shade = v > 0.938 ? 4 : 2;
        else if (!light && Math.hypot(v - 0.4, q - Math.round(q)) < 0.157) shade = 3;
      }
      if (mark === 22 && !dome && !light && !palm) {
        // Relaxed, staggered cells. Search neighboring centers as well,
        // keeping a narrow contrasting channel between adjacent patches.
        const cells = Math.max(2, Math.round((trunk ? 6 : 3) * scalePattern));
        const u = (arc + 1) * cells + 0.19 * Math.sin(4 * h + 5 * arc + seed);
        const v =
          h * (part === "tail" ? 8 : 2.17) * scalePattern + 0.132 * Math.sin(5.43 * arc + h * 2.88);
        let nearest = 8,
          next = 9,
          ink = 2;
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++) {
            const row = Math.floor(v) + j,
              column = Math.floor(u) + i;
            const k = ((column + cells * 2) % (cells * 2)) * 195 + row * 135 + seed;
            const a = column + 0.29 + 0.381 * (row & 1) + 0.143 * Math.sin(93.7 * k);
            const b = row + 0.5 + 0.215 * Math.cos(k * 48.1);
            const d = Math.hypot(u - a, v - b);
            if (d < nearest) {
              next = nearest;
              nearest = d;
              ink = Math.sin(k) > 0.449 ? 3 : 2;
            } else if (d < next) next = d;
          }
        if (next - nearest > 0.158 && nearest < 0.575) shade = ink;
      }
      if (mark === 23 && !dome && !palm) {
        const back = z < -0.26 + 0.152 * Math.sin(4.54 * h + seed) + wave;
        if (!light && back) shade = 2;
        if ((arm || leg || part === "tail") && !light) {
          const fin = part === "tail";
          const n = (fin ? 4.7 : 1.75) * scalePattern;
          const d = h * n + (fin ? 0.145 * x : 0.338 * z + 0.159 * x);
          const tip = Math.abs(d - Math.round(d));
          const depth = fin ? z : -z;
          if (depth > -0.649) shade = 0;
          if (tip < 0.221 + 0.151 * depth && depth > -0.637)
            shade = tip < 0.146 + 0.066 * depth ? 2 : 3;
          if (x < -0.58 && !fin) shade = 1;
          if (fin && z < -0.367) shade = 1;
        }
      }
      if (mark === 24 && !dome && !palm) {
        const inset = 0.137 + 0.041 * Math.cos(4 * h) + 0.161 * clamp(1.43 - h);
        if (front && ax < w + inset && w > 0.012) shade = light ? 1 : 3;
        if (arm && h > 1.31) shade = 2;
        if (leg && h < 0.744 && x < -0.29) shade = 3;
        if (part === "tail" && t > 0.728) shade = t > 0.819 ? 2 : 3;
      }
      if (mark === 25 && !dome && !palm && !light) {
        const y = (trunk ? 4.7 : part === "tail" ? 17 : 3.34) * h * scalePattern;
        const x = arc * Math.max(2, Math.round((trunk ? 12 : 6) * scalePattern));
        const k = 19 * Math.floor(y) + 39 * Math.floor(x) + seed;
        const r = 0.168 + 0.075 * Math.cos(k * 3.137);
        if (
          Math.hypot(
            x - Math.floor(x) - 0.5 + 0.25 * Math.sin(k),
            y - Math.floor(y) - 0.5 + 0.216 * Math.sin(k * 7.9),
          ) < r
        )
          shade = Math.sin(k) > 0.03 ? 1 : 3;
        else if (z < -0.944 + 0.034 * Math.sin(h * 6) + wave) shade = 3;
      }
      if ((leg || arm) && socks > 0 && h > 2 - 2 * socks + wave * 0.63 - 0.075 * z) shade = 2;
      if (palm) shade = endColor(mark, motifs?.socks);
    }
    if (part === "tail" && motifs?.tail && motifs.tail !== "match") {
      const mode = motifs.tail;
      const r = t + wave * 0.21;
      const band = r * scalePattern;
      shade =
        mode === "brush"
          ? r > 0.771
            ? 2
            : r > 0.687
              ? 3
              : 0
          : mode === "tip"
            ? r > 0.724
              ? 1
              : r > 0.653
                ? 2
                : 0
            : mode === "dip"
              ? r > 0.275
                ? 4
                : 0
              : mode === "folds"
                ? 4
                : mode === "rings"
                  ? Math.cos(band * 88) > 0.74
                    ? 3
                    : 4
                  : mode === "bands"
                    ? r > 0.89
                      ? 1
                      : Math.cos(band * 32) > 0.06
                        ? 2
                        : 0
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
    if (fabric !== undefined) shade = fabric;
    const color =
      tex && fabric === undefined
        ? textureColor(tex, s, t)
        : part === "head" && suit
          ? headPalette[shade]
          : colors[shade];
    out[0] = color[0];
    out[1] = color[1];
    out[2] = color[2];
    if (part === "tail" && motifs?.tail === "folds" && fabric === undefined && !tex) {
      const crease = smooth((Math.cos(t * 92 * scalePattern + wave * 4) - 0.644) * 2.8);
      for (let k = 0; k < 3; k++) out[k] *= 1 - 0.181 * crease;
    }
    // Taper the bib into the cheek arc without a level stripe at the
    // temple. The two sides use the same material coordinates.
    if (mark >= 9 && part === "head" && !tex && !lining && fabric === undefined && mark !== 10) {
      const curve = 0.402 + 0.041 * ax - 0.159 * ax ** 5 + 0.069 * z + 0.161 * wave;
      const weight = smooth((curve + 0.064 - t) * 7.94) * smooth((z + 0.035) * 5.5);
      for (let k = 0; k < 3; k++) out[k] = mix(headPalette[0][k], headPalette[1][k], weight);
    }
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
    // Generic patterns use the same local flow frames as hand-combed panels.
    // Let long hair hang over the next row. Short nap stands closer to normal.
    if (suit && !comb && out[6] === -10) {
      const length = clamp(p / 35);
      const garment = 2.51 + 2.58 * length;
      const belly = trunk && z > 0.2 ? Math.min(1, z * 1.35) : 0;
      out[6] =
        (part === "head" ? 1.25 : palm ? 1.5 : part === "tail" ? 3.2 : garment) +
        0.21 * Math.sin(h * 3.1 + ax * 2.7 + seed);
      out[11] = (0.25 * wave + 0.08 * Math.sin(6 * x + 3 * h)) * length + belly * x * 0.42;
      out[12] = 1 - 0.08 * clamp((-z - 0.22) * 1.3);
    }
    if (suit && !comb && (trunk || leg || arm || part === "tail")) {
      // Set long nap in locks along the material coordinates. The two
      // sleeves mirror one another and the parting survives changes in size.
      const loft = smooth((p - 6) / 35);
      const streak =
        0.56 * Math.sin(45 * ax + 3.1 * h - 4 * z + seed) +
        0.44 * Math.sin(82 * z - 5.3 * h + 1.6 * ax);
      const turn = 0.58 * Math.sin(21 * ax + 4.1 * h + 3 * z) + 0.42 * streak;
      const back = smooth((-z - 0.03) * 2);
      const bib = trunk ? smooth((z - 0.6) * 2.5) * smooth((h - 0.56) * 1.6) : 0;
      const yoke = trunk ? smooth((h - 1.42) * 1.74) * smooth((3.38 - h) * 1.92) : 0;
      const shoulder = arm ? smooth((0.82 - h) * 1.83) : 0;
      const outside = leg || arm ? smooth((x + 0.29) * 1.37) : 0;
      const relief = 0.36 * bib + 0.26 * yoke + 0.35 * shoulder + 0.29 * outside;
      const direction = trunk ? x * (1 - 2 * back) : side;
      const edge = trunk
        ? x * (1 - 2 * back) * yoke
        : side * (leg ? -0.43 : arm ? 0.57 : 0) * outside;
      const parting = bib * Math.exp(-ax * 17);
      out[3] *= 1 + loft * (relief + 0.24 * turn - 0.16 * parting);
      out[6] *= 1 - clamp(loft * (0.39 + 0.21 * turn + 0.12 * relief), 0, 0.72);
      out[11] += loft * (1.9 * edge + 1.14 * turn * direction + 0.86 * parting * Math.sign(x));
      out[12] *= 1 + loft * (0.112 * streak - 0.19 * parting);
    }
    if (suit && !lined && !comb && part === "head") {
      // Brush a pair of swirls down the back of an unfitted skull.
      // Keep the length at zero for shaved heads and leave comb maps
      // and the front cutting line untouched.
      const rear = smooth((0.23 - z) * 2.09);
      const nape = rear * smooth(t * 3.93) * smooth((1.05 - t) * 3.63);
      const whorl =
        0.57 * Math.sin(13.71 * ax - 4.9 * t + seed) + 0.43 * Math.sin(23.29 * ax + 7.13 * t);
      const swirl = nape * whorl;
      out[3] *= 1 + 0.29 * nape + 0.183 * swirl;
      out[6] += 0.77 * nape + 0.513 * swirl;
      out[11] += x * (nape * (1.343 * t - 0.59) + 0.653 * swirl);
      out[12] *= 1 - 0.079 * nape + 0.092 * swirl;
    }
    if (suit && !comb && part === "neck") {
      const crest = clamp((p - 24) / 46);
      const bib = clamp(z) * clamp(z);
      const sweep = smooth(t * 2.7) * smooth((1.13 - t) * 2.71);
      const nape = 1 - 0.36 * ax * sweep;
      out[3] *=
        nape * (1 + crest * sweep * (0.38 * bib - 0.19 * ax + 0.096 * Math.cos(23 * x + 11 * z)));
      out[6] += sweep * (0.44 * crest * bib + 0.392 * Math.cos(8 * x + h));
      out[11] += sweep * (0.33 + 0.52 * crest) * x * clamp(z + 0.5);
    }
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
      out[7] = ((h & 0xffff) / 65535 - 0.5) * (comb ? 1 : 0.42);
      out[8] = ((h >>> 16) / 65535 - 0.5) * (comb ? 1 : 0.68);
      const split =
        trunk && part !== "neck" && z > 0.4 && lining ? clamp((0.053 - Math.abs(px)) / 0.04) : 0;
      out[9] = split * Math.sign(px) * (comb ? 0.41 : 1);
      out[10] = split * clamp(1 - Math.abs(px) * 91);
      if (split) out[3] *= 1 - 0.24 * out[10];
      if (part === "foot" && !comb) out[3] *= 1 - smooth((t - 0.8) * 5.45);
      if (part === "head") {
        // Trim the backing where it sits inside the bezel. The fade stays
        // behind the temple. Lifting the visor restores the authored pile.
        if (body.face.fur === "bare") out[3] = 0;
        if (body.face.fur === "short") out[3] = 4;
        if (body.face.visor) out[3] *= smooth((-0.086 - z) * 3.94);
      }
    }
    return out;
  };
}

// Guide identity is invariant across collections. A swap changes the
// defaults only. An authored groom and an authored dye are separate layers.
// A guide keeps its material chart until a full dress (including after a
// layout change). Bucket once so a pile slider only visits affected charts.
const chartRoots = new WeakMap<Float32Array, number[][]>();
export function* dressSteps(
  body: Body,
  cage: Cage,
  roots: Float32Array,
  dye: Uint8Array,
  original: Float32Array,
  baseColor: Uint8Array,
  painted: Uint8Array,
  previous?: { body: Body; cage: Cage; dirty: (x: number, y: number) => void },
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
  const cached = affected && chartRoots.get(roots);
  const buckets = cached ?? Array.from({ length: cage.faces.length }, (): number[] => []);
  const selected: number[] = [];
  if (cached && affected) {
    for (let j = 0; j < affected.length; j++)
      if (affected[j]) for (const i of cached[j]) selected.push(i);
  }
  const total = cached ? selected.length : count;
  for (let at = 0; at < total; at++) {
    if (at && at % batch === 0) yield;
    const i = cached ? selected[at] : at;
    const k = i * stride;
    const x = clamp((roots[k] + 0.5) * atlasWidth, 0, atlasWidth - 1e-7),
      y = clamp((roots[k + 1] + 0.5) * atlasHeight, 0, atlasHeight - 1e-7);
    const chart = Math.floor(x) + Math.floor(y) * atlasWidth;
    if (!cached) buckets[chart].push(i);
    if (affected && !affected[chart]) continue;
    previous?.dirty(roots[k], roots[k + 1]);
    field(chart, x % 1, y % 1, sample);
    const layer = roots[k + 3],
      j = roots[k + 16],
      v = roots[k + 17],
      noise = sample[4];
    const len = suit ? 0.93 + 0.083 * layer : 0.62 + 0.34 * layer;
    original[k + 2] =
      (sample[3] || (suit ? 0 : 8)) * len * (1 + v * (suit ? 0.11 : 0.24) + noise * 0.05);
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
    original[k + 13] = !suit && sample[3] <= 0.0001 ? 0 : 1;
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
  if (!cached) chartRoots.set(roots, buckets);
}
