import type { FaceFit } from "@mods/fur";
import { clamp, mix, smooth } from "../math.ts";
import type { Body } from "./catalog.ts";
import { combine, plush, tint, type Builder } from "./geometry.ts";

// An ear is one continuous rolled panel. The lining is dyed onto the bowl,
// so its edge stays attached through folds, low pile and asymmetrical edits.
export function earShell(g: Builder, b: Body, fit: FaceFit) {
  const form = b.face.ears;
  if (form === 12) return;
  if (form >= 15) return sculptEar(g, b, fit);
  const [coat, bib, points, , pads] = b.colors;
  const leaf = form === 6,
    round = form === 7,
    wide = form === 8,
    bud = form === 10,
    lop = form === 11;
  const small = round || bud,
    pointed = form === 13 || form === 14;
  const [cx, cy, dx, dy, width, depth, lean] = [
    [0.443, 0.54, 0.394, 2.025, 0.39, 0.166, -0.107],
    [0.456, 0.353, 0.474, 0.86, 0.454, 0.178, 0.043],
    [0.61, 0.417, 1.05, 0.275, 0.285, 0.15, -0.109],
    [0.486, 0.419, 0.868, 0.97, 0.468, 0.206, -0.172],
    [0.512, 0.47, 0.316, 0.514, 0.238, 0.135, -0.025],
    [0.587, 0.611, 0.746, -1.288, 0.362, 0.154, 0.059],
    [],
    [0.484, 0.448, 0.544, 1.285, 0.443, 0.243, -0.206],
    [0.505, 0.409, 0.869, 0.856, 0.369, 0.156, -0.255],
  ][form - 6];
  const len = Math.hypot(dx, dy),
    cos = dy / len,
    sin = dx / len;
  const inner = fit.inner ?? (small ? combine(pads, bib, 0.265) : combine(bib, pads, 0.414));
  const edge = fit.patch ?? (round ? combine(coat, points, 0.697) : tint(coat, 0.971));
  const columns = 44,
    rows = leaf || lop ? 40 : 28;
  let previous: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      a = Math.sin(t * Math.PI);
    const scale =
      a ** (small ? 0.47 : leaf ? 0.413 : wide ? 0.636 : lop ? 0.485 : pointed ? 0.595 : 0.721);
    const breadth =
      width *
      scale *
      (small
        ? 1.046 - 0.086 * t
        : leaf
          ? 0.82 + 0.285 * t
          : lop
            ? 0.68 + 0.55 * t
            : pointed
              ? 1.431 - 1.189 * t
              : 1.284 - 0.685 * t);
    const w = lop ? Math.min(1, t * 3) : t;
    const centerX = cx + dx * w + 0.076 * a;
    const centerY = cy + dy * t + (lop ? 0.403 * Math.sin(Math.min(1, t * 2.7) * Math.PI) : 0);
    const centerZ = (bud ? 0.277 : wide ? -0.063 : 0.071) + lean * t + (lop ? 0.21 * a : 0.043 * a);
    const row: number[] = [];
    for (let i = 0; i < (!j || j === rows ? 1 : columns); i++) {
      const u = (2 * Math.PI * i) / columns,
        x = Math.sin(u),
        z = Math.cos(u);
      const arc = Math.hypot(x * 0.72, (t - 0.545) * (pointed ? 1.16 : 1.59));
      const rim = clamp(0.719 - (fit.coverage ?? 100) * 0.00168, 0.34, 0.81);
      const bowl = smooth((z - (pointed ? 0.36 : 0.415)) * 4.69) * smooth((0.782 - arc) * 8.71);
      const inset = clamp(1 - (fit.coverage ?? 100) * 0.01);
      const lining =
        smooth((bowl - rim) * 6.52) *
        smooth((0.845 - 0.256 * inset - arc) * 8.23) *
        smooth((z - 0.415 - 0.244 * inset) * 7.35);
      const y = cos * breadth * x,
        sag = sin * breadth * x;
      const shell = combine(coat, edge, smooth((t - 0.155) * 3.2));
      const fabric = combine(shell, tint(inner, 0.665 + 0.233 * t + 0.07 * x + 0.056 * z), lining);
      const thick =
        depth * scale * (z - (pointed ? 0.528 : 0.771) * bowl + (small ? 0.071 : 0.12) * x);
      g.pile(mix(leaf || lop ? 12 : 9, 3.8, lining), [sin + 0.27 * x, cos + 0.12 * x, -0.23]);
      const mount = 1 - 0.276 * smooth((0.231 - t) * 4.33);
      row.push(
        g.vertex((centerX + y) * mount, (centerY - sag) * mount, centerZ + thick, fabric, plush),
      );
    }
    if (j) g.band(previous, row);
    previous = row;
  }
  g.pile(0);
}

// A thin backing carries a field of real guides. The silhouette of these
// pieces is made by their nap, so shaving or brushing can fully restyle it.
export function loftCheek(g: Builder, b: Body) {
  const [coat, bib] = b.colors,
    form = b.face.cheeks;
  const brush = form === 6,
    flush = form === 7;
  const n = 42,
    m = 25;
  let previous: number[] = [];
  for (let j = 0; j <= m; j++) {
    const t = j / m,
      a = (t - 0.5) * Math.PI,
      y = Math.sin(a);
    const row: number[] = [];
    for (let i = 0; i < (!j || j === m ? 1 : n); i++) {
      const u = (i * Math.PI * 2) / n,
        x = Math.sin(u) * Math.cos(a),
        z = Math.cos(u) * Math.cos(a);
      const width = flush ? 0.384 : brush ? 0.464 : 0.519;
      const ox = flush ? 0.502 : brush ? 0.543 : 0.485;
      const px = ox + width * x,
        py = -0.309 + (flush ? 0.346 : 0.413) * y - 0.062 * x;
      // Expose the cloth across the cheekbone. Blend the rear into the
      // temple and the lower turn into the jaw inside the same section.
      const pz = 0.504 + 0.511 * z - 0.266 * x + 0.035 * y - 0.068 * x * x + 0.034 * z * z * z;
      const seam = smooth((0.377 - pz) * 3.447) * smooth((px - 0.621) * 3.19);
      const blusher = smooth(
        (py +
          0.146 +
          0.067 * px +
          0.145 * smooth((px - 0.56) * 2.34) +
          0.023 * Math.sin(10 * px - 1)) *
          6.13,
      );
      const w = smooth((px - 0.583) * 2.87);
      const v = smooth((y + 0.47) * 1.45);
      const hue = combine(bib, coat, Math.max(blusher, 0.814 * seam));
      const length = flush
        ? 4
        : brush
          ? 9 + 47 * w * (0.64 + 0.27 * v + 0.093 * Math.cos(12 * y))
          : 7 + 10 * w;
      g.pile(length, [0.865, -0.52 + 0.417 * y, -0.723 - 0.087 * z]);
      row.push(
        g.vertex(
          px - 0.136 * seam,
          py + 0.036 * seam,
          pz,
          tint(hue, 0.94 + 0.051 * z + 0.028 * y),
          plush,
        ),
      );
    }
    if (j) g.band(previous, row);
    previous = row;
  }
  g.pile(0);
}

export function pileFringe(g: Builder, b: Body) {
  const { face: f } = b;
  const [coat, , , accent] = b.colors;
  const parted = f.fringe === 6,
    up = f.fringe === 7;
  const n = 40,
    m = 31;
  let previous: number[] = [];
  for (let j = 0; j <= m; j++) {
    const t = j / m,
      a = (t - 0.5) * Math.PI,
      y = Math.sin(a);
    const row: number[] = [];
    for (let i = 0; i < (!j || j === m ? 1 : n); i++) {
      const u = (i * Math.PI * 2) / n,
        x = Math.sin(u) * Math.cos(a),
        z = Math.cos(u) * Math.cos(a);
      const span = parted ? 0.526 : up ? 0.238 : 0.407;
      const xx = x * span;
      const zz = (up ? 0.437 : 0.566) + z * (up ? 0.396 : 0.36);
      const yy = 0.804 + y * 0.098 - x * x * 0.111 - z * 0.221 - z * z * 0.114;
      const w = clamp(1 - x * x);
      const feather = clamp((1 - y * y + 0.4) * 0.714) * (0.87 + 0.13 * Math.cos(x * 13 + z * 2));
      const wave = parted ? Math.tanh(9 * x) : up ? 0.295 + 0.17 * z : -0.419 + 0.285 * x;
      const flow = parted ? -0.73 + Math.abs(x) * 0.54 : up ? 1.33 : 0.04 - 0.831 * z;
      const mm = 6 + (up ? 89 : 68) * w ** 0.605 * feather * smooth((y + 0.53) * 1.4);
      g.pile(mm, [wave, flow, up ? -0.455 : 0.994 - 0.437 * z]);
      row.push(g.vertex(xx, yy, zz, combine(coat, accent, 0.067 + 0.101 * y), plush));
    }
    if (j) g.band(previous, row);
    previous = row;
  }
  g.pile(0);
}
// Bias-cut ear patterns. A wide welt curls over the lining, which dips
// into the hollow and rises into a pleat near the root. Both sides of the
// cone use one cloth grid so a fold also bends the welt and the pleat.
function sculptEar(g: Builder, b: Body, fit: FaceFit) {
  const style = b.face.ears;
  const [coat, bib, points, accent, pads] = b.colors;
  const fox = style === 15,
    hare = style === 16,
    bud = style === 17,
    deer = style === 18,
    sail = style === 19,
    fan = style === 20,
    flipper = style === 21;
  // Root, reach, spread, depth, tip pitch, sweep.
  const [x0, y0, dx, dy, w, d, lean, arch] = [
    [0.484, 0.368, 0.654, 1.399, 0.464, 0.264, -0.282, 0.111],
    [0.368, 0.494, 0.312, 2.139, 0.446, 0.194, -0.141, 0.076],
    [0.517, 0.377, 0.419, 0.768, 0.413, 0.236, -0.094, 0.04],
    [0.531, 0.473, 1.074, 0.611, 0.383, 0.195, -0.295, 0.105],
    [0.533, 0.381, 0.939, 0.665, 0.374, 0.238, -0.693, 0.136],
    [0.509, 0.433, 0.702, 1.163, 0.481, 0.233, -0.449, -0.068],
    [0.514, 0.379, 0.796, 1.087, 0.442, 0.242, -0.914, -0.079],
  ][style - 15];
  const inner = fit.inner ?? (fox || deer ? bib : sail ? accent : combine(pads, bib, 0.432));
  const edge = fit.patch ?? (hare ? tint(coat, 0.864) : bud ? combine(coat, points, 0.51) : points);
  const reach = Math.hypot(dx, dy),
    cos = dy / reach,
    sin = dx / reach;
  const rows = hare ? 54 : 39,
    n = 60;
  const inset = clamp(0.764 + (fit.coverage ?? 100) * 0.0026, 0.71, 1.29);
  let prev: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      a = Math.sin(t * Math.PI);
    const round = hare || bud || flipper;
    const half =
      w *
      a ** (round ? 0.51 : deer ? 0.632 : 0.576) *
      (flipper
        ? 0.814 + 0.256 * t
        : round
          ? 0.705 + 0.464 * t
          : fox
            ? 1.438 - 1.026 * t
            : deer
              ? 0.718 + 0.521 * t
              : sail
                ? 1.178 - 0.555 * t
                : 1.324 - 0.722 * t);
    const cx = x0 + dx * t + arch * a;
    const cy =
      y0 + dy * t + (flipper ? 0.174 : hare ? 0.042 : deer ? -0.169 : fan ? -0.173 : 0.083) * a;
    const cz =
      (bud ? 0.219 : 0.036) +
      lean * t +
      (flipper ? 0.282 : deer ? 0.123 : hare ? 0.145 : 0.069) * a;
    const row: number[] = [];
    for (let i = 0; i < (!j || j === rows ? 1 : n); i++) {
      const u = (i * Math.PI * 2) / n,
        x = Math.sin(u),
        z = Math.cos(u);
      const tx = clamp((t - 0.152) / 0.88);
      const ell = Math.hypot(x * 1.039, (tx - 0.473) * (hare ? 1.338 : 1.581));
      const arc = ell / inset;
      const front = smooth((z - 0.135) * 4.84);
      const dip = front * smooth((0.923 - arc) * 5.39) * smooth((t - 0.12) * 9.16);
      const welt = front * Math.exp(-(((arc - 0.809) * 10.379) ** 2));
      const crease = Math.exp(-(((x + 0.07 + 0.211 * t - 0.217 * Math.cos(t * 7.37)) * 6.31) ** 2));
      const fold = crease * dip * smooth((0.633 - t) * 4.381);
      const crest = fan || sail ? Math.sin(13 * t + 1.275 * x) * smooth((t - 0.224) * 4.437) : 0;
      const off = half * x * (1 + 0.092 * crest + (fox ? 0.101 : 0.073) * x);
      const px = cx + cos * off;
      const py = cy - sin * off + 0.071 * crest * a;
      const roll = (flipper ? 0.423 : 0.186) * welt + fold * (deer ? 0.707 : 0.397);
      const thickness =
        d * a ** 0.656 * (z - (flipper ? 0.941 : bud ? 1.26 : hare ? 1.123 : 1.35) * dip + roll);
      const pz =
        cz +
        thickness -
        (flipper ? 0.758 : deer ? 0.61 : hare ? 0.137 : 0.38) * off +
        (deer ? 0.375 : 0.14) * a * off;
      const lining = smooth((0.84 - arc) * 11) * front * smooth((t - 0.157) * 11);
      const cm = flipper ? 0.578 : fox ? 0.37 : fan ? 0.452 : sail ? 0.663 : 0.28;
      const stripe = 0.043 * Math.sin(16 * t + 4.172 * x) + 0.041 * crest;
      const border = smooth((t - cm + stripe) * 6.21);
      const rim = combine(coat, edge, border);
      const hollow = smooth((t - 0.34) * 2.71);
      const fluff =
        smooth((0.459 + 0.042 * Math.sin(13 * x) + 0.069 * Math.cos(8 * x) - t) * 8.321) * dip;
      const shadow = 0.52 + 0.422 * hollow + 0.161 * fold + 0.142 * welt + 0.052 * x;
      const foldColor = combine(
        tint(inner, shadow),
        tint(bib, 0.914),
        fluff * (hare ? 0.204 : 0.963),
      );
      const paint = flipper
        ? combine(foldColor, edge, smooth((t - 0.654) * 9.2))
        : deer
          ? combine(foldColor, edge, 0.996 * crease * dip * smooth((0.814 - t) * 8.96))
          : foldColor;
      const color = combine(tint(rim, 0.93 + 0.073 * z + 0.134 * welt), paint, lining);
      const length =
        mix(14.5 - 6.56 * tx, hare ? 4 : 5.7, lining) +
        (fox ? 32 : deer ? 18 : bud ? 9 : 13) * fluff;
      g.pile(length, [sin + cos * x * 0.473, cos - sin * x * 0.622, -0.443 + fluff * 1.285]);
      const mount = 1 - 0.226 * smooth((0.184 - t) * 5.434);
      row.push(g.vertex(px * mount, py * mount, pz, color, plush));
    }
    if (j) g.band(prev, row);
    prev = row;
  }
  g.pile(0);
}
