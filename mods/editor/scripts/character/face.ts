import { display } from "./display.ts";
import { muzzleBlank, whiskers, teeth } from "./visage.ts";
import { fastenings, type Fastener } from "./fasteners.ts";
import { sculptedNose } from "./nose.ts";
import { earShell, loftCheek, pileFringe } from "./shells.ts";
import { cheekPad, crownLocks, neckRuff, forelock } from "./plumage.ts";
import { faceFit, finishFaceSteps, tagPanel } from "./fit.ts";
import { fitRange } from "./placement.ts";
import { panel, browDepth } from "./padding.ts";
import { inserts } from "./panels.ts";
import { foam } from "./padding.ts";
import { padNose } from "./snouts.ts";
import { cuppedEars, sideBrush, longMuzzle, crest, tongue, mane } from "./features.ts";
import { clamp, mix, smooth } from "../math.ts";
import type { Surface, Vec } from "../model/sheet.ts";
import { baseOf, headColors, moods, option, type Body } from "./catalog.ts";
import {
  blank,
  builder,
  combine,
  matte,
  packed,
  plush,
  tint,
  velvet,
  type Builder,
  type Frame,
} from "./geometry.ts";
const dark = "#241c2c",
  line = "#211c28";
// A fitted shell already has a shaped aperture. Dye the real panels there
// and use the same cut on the procedural dome where an insert is absent.
function maskCloth(b: Body) {
  const shape = b.face.forehead ?? 0;
  const left = faceFit(b.face, "eyes", 1),
    right = faceFit(b.face, "eyes", -1);
  const blaze = faceFit(b.face, "forehead");

  return (x: number, y: number, base: string) => {
    const u = Math.abs(x);
    const fit = x > 0 ? left : right;
    const scale = 100 / (fit.coverage ?? 100);
    const mask = Math.hypot((u - 0.459) * 2.34, (y - 0.114 - 0.22 * (u - 0.4)) * 2.28) * scale;
    const stripe = (0.151 - 0.061 * y + 0.027 * Math.sin(7 * y)) * (blaze.coverage ?? 100) * 0.01;
    let fabric = fit.patch ? combine(base, fit.patch, smooth((1.04 - mask) * 11)) : base;
    if (shape) {
      // A mask is a cut of the same groomable face panel. Its fabric
      // follows the brow instead of being baked into the skull or eye.
      const U = (u * 100) / (blaze.coverage ?? 100);
      const v = y - 0.029;
      const width =
        shape === 4
          ? 0.112 + 0.142 * smooth((v + 0.04) * 3.2) + 0.133 * smooth((-v - 0.248) * 4)
          : shape === 3
            ? 0.762 - 0.196 * Math.abs(v - 0.107)
            : 0.81 - 0.27 * (v - 0.02) ** 2;
      const sdf =
        shape === 1
          ? Math.min(
              0.821 - U,
              0.687 -
                0.433 * Math.exp(-U * 8.46) -
                1.64 * (U - 0.399) ** 2 -
                v +
                0.21 * Math.exp(-U * 12),
              v + 0.739 - 1.36 * U ** 1.63,
            )
          : shape === 2
            ? Math.min(width - U, 0.65 - v - 0.34 * U ** 2, v + 0.738 - 0.853 * U ** 1.6)
            : shape === 3
              ? Math.min(
                  width - U,
                  0.463 - v - 0.68 * (U - 0.412) ** 2,
                  v + 0.177 - 0.516 * (U - 0.477) ** 2,
                )
              : Math.min(width - U, v + 0.724, 0.773 - v);
      fabric = combine(fabric, blaze.patch ?? b.colors[1], smooth((sdf + 0.026) * 19));
    } else if (blaze.patch)
      fabric = combine(fabric, blaze.patch, smooth((stripe - u + 0.021) * 24));

    return fabric;
  };
}
// Close the space between the procedural lenses and a narrower skull.
// Extend a single curved panel behind both eyes, rolling its rim into
// the temples. Brow knots and lens trim use the same depth function.
function browPanel(g: Builder, b: Body, cloth: ReturnType<typeof maskCloth>, fittedSide: number) {
  const shape = b.face.forehead ?? 0;
  const rows = shape ? 59 : 30,
    cols = shape ? 76 : 48;
  let prev: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const row: number[] = [];
    const v = (2 * j) / rows - 1;
    for (let i = 0; i <= cols; i++) {
      // A square-to-disk chart leaves the full lens footprint on one
      // continuous dome. Roll the last ring under only beyond the temple,
      // otherwise a projected lash can catch the *back* of the helmet.
      const a = (i * 2) / cols - 1;
      const x = 1.058 * a * Math.sqrt(1 - 0.5 * v * v);
      const y = 1.058 * v * Math.sqrt(1 - 0.5 * a * a);
      const u = Math.abs(x),
        distance = Math.hypot(x, y);
      const tuck = Math.max(
        smooth((distance - 0.908) / 0.146),
        fittedSide ? smooth((x * fittedSide + 0.006) * 6.32) : 0,
      );
      const ridge = Math.exp(-(((u - 0.443) * 3.14) ** 2 + ((y - 0.468 - 0.08 * u) * 6.15) ** 2));
      const bridge = Math.exp(-((x * 6.79) ** 2 + ((y + 0.047) * 3.59) ** 2));
      const z = mix(
        panel(x, y) -
          0.005 +
          0.052 * ridge +
          0.053 * bridge -
          0.126 * smooth((distance - 0.683) * 4.38),
        0.195,
        tuck,
      );
      const eye = Math.hypot((u - 0.45) / 0.36, (y - 0.16) / 0.33);
      // Follow the backing at the upper and side seams so the nap does
      // not form a ring at the transition from forehead to scalp.
      const temple = smooth((distance - 0.451) * 3.292);
      const nap = mix(1.7, 7, smooth((eye - 0.99) * 2.67));
      g.pile(mix(nap, Math.min(10, b.parts.head.pile ?? 10), temple * smooth((eye - 1) * 3.2)), [
        x * 0.81,
        0.18 - y - 0.93 * temple,
        -0.28 - 0.374 * temple,
      ]);
      // The lower rim can show between a narrow jaw and a flat pad.
      // Continue the light chin over the backing as far as the cheek.
      const bib = smooth((-y - 0.291 - 0.208 * u ** 3) * 6.66);
      const base = combine(b.colors[0], b.colors[1], bib);
      const fabric = cloth(x, y, base);
      row.push(g.vertex(x * (1 - 0.526 * tuck), y * (1 - 0.526 * tuck), z, fabric, plush));
    }
    if (j) g.band(prev, row, false);
    prev = row;
  }
  g.pile(0);
}
function eyes(
  g: Builder,
  b: Body,
  side: number,
  hasLens = false,
  hasBrow = false,
  seat?: (x: number, y: number) => number | undefined,
) {
  const { face: f } = b;
  const m = moods[f.expression],
    wink = f.expression === 3 && side === 1;
  const control = faceFit(f, "eyes", side === 1 ? 1 : -1);
  const blade = f.eyes === 10,
    soft = f.eyes === 11,
    arc = f.eyes === 12,
    tracing = f.eyes === 14,
    fawn = f.eyes === 15,
    kite = f.eyes === 16,
    joy = f.eyes === 17,
    compound = f.eyes === 18,
    printed = f.eyes === 19,
    socket = f.eyes >= 14;
  const [, limit] = fitRange("eyes", "roll");
  const roll = (clamp(control.roll ?? 0, -limit, limit) * Math.PI) / 180;
  const shut = (control.lid ?? 0) * 0.01;
  const curious = f.expression === 5 ? side * 0.23 : 0;
  const inset = f.eyes === 4,
    doll = f.eyes === 5;
  const w = [
      0.27, 0.285, 0.305, 0.188, 0.254, 0.263, 0.211, 0.303, 0.293, 0.154, 0.318, 0.305, 0.296,
      0.26, 0.293, 0.249, 0.307, 0.278, 0.272, 0.298,
    ][f.eyes],
    h = [
      0.277, 0.314, 0.209, 0.214, 0.214, 0.26, 0.236, 0.227, 0.294, 0.209, 0.179, 0.267, 0.209,
      0.26, 0.266, 0.317, 0.201, 0.246, 0.315, 0.275,
    ][f.eyes];
  const glass = f.eyes === 6,
    swept = f.eyes === 7,
    wide = f.eyes === 8,
    bead = f.eyes === 9;
  const center = compound
      ? 0.488
      : printed
        ? 0.431
        : fawn
          ? 0.432
          : joy
            ? 0.445
            : doll
              ? 0.485
              : inset
                ? 0.43
                : 0.455,
    mid = socket ? 0.134 : inset ? 0.139 : doll ? 0.092 : 0.158;
  if (!hasLens && !wink && shut <= 0.985 && (inset || doll) && f.muzzle < 4) {
    g.pile(4, [0.91, 0.32, 0]);
    g.ellipsoid(
      [center, doll ? 0.385 : 0.331, doll ? 0.682 : 0.742],
      [doll ? 0.352 : 0.396, doll ? 0.235 : 0.331, doll ? 0.202 : 0.238],
      (t, x, z) =>
        tint(b.colors[0], (doll ? 0.797 : 0.55) + (doll ? 0.15 : 0.48) * t + 0.043 * x + 0.049 * z),
      plush,
      22,
      17,
      (x, y, z) => [x, y + 0.18 * x, z - 0.592 * x - (doll ? 0.12 : 0.339) * y],
    );
  }
  function surface(x: number, y: number, raise = 0): Vec {
    const X =
        center +
        w *
          (x +
            (swept
              ? 0.049 * y
              : socket
                ? (kite ? 0.13 : fawn ? 0.211 : 0.087) * y * (1 - x * x)
                : 0)),
      Y =
        mid +
        h * y +
        ((compound
          ? 0.115
          : printed
            ? 0.063
            : kite
              ? 0.106
              : tracing
                ? 0.029
                : joy
                  ? 0.052
                  : fawn
                    ? 0.051
                    : blade
                      ? 0.198
                      : soft
                        ? 0.033
                        : swept
                          ? 0.047
                          : wide
                            ? 0.023
                            : 0) +
          h * (control.slant ?? 0) * 0.01) *
          x;
    const z =
      panel(X, Y) +
      (tracing
        ? 0.085
        : socket
          ? 0.034
          : inset
            ? 0.022
            : doll
              ? 0.061
              : swept || soft || blade
                ? 0.022
                : 0.041) +
      (compound
        ? 0.127
        : printed
          ? 0.009
          : tracing
            ? -0.052
            : fawn
              ? 0.055
              : kite
                ? 0.022
                : inset
                  ? 0.019
                  : glass || bead
                    ? 0.075
                    : wide
                      ? 0.054
                      : swept || soft
                        ? 0.031
                        : 0.04) *
        (1 - x * x - y * y);
    return [X, Y, z + raise];
  }
  g.pile(0);
  if (!hasLens && f.eyes !== 13)
    if (wink || arc || shut > 0.985) {
      g.sweep(
        [
          [-1, -0.06],
          [-0.48, 0.21],
          [0.11, 0.32],
          [0.75, 0.1],
          [1.22, -0.14],
        ].map(([x, y], i) => {
          const [a, c] = surface(x, y);
          return [a, c, panel(a, c) + 0.01, i === 4 ? 0.002 : i === 0 ? 0.012 : 0.036] as [
            number,
            number,
            number,
            number,
          ];
        }),
        line,
        matte,
        10,
        20,
      );
    } else {
      // Cut the eyelid out of the entire lens. Its trim, iris and lining share
      // the same contour, including the corners of half-closed expressions.
      const n = control.slit || socket ? 48 : 34;
      let prev: number[] = [];
      const low: Vec[] = [],
        high: Vec[] = [];
      const roof = (x: number) =>
        1.005 -
        2.12 * m.lid +
        curious -
        m.slope * x * 1.25 +
        0.042 * (1 - x * x) +
        (kite ? -0.213 - 0.081 * x : tracing ? -0.069 + 0.028 * x : inset ? -0.064 : 0);
      const bottom = (x: number) =>
        -Math.pow(
          Math.max(0, 1 - x * x),
          compound
            ? 0.583
            : printed
              ? 0.429
              : kite
                ? 0.769
                : joy
                  ? 0.434
                  : fawn
                    ? 0.421
                    : tracing
                      ? 0.574
                      : blade
                        ? 0.93
                        : soft
                          ? 0.72
                          : inset
                            ? 0.322
                            : 0.5,
        ) *
        (printed
          ? 0.822 + 0.232 * x
          : joy
            ? 0.785 - 0.239 * (1 - x * x)
            : tracing
              ? 0.922 + 0.129 * x
              : fawn
                ? 0.964 - 0.089 * x
                : kite
                  ? 0.896 - 0.184 * x
                  : f.eyes === 2
                    ? 0.78
                    : soft
                      ? 0.844
                      : 1);
      function edge(side: number) {
        let a = 0,
          c = 1;
        for (let i = 0; i < 14; i++) {
          const u = (a + c) / 2;
          if (roof(side * u) >= bottom(side * u)) a = u;
          else c = u;
        }
        return side * a;
      }
      const start = edge(-1),
        end = edge(1);
      for (let j = 0; j <= n; j++) {
        const a = (j / n - 0.5) * Math.PI,
          x = mix(start, end, 0.5 + 0.5 * Math.sin(a)),
          radius =
            Math.max(0, 1 - x * x) **
              (compound
                ? 0.657
                : printed
                  ? 0.521
                  : kite
                    ? 1.138
                    : joy
                      ? 0.645
                      : tracing
                        ? 0.484
                        : fawn
                          ? 0.62
                          : blade
                            ? 0.914
                            : soft
                              ? 0.689
                              : 0.5) *
            (printed
              ? 1.02 - 0.216 * x
              : compound
                ? 1.04 + 0.083 * x
                : fawn
                  ? 1.065 + 0.152 * x
                  : joy
                    ? 1.043 - 0.109 * x
                    : kite
                      ? 1.114 + 0.18 * x
                      : soft
                        ? 1.102 - 0.084 * x
                        : 1);
        const lowY = bottom(x);
        const top =
          j === 0 || j === n ? lowY : mix(Math.max(lowY, Math.min(radius, roof(x))), lowY, shut);
        const column: number[] = [],
          p: Vec[] = [];
        const rows = control.slit || socket ? 22 : 10;
        for (let i = 0; i <= rows; i++) {
          const y = mix(lowY, top, i / rows),
            v = surface(x, y);
          const uEye = clamp(
              0.5 +
                (x + (inset ? 0.187 : doll ? 0.31 : 0.095)) * (doll ? 0.431 : inset ? 0.527 : 0.5),
            ),
            vEye = clamp(0.5 + (y + (inset ? 0.011 : -0.01) + 0.16 * m.lid) * 0.5);
          // Rotate the cut edges around a stable pupil. Without this,
          // slanted eyelids stretch both irises into divergent ovals.
          const kind = compound
            ? 4
            : socket
              ? tracing || kite || printed
                ? 5
                : 6
              : blade
                ? 4
                : soft
                  ? 6
                  : f.eyes >= 6
                    ? f.eyes - 2
                    : inset || doll
                      ? 1
                      : 0;
          const nx = (v[0] - center) / w,
            ny = (v[1] - mid) / h;
          const ax = nx * Math.cos(roll) + ((ny * h) / w) * Math.sin(roll);
          const ay = ny * Math.cos(roll) - ((nx * w) / h) * Math.sin(roll);
          const pupilX =
            f.eyes >= 6
              ? 0.5 +
                (ax +
                  (compound
                    ? 0.062
                    : printed
                      ? 0.168
                      : tracing
                        ? 0.193
                        : joy
                          ? 0.142
                          : fawn
                            ? 0.132
                            : kite
                              ? 0.106
                              : soft
                                ? 0.126
                                : swept
                                  ? 0.122
                                  : wide
                                    ? 0.169
                                    : 0.026)) *
                  (compound
                    ? 0.428
                    : printed
                      ? 0.454
                      : kite
                        ? 0.61
                        : tracing
                          ? 0.487
                          : fawn
                            ? 0.446
                            : joy
                              ? 0.503
                              : blade
                                ? 0.761
                                : 0.484) *
                  side
              : uEye;
          const pupilY =
            f.eyes >= 6
              ? 0.5 +
                (ay +
                  0.16 * m.lid +
                  (joy ? -0.071 : tracing ? 0.045 : fawn ? 0.023 : soft ? -0.033 : -0.012)) *
                  (compound
                    ? 0.391
                    : printed
                      ? 0.368
                      : kite
                        ? 0.39
                        : tracing
                          ? 0.447
                          : joy
                            ? 0.378
                            : fawn
                              ? 0.5
                              : blade
                                ? 0.511
                                : soft
                                  ? 0.427
                                  : 0.478)
              : vEye;
          const value = -Math.min(
            2097151,
            8 +
              kind * 262144 +
              Math.round(clamp(pupilX) * 511) +
              512 * Math.round(clamp(pupilY) * 511),
          );
          // The fractional finish survives in the packed eye coordinates.
          const finish = compound ? 0.5 : printed ? 0.25 : 0;
          if (i === 0 || (j !== 0 && j !== n)) column.push(g.vertex(...v, f.iris, value - finish));
          p.push(v);
        }
        low.push(p[0]);
        high.push(p.at(-1)!);
        if (j) g.band(column, prev, false);
        prev = column;
      }
      // Turn the fabric up into a brow ridge and bury the top edge of
      // the lens. The crest follows the opening, including winks and lids.
      const outline = [...low, ...high.slice(1, n).reverse()];
      function piping(i: number) {
        const a = outline[(i + outline.length - 1) % outline.length],
          c = outline[(i + 1) % outline.length];
        const dx = c[0] - a[0],
          dy = c[1] - a[1],
          k = 1 / (Math.hypot(dx, dy) || 1);
        const radius =
          (control.lash ?? 100) *
          0.01 *
          ((compound
            ? 0.029
            : printed
              ? 0.012
              : kite
                ? 0.026
                : fawn
                  ? 0.016
                  : joy
                    ? 0.015
                    : blade
                      ? 0.026
                      : doll
                        ? 0.014
                        : inset
                          ? 0.023
                          : 0.019) +
            (i > n
              ? printed
                ? 0.047
                : fawn
                  ? 0.036
                  : tracing
                    ? 0.022
                    : kite
                      ? 0.03
                      : inset
                        ? 0.013
                        : doll
                          ? 0.011
                          : 0.026
              : 0.001) *
              Math.sin(((i % n) * Math.PI) / n) ** 0.55 +
            0.004 * (i > n ? 1 : 0));
        return { nx: dy * k, ny: -dx * k, radius };
      }
      const rim = outline.map((_, i) => piping(i));
      if (socket) {
        // Turn the full aperture, including the tear duct, into a foam
        // pocket. Open the welt out from the moving lid, so even a
        // nearly-closed eye still has a continuous outer panel.
        const cloth = maskCloth(b);
        let last: number[] = [];
        for (let j = 0; j <= 10; j++) {
          const t = j / 10;
          const row = outline.map(([x, y, z], i) => {
            const a = (i / n - 1) * Math.PI;
            const dx = Math.cos(a),
              dy = Math.sin(a);
            const upper = Math.max(0, dy);
            // Set the welt outside the actual piping. Raising a round
            // welt behind a slanted rim left little black spurs at
            // the canthus, especially with a heavy upper lash.
            const { nx, ny, radius } = rim[i];
            const edge = radius * (0.61 + 0.34 * smooth(t * 3));
            const px = x + t * (0.101 + 0.019 * dx) * (0.29 * nx + 0.71 * dx) + nx * edge;
            const py = y + t * (0.111 + 0.097 * upper) * (0.29 * ny + 0.71 * dy) + ny * edge;
            const bevel =
              (0.069 + 0.054 * upper) * Math.sin(t * Math.PI) * smooth((t - 0.043) * 3.81);
            const rise = mix(z - panel(x, y) - 0.019, -0.121, t * t) + bevel;
            const shade = mix(0.624, 1, smooth(t * 1.621)) + 0.084 * upper;
            const fabric = cloth(px * side, py, b.colors[0]);
            g.pile(1.3 + 4 * t, [0.84 + 0.311 * dx, dy * 0.71 - 0.083, -0.114]);
            return g.vertex(px, py, panel(px, py) + rise, tint(fabric, shade), plush);
          });
          if (j) g.band(row, last);
          last = row;
        }
        g.pile(0);
      } else if (f.eyes >= 6 && !blade && !glass && !bead) {
        const fabric = control.patch ?? b.colors[0];
        let last: number[] = [];
        for (let j = 0; j <= 8; j++) {
          const t = j / 8;
          const row = high.map(([x, y], i) => {
            const a = Math.sin((Math.PI * i) / n) ** 0.47;
            const py = y + t * 0.174 * a;
            const px = x + 0.028 * ((i * 2) / n - 1) * t;
            const arc = (0.112 * Math.sin(Math.PI * t) + 0.014 * (1 - t) - 0.128 * t * t) * a;
            const pz = panel(px, py) + arc - 0.026 * (1 - a);
            g.pile(4 + 3 * a, [0.934, 0.54, 0.07]);
            return g.vertex(px, py, pz, tint(fabric, 0.797 + 0.197 * t), plush);
          });
          if (j) g.band(last, row, false);
          last = row;
        }
        g.pile(0);
      }
      // Closed loop of soft black piping, with a heavy rolled upper lid.
      // Turn the lens perimeter back into the shell. This gasket hides
      // the open reverse of the iris from oblique and rear views.
      const lip = outline.map((p) => g.vertex(...p, line, matte));
      const inner = outline.map(([x, y, z]) => g.vertex(x, y, z - 0.14, line, matte));
      g.band(inner, lip);
      let first: number[] = [],
        last: number[] = [];
      for (let i = 0; i < outline.length; i++) {
        const p = outline[i];
        const { nx, ny, radius } = rim[i];
        const row = Array.from({ length: 10 }, (_, j) => {
          const angle = (j * Math.PI) / 5;
          const r = radius * (0.32 + Math.cos(angle)),
            x = p[0] + nx * r,
            y = p[1] + ny * r;
          return g.vertex(
            x,
            y,
            p[2] +
              panel(x, y) -
              panel(p[0], p[1]) +
              Math.min(0.004, 0.27 * radius) +
              Math.sin(angle) * radius * 0.78,
            inset ? "#41232a" : doll ? "#523339" : line,
            matte,
          );
        });
        if (i) g.band(last, row);
        else first = row;
        last = row;
      }
      g.band(last, first);
      if (control.lashes) {
        const count = control.lashes;
        for (let l = 0; l < count; l++) {
          const t = l / Math.max(1, count - 1);
          const j = n - Math.round(n * (0.098 + 0.211 * t));
          const p = high[j];
          const root: Vec = [p[0], p[1], p[2]];
          const k = (control.lash ?? 100) * 0.01;
          const dx = k * (0.148 - 0.057 * t),
            dy = k * (0.104 + 0.051 * t);
          g.sweep(
            [
              [...root, Math.max(0.012, 0.029 * k)],
              [p[0] + dx * 0.419, p[1] + dy * 0.218, p[2] + 0.019, 0.022 * k],
              [p[0] + dx * 0.78, p[1] + 0.574 * dy, p[2] + 0.031, 0.012 * k],
              [p[0] + dx, p[1] + dy, p[2] + 0.053, 0],
            ],
            line,
            matte,
            8,
            9,
          );
        }
      } else if (f.eyes === 2 || swept || wide || soft) {
        const p = high[n - 5];
        g.sweep(
          [
            [...p, 0.022],
            [...high[n - 2], 0.032],
            [...surface(1.235, 0.167), 0],
          ],
          line,
          matte,
          8,
          8,
        );
      }
    }
  if (hasBrow || f.brows === 3) return;
  g.region("brows");
  const lift = curious * 0.23 + m.brow * 0.23;
  const brow = (x: number, y: number, w: number): [number, number, number, number, number] => [
    x,
    y,
    seat?.(x, y) ?? panel(x, y) + 0.026,
    w,
    0.035,
  ];
  g.pile(2);
  if (f.brows >= 4) {
    const dot = f.brows === 4,
      block = f.brows === 6,
      petal = f.brows === 7;
    const y = 0.526 + lift;
    const shade = petal ? b.colors[1] : combine(b.colors[2], line, 0.55);
    g.pile(petal ? 7 : 4, [0.96, 0.29, -0.111]);
    if (dot || petal) {
      const x = dot ? 0.372 : 0.451;
      const p = brow(x, y, 0.071);
      g.ellipsoid(
        [x, y, p[2] + 0.01],
        [dot ? 0.109 : 0.145, dot ? 0.078 : 0.058, 0.044],
        shade,
        plush,
        19,
        12,
        (a, b, z) => [a, b + (petal ? 0.636 : 0.119) * a, z - 0.96 * a - 0.77 * b - 0.32 * a * a],
      );
    } else {
      g.sweep(
        [
          brow(0.177, y + 0.036, 0.007),
          brow(0.245, y + 0.037, block ? 0.078 : 0.031),
          brow(0.399, y + 0.072, block ? 0.077 : 0.042),
          brow(0.561, y + 0.11 - lift * 0.52, block ? 0.061 : 0.029),
          brow(0.709, y + 0.042 - lift * 0.65, block ? 0.035 : 0.011),
          brow(0.77, y - 0.03 - lift * 0.61, 0),
        ],
        shade,
        plush,
        14,
        24,
      );
    }
    return;
  }
  if (f.brows === 1 || f.brows === 2) {
    const high = f.brows === 1;
    const y = (high ? 0.469 : 0.387) + lift;
    const color = high ? "#231d1f" : "#4f3828";
    const knot = (x: number, y: number, w: number): [number, number, number, number, number] => [
      x,
      y,
      seat?.(x, y) ??
        panel(x, y) + (f.muzzle >= 4 ? browDepth(x, y, doll) + 0.04 : high ? 0.116 : 0.079),
      w,
      0.033,
    ];
    g.sweep(
      [
        knot(0.182, y + 0.016, 0.022),
        knot(0.207, y, 0.048),
        knot(0.284, y + 0.009, 0.054),
        knot(0.519, y + (high ? 0.102 : 0.037) - lift * 0.33, 0.052),
        knot(0.655, y + (high ? 0.101 : 0.009) - lift * 0.33, 0.036),
        knot(0.744, y + (high ? 0.028 : -0.105) - lift * 0.66, 0),
      ],
      color,
      plush,
      12,
      24,
    );
    return;
  }
  g.sweep(
    [
      brow(0.191, 0.464 + lift, 0.003),
      brow(0.328, 0.537 + lift, 0.049),
      brow(0.493, 0.563 + curious * 0.16, 0.062),
      brow(0.621, 0.523 - lift * 0.1, 0.042),
      brow(0.743, 0.444 - lift * 0.45, 0),
    ],
    dark,
    plush,
    10,
    17,
  );
}

function ear(g: Builder, b: Body, side: 1 | -1) {
  const fit = faceFit(b.face, "ears", side);
  if (b.face.ears >= 6) return earShell(g, b, fit);
  const [coat, , points] = b.colors;
  const bib = fit.inner ?? b.colors[1];
  const f = b.face;
  if (f.ears >= 4) return cuppedEars(g, b, fit.inner);
  const round = f.ears === 1,
    drop = f.ears === 2,
    long = f.ears === 3;
  const edge = combine(points, dark, 0.23);
  g.pile(12);
  const fill = (t: number, x: number, z: number) =>
    combine(
      tint(coat, 0.91 + 0.09 * t),
      edge,
      smooth((t - (long ? 0.583 : drop ? 0.575 : 0.401) + 0.026 * x - 0.009 * z) * 14),
    );
  if (drop) {
    g.sweep(
      [
        [0.58, 0.6, 0.02, 0.18],
        [0.92, 0.72, 0.03, 0.33, 0.27],
        [1.18, 0.31, 0.02, 0.29, 0.21],
        [1.25, -0.01, 0.06, 0.215, 0.16],
        [1.24, -0.21, 0.12, 0],
      ],
      fill,
      plush,
      18,
      16,
    );
    g.sweep(
      [
        [0.84, 0.66, 0.24, 0],
        [1.123, 0.33, 0.217, 0.122, 0.032],
        [1.246, 0.02, 0.23, 0.096, 0.036],
        [1.27, -0.05, 0.22, 0],
      ],
      tint(bib, 0.89),
      velvet,
    );
    return;
  }
  if (round) {
    g.ellipsoid([0.746, 0.736, 0.015], [0.45, 0.452, 0.256], edge, plush, 18, 11);
    g.ellipsoid([0.749, 0.74, 0.144], [0.332, 0.34, 0.18], coat);
    g.ellipsoid([0.745, 0.765, 0.238], [0.234, 0.24, 0.101], combine(bib, "#e67891", 0.21), velvet);
  } else {
    // A broad cupped base and a narrow rolled tip, with a recessed inset.
    const up = long ? 1.13 : 0;
    g.sweep(
      [
        [0.51, 0.34, -0.055, 0.29, 0.18],
        [0.688, 0.754, -0.06, 0.459, 0.31],
        [0.856, 1.176 + up * 0.39, -0.073, long ? 0.316 : 0.364, long ? 0.224 : 0.217],
        [0.994, 1.563 + up * 0.73, -0.082, long ? 0.229 : 0.174, 0.138],
        [1.03, 1.675 + up, -0.086, 0.084, 0.08],
        [1.033, 1.721 + up, -0.089, 0],
      ],
      fill,
      plush,
      22,
      26,
    );
    g.pile(5);
    g.sweep(
      [
        [0.535, 0.575, 0.153, 0.03],
        [0.725, 0.862, 0.178, 0.283, 0.11],
        [0.866, 1.181 + up * 0.39, 0.098, 0.216, 0.084],
        [1.003, 1.608 + up * 0.8, 0.016, 0],
      ],
      (t) => combine(bib, "#7c3c48", 0.12 + 0.39 * t),
      plush,
      18,
      20,
    );
    g.pile(14);
    for (const [x, y, m] of [
      [0.832, 0.925, 0.97],
      [0.696, 0.851, 0.882],
      [0.621, 0.778, 0.629],
    ]) {
      g.sweep(
        [
          [x + 0.035, y - 0.205, 0.157, 0],
          [x + 0.046, y - 0.037, 0.256, 0.143, 0.145],
          [x - 0.018, y + 0.134 * m, 0.29, 0.112, 0.123],
          [x - 0.192, y + 0.212 * m, 0.325, 0],
        ],
        tint(bib, m > 0.95 ? 1 : 0.92),
        plush,
        9,
        10,
      );
    }
  }
  g.pile(17);
  g.sweep(
    [
      [0.69, 0.63, -0.06, 0.14],
      [0.905, 0.508, 0.0, 0.151],
      [1.134, 0.508, -0.067, 0],
    ],
    coat,
  );
}
function cheeks(g: Builder, b: Body) {
  const [coat, bib] = b.colors;
  if (b.face.cheeks >= 8) return cheekPad(g, b);
  if (b.face.cheeks >= 5) return loftCheek(g, b);
  if (b.face.cheeks === 2) return;
  if (b.face.cheeks === 3) return sideBrush(g, b);
  if (b.face.cheeks === 4 && b.face.muzzle >= 4) return;
  if (b.face.cheeks === 4) {
    g.pile(13, [0.3, -1, -0.26]);
    g.ellipsoid([0.678, -0.284, 0.42], [0.412, 0.444, 0.521], coat, plush, 20, 14, (x, y, z) => [
      x,
      y + 0.21 * x,
      z - 0.34 * x,
    ]);
    return;
  }
  const soft = b.face.cheeks === 1;
  g.pile(soft ? 7 : 12, [0.85, -0.53, -0.54]);
  // Wrap one continuous cheek around the jowl, curving away behind
  // the muzzle. The ridges follow this arc and only separate at the tips.
  g.ellipsoid(
    [0.635, -0.371, 0.587],
    [0.431, 0.357, 0.439],
    (t, _x, z) => tint(bib, 0.862 + 0.095 * z + 0.061 * t),
    plush,
    24,
    16,
    (x, y, z) => [x + 0.06 * y, y + 0.209 * x, z - 0.48 * x + 0.032 * y],
  );
  if (soft) return;
  g.pile(22);
  g.sweep(
    [
      [0.614, 0.129, 0.3, 0.09],
      [0.897, 0.02, 0.268, 0.218, 0.23],
      [1.092, -0.076, 0.151, 0.138, 0.161],
      [1.272, -0.151, 0.048, 0],
    ],
    coat,
    plush,
    14,
    15,
  );
  g.sweep(
    [
      [0.74, -0.061, 0.104, 0.099],
      [0.89, -0.223, 0.106, 0.232, 0.26],
      [1.077, -0.403, 0.023, 0.162, 0.175],
      [1.214, -0.524, -0.125, 0],
    ],
    tint(coat, 0.9),
    plush,
    12,
    15,
  );
  g.pile(15);
  g.sweep(
    [
      [0.581, -0.232, 0.73, 0.105],
      [0.783, -0.157, 0.738, 0.148, 0.165],
      [0.973, -0.167, 0.614, 0.103, 0.125],
      [1.142, -0.241, 0.427, 0],
    ],
    tint(bib, 0.978),
    plush,
    14,
    15,
  );
  g.sweep(
    [
      [0.632, -0.28, 0.656, 0.118],
      [0.86, -0.305, 0.628, 0.219, 0.22],
      [1.047, -0.409, 0.508, 0.136, 0.153],
      [1.167, -0.543, 0.329, 0],
    ],
    tint(bib, 0.944),
    plush,
    14,
    14,
  );
  g.sweep(
    [
      [0.457, -0.362, 0.641, 0.105],
      [0.757, -0.47, 0.626, 0.225, 0.194],
      [0.915, -0.593, 0.505, 0.131, 0.172],
      [1.048, -0.754, 0.345, 0],
    ],
    tint(bib, 0.896),
    plush,
    14,
    14,
  );
}

function muzzle(g: Builder, b: Body, mounts: Fastener[]) {
  const f = b.face,
    [coat, bib] = b.colors;
  if (f.muzzle === 13) {
    g.region("nose");
    if (f.nose !== 6) sculptedNose(g, f, -0.196, 1.012, 0.138);
    return;
  }
  if (f.muzzle >= 6) return muzzleBlank(g, b);
  if (f.muzzle > 3) return longMuzzle(g, b);
  const w = [0.708, 0.641, 0.796, 0.588][f.muzzle],
    h = [0.402, 0.359, 0.421, 0.393][f.muzzle];
  const z = [0.939, 0.833, 0.927, 0.969][f.muzzle],
    p = [0.657, 0.506, 0.591, 0.789][f.muzzle],
    mid = -0.402;
  const open = f.mouth === 1 || f.mouth === 4 || f.mouth === 5;
  const shape = [0.098, 0.137, -0.018, -0.104, 0.116, 0.061][f.mouth];
  const half = [0.318, 0.383, 0.207, 0.265, 0.35, 0.228][f.mouth];
  function lip(u: number) {
    return (
      -0.518 +
      shape * u * u +
      (open ? 0.051 : 0) +
      0.026 * Math.exp(-u * u * 16) +
      (f.mouth === 2 ? 0.024 * u : 0)
    );
  }
  // Cross-sections widen into the cheek line and gather slightly underneath
  // the nose. Position the stitching on the same curved surface as the fur.
  function warp(x: number, y: number, d: number): Vec {
    const gather = Math.exp(-Math.abs(x * 14)) * smooth((y + 0.39) * 2.6);
    return [x * (1 - 0.114 * y - 0.09 * d), y + 0.081 * x * x - 0.044 * gather, d - 0.037 * gather];
  }
  const point = (x: number, y: number, raise = 0): Vec => {
    const dx = x / w,
      dy = (y - mid) / h;
    const [a, c, d] = warp(dx, dy, Math.sqrt(Math.max(0.0001, 1 - dx * dx - dy * dy)));
    return [a * w, mid + c * h, z + d * p + raise];
  };
  g.pile(6, [0, -0.85, -0.48]);
  g.ellipsoid(
    [0, mid, z],
    [w, h, p],
    (t, _x, d) => tint(bib, 0.88 + 0.115 * d - 0.12 * smooth((0.4 - t) * 4)),
    plush,
    60,
    33,
    (x, y, d) => {
      // Short-clip a channel around the actual stitch line and shave
      // the fabric under the opening. The mask follows every expression.
      const u = clamp((x * w) / half, -1, 1);
      const above = mid + h * y - lip(u),
        below = above + (open ? 0.218 * (1 - u * u) : 0);
      const distance = Math.hypot(x * w - u * half, Math.max(above, -below, 0));
      const length = d < 0 ? 6 : Math.round(6 * smooth((distance - 0.052) / 0.123));
      g.pile(length, [0.58 * x, -0.87, -0.49]);
      return warp(x, y, d);
    },
  );
  g.pile(5, [0, -0.37, 1]);
  g.ellipsoid(
    [0, -0.143, z + 0.053],
    [w * 0.59, h * 0.72, p * 0.77],
    (t) => tint(coat, 0.79 + 0.27 * t),
    plush,
    32,
    17,
    (x, y, z) => [x * (1 - 0.26 * z), y - 0.215 * z, z],
  );
  g.region("nose");
  if (f.nose >= 3) sculptedNose(g, f, -0.194, z + p * 0.91, 0.193);
  else {
    const darkNose = f.nose === 2 ? "#c26e79" : "#261f29";
    const noseZ = z + p * 0.91;
    const noseSize = f.nose === 1 ? 0.132 : 0.193;
    g.pile(0);
    g.ellipsoid(
      [0, -0.194, noseZ],
      [noseSize, noseSize * 0.764, 0.137],
      (t) => combine(darkNose, "#0d0912", 0.56 * (1 - t)),
      velvet,
      28,
      18,
      (x, y, z) => [
        x * (1 + y * (f.nose === 1 ? 0.19 : 0.525)),
        y - 0.112 * (1 - y * y),
        z + 0.127 * y,
      ],
    );
    for (const s of [-1, 1]) {
      g.region("nose");
      g.ellipsoid(
        [s * noseSize * 0.674, -0.184, noseZ + 0.096],
        [noseSize * 0.181, 0.019, 0.012],
        tint(darkNose, 0.49),
        matte,
        12,
        7,
        (x, y, z) => [x, y - 0.39 * x * s, z - 0.321 * x * s],
      );
      g.region("muzzle");
      if (f.muzzle === 2)
        for (const [x, y] of [
          [0.411, -0.28],
          [0.481, -0.331],
          [0.376, -0.383],
        ])
          mounts.push(
            g.ellipsoid(
              point(x * s, y, 0.002),
              [0.017, 0.015, 0.015],
              combine(bib, dark, 0.58),
              velvet,
              7,
              5,
            ),
          );
    }
  }
  g.region("mouth");
  const stops = (fn: (u: number) => number) =>
    Array.from({ length: 17 }, (_, i): [number, number, number, number] => {
      const u = i / 8 - 1;
      return [...point(u * half, fn(u), 0.012), 0.018 * (1 - u * u) ** 0.48 + 0.002];
    });
  g.sweep(stops(lip), line, matte, 9, 32);
  if (open) {
    let prev: number[] = [];
    for (let k = 0; k <= 30; k++) {
      const u = k / 15 - 1,
        y = lip(u);
      const row = Array.from({ length: 11 }, (_, i) => {
        const a = i / 10;
        const v = point(u * half, y - 0.218 * (1 - u * u) * (1 - a), 0.012);
        const tongue = f.mouth === 1 && a < 0.42 - 0.83 * u * u;
        return g.vertex(...v, tongue ? "#d97881" : combine("#5f2533", "#211423", a), matte);
      });
      if (k) g.band(row, prev, false);
      prev = row;
    }
    g.sweep(
      stops((u) => lip(u) - 0.218 * (1 - u * u)),
      line,
      matte,
      8,
      28,
    );
    if (f.mouth === 4) {
      tongue(g, point(0.017, -0.594, -0.038), 4, 0.138);
    }
  }
  g.region("muzzle");
  if (f.muzzle !== 1)
    g.sweep(
      [point(0, -0.26), point(0, -0.371, 0.009), point(0, lip(0))].map((p) => [...p, 0.006]),
      tint(bib, 0.72),
      velvet,
      7,
      9,
    );
}
function fringe(g: Builder, b: Body) {
  const [coat, , , accent] = b.colors;
  const warm = combine(coat, accent, 0.157);
  const style = b.face.fringe;
  if (style >= 8) return forelock(g, b);
  if (style >= 5) return pileFringe(g, b);
  if (style === 3) return;
  if (style === 4) return crest(g, b);
  g.pile(18);
  g.sweep(
    [
      [-0.159, 0.69, 0.18, 0.155],
      [0.021, 0.965, 0.21, 0.192, 0.205],
      [0.16, 1.122, 0.116, 0.126, 0.161],
      [0.242, 1.313, -0.003, 0],
    ],
    tint(coat, 0.92),
    plush,
    13,
    16,
  );
  if (style === 1) {
    g.sweep(
      [
        [-0.22, 0.656, 0.412, 0.11],
        [0.026, 0.963, 0.544, 0.221],
        [0.325, 1.174, 0.436, 0],
      ],
      warm,
    );
    return;
  }
  const lock = (x: number, y: number, w: number, z: number, swing: number, scale: number) => {
    const c = tint(warm, scale),
      a = style === 2 ? 0 : -0.067;
    g.sweep(
      [
        [a - 0.008, 0.903, 0.227, 0.095],
        [a + swing * 0.24, 0.946, 0.538, w * 0.873, w],
        [a + swing * 0.67 + x * 0.213, 0.817, 0.805, w, w * 0.912],
        [
          a * 0.52 + swing * 0.52 + x * 0.652,
          0.807 + (y - 0.79) * 0.542,
          0.715 + 0.205 * z,
          w * 0.7,
          w * 0.68,
        ],
        [x, y, z, 0],
      ],
      (t) => tint(c, 0.76 + 0.226 * Math.sin(t * 3.04)),
      plush,
      13,
      17,
    );
  };
  if (style === 2) {
    for (const side of [-1, 1]) {
      lock(side * 0.634, 0.56, 0.18, 0.701, side * 0.266, 0.927);
      lock(side * 0.369, 0.337, 0.164, 0.978, side * 0.14, 0.985);
    }
  } else {
    lock(-0.481, 0.689, 0.13, 0.828, -0.251, 0.95);
    lock(0.662, 0.491, 0.156, 0.794, 0.327, 0.872);
    lock(0.469, 0.378, 0.184, 0.942, 0.268, 0.946);
    lock(0.224, 0.251, 0.166, 1.107, 0.172, 0.932);
    lock(-0.193, 0.407, 0.193, 1.076, 0.091, 1);
  }
}

export type FaceSection = { id: string; start: number; end: number; first: number; last: number };
export function suitFace(s: Surface, sections?: FaceSection[]) {
  const result = suitFaceSteps(s, sections, false).next();
  if (!result.done) throw Error("Incomplete face mesh");
  return result.value;
}

export function* suitFaceSteps(s: Surface, sections?: FaceSection[], incremental = true) {
  const mesh = blank(),
    body = s.shape.body;
  if (!body || baseOf(body.family) !== "Fursuit") return mesh;
  const b = { ...body, colors: headColors(body) };
  const { head } = s.body!.cage;
  const pieces = inserts(b, head);
  const preset = option("head", b.parts.head.style);
  const cloth = maskCloth(b);
  const hasLens = (side: 1 | -1) =>
    pieces.has("lens") &&
    b.face.eyes < 6 &&
    (faceFit(b.face, "eyes", side).form ?? b.face.eyes) === b.face.eyes;
  const leftLens = hasLens(1),
    rightLens = hasLens(-1);
  const dyed =
    b.face.forehead ||
    b.face.fit?.forehead?.patch ||
    faceFit(b.face, "eyes", 1).patch ||
    faceFit(b.face, "eyes", -1).patch;
  const { width, depth, height, chin, z } = head;
  // Head-relative coordinates keep every subcomponent interchangeable.
  // Sample the upper face displacement so parts also follow a sculpted skull.
  const offsets: Vec[] = [];
  for (const [px, py] of [
    [0, 0.12],
    [-0.58, 0.45],
    [0.58, 0.45],
    [0, -0.42],
    [0, 0.8],
  ]) {
    const target: Vec = [(px * width) / 2, chin + (0.5 + 0.5 * py) * height, z + depth * 0.45];
    let weight = 0,
      delta: Vec = [0, 0, 0];
    if (Object.keys(s.shape.offsets).length)
      for (let i = 0; i < s.body!.rest.length; i++) {
        const raw = s.body!.rest[i],
          pose = s.body!.cage.pose;
        const p = pose ? pose.local(raw) : raw;
        const d =
          ((p[0] - target[0]) ** 2 + (p[1] - target[1]) ** 2 + (p[2] - target[2]) ** 2) /
          (width * width);
        if (d > 0.085) continue;
        const w = (0.085 - d) ** 3;
        weight += w;
        const point = pose ? pose.local(s.vertices[i]) : s.vertices[i];
        for (let j = 0; j < 3; j++) delta[j] += (point[j] - p[j]) * w;
      }
    offsets.push(delta.map((n) => n / (weight || 1)) as Vec);
  }
  const at: Frame = (x, y, d) => {
    const q: Vec = [x * width * 0.5, chin + (0.5 + 0.5 * y) * height, z + d * depth * 0.5];
    const side = offsets[x < 0 ? 1 : 2];
    const t = smooth(Math.abs(x) * 1.6);
    for (let i = 0; i < 3; i++)
      q[i] += mix(
        mix(offsets[0][i], offsets[y < 0 ? 3 : 4][i], smooth(Math.abs(y) * 1.6)),
        side[i],
        t,
      );
    return q;
  };
  // Local indices are stable within a section even when a different ear,
  // expression or tongue changes the offsets of subsequent parts.
  let start = 0,
    first = 0;
  function mark(id: string, generated = false) {
    const end = mesh.vertices.length,
      last = mesh.indices.length;
    tagPanel(mesh.vertices, start, end, id);
    if (dyed && (leftLens || rightLens) && /(?:forehead|temple|cheek|socket)$/.test(id)) {
      for (let i = start; i < end; i++) {
        const p = mesh.vertices[i];
        if (p[4] !== plush && p[4] > -2097152) continue;
        if (p[0] < 0 ? !rightLens : !leftLens) continue;
        if (((p[2] - z) * 2) / depth < 0.24) continue;
        p[3] = packed(
          cloth(
            (2 * p[0]) / width,
            (2 * (p[1] - chin)) / height - 1,
            "#" + p[3].toString(16).padStart(6, "0"),
          ),
        );
      }
    }
    if (generated && b.parts.head.pile !== undefined) {
      const factor = b.parts.head.pile / Math.max(1, preset.pile);
      for (let i = start; i < end; i++) {
        const v = mesh.vertices[i];
        if (v[4] > -2097152) continue;
        const code = -v[4] - 2097152;
        const mm = code >>> 16;
        const length = Math.round((mm >= 96 ? mm - 96 : mm) * factor);
        v[4] = length
          ? -(
              2097152 +
              65536 * (mm >= 96 ? 96 + Math.min(length, 127) : Math.min(length, 95)) +
              (code & 65535)
            )
          : plush;
      }
    }
    if (end !== start)
      sections?.push({
        id: b.parts.head.style + "/" + id + "/" + (end - start) + "/" + (last - first),
        start,
        end,
        first,
        last,
      });
    start = end;
    first = last;
  }
  const fitted = !pieces.has("temple") && (b.face.muzzle < 4 || b.face.muzzle >= 6);
  const supportPanel =
    fitted ||
    !!b.face.forehead ||
    b.face.eyes >= 6 ||
    b.face.muzzle >= 6 ||
    !!b.face.fit?.forehead?.patch ||
    [faceFit(b.face, "eyes", 1), faceFit(b.face, "eyes", -1)].some(
      (v) => v.patch || v.form !== undefined,
    );
  if (supportPanel && !b.face.visor && !(leftLens && rightLens)) {
    const support = builder(mesh, at);
    browPanel(support, b, cloth, leftLens ? 1 : rightLens ? -1 : 0);
    support.finish();
    mark("orbital", true);
  }
  if (incremental) yield;
  for (const side of [1, -1] as const) {
    const face = { ...b.face };
    for (const k of ["ears", "eyes", "brows", "cheeks"] as const)
      face[k] = faceFit(b.face, k, side).form ?? face[k];
    const half = { ...b, face };
    const g = builder(mesh, (x, y, z) => at(x * side, y, z), side < 0);
    const sewnEar = face.ears === b.face.ears && pieces.sew(g, "ear", side);
    if (!sewnEar) {
      g.region("crown");
      if (pieces.has("crown") && !pieces.capEar(g)) {
        // The fitted ear supplied part of the scalp. Back the socket when
        // replacing it with an independent ear, even with the pile shaved.
        g.pile(12, [0.65, -0.2, -1]);
        g.ellipsoid([0.59, 0.5, -0.08], [0.327, 0.357, 0.361], b.colors[0], plush, 20, 14);
        g.pile(0);
      }
      g.region();
      mark(side + "cap", true);
      ear(g, half, side);
    }
    mark(side + "ear" + face.ears, !sewnEar);
    const sewnCheek = !face.visor && face.cheeks === b.face.cheeks && pieces.sew(g, "cheek", side);
    if (!sewnCheek && !face.visor) cheeks(g, half);
    mark(side + "cheek", !sewnCheek);
    if (!face.visor && !sewnCheek && pieces.has("temple")) {
      g.region("crown");
      pieces.backing(g, "cheek", side);
      g.region();
      mark(side + "underlay", true);
    }
    pieces.sew(g, "collar", side);
    mark(side + "collar");
    if (!face.visor) pieces.sew(g, "forehead", side);
    mark(side + "forehead");
    if (!pieces.sew(g, "crown", side) && !face.visor && !face.crown) mane(g, b);
    mark(side + "crown", !pieces.has("crown"));
    if (incremental) yield;
    if (face.visor) {
      g.finish();
      continue;
    }
    if (pieces.has("upper")) {
      if (!pieces.has("nose")) {
        g.region("muzzle");
        pieces.backing(g, "nose", side);
        g.region();
        mark(side + "seat", true);
      }
      for (const role of ["bridge", "upper", "jaw", "lining", "tongue", "nose"] as const) {
        pieces.sew(g, role, side);
        mark(side + role);
      }
    }
    pieces.sew(g, "temple", side);
    mark(side + "temple");
    const lens = hasLens(side) && pieces.sew(g, "lens", side);
    mark(side + "lens");
    if (lens) {
      pieces.socket(g, side);
      mark(side + "socket", true);
    }
    const brow = face.brows === b.face.brows && pieces.sew(g, "brow", side);
    mark(side + "brow");
    eyes(g, half, side, lens, brow, supportPanel ? (x, y) => panel(x, y) + 0.021 : pieces.browSeat);
    mark(side + "eyes", true);
    g.finish();
    if (incremental) yield;
  }
  const g = builder(mesh, at);
  crownLocks(g, b);
  mark("locks" + (b.face.crown ?? 0), true);
  neckRuff(g, b);
  mark("ruff" + (b.face.ruff ?? 0), true);
  const mounts: Fastener[] = [];
  const inner = pieces.has("cheek") ? { ...b, face: { ...b.face, cheeks: 2 } } : b;
  if (b.face.visor) display(g, b, head, mark);
  else if (pieces.has("upper")) {
    if (!pieces.has("temple")) foam(g, inner);
    if (!pieces.has("nose")) {
      const socket = builder(mesh, (x, y, z) => at(...pieces.snout(x, y, z)));
      padNose(socket, {
        ...b,
        face: { ...b.face, muzzle: pieces.styles?.muzzle ?? b.face.muzzle },
      });
      socket.finish();
    }
    g.region("mouth");
    pieces.closeMouth(g);
    const mouth = b.face.mouth;
    const open = mouth === 4 || mouth === 1 || mouth === 5;
    if (open && (!pieces.has("lining") || !pieces.has("tongue"))) {
      const small = pieces.styles?.muzzle === 5;
      const oral = builder(mesh, (x, y, z) => at(...pieces.snout(x, y, z)));
      const y = small ? -0.681 : -0.756,
        z = small ? 1.235 : 1.417;
      oral.region("mouth");
      if (!pieces.has("lining"))
        oral.ellipsoid(
          [0, y, z],
          [0.298, mouth === 5 ? 0.069 : 0.129, 0.177],
          "#3c1721",
          matte,
          27,
          12,
        );
      if (!pieces.has("tongue"))
        tongue(oral, [0, y - (mouth === 5 ? 0.029 : 0.055), z], mouth, small ? 0.144 : 0.162);
      oral.finish();
    }
  } else muzzle(g, inner, mounts);
  mark("snout", true);
  if (incremental) yield;
  if (!b.face.visor && b.face.muzzle !== 13) teeth(g, b.face, mounts);
  mark("teeth" + (b.face.teeth ?? 0));
  if (!b.face.visor && b.face.muzzle !== 13) whiskers(g, b, mounts);
  mark("whiskers" + (b.face.whiskers ?? 0));
  g.region("fringe");
  if (b.face.visor || !pieces.has("forehead") || pieces.styles?.fringe !== b.face.fringe)
    fringe(g, b);
  g.finish();
  mark("fringe", true);
  const settle = fastenings(mesh, b.face, mounts, pieces);
  if (incremental) yield;
  yield* finishFaceSteps(mesh, b, s, pieces, incremental);
  settle?.();
  return mesh;
}
