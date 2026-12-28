import {
  dimensionRange,
  option,
  paired,
  partOf,
  profile,
  socket,
  sockets,
  type Body,
  type Part,
  type Selection,
  type Side,
} from "./catalog.ts";
import { clamp } from "../math.ts";

export type Dimension = "width" | "depth" | "length";
export const fitDimension = (n: number, base: number) =>
  clamp(Math.round(n * 10) / 10, ...dimensionRange(base));

// A radial drag scales both local cross axes. Independent sliders keep
// the other axis fixed, including for old files with implicit depth.
export function proportion(
  body: Body,
  part: Part,
  side: Side,
  link: boolean,
  key: Dimension | "girth" | "volume" | "peak" | "angle" | "swing" | "drape" | "pitch" | "turn",
  value: number,
) {
  const parts = { ...body.parts };
  const source = profile(body, part, side);
  for (const sign of link && paired(part) ? ([1, -1] as const) : [side]) {
    const id = socket(part, sign),
      p = profile(body, part, sign),
      base = option(part, p.id);
    if (!base.width) continue;
    const selection = { ...parts[id] };
    if (key === "girth") {
      const k = value / source.width;
      selection.width = fitDimension(p.width * k, base.width);
      selection.depth = fitDimension(p.depth * k, base.depth);
    } else if (key === "width" || key === "depth" || key === "length") {
      if (key === "width") selection.depth = p.depth;
      selection[key] = fitDimension((p[key] * value) / source[key], base[key]);
    } else selection[key] = value;
    parts[id] = selection;
  }
  return parts;
}
export function clearProportions(body: Body, part?: Part, side: Side = 0, link = false) {
  const parts = { ...body.parts };
  for (const k of sockets) {
    if (part && !(k === socket(part, side) || (link && partOf(k) === part))) continue;
    const keep = { ...parts[k] };
    for (const key of [
      "width",
      "depth",
      "length",
      "links",
      "volume",
      "peak",
      "angle",
      "swing",
      "drape",
      "pitch",
      "turn",
    ] as const)
      delete keep[key];
    parts[k] = keep;
  }
  return parts;
}

// Each build is a set of proportions relative to the installed components.
// They leave style, height, stance, coat, sculpt, attachments and face alone.
const builds = {
  Athletic: {
    neck: [1.07, 1.08, 5],
    chest: [1.14, 1.13, 10],
    waist: [0.94, 0.94, -5],
    hips: [1, 1, 0],
    arm: [1.12, 1.12, 26, 47],
    forearm: [1.07, 1.06, 13, 35],
    thigh: [1.05, 1.08, 12, 39],
    shin: [1.02, 1.04, 11, 39],
  },
  Soft: {
    neck: [1.01, 1.05, 0],
    chest: [1.06, 1.13, 0],
    waist: [1.18, 1.22, 10],
    hips: [1.09, 1.13, 7],
    arm: [1.08, 1.07, 5],
    forearm: [1.05, 1.07, 3],
    thigh: [1.1, 1.12, 12],
    shin: [1.06, 1.07, 5],
  },
  Lean: {
    neck: [0.92, 0.93, 0],
    chest: [0.92, 0.91, 0],
    waist: [0.86, 0.87, -6],
    hips: [0.91, 0.9, 0],
    arm: [0.87, 0.88, 4],
    forearm: [0.85, 0.84, 0],
    thigh: [0.86, 0.9, 3],
    shin: [0.85, 0.86, 0],
  },
  // Straight side seams and a roomy sleeve, with enough calf to keep
  // a continuous line from the hip to the top of a boot.
  Boxy: {
    neck: [1.08, 1.07, 0],
    chest: [1.03, 1.01, 2],
    waist: [1.19, 1.04, 1],
    hips: [1.02, 0.98, 1],
    arm: [1.08, 1.14, 0],
    forearm: [1.11, 1.16, 1],
    thigh: [0.94, 0.91, 2],
    shin: [1.14, 1.04, 3],
  },
  Pear: {
    neck: [0.98, 0.99, 0],
    chest: [0.92, 0.92, 1],
    waist: [1.07, 1.04, 9, 24],
    hips: [1.21, 1.14, 9, 49],
    arm: [0.98, 0.96, 2],
    forearm: [1, 1, 0],
    thigh: [1.14, 1.18, 13, 35],
    shin: [0.92, 1.04, 5],
  },
  Broad: {
    neck: [1.17, 1.16, 3],
    chest: [1.19, 1.21, 7, 56],
    waist: [1.1, 1.09, 2],
    hips: [1.01, 1.07, 0],
    arm: [1.22, 1.15, 9, 36],
    forearm: [1.19, 1.19, 6, 37],
    thigh: [1.03, 1.04, 7],
    shin: [0.98, 1.05, 5],
  },
} satisfies Record<string, Partial<Record<Part, number[]>>>;
export const buildsList = Object.keys(builds) as (keyof typeof builds)[];
export function buildProportions(body: Body, name: keyof typeof builds) {
  const parts = { ...body.parts };
  const values: Partial<Record<Part, number[]>> = builds[name];
  for (const k of sockets) {
    const part = partOf(k),
      shape = values[part];
    if (!shape) continue;
    const base = option(part, parts[k].style);
    const [w, d, volume, peak = 45] = shape;
    const next: Selection = {
      ...parts[k],
      width: fitDimension(base.width * w, base.width),
      depth: fitDimension(base.depth * d, base.depth),
      volume,
      peak,
    };
    parts[k] = next;
  }
  return parts;
}

// Apply only joint angles. A pose is an editable starting point for the
// existing bone handles and sliders, independent of the selected cuts.
export const poseNames = ["Stand", "Relax", "Wave", "Reach", "Guard", "Stride"] as const;
export type PoseName = (typeof poseNames)[number];
export function poseParts(body: Body, name: PoseName, side: Side = 1) {
  const parts = { ...body.parts };
  const angle = (part: Part, sign: Side, angle: number, pitch: number, turn: number) => {
    const key = socket(part, sign);
    parts[key] = { ...parts[key], angle, pitch, turn };
  };
  const still = name === "Stand",
    wave = name === "Wave",
    show = name === "Reach",
    box = name === "Guard",
    step = name === "Stride";
  for (const s of [-1, 1] as const) {
    const lead = s === side;
    const sign = lead ? 1 : -1;
    const high = lead && wave;
    angle(
      "arm",
      s,
      high ? 28 : show ? (lead ? 7 : 15) : box ? 13 : still ? 2 : lead ? 12 : 6,
      high
        ? 38
        : show
          ? lead
            ? 49
            : 18
          : box
            ? lead
              ? 38
              : 13
            : step
              ? 5 - 30 * sign
              : still
                ? 0
                : lead
                  ? 17
                  : 2,
      0,
    );
    angle(
      "forearm",
      s,
      high
        ? -8
        : show
          ? lead
            ? -13
            : -22
          : box
            ? lead
              ? -18
              : -25
            : step
              ? -13
              : still
                ? -9
                : lead
                  ? -13
                  : -11,
      high
        ? 106
        : show
          ? lead
            ? 49
            : 58
          : box
            ? lead
              ? 78
              : 85
            : step
              ? lead
                ? 11
                : 35
              : still
                ? 6
                : lead
                  ? 31
                  : 15,
      high
        ? -19
        : show
          ? lead
            ? -17
            : -12
          : box
            ? lead
              ? -24
              : -28
            : still
              ? 0
              : lead
                ? -6
                : -5,
    );
    angle(
      "hand",
      s,
      0,
      high ? 22 : show ? (lead ? 11 : 22) : box ? -6 : still ? 0 : -5,
      high ? -59 : show ? (lead ? -29 : 42) : box ? 17 : still ? 0 : lead ? 8 : 1,
    );
    const key = socket("hand", s);
    const q = profile(body, "hand", s).paw;
    if (q && q.kind !== "split" && q.kind !== "fan") {
      const curl = high ? 0.18 : box ? 1.26 : show ? 0.37 : still ? 0.24 : step ? 0.59 : 0.51;
      parts[key] = {
        ...parts[key],
        paw: { ...parts[key].paw, curl, curls: high ? [0.049, -0.105, 0.13, 0.243] : undefined },
      };
    }
    angle(
      "thigh",
      s,
      show || box ? 14 : step ? 5 : still ? 3 : 6 + sign,
      step ? sign * 22 : still ? 0 : show ? sign * 9 : box ? sign * 12 : sign * 6,
      0,
    );
    angle(
      "shin",
      s,
      show || box ? -5 : still ? 1 : 0,
      show ? 13 : box ? 13 : still ? 0 : step ? (lead ? 0 : 9) : 3,
      0,
    );
    angle("foot", s, 0, 0, show || box ? 18 : step ? 6 : 10);
  }
  angle(
    "head",
    0,
    still ? 0 : (wave ? 7 : box ? -3 : 4) * side,
    still ? 0 : show ? -7 : box ? -5 : -2,
    still ? 0 : (wave ? 12 : show ? 5 : box ? 13 : step ? -8 : 6) * side,
  );
  return parts;
}
