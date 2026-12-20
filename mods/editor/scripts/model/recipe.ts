import { type Sheet, validateSheet } from "./sheet.ts";
import { decodeEdits } from "../character/edits.ts";
import { textures, regions } from "../character/catalog.ts";
import { PI } from "../math.ts";
export const count = 131072,
  stride = 20,
  slots = 32,
  grid = 48,
  layerNames = ["All", "Underfur", "Awn", "Guard"];
export const defaults = () => ({
  lengthMm: 100,
  diameterUm: 837.4,
  tipUm: 10.6 * 79 * (1 - 0.84),
  // Target base fibers per square metre. V2 stored this for a unit tile.
  guides: Math.round(count * 0.95),
  variation: 68,
  bundle: 0,
  rough: 60,
  sheen: 54,
  trans: 34,
  back: "#4a3830",
  az: -48,
  alt: 42,
  power: 117,
  fill: 38,
  rim: 50,
  lamp: 0,
  lampAz: 57,
  lampAlt: 19,
  lampDistance: 250,
  lampTint: "#eef0ff",
  exposure: 0,
  tint: "#fff1d9",
  bg: "#343c44",
  shadow: 66,
});
export const ramp1: RampStop[] = [
  [0, "#50342d", false],
  [36, "#c96428", false],
  [70, "#f5a450", false],
  [80, "#3b2927", true],
  [96, "#ffefcb", true],
  [100, "#fff5dc", false],
];
export const presets = [
  "Red fox",
  "Silver fox",
  "Arctic white",
  "Striped tabby",
  "Faux plush",
  "Undyed pile",
];
export const gtools = {
  Comb: "Drag to aim the pile. Each pass also straightens curls, frizz and clumps.",
  Lift: "Stand the pile up. This keeps the cut length and relaxes its lean.",
  Flatten: "Press the pile down in the direction you drag. Use Lift to bring it back.",
  Part: "Drag a line to brush fibers away from both sides of the stroke.",
  Whorl: "Turn the pile around the brush center. Adjust the spin below to reverse the swirl.",
  Pinch: "Pull the tips together at the center of the brush.",
  Clump: "Bind nearby fibers into small locks, while keeping their roots in place.",
  Separate: "Release the small locks produced by Clump.",
  Curl: "Add waves. Use Uncurl to straighten waves alone.",
  Uncurl: "Remove waves without changing frizz, clumps or direction.",
  Frizz: "Add flyaways. Use Tame to remove frizz alone.",
  Tame: "Smooth flyaways without changing curl, clumps or direction.",
  Smooth: "Relax curls, stray hairs and clumps. Direction and cut length stay intact.",
  Cut: "Hold to trim a little at a time. Stops at the minimum. Shorter fibers stay short.",
  Grow: "Hold to extend fibers up to the maximum. Longer fibers stay long.",
  Thin: "Hold to reduce coverage down to the minimum. Thicken brings it back.",
  Thicken: "Hold to restore coverage up to the maximum. Thin reduces it again.",
  Direction: "Return the lay to its original direction. Keep length and texture.",
  Length: "Restore the original pile length. Keep direction, texture and density.",
  Density: "Restore the original root coverage. Keep length and texture.",
  Reset: "Restore the preset’s original grooming in this patch. Dye stays intact.",
  Tuft: "Click for a raised tuft. Drag from its roots to aim the tip. The radius sets the width of the lock.",
};
export const ctools = {
  Ramp: "Apply an editable root-to-tip color profile. A hard stop makes an abrupt change at its position.",
  Solid: "Dye the whole fiber with one color. Fiber variation remains adjustable in Fibers.",
  Roots: "Tint only the lower shaft. Part the fur to inspect the roots.",
  Tips: "Tint the ends without changing the roots. Set the boundary below.",
  Band: "Paint a ring on each shaft between two positions, with optional soft edges.",
  Speckle: "Dye a stable, random fraction of individual hairs within your stroke.",
  Sample:
    "Tap the backing to pick the nearest active root in this layer at the selected shaft position.",
  Restore: "Remove local dye and return to the original preset colors. Grooming stays intact.",
};
export function touchCost(o: Stroke) {
  return o.fill
    ? count
    : Math.ceil(
        count *
          PI *
          (o.brush.size / 100) ** 2 *
          (o.brush.mirrorX ? 2 : 1) *
          (o.brush.mirrorY ? 2 : 1),
      );
}
export const limits = {
  lengthMm: [1, 450],
  diameterUm: [10, 4000],
  tipUm: [0, 4000],
  guides: [0, count],
  variation: [0, 150],
  bundle: [0, 100],
  rough: [0, 100],
  sheen: [0, 150],
  trans: [0, 150],
  az: [-180, 180],
  alt: [2, 90],
  power: [0, 300],
  fill: [0, 180],
  rim: [0, 200],
  lamp: [0, 400],
  lampAz: [-180, 180],
  lampAlt: [-90, 90],
  lampDistance: [40, 650],
  exposure: [-300, 300],
  shadow: [0, 100],
} satisfies Record<string, [number, number]>;
export function validate(data: unknown): Recipe {
  let obj = data as Recipe;
  // Import the old swatch calibration once. Existing strokes already carry
  // their original normalized cut length and projection.
  if (obj?.format === "whatever-fur-swatch" && obj.version === 1) {
    const old = data as {
      scene: { side: number; length: number; thickness: number; density: number; taper: number };
    };
    const { side, length, thickness, density, taper, ...other } = old.scene;
    if (
      ![
        [side, 10, 100],
        [length, 5, 180],
        [thickness, 15, 220],
        [density, 0, 100],
        [taper, 0, 100],
      ].every(([n, min, max]) => Number.isFinite(n) && n >= min && n <= max)
    )
      throw Error("Invalid legacy dimensions");
    const diameterUm = 10.6 * thickness * (25 / side) ** 0.44;
    obj = {
      ...obj,
      version: 2,
      scene: {
        ...defaults(),
        ...other,
        lengthMm: (25 * length) / side,
        diameterUm,
        tipUm: diameterUm * (1 - taper * 0.01),
        guides: Math.round(count * density * 0.01),
      },
      palette: {
        ...obj.palette,
        clip: (obj.palette.clip * length) / side,
        bandA: (obj.palette.bandA * length) / (4 * side),
        bandB: (obj.palette.bandB * length) / (4 * side),
        fade: (obj.palette.fade * length) / (4 * side),
      },
    };
  }
  const assert = (x: unknown) => {
      if (!x) throw Error("Unsupported or damaged swatch");
    },
    num = (v: number, l: number, h: number) => assert(Number.isFinite(v) && v >= l && v <= h),
    color = (s: unknown) => assert(typeof s === "string" && /^#[a-fA-F0-9]{6}$/.test(s)),
    checkBrush = (b: Brush) => {
      num(b.size, 0.1, 45);
      num(b.strength, 1, 100);
      num(b.hard, 0, 100);
      for (let t of ["pressure", "mirrorX", "mirrorY"] as const) assert(typeof b[t] === "boolean");
    };
  function options(r: Pigment) {
    if (r.faceMask !== undefined)
      assert(
        r.faceMask === "head" ||
          (typeof r.faceMask === "string" && Object.hasOwn(regions, r.faceMask)),
      );
    if (r.faceSide !== undefined) assert([-1, 0, 1].includes(r.faceSide));
    if (r.tuftLength !== undefined) num(r.tuftLength, 3, 300);
    if (r.spread !== undefined) num(r.spread, 0, 100);
    if (r.pattern) {
      assert(textures.get(r.pattern)?.kind === "mask");
      num(r.angle ?? 0, -180, 180);
      num(r.spacing ?? 0, 0, 400);
    }
    num(r.coat, 0, 3);
    assert(Number.isInteger(r.coat));
    num(r.bandA, 0, 450);
    num(r.bandB, 0.01, 450);
    num(r.fade, 0, 180);
    num(r.pepper, 1, 100);
    num(r.clip, 0, 54000);
    if (r.growLimit !== undefined) num(r.growLimit, 1, 450);
    if (r.thinLimit !== undefined) num(r.thinLimit, 0, 100);
    if (r.thickenLimit !== undefined) num(r.thickenLimit, 0, 100);
    num(r.dragAngle, -80, 80);
    color(r.pigment);
    assert(
      Array.isArray(r.ramp) &&
        r.ramp.length >= 2 &&
        r.ramp.length <= 10 &&
        r.ramp[0][0] === 0 &&
        r.ramp.at(-1)![0] === 100,
    );
    let prev = -1;
    for (let p of r.ramp) {
      assert(Array.isArray(p) && p.length === 3 && typeof p[2] === "boolean");
      num(p[0], prev + 1, 100);
      color(p[1]);
      prev = p[0];
    }
  }
  if (obj.format === "whatever-character") {
    assert(
      obj.version === 1 &&
        obj.preset === 5 &&
        obj.sheet?.body &&
        !obj.brushSheets &&
        obj.strokes?.length === 0,
    );
    decodeEdits(obj.edits ?? "");
  } else
    assert(
      obj.format === "whatever-fur-swatch" &&
        obj.version === 2 &&
        !obj.sheet?.body &&
        Number.isInteger(obj.preset),
    );
  num(obj.preset, 0, presets.length - 1);
  if (obj.scene && obj.scene.lamp === undefined) {
    const { lamp, lampAz, lampAlt, lampDistance, lampTint } = defaults();
    obj = { ...obj, scene: { ...obj.scene, lamp, lampAz, lampAlt, lampDistance, lampTint } };
  }
  if (obj.scene && obj.scene.bundle === undefined)
    obj = { ...obj, scene: { ...obj.scene, bundle: 0 } };
  for (let [k, range] of Object.entries(limits)) num(obj.scene[k as keyof typeof limits], ...range);
  for (let k of ["back", "tint", "bg", "lampTint"] as const) color(obj.scene[k]);
  assert(obj.scene.tipUm <= obj.scene.diameterUm && Number.isInteger(obj.scene.guides));
  const c = obj.camera;
  num(c.yaw, 0, 360);
  num(c.tilt, -90, 90);
  if (obj.sheet !== undefined) validateSheet(obj.sheet);
  if (obj.brushSheets !== undefined) {
    assert(Array.isArray(obj.brushSheets));
    for (const shape of obj.brushSheets) validateSheet(shape);
  }
  num(c.zoom, 0.01, 7);
  num(c.x, -3, 3);
  num(c.y, -3, 3);
  checkBrush(obj.brush);
  options(obj.palette);
  assert(
    typeof obj.palette.groom === "string" &&
      typeof obj.palette.dye === "string" &&
      Object.hasOwn(gtools, obj.palette.groom) &&
      Object.hasOwn(ctools, obj.palette.dye),
  );
  assert(Array.isArray(obj.strokes));
  for (let o of obj.strokes) {
    assert(
      ["groom", "dye"].includes(o.kind) &&
        typeof o.tool === "string" &&
        Object.hasOwn(o.kind === "dye" ? ctools : gtools, o.tool) &&
        o.tool !== "Sample",
    );
    assert(typeof o.fill === "boolean" && (!o.fill || o.kind === "dye"));
    if (o.projection !== undefined) {
      const p = o.projection;
      assert(p && !o.fill);
      num(p.yaw, 0, 360);
      num(p.tilt, -90, 90);
      if (p.sheet !== undefined) validateSheet(p.sheet);
      if (p.sheetIndex !== undefined) {
        assert(p.sheet === undefined && Number.isSafeInteger(p.sheetIndex));
        num(p.sheetIndex, 0, obj.brushSheets?.length ?? 0);
      }
      num(p.ox, -5000, 5000);
      num(p.oy, -5000, 5000);
      num(p.distance, 2, 400);
      num(p.tip, 0, 1);
      if (p.inspectMm !== undefined) num(p.inspectMm, 0, 500);
      num(p.lengthScale, 0, 0.02);
      num(p.density, 0, 1);
      if (p.areaDensity !== undefined) assert(typeof p.areaDensity === "boolean");
      num(p.height, 0, 2);
    }
    checkBrush(o.brush);
    options(o);
    if (o.mmPerUnit !== undefined) {
      assert(["Band", "Tips", "Roots"].includes(o.tool));
      num(o.mmPerUnit, 0.04, 18);
    }
    if (o.tool === "Band") assert(o.bandB > o.bandA);
    assert(Array.isArray(o.points) && o.points.length >= 1 && (!o.fill || o.points.length === 1));
    for (let p of o.points) {
      assert(Array.isArray(p) && p.length === 5);
      for (let m = 0; m < 4; m++) num(p[m], o.projection ? -4 : -1, o.projection ? 4 : 1);
      num(p[4], 0, 1);
    }
  }
  return obj;
}

export function parseRecipe(text: string) {
  return validate(JSON.parse(text));
}

export type RampStop = [position: number, color: string, hard: boolean];
export type Camera = { yaw: number; tilt: number; zoom: number; x: number; y: number };
export type Brush = {
  /** Brush radius in centimetres. */
  size: number;
  strength: number;
  hard: number;
  mirrorX: boolean;
  mirrorY: boolean;
  pressure: boolean;
};
export type Pigment = {
  faceMask?: import("@mods/fur").FaceRegion | "head";
  faceSide?: number;
  tuftLength?: number;
  spread?: number;
  pattern?: string;
  angle?: number;
  spacing?: number;
  pigment: string;
  ramp: RampStop[];
  bandA: number;
  bandB: number;
  fade: number;
  pepper: number;
  coat: number;
  dragAngle: number;
  clip: number;
  growLimit?: number;
  thinLimit?: number;
  thickenLimit?: number;
};
export type Palette = Pigment & { groom: keyof typeof gtools; dye: keyof typeof ctools };
export type Tool = Palette["groom" | "dye"];
export type Point = [x: number, z: number, dx: number, dz: number, pressure: number];
export type Projection = {
  sheet?: Sheet;
  areaDensity?: boolean;
  // File representation only. Zero is the final shape, higher values index
  // earlier shapes needed to reproduce strokes made before reshaping.
  sheetIndex?: number;
  yaw: number;
  tilt: number;
  ox: number;
  oy: number;
  distance: number;
  tip: number;
  inspectMm?: number;
  lengthScale: number;
  density: number;
  height: number;
};
export type Stroke = Pigment & {
  // Absent in legacy dye strokes, whose masks use normalized coordinates.
  mmPerUnit?: number;
  projection?: Projection;
  kind: "groom" | "dye";
  tool: Tool;
  brush: Brush;
  fill: boolean;
  points: Point[];
};
export interface Recipe {
  format: "whatever-fur-swatch" | "whatever-character";
  version: 1 | 2;
  edits?: string;
  sheet?: Sheet;
  brushSheets?: Sheet[];
  preset: number;
  scene: ReturnType<typeof defaults>;
  camera: Camera;
  brush: Brush;
  palette: Palette;
  strokes: Stroke[];
}
