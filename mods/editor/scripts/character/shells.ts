import type { FaceFit } from "@mods/fur";
import { clamp, mix, smooth } from "../math.ts";
import type { Body } from "./catalog.ts";
import { combine, plush, tint, type Builder } from "./geometry.ts";

// An ear is one continuous rolled panel. The lining is dyed onto the bowl,
// so its edge stays attached through folds, low pile and asymmetrical edits.
export function earShell(g: Builder, b: Body, fit: FaceFit) {
  const form = b.face.ears;
  if (form === 12) return;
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
      row.push(g.vertex(centerX + y, centerY - sag, centerZ + thick, fabric, plush));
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
