import type { Fastener } from "./fasteners.ts";
import { sculptedNose } from "./nose.ts";
import type { Body, Face } from "./catalog.ts";
import { clamp, mix, smooth } from "../math.ts";
import { combine, matte, plush, tint, velvet, type Builder } from "./geometry.ts";
import { tongue } from "./features.ts";
import { carveMuzzle, muzzleCut } from "./carving.ts";

// Head-space dimensions. Every profile uses the same mouth curve, separate
// mandible, nose mount, lining and optional dental and whisker sockets.
function measurements(f: Face) {
  const shape = f.muzzle;
  const [end, width, base, top, under, noseY, noseW] = [
    [1.5, 0.546, 0.65, 0.028, -0.597, -0.226, 0.17],
    [1.89, 0.495, 0.674, 0.082, -0.539, -0.29, 0.194],
    [1.58, 0.695, 0.637, 0.032, -0.555, -0.219, 0.281],
    [1.682, 0.465, 0.731, 0.141, -0.315, -0.317, 0.14],
    [2.015, 0.366, 0.841, -0.034, -0.379, -0.25, 0.134],
    [1.811, 0.611, 0.801, -0.113, -0.405, -0.29, 0.14],
    [1.208, 0.537, 0.716, 0.036, -0.461, -0.137, 0.116],
    [], // open face
    [1.874, 0.553, 0.708, 0.012, -0.51, -0.161, 0.179],
    [1.664, 0.664, 0.758, 0.082, -0.532, -0.221, 0.253],
    [1.716, 0.481, 0.68, 0.216, -0.603, -0.262, 0.199],
  ][shape - 6];
  const narrow = shape === 7;
  const bill = shape >= 9 && shape <= 11,
    hook = shape === 9,
    spoon = shape === 11;
  const wide = shape === 8;
  const mouth = f.mouth;
  const gap = [0.016, 0.181, 0.009, 0.019, 0.182, 0.101][mouth] * (hook ? 0.393 : bill ? 0.59 : 1);
  const smile = [0.135, 0.121, 0.011, -0.087, 0.089, 0.059][mouth] * (bill ? 0.47 : 1);
  const radius = width * (narrow ? 0.634 : wide ? 0.716 : bill ? 0.702 : 0.69);
  const lipZ = end - (hook ? 0.251 : bill ? 0.108 : wide ? 0.145 : 0.132);
  const y = under + 0.008;
  return {
    end,
    width,
    base,
    top,
    under,
    noseY,
    noseW,
    narrow,
    bill,
    hook,
    spoon,
    wide,
    gap,
    smile,
    radius,
    lipZ,
    y,
  };
}

// Concentric horizontal rings. The chin, lower roll, lining and muzzle
// meet at the same vertices, even when a mouth is posed or sculpted.
export function muzzleBlank(g: Builder, b: Body) {
  const { face: f } = b;
  if (f.muzzle >= 17) return carveMuzzle(g, b);
  const {
    end,
    width,
    base,
    top,
    under,
    noseY,
    noseW,
    narrow,
    bill,
    hook,
    spoon,
    wide,
    gap,
    smile,
    lipZ,
  } = measurements(f);
  const [coat, bib, points] = b.colors;
  const accent = f.fit?.muzzle?.inner ?? b.colors[3];
  const flat = f.muzzle === 12,
    chisel = f.muzzle === 14,
    square = f.muzzle === 15,
    roman = f.muzzle === 16;
  const n = 72;
  const center = base + (bill ? 0.077 : 0.067);
  const opening = gap;
  const height = hook
    ? 0.253
    : bill
      ? 0.17
      : wide
        ? 0.246
        : chisel
          ? 0.195
          : flat
            ? 0.175
            : narrow
              ? 0.175
              : 0.222;
  const lip = under;
  const jaw = 0,
    velour = 1,
    shell = 2;
  let previous: number[] = [];
  // Width, forward extent, height in the local jaw or muzzle, cloth layer.
  // The inside rows fold backwards, making a real recess in profile.
  function band(span: number, reach: number, h: number, layer: number) {
    const row: number[] = [];
    const upper = layer === shell;
    const inside = layer === velour;
    g.region(upper ? "muzzle" : "mouth");
    for (let i = 0; i < (!span ? 1 : n); i++) {
      const t = (2 * Math.PI * i) / n;
      const s = Math.sin(t),
        c = Math.cos(t);
      const front = clamp(c);
      const back = 1 - front;
      const chin = layer === jaw;
      const padded = wide || f.muzzle === 6;
      const radius = width * span;
      const narrowTip =
        1 -
        (narrow ? 0.482 : spoon ? -0.167 : bill ? 0.324 : padded ? -0.016 : 0.107) * front * front;
      const power = chisel ? 0.829 : square ? 0.668 : roman ? 0.781 : 1;
      let x = Math.sign(s) * Math.abs(s) ** power * radius * narrowTip;
      const crease = padded ? Math.exp(-x * x * 142) * front * front : 0;
      const z = center + (c > 0 ? (reach - center) * c ** power : 0.396 * span * c);
      const lift = smile * s * s * 1.14 + (bill ? 0 : 0.008) * c;
      let y = lip + lift;
      let depth = z;
      let shade: string,
        material = plush;
      if (inside) {
        material = matte;
        shade = combine("#1c101c", "#522130", 0.6 * Math.sin(h * Math.PI) * front);
        g.pile(0);
      } else if (chin) {
        if (hook) {
          x *= 0.861;
          depth -= 0.108 * front - 0.03 * h * front;
        }
        if (!bill && h < -0.26) depth -= (narrow ? 0.148 : chisel ? 0.083 : 0.049) * front * -h;
        shade = bill
          ? combine(accent, points, hook ? 0.27 * smooth((front - 0.51) * 2) : 0.151)
          : tint(bib, 0.83 + 0.14 * front);
        material = bill ? velvet : plush;
        g.pile(bill ? 0 : 4, [s * 0.394, -0.661, -0.671]);
      } else {
        y += h * (top - lip);
        if (bill) {
          // A dipped ridge and dark tip, or a flatter spreading rim.
          const v = clamp((z - base) / (end - base));
          if (hook) {
            // The culmen drops sharply past the lower bill. It narrows
            // towards a return point and carries the dark keratin tip.
            const ridge = Math.max(0, 1 - s * s * 1.53);
            const drop = smooth((v - 0.597) / 0.421);
            y += 0.046 * ridge * h + 0.091 * h * v - 0.031 * v - 0.243 * Math.abs(s) ** 2.1 * h;
            y -= drop * (0.063 + 0.301 * v ** 3.8) * (0.932 - 0.623 * h);
            depth -= 0.094 * drop * smooth((v - 0.877) * 8.14) * (1 - 2.61 * h);
            const leading = smooth((v - 0.673 + 0.114 * h + 0.038 * Math.abs(s)) * 4.08);
            shade = combine(accent, f.fit?.muzzle?.patch ?? points, leading * (0.782 + 0.214 * v));
          } else {
            y -= h * (spoon ? 0.063 : 0.237) * front;
            shade = accent;
          }
          material = velvet;
          g.pile(0);
        } else {
          const bridge = clamp(h - 0.1);
          depth -= crease * 0.074 * (1 - bridge);
          y += crease * 0.041 * (1 - smooth(h * 1.64)) - 0.169 * front * bridge;
          if (narrow) y -= 0.101 * bridge * front;
          if (chisel) y += 0.047 * front * Math.sin(h * Math.PI) + 0.036 * bridge * Math.abs(s);
          if (roman) {
            y += 0.141 * front * bridge - 0.059 * back - 0.017 * front * (1 - bridge);
            depth -= 0.063 * front * (1 - bridge) * Math.exp(-153 * x * x);
          }
          const stripe = chisel
            ? -0.34
            : square
              ? 0.32
              : roman
                ? 0.185
                : wide
                  ? 0.692
                  : narrow
                    ? 0.449
                    : 0.646;
          const white = roman
            ? smooth((front - 0.524 - 0.231 * h + 0.055 * Math.sin(h * 6 + s * 5)) * 8.7) *
              smooth((0.864 - h) * 8)
            : f.muzzle === 6 || b.marking === 10
              ? 1
              : smooth((stripe + 0.38 * Math.abs(s) + 0.087 * back - h) * 8.71 + 0.48);
          shade = tint(
            combine(coat, roman ? (f.fit?.muzzle?.inner ?? bib) : bib, white),
            (0.918 + 0.078 * front) * (1 - 0.099 * crease),
          );
          g.pile(4 + 3.4 * Math.abs(s), [0.97 * s, -0.694, -0.46 + 0.931 * front]);
        }
      }
      if (hook) {
        const v = clamp((z - base) / (end - base));
        x *= 1 - 0.273 * v * v;
      }
      const ahead = smooth((depth - center + 0.143) / (lipZ - center + 0.04));
      const rim = Math.min(1.17, Math.abs(x) / width);
      const shelf =
        lip + (bill ? 0 : 0.008) + smile * rim ** 2 * smooth((depth - center + 0.21) * 3.648);
      const gap = opening * (0.15 + 0.85 * ahead);
      if (chin) {
        y = shelf - gap - 0.017 + height * h + 0.041 * h * h * ahead;
      } else if (inside) {
        y = shelf - gap * (1 - h) + 0.011 * (h * 2 - 1);
      } else {
        const pad = 0.032 + 0.286 * h + (padded ? 0.035 * crease : 0);
        const rise = smooth((h + 0.048) * 2.956);
        y = mix(shelf + pad, y, rise);
      }
      if (hook) {
        // Turn both surfaces around the same hooked tip, beyond the
        // lower bill. This keeps the return clear when the beak shuts.
        const bend = smooth((depth - lipZ + 0.057) / 0.259);
        y -= 0.12 * bend;
        x *= 1 - 0.2 * bend;
      }
      row.push(g.vertex(x, y, depth, shade, material));
    }
    if (previous.length) g.band(previous, row);
    previous = row;
  }
  const vol = wide ? 0.946 : narrow ? 0.951 : bill ? 0.941 : 0.945;
  const power = bill ? 0.915 : 1;
  const hinge = lipZ - center;
  band(0, center + hinge * 0.221, -1.068, jaw);
  band(0.32, center + 0.485 * hinge, -1.045, jaw);
  band(0.53, center + 0.811 * hinge, -0.91, jaw);
  band(0.724, center + 0.964 * hinge, -0.713, jaw);
  band(vol * 0.884, lipZ + 0.009, -0.454, jaw);
  band(vol * 0.909, lipZ + 0.016, -0.268, jaw);
  band(vol * 0.89, lipZ + 0.009, -0.108, jaw);
  band(vol * 0.848, lipZ - 0.009, -0.028, jaw);
  band(vol * 0.817, lipZ - 0.026, 0, velour);
  band(vol * 0.779, lipZ - 0.061, 0.08, velour);
  band(vol * 0.744, lipZ - 0.091, 0.302, velour);
  band(vol * 0.733, lipZ - 0.099, 0.574, velour);
  band(vol * 0.763, lipZ - 0.08, 0.844, velour);
  band(vol * 0.804, lipZ - 0.024, 1, velour);
  band(vol * 0.89, lipZ + 0.02, -0.022, shell);
  band(0.938, lipZ + 0.072, -0.021, shell);
  band(0.991, end - 0.027, 0.062, shell);
  band(1.012, end, 0.192, shell);
  band(1.009, end - 0.015, 0.379, shell);
  band(0.973, end - 0.061, 0.541, shell);
  band(0.892, center + (end - center) * 0.834, 0.684, shell);
  band(0.76, center + (end - center) * 0.723, 0.794 * power, shell);
  band(0.59, center + (end - center) * 0.571, 0.896 * power, shell);
  band(0.414, center + (end - center) * 0.413, 0.974 * power, shell);
  band(0.235, center + (end - center) * 0.226, 1.049 * power, shell);
  band(0, center, 1.083 * power, shell);
  g.pile(0);
  if (!bill && f.nose === 7) {
    // The feathered recesses sit across the crown, above the lip.
    g.region("nose");
    for (const s of [-1, 1]) {
      const x = width * (narrow ? 0.239 : 0.402) * s;
      const a = lip + (top - lip) * 0.501 + 0.029 - (narrow ? 0.037 : 0) - (chisel ? 0.004 : 0.059);
      const z = end - (square ? 0.079 : narrow ? 0.141 : chisel ? 0.093 : 0.127);
      g.ellipsoid(
        [x, a, z],
        [0.042, 0.057, 0.091],
        tint(points, 0.352),
        matte,
        22,
        12,
        (u, v, d) => [
          u * (1 - 0.44 * v) + 0.532 * s * d,
          v - 0.391 * d - 0.537 * s * u,
          d - 0.127 * u * s,
        ],
      );
    }
  } else if (!bill) {
    sculptedNose(g, f, noseY, end - (narrow ? 0.113 : 0.125), noseW);
  } else if (f.nose !== 6) {
    g.region("nose");
    for (const s of [-1, 1]) {
      g.ellipsoid(
        [
          s * width * (hook ? 0.415 : 0.398),
          top - (hook ? 0.087 : 0.14),
          base + (end - base) * 0.347,
        ],
        [0.044, 0.023, 0.078],
        tint(points, 0.67),
        matte,
        16,
        9,
        (a, v, d) => [a, v - 0.91 * s * a - 0.39 * d, d],
      );
    }
  }
  if (opening > 0.065 && !bill) {
    const size = width * (narrow ? 0.162 : 0.321);
    tongue(g, [0, lip + 0.052 - opening, lipZ - (f.mouth === 4 ? 0.092 : 0.227)], f.mouth, size);
  }
  g.pile(0);
}

function mount(f: Face) {
  if (f.muzzle >= 17) return muzzleCut(f.muzzle);
  if (f.muzzle >= 6) return measurements(f);
  const [end, y, radius, lipZ] = [
    [1.596, -0.461, 0.295, 1.608],
    [1.339, -0.461, 0.246, 1.357],
    [1.518, -0.461, 0.296, 1.531],
    [1.758, -0.461, 0.254, 1.769],
    [1.691, -0.688, 0.237, 1.514],
    [1.442, -0.596, 0.265, 1.426],
  ][f.muzzle];
  return { end, y, radius, lipZ };
}
export function teeth(g: Builder, f: Face, mounts: Fastener[]) {
  const style = f.teeth;
  if (!style) return;
  const { y, lipZ, radius } = mount(f);
  g.region("teeth");
  const ivory = "#fff2db";
  g.pile(0);
  if (style === 6) {
    // Short, triangular upper teeth set into a continuous arc. Each
    // flattened crown has a rounded tip and its own anchor in the lip.
    for (let i = 0; i < 9; i++) {
      const u = (i - 4) / 4.5;
      const x = u * radius * 0.952,
        reach = lipZ - 0.16 * u * u;
      const size = radius * 0.128;
      const base = y + 0.078 + 0.071 * u * u;
      const drop = 0.169 - 0.04 * u * u;
      mounts.push(
        g.ellipsoid(
          [x, base - drop * 0.5, reach - 0.007],
          [size, drop * 0.5, 0.036],
          (t) => tint(ivory, 0.949 - 0.11 * t),
          velvet,
          14,
          12,
          (a, b, c) => [
            a * (0.788 + 0.595 * b) + 0.26 * u * (1 - b),
            b,
            c - 0.64 * a * u - 0.36 * b,
          ],
        ),
      );
    }
    return;
  }
  if (style === 5) {
    // A soft scalloped insert along the lower lip. Each tooth has a
    // short heel below the lining which is pinned after deformation.
    const open = [0.009, 0.181, 0.01, 0.01, 0.165, 0.094][f.mouth];
    for (let i = 0; i < 6; i++) {
      const t = (i - 2.5) / 3,
        x = radius * t * 0.531;
      mounts.push(
        g.ellipsoid(
          [x, y - open + 0.006 + 0.032 * t * t, lipZ - 0.037 - 0.063 * t * t],
          [radius * 0.104, 0.045 + 0.015 * t * t, 0.029],
          tint(ivory, 1 - 0.139 * t * t),
          velvet,
          14,
          9,
          (a, b, c) => [Math.sign(a) * Math.abs(a) ** 0.671, b, c - 0.39 * a * t + 0.126 * b],
        ),
      );
    }
    return;
  }
  if (style === 1 || style === 3) {
    const n = style === 1 ? 2 : 5;
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) * 2) / n - 1,
        r = radius * (style === 1 ? 0.216 : 0.119);
      mounts.push(
        g.ellipsoid(
          [
            u * radius * (style === 1 ? 0.553 : 0.682),
            y + (style === 1 ? -0.038 : -0.137) + 0.065 * u * u,
            lipZ - (style === 1 ? 0.009 : 0.033) - 0.099 * u * u,
          ],
          [r, style === 1 ? 0.082 : 0.045, 0.039],
          tint(ivory, 1 - 0.131 * u * u),
          velvet,
          18,
          12,
          (a, b, c) => [
            Math.sign(a) * Math.abs(a) ** 0.46,
            Math.sign(b) * Math.abs(b) ** 0.48,
            c - 0.52 * u * a,
          ],
        ),
      );
    }
  } else
    for (const s of [-1, 1]) {
      const tusk = style === 4,
        sign = tusk ? 1 : -1;
      const x = radius * 0.765 * s,
        base = y + (tusk ? -0.116 : 0.104),
        z = lipZ - 0.099;
      const k = tusk ? 1.71 : 1;
      mounts.push(
        g.sweep(
          [
            [x, base, z, 0.054 * k],
            [x + 0.011 * s, base + 0.075 * sign * k, z + 0.045, 0.063 * k],
            [x + 0.016 * s, base + 0.173 * sign * k, z + 0.085, 0.036 * k],
            [x - 0.009 * s, base + 0.239 * sign * k, z + 0.067, 0],
          ],
          (glow) => tint(ivory, 0.84 + 0.16 * glow),
          velvet,
          14,
          17,
        ),
      );
    }
}
export function whiskers(g: Builder, b: Body, mounts: Fastener[]) {
  const f = b.face;
  if (!f.whiskers) return;
  const { end, y, radius } = mount(f);
  const length = [0, 0.458, 0.748, 1.031, 0][f.whiskers];
  const pad = f.muzzle >= 17;
  g.region("whiskers");
  g.pile(0);
  for (const side of [1, -1])
    for (let i = 0; i < 3; i++) {
      const u = i - 1;
      const x = (pad ? 0.796 + 0.104 * u : 0.702 + 0.086 * u) * radius;
      const z = end - (pad ? 0.17 : 0.137) - 0.058 * u;
      const h = y + (f.muzzle === 19 ? 0.242 : pad ? 0.163 : 0.195) + u * (pad ? 0.049 : 0.073);
      if (length)
        mounts.push(
          g.sweep(
            [
              [x * side, h, z - (pad ? 0.021 : 0.14), 0.008],
              [(x + 0.126) * side, h + 0.021 * (1 + u), z + (pad ? 0.024 : -0.029), 0.0051],
              [
                (x + 0.622 * length) * side,
                h + (0.131 * u + 0.075) * length,
                z + (pad ? 0.097 : 0.029),
                0.0036,
              ],
              [
                (x + length * (1 + 0.061 * u)) * side,
                h + (pad ? 0.205 * u - 0.122 : 0.297 * u - 0.055) * length,
                z + (pad ? 0.129 : 0) - 0.022 * u,
                0.0011,
              ],
            ],
            "#fff6dc",
            velvet,
            7,
            18,
          ),
        );
      else
        mounts.push(
          g.ellipsoid(
            [x * side, h, z + 0.066],
            [0.025, 0.023, 0.024],
            tint(b.colors[2], 0.91),
            matte,
            10,
            8,
          ),
        );
    }
}
