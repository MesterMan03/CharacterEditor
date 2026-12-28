import type { FaceFit, FaceRegion } from "@mods/fur";
import { clamp, rad } from "../math.ts";
import type { Vec } from "../model/sheet.ts";
import { enamel, luminous, smoked, matte, tint, type Builder } from "./geometry.ts";
import { wedgeSurface, hardShell } from "./visor.ts";
import { faceFit } from "./fit.ts";
import { moods, type Body, type Side } from "./catalog.ts";
import type { Cage } from "./cage.ts";

export const signals = {
  eyes: [
    "Oval",
    "Disc",
    "Slash",
    "Bars",
    "Heart",
    "Cross",
    "Target",
    "Razor",
    "Diamond",
    "Ring",
    "Blade",
    "Dots",
    "Arc",
    "None",
    "Orbit",
    "Star",
    "Bolt",
    "Smile",
    "Hex",
    "Shutter",
  ],
  mouth: ["Smile", "Wave", "Line", "Frown", "Fangs", "Pulse"],
  nose: [
    "Dots",
    "Pin",
    "Mark",
    "Heart",
    "Split",
    "Dash",
    "None",
    "Slash",
    "Vent",
    "Pip",
    "Band",
    "Angle",
    "Loop",
    "Seed",
  ],
  brows: ["Line", "Arc", "Soft", "None", "Dot", "Tick", "Block", "Twin"],
} as const;

// Work in coordinates on the actual curved lens. U is angular distance
// from the centre, V the height along the shell. Frames, LEDs and trim use
// exactly the same map, including when a feature moves or the shell bends.
export function display(g: Builder, b: Body, h: Cage["head"], mark: (id: string) => void) {
  const f = b.face;
  const fit = faceFit(f, "visor");
  const dome = f.visor === 2,
    flat = f.visor === 3,
    wedge = f.visor === 4;
  const glass = fit.color ?? "#111326",
    frame = fit.inner ?? "#b9c9de";
  const seam = fit.patch ?? "#252535";
  const wing = 1.69;
  function surface(u: number, v: number, raise = 0): Vec {
    if (wedge) return wedgeSurface(u, v, raise);
    const t = v * 2 - 1;
    const k = clamp(1 - t * t);
    const theta = u * wing;
    const s = Math.sin(theta),
      c = Math.cos(theta);
    const side = flat ? 0.66 : dome ? 1 : 0.862;
    const snout = Math.max(0, c);
    const span =
      (flat ? 1.154 : 1.126) *
      (0.759 + 0.241 * k ** 0.5) *
      (1 - (dome ? 0.138 : flat ? 0.126 : 0.244) * snout ** 1.34 * (1.053 - 0.57 * t));
    const wall = 0.214 + 0.278 * t;
    const top = 0.76 + 0.354 * k ** 0.65;
    const reach =
      top +
      k ** (dome ? 0.54 : flat ? 0.187 : 0.34) * (dome ? 0.521 : flat ? 0.79 : 0.764) -
      (dome ? 0.263 : flat ? 0.229 : 0.501) * t;
    const ax = span * Math.pow(Math.abs(s), side) * Math.sign(s);
    const az =
      wall +
      (reach - wall) * Math.pow(Math.abs(c), flat ? 0.498 : dome ? 1.02 : 0.837) * Math.sign(c);
    // The lower edge comes up slightly at the temple.
    const tip = Math.max(c, 0);
    const y =
      0.793 * t -
      0.004 -
      (dome ? 0.068 : flat ? 0.087 : 0.223) * tip +
      (0.081 - 0.076 * t) * Math.abs(s);
    return [ax + raise * s, y + raise * t * 0.58, az + raise * c];
  }
  g.pile(0);
  g.region("visor");
  const cols = wedge ? 96 : 64,
    rows = wedge ? 64 : 44;
  const rim: [number, number][] = [];
  for (let i = 0; i < cols; i++) rim.push([(i * 2) / cols - 1, 0]);
  for (let i = 0; i < rows; i++) rim.push([1, i / rows]);
  if (wedge) rim.push([0, 1]);
  else for (let i = 0; i < cols; i++) rim.push([1 - (i * 2) / cols, 1]);
  for (let i = wedge ? 1 : 0; i < rows; i++) rim.push([-1, 1 - i / rows]);
  let prev: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const row = Array.from({ length: wedge && j === rows ? 1 : cols + 1 }, (_, i) =>
      g.vertex(...surface((i * 2) / cols - 1, j / rows), glass, smoked),
    );
    if (j) g.band(prev, row, false);
    prev = row;
  }
  prev = [];
  // Fold a gasket and a separately coloured hard rim around the glass.
  if (wedge) hardShell(g, rim, frame, seam, f.iris);
  else
    for (const [j, [height, back, thickness, color, material]] of (
      [
        [0, 0, -0.013, seam, matte],
        [0, 0.001, 0.012, seam, matte],
        [0.006, 0.007, 0.024, seam, enamel],
        [0.008, 0.048, 0.03, frame, enamel],
        [0.009, 0.096, 0.033, frame, enamel],
        [0.007, 0.11, 0.029, tint(frame, 0.85), enamel],
        [0, 0.157, 0.009, seam, enamel],
        [-0.064, 0.186, -0.197, seam, matte],
      ] as const
    ).entries()) {
      const row = rim.map(([u, v]) => {
        const [x, y, z] = surface(u, v, thickness);
        const q = Math.abs(u);
        return g.vertex(
          x * (1 + height),
          y * (1 + height) + back * (v - 0.5) * 0.167,
          z - back * (1 + q * 0.17),
          color,
          material,
        );
      });
      if (j) g.band(row, prev);
      prev = row;
    }
  mark("display" + f.visor);
  if (fit.hood) {
    // A fitted cowl follows the same angular grid as the lens. Roll the
    // lower lip back under the glass; place highlights above the readout.
    let prev: number[] = [];
    for (const [j, t] of [
      -0.08, 0, 0.043, 0.097, 0.173, 0.24, 0.31, 0.45, 0.6, 0.77, 0.88, 0.97, 1,
    ].entries()) {
      const row = Array.from({ length: wedge && t === 1 ? 1 : cols + 1 }, (_, i) => {
        const u = (i / cols) * 2 - 1;
        const q = Math.abs(u);
        const h = (fit.hood ?? 0) * 0.01 * (1.027 - 0.432 * q + 0.456 * q ** 5);
        const v = 1 - h * (1 - t);
        const r =
          j === 0
            ? -0.032
            : j === 1
              ? 0.021
              : j === 2
                ? 0.045
                : 0.054 + 0.035 * Math.sin(t * Math.PI);
        const p = surface(u, v, r);
        const c = j < 3 ? seam : tint(frame, 0.85 + 0.141 * q + 0.078 * t);
        return g.vertex(p[0], p[1] + 0.014 * t, p[2], c, enamel);
      });
      if (j) g.band(prev, row, false);
      prev = row;
    }
  }
  mark("hood" + f.visor);
  const pitch = (fit.pixel ?? 5) * 0.001;
  const mood = moods[f.expression];
  for (const side of [-1, 1] as const) {
    // All four artwork layers can be repositioned on the display. They are
    // regular pickable triangles in their own face region, never a decal
    // fixed to the camera. Each LED is lit or unlit using the local cut.
    function tiles(
      key: Extract<FaceRegion, keyof typeof signals>,
      center: number,
      mid: number,
      halfWidth: number,
      halfHeight: number,
      active: (x: number, y: number, settings: FaceFit) => boolean,
    ) {
      const o = faceFit(f, key, side as Side);
      const width = (halfWidth * (o.width ?? 100)) / 100;
      const height = (halfHeight * (o.height ?? 100)) / 100;
      const n = clamp(Math.round((h.width * width * (wedge ? 2.151 : 1.83)) / pitch), 6, 82);
      const m = clamp(Math.round((h.height * height * (wedge ? 2.211 : 1.53)) / pitch), 3, 54);
      const targetX =
        center +
        (((o.x ?? 0) * 0.001) / (h.width * 0.963)) * (key === "eyes" || key === "brows" ? 1 : side);
      const targetY = mid + ((o.y ?? 0) * 0.001) / (h.height * 0.746);
      const tilt = -(o.roll ?? 0) * rad;
      const ink = o.color ?? f.iris;
      // Fit the whole matrix into one half of the glass, then evaluate
      // curved tiles. Clamping individual corners used to stack rows of
      // zero-area triangles on the bezel during extreme drags and rolls.
      const taper = 0.01 * (o.taper ?? 0),
        bow = (o.curve ?? 0) * 0.0028;
      const full = width * (1 + Math.abs(taper));
      const ct = Math.cos(tilt),
        st = Math.sin(tilt);
      const w = full * Math.abs(ct) + (height + Math.abs(bow)) * Math.abs(st);
      const d = (height + Math.abs(bow)) * Math.abs(ct) + full * Math.abs(st);
      const scale = Math.min(1, 0.481 / w, 0.469 / d);
      const x0 = clamp(targetX, 0.004 + w * scale, 0.974 - w * scale);
      const y0 = clamp(targetY, 0.024 + d * scale, 0.97 - d * scale);
      const point = (x: number, y: number, uv: number) => {
        const a = x * width * (1 - taper * y),
          c = y * height + bow * (a / full) ** 2;
        const u = (x0 + scale * (a * ct - c * st)) * side;
        const v = y0 + scale * (c * ct + a * st);
        return g.vertex(...surface(u, v, 0.008), ink, -3.125 - uv * 0.125);
      };
      g.region(key);
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          const x = -1 + ((i + 0.5) * 2) / n,
            y = -1 + ((j + 0.5) * 2) / m;
          if (!active(x, y, o)) continue;
          const a = point(x - 1 / n, y - 1 / m, 0),
            b = point(x + 1 / n, y - 1 / m, 1);
          const c = point(x - 1 / n, y + 1 / m, 2),
            d = point(x + 1 / n, y + 1 / m, 3);
          if (side === 1) {
            g.face(a, b, c);
            g.face(c, b, d);
          } else {
            g.face(c, b, a);
            g.face(d, b, c);
          }
        }
      mark(side + "signal" + key);
    }
    const eye = faceFit(f, "eyes", side).form ?? f.eyes;
    tiles(
      "eyes",
      wedge ? 0.542 : 0.492,
      wedge ? 0.569 : 0.603,
      wedge ? 0.185 : 0.203,
      0.114,
      (x, y, o) => {
        if (eye === 13) return false;
        const width = (o.lash ?? 100) * 0.01;
        const dx = x - (o.gazeX ?? 0) * 0.003 * side,
          dy = y - (o.gazeY ?? 0) * 0.003;
        const a = dy - ((o.slant ?? 0) * 0.008 - mood.slope * 1.7) * x;
        const r = Math.hypot(dx, a);
        if (eye === 12 || (o.lid ?? 0) > 94 || (f.expression === 3 && side === 1))
          return Math.abs(a - (0.459 - 0.82 * x * x)) < 0.229 * width;
        if (a > 0.989 - (o.lid ?? 0) * 0.018 - mood.lid * 2.35) return false;
        switch (eye) {
          case 0:
            return Math.hypot(dx * 0.8, a) < 0.786 && dx < 0.908;
          case 1:
            return r < 0.86;
          case 2:
            return Math.abs(a - 0.713 * x) < 0.315 * width;
          case 3:
            return Math.abs(a) < 0.89 && Math.abs(Math.abs(dx) - 0.425) < 0.203;
          case 4:
            return (
              Math.min(
                Math.hypot(Math.abs(dx) - 0.425, a - 0.309) - 0.471,
                Math.max(a - 0.157, Math.abs(dx) - a * 0.74 - 0.737),
              ) < 0
            );
          case 5:
            return Math.abs(Math.abs(x) - Math.abs(a)) < 0.233 * width;
          case 6:
            return r < 0.265 || (r > 0.621 && r < 0.886);
          case 7:
            return (
              Math.abs(a - 0.514 * dx) < 0.609 - 0.24 * dx && Math.abs(dx) < 0.956 && a < 0.676
            );
          case 8:
            return Math.abs(dx) + Math.abs(a) < 1;
          case 9:
            return r > 0.795 - 0.294 * width && r < 0.86;
          case 10:
            return Math.abs(dx) > 0.01 && Math.abs(a - 0.42 * dx) < 0.39 * (1 - x * x) + 0.12;
          case 11:
            return Math.abs(a) < 0.263 && Math.abs(Math.sin(4.391 * x)) < 0.698;
          case 14:
            return r < 0.435 || (r > 0.707 && r < 0.926 && Math.abs(a + 0.764 * dx) > 0.21);
          case 15:
            return Math.pow(Math.abs(dx), 0.597) + Math.pow(Math.abs(a), 0.597) < 1.115;
          case 16:
            return (
              Math.abs(a - 0.583 * dx + (dx > 0 ? 0.229 : -0.229)) <
              width * (0.406 - 0.211 * Math.abs(dx))
            );
          case 18: {
            const wall = Math.max(Math.abs(a), Math.abs(dx) * 0.866 + Math.abs(a) * 0.5);
            return wall < 0.279 || (wall < 0.841 && wall > 0.817 - 0.238 * width);
          }
          case 19:
            return (
              (r < 0.754 && a > -0.563 + 0.328 * x * x) ||
              Math.abs(a - 0.665 + 0.55 * x * x) < 0.111 * width
            );
          case 17:
            return Math.abs(a - 0.507 + 0.999 * Math.abs(dx)) < 0.258 * width;
        }
        return false;
      },
    );
    if (f.nose !== 6)
      tiles("nose", 0.083, wedge ? 0.389 : 0.434, 0.049, 0.043, (x, y) => {
        if (f.nose === 13)
          return Math.hypot(x * 1.288, y - 0.15) < 0.89 && y > -0.741 + Math.abs(x * 0.559);
        if (f.nose === 12) return Math.abs(Math.hypot(x, y) - 0.722) < 0.293;
        if (f.nose === 8) return Math.abs(x + 0.274 * y) < 0.412 && Math.abs(y) < 0.886;
        if (f.nose === 9) return Math.abs(x) + Math.abs(y) < 0.862;
        if (f.nose === 10) return Math.abs(y) < 0.564 && Math.abs(x) < 0.928;
        if (f.nose === 11) return Math.abs(y - Math.abs(x) + 0.311) < 0.404;
        if (f.nose === 3) return Math.abs(x) - 0.57 * y < 0.55 && Math.abs(x) < 0.75;
        if (f.nose === 5) return Math.abs(y) < 0.36;
        if (f.nose === 2) return Math.abs(y + x * 0.46) < 0.52;
        if (f.nose === 4 || f.nose === 7) return Math.abs(x - y * 0.58) < 0.362;
        return Math.hypot(x, y) < (f.nose === 1 ? 0.59 : 0.84);
      });
    const brows = faceFit(f, "brows", side).form ?? f.brows;
    if (brows !== 3)
      tiles("brows", 0.501, wedge ? 0.731 : 0.803, 0.169, 0.049, (x, y) => {
        if (brows === 4) return Math.hypot(x * 1.97, y) < 0.68;
        if (brows === 7) return Math.abs(Math.abs(x) - 0.41) < 0.204;
        return (
          Math.abs(y - (brows === 1 ? 0.303 - 0.57 * x * x : brows === 5 ? 0.63 * x : -0.084 * x)) <
          (brows === 6 ? 0.75 : 0.362)
        );
      });
    tiles("mouth", 0.381, wedge ? 0.193 : 0.293, 0.311, 0.093, (x, y, o) => {
      const t = (x + 1) * 0.5;
      const thick = (o.lash ?? 100) * 0.013;
      switch (f.mouth) {
        case 0:
          return Math.abs(y + 0.373 - t * t * 1.191) < 0.219 * thick;
        case 1:
          return Math.abs(y - 0.52 * Math.cos(2.77 * Math.PI * t) - 0.17 * x) < 0.199 * thick;
        case 2:
          return Math.abs(y - 0.204 * x) < 0.198 * thick;
        case 3:
          return Math.abs(y - 0.527 + t * t * 1.337) < 0.192 * thick;
        case 4:
          return (
            Math.abs(y - 0.167 * x) < 0.134 * thick ||
            Math.abs(((t * 4) % 1) - 0.5) < 0.277 * (1.15 - Math.abs(y))
          );
        case 5:
          return (
            Math.abs(y - (Math.abs(((t * 2.81) % 1) - 0.5) - 0.25) * 2.21 - 0.091 * x) <
            0.225 * thick
          );
      }
      return false;
    });
  }
}

// A socket, bezel and replaceable illuminated inset. Useful on a helmet,
// chest panel or joint. Size follows the ordinary attachment controls.
export function port(g: Builder, color: string, light: string, bend: number) {
  const n = 56;
  let previous: number[] = [];
  for (const [radius, z, c, material] of [
    [0.012, -0.19, "#101021", matte],
    [0.398, -0.168, "#151526", matte],
    [0.505, -0.014, tint(color, 0.54), enamel],
    [0.509, 0.075, color, enamel],
    [0.463, 0.136, color, enamel],
    [0.437, 0.147, light, luminous],
    [0.416, 0.148, light, luminous],
    [0.398, 0.152, "#1b2138", enamel],
    [0.386, 0.158, "#111328", smoked],
    [0.02, 0.178, "#0a0c1a", smoked],
    [0, 0.178, "#0a0c1a", smoked],
  ] as [number, number, string, number][]) {
    const row = Array.from({ length: radius ? n : 1 }, (_, j) => {
      const t = (j * Math.PI * 2) / n;
      return g.vertex(radius * Math.cos(t), radius * Math.sin(t), z, c, material);
    });
    if (previous.length) g.band(previous, row);
    previous = row;
  }
  const mark = Math.round(clamp((bend + 100) / 50, 0, 4));
  const points = [
    [
      [-0.16, 0.18],
      [0.01, 0.18],
      [-0.07, 0],
      [0.12, 0.01],
      [-0.144, -0.226],
    ],
    [
      [-0.18, 0.1],
      [-0.02, 0.224],
      [0.15, 0.122],
      [0.068, -0.024],
      [-0.092, -0.008],
      [-0.168, -0.131],
      [0.015, -0.221],
      [0.164, -0.133],
    ],
    [
      [-0.168, 0.187],
      [0.017, 0],
      [-0.168, -0.187],
    ],
    [
      [0, 0.209],
      [-0.222, -0.148],
      [0.222, -0.148],
      [0, 0.209],
    ],
    [
      [0, 0.231],
      [0.207, 0],
      [0, -0.231],
      [-0.207, 0],
      [0, 0.231],
    ],
  ][mark];
  for (let j = 1; j < points.length; j++) {
    const [x, y] = points[j - 1],
      [u, v] = points[j];
    g.sweep(
      [
        [x, y, 0.183, 0.026],
        [u, v, 0.183, 0.026],
      ],
      light,
      luminous,
      8,
      2,
    );
  }
  if (mark === 2)
    g.sweep(
      [
        [0.041, 0.187, 0.18, 0.028],
        [0.226, 0, 0.18, 0.028],
        [0.041, -0.187, 0.18, 0.028],
      ],
      light,
      luminous,
      8,
      8,
    );
}
