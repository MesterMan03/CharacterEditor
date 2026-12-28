import { paddedMuzzle } from "./snouts.ts";
import { foam } from "./padding.ts";
import { clamp, smooth } from "../math.ts";
import type { Body } from "./catalog.ts";
import { combine, plush, tint, type Builder } from "./geometry.ts";

// A concave ear. The lining, rim, outer wall and back all meet at the
// same seam. Short and tall ears use the same bowl with a different loft.
export function cuppedEars(g: Builder, b: Body, lining?: string) {
  const [coat, bib, points] = b.colors;
  const small = b.face.ears === 5;
  const dark = small ? tint(coat, 0.93) : tint(points, 0.852);
  const inner = lining ?? (small ? "#df744d" : combine(bib, "#e2dad6", 0.42));
  const n = 44,
    m = 26;
  const base = small ? 0.382 : 0.127,
    height = small ? 0.913 : 1.583;
  g.pile(small ? 8 : 6, [0.125, 0.86, -0.245]);
  let last: number[] = [];
  for (let k = 0; k <= m; k++) {
    const t = k / m;
    const cx = small ? 0.515 + 0.231 * t : 0.522 + 0.684 * t;
    const cy = base + height * t;
    const radius =
      (small ? 0.481 : 0.487) *
      Math.sin(t * Math.PI) ** (small ? 0.532 : 0.744) *
      (small ? 1.026 - 0.151 * t : 1.352 - 0.895 * t);
    const row: number[] = [];
    for (let i = 0; i < (k === 0 || k === m ? 1 : n); i++) {
      const a = (i * Math.PI * 2) / n;
      const x = Math.sin(a),
        z = Math.cos(a);
      const hollow = smooth((z - 0.46) * 4.37) * smooth((t - 0.114) * 6) * smooth((1 - t) * 11);
      const pz =
        (small ? 0.304 - 0.146 * t : 0.054 - 0.257 * t) +
        radius * z * 0.658 -
        radius * hollow * 0.392 +
        radius * clamp(x) * (small ? 0.18 : 0.46);
      const rim = combine(coat, dark, smooth(3.37 * (t - 0.346)) * (small ? 0.32 : 1));
      const wall = combine(
        inner,
        tint(inner, 0.532),
        0.142 + 0.23 * (1 - t) + 0.66 * clamp(-x + 0.22),
      );
      const pigment = combine(rim, wall, smooth((hollow - 0.598) * 5.23));
      row.push(
        g.vertex(cx + radius * x, cy - radius * x * (small ? 0.395 : 0.17), pz, pigment, plush),
      );
    }
    if (k) g.band(last, row);
    last = row;
  }
  if (small) return;
  g.pile(17);
  // A counter-swept fan of auburn fleece at the base of the bowl.
  for (let i = 0; i < 4; i++) {
    const x = 0.596 + i * 0.058;
    const y = [0.901, 0.967, 0.835, 0.824][i];
    g.sweep(
      [
        [x - 0.16, 0.461, 0.221, 0.054],
        [x - 0.016, 0.659, 0.297, 0.094, 0.104],
        [x + 0.055, 0.761, 0.228, 0.073, 0.07],
        [x + 0.127, y, 0.17 + i * 0.029, 0],
      ],
      (t) => combine(tint(coat, 0.88), dark, smooth((t - 0.413) * 2.12) * 0.719),
      plush,
      10,
      14,
    );
  }
}

export function sideBrush(g: Builder, b: Body) {
  const [coat, bib, , accent] = b.colors;
  g.pile(14, [1, 0.123, -0.763]);
  if (b.face.muzzle >= 4) {
    // Compact cheek pad with a thick raked nap. It ends behind the eye
    // rather than covering the upper lip and stitched mouth corner.
    g.pile(30, [0.63, 0.358, -1.23]);
    g.ellipsoid(
      [0.914, -0.222, -0.074],
      [0.349, 0.339, 0.57],
      (t, x, z) =>
        combine(coat, accent, 0.742 * smooth((0.738 - t) * 1.83) * (0.764 - 0.251 * z + 0.114 * x)),
      plush,
      32,
      23,
      (x, y, z) => [
        x - 0.229 * z - 0.172 * y * y,
        y + 0.27 * x + 0.067 * z,
        z - 0.215 * x + 0.184 * y,
      ],
    );
    return;
  }
  g.ellipsoid([0.831, -0.229, 0.298], [0.424, 0.344, 0.52], coat, plush, 22, 16, (x, y, z) => [
    x,
    y + 0.378 * x,
    z - 0.389 * x,
  ]);
  g.pile(17);
  for (const [i, [x, y, z, tip]] of [
    [1.223, 0.372, 0.044, -0.009],
    [1.34, 0.287, 0.187, 0.245],
    [1.321, 0.172, 0.334, 0.417],
    [1.292, 0.081, 0.49, 0.494],
  ].entries()) {
    const a = -0.176 - i * 0.053;
    g.sweep(
      [
        [0.489, a, 0.41, 0.101],
        [0.886, a + 0.085, z + 0.19, 0.197, 0.218],
        [x * 0.877, a * 0.44 + y * 0.58, z + 0.108, 0.109, 0.137],
        [x, y, tip, 0],
      ],
      (t, x, z) =>
        combine(
          tint(coat, 1.043 - i * 0.021),
          tint(accent, 0.397),
          0.934 * smooth((t - 0.617 - 0.086 * x - 0.052 * z) * 5.93),
        ),
      plush,
      13,
      18,
    );
  }
  g.pile(10, [0.94, 0.41, -0.47]);
  g.ellipsoid(
    [0.562, -0.506, 0.633],
    [0.518, 0.201, 0.411],
    (t) => tint(bib, 0.758 + 0.24 * t),
    plush,
    26,
    15,
    (x, y, z) => [x, y + 0.785 * x, z - 0.571 * x],
  );
  g.sweep(
    [
      [0.224, -0.575, 0.91, 0.075],
      [0.578, -0.478, 0.894, 0.131, 0.147],
      [0.869, -0.349, 0.689, 0.109, 0.125],
      [1.118, -0.167, 0.45, 0],
    ],
    tint(bib, 0.935),
    plush,
    14,
    15,
  );
  g.pile(7, [1, 0.46, -0.37]);
  g.ellipsoid(
    [0.691, -0.213, 0.672],
    [0.419, 0.168, 0.327],
    (t) => tint(coat, 0.879 + t * 0.15),
    plush,
    22,
    14,
    (x, y, z) => [x, y + 0.32 * x, z - 0.619 * x],
  );
}

// A swept temple and nape ruff breaks up the rear silhouette of the
// rigid head. These follow the cheek choice, independent of the ears.
export function mane(g: Builder, b: Body) {
  if (b.face.cheeks !== 3) return;
  const [coat, , , accent] = b.colors;
  // Sweep the fibers toward the centre line at the nape, down and back
  // from the base of the ear, to blend the side panel into the crown.
  g.pile(29, [-0.426, -0.673, -0.993]);
  g.ellipsoid(
    [0.38, 0.12, -0.443],
    [0.452, 0.607, 0.469],
    (t, x, z) => combine(coat, accent, 0.643 + 0.136 * x - 0.247 * z - 0.123 * t),
    plush,
    27,
    21,
    (x, y, z) => [x - 0.113 * y + 0.087 * z, y + 0.123 * x, z + 0.347 * x - 0.137 * y],
  );
}

export function crest(g: Builder, b: Body) {
  const [coat, , points, accent] = b.colors;
  const base = combine(coat, accent, 0.924);
  for (let i = 0; i < 4; i++) {
    const x = 0.068 + 0.116 * i;
    g.pile(28, [-0.36, -0.14, -1]);
    g.ellipsoid(
      [0.018, 0.942, 0.162 - 0.161 * i],
      [0.249 - 0.013 * i, 0.118, 0.36],
      (t) => combine(accent, points, smooth((t - 0.344) * 1.29)),
      plush,
      16,
      9,
    );
    g.pile(30);
    g.sweep(
      [
        [0.049, 0.86, 0.302 - x, 0.091],
        [0.064, 0.975, 0.317 - x, 0.196, 0.151],
        [-0.013, 0.99 + 0.035 * i, 0.31 - x, 0.135, 0.102],
        [-0.138, 1.138 + 0.018 * i, 0.223 - x, 0],
      ],
      (t) => combine(base, points, smooth((t - 0.227) * 1.6) * 0.897),
      plush,
      13,
      14,
    );
  }
  g.pile(16, [-0.64, 0.32, -0.715]);
  g.ellipsoid(
    [0.015, 0.867, 0.42],
    [0.245, 0.092, 0.321],
    (t) => combine(coat, accent, t),
    plush,
    19,
    10,
    (x, y, z) => [x + 0.114 * z, y - 1.199 * z, z],
  );
}

// Cross sections of a stitched fabric tongue. The margins roll upward
// around a shallow center groove. Past the lip the tip turns down, so its
// underside and side silhouette are continuous with the lining.
const tongueRings = 22,
  tongueSides = 30;
// Low points of the central crease where the tongue passes over the lip.
// The free tip and the hidden end are both allowed to move independently.
export function tongueSeat(style: number) {
  const first = style === 4 ? 1 : Math.floor(0.39 * tongueRings);
  return Array.from({ length: 8 }, (_, k) => (first + k) * tongueSides + tongueSides / 2);
}
export function tongue(g: Builder, origin: [number, number, number], style: number, width: number) {
  g.region("tongue");
  const out = style === 4,
    peek = style === 5;
  const [cx, cy, cz] = origin;
  const travel = out ? 0.397 : peek ? 0.232 : 0.236;
  const drop = out ? 0.194 : peek ? 0.028 : 0.027;
  const m = tongueRings,
    n = tongueSides;
  let last: number[] = [];
  for (let k = 0; k <= m; k++) {
    const t = k / m;
    const bend = smooth((t - 0.28) / 0.72);
    const roll = (out ? 1.12 : 0.34) * smooth((t - 0.25) * 1.72);
    const curl = Math.sin(Math.PI * t);
    const y = cy - drop * bend + curl * (out ? 0.033 : 0.019);
    const z = cz + t * travel - (out ? 0.097 : 0.006) * bend;
    const cap = Math.sqrt(Math.max(0, 1 - clamp((t - 0.69) / 0.31) ** 2));
    const r = width * (0.804 + 0.231 * curl) * cap;
    const row: number[] = [];
    for (let i = 0; i < (k === m ? 1 : n); i++) {
      const a = (i * 2 * Math.PI) / n,
        x = Math.sin(a),
        v = Math.cos(a);
      const crease = Math.exp(-x * x * 59) * clamp(v) * (0.6 + 0.4 * curl);
      const h = (v * (out ? 0.049 : 0.037) + x * x * 0.014 - 0.012 * crease) * cap;
      const color = combine(
        "#5a1123",
        peek ? "#f25d65" : "#ef7882",
        (0.21 + 0.79 * smooth((t - 0.25) * 1.36)) * (0.86 + 0.14 * v) - 0.14 * crease * cap,
      );
      row.push(
        g.vertex(
          cx + x * r + (out ? 0.053 : 0.006) * bend,
          y + h * Math.cos(roll),
          z + (h * Math.sin(roll) - x * x * r * 0.129) * (out ? 1 : 1 - smooth((t - 0.41) / 0.34)),
          color,
          plush,
        ),
      );
    }
    if (k) g.band(row, last);
    last = row;
  }
}

export function longMuzzle(g: Builder, b: Body) {
  foam(g, b);
  g.region("muzzle");
  const { gap, small, gape } = paddedMuzzle(g, b);
  if (gap > 0.01)
    tongue(
      g,
      [0, (small ? -0.614 : -0.743) - gape * 0.774, small ? 1.223 : 1.423],
      b.face.mouth,
      small ? 0.184 : 0.193,
    );
}
