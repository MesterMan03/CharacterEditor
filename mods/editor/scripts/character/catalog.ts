import { validLinks, type LinkEdit } from "./links.ts";
import { hex, rgb } from "../math.ts";
import type {
  BodyBase,
  FaceAdjustments,
  PatternFit,
  FaceRegion,
  FaceFit,
  BodyPreset,
  BodySelection,
  MaskPlacement,
  BodyTypeDefinition,
  BodyComponent,
  BodyAttachment,
  CoatTexture,
  CharacterPack,
} from "@mods/fur";

// The silhouette is a set of interchangeable lofts. The socket graph and
// material charts stay identical even when neighboring profiles come from
// different families. Sizes here are centimetres and pile is millimetres.
export const families: string[] = [];
export type Family = string;
export const bodyTypes = new Map<string, BodyTypeDefinition>();
export const textures = new Map<string, CoatTexture>();
export const models = new Map<string, BodyAttachment>();
export const libraries = new Map<string, CharacterPack>();
export function baseOf(f: Family) {
  return bodyTypes.get(f)?.base ?? (f as BodyBase);
}
export function familyName(f: Family) {
  return bodyTypes.get(f)?.name ?? f;
}
export const labels = {
  head: "Head",
  neck: "Neck",
  chest: "Chest",
  waist: "Waist",
  hips: "Hips",
  arm: "Upper arm",
  forearm: "Forearm",
  hand: "Hand",
  thigh: "Thigh",
  shin: "Lower leg",
  foot: "Foot",
  tail: "Tail",
};
export type Part = keyof typeof labels;
export const parts = Object.keys(labels) as Part[];
export const paired = (p: Part) => ["arm", "forearm", "hand", "thigh", "shin", "foot"].includes(p);
export type Side = -1 | 0 | 1;
export type Socket = Part | `${Part}L` | `${Part}R`;
export function socket(p: Part, side: Side = 0): Socket {
  return (p + (paired(p) ? (side > 0 ? "L" : "R") : "")) as Socket;
}
export const sockets = parts.flatMap((p) =>
  paired(p) ? [socket(p, 1), socket(p, -1)] : [socket(p)],
);
export type Profile = {
  id: string;
  name: string;
  family: Family;
  width: number;
  length: number;
  depth: number;
  pile: number;
  sections?: BodyComponent["sections"];
  contour?: BodyComponent["contour"];
  texture?: string;
  stance?: BodyComponent["stance"];
  pattern?: BodyComponent["pattern"];
  paw?: BodyComponent["paw"];
  sculpt?: number[];
  groom?: number[];
  guideMap?: BodyComponent["guideMap"];
  lining?: BodyComponent["lining"];
  // Section bias (fullness near the start vs tip), bend and tip width.
  bias: number;
  bend: number;
  end: number;
  volume?: number;
  peak?: number;
  angle?: number;
  swing?: number;
  drape?: number;
  pitch?: number;
  turn?: number;
};
export const catalog = Object.fromEntries(parts.map((p) => [p, [] as Profile[]])) as Record<
  Part,
  Profile[]
>;
export const faceOptions = {
  ears: [
    "Point",
    "Round",
    "Drop",
    "Long",
    "Rimmed",
    "Cub",
    "Leaf",
    "Shell",
    "Paddle",
    "Petal",
    "Button",
    "Lop",
    "None",
    "Spear",
    "Scoop",
    "Tufted",
    "Hare",
    "Rosette",
    "Fallow",
    "Sail",
    "Fan",
    "Flipper",
  ],
  eyes: [
    "Oval",
    "Round",
    "Almond",
    "Button",
    "Inset",
    "Doll",
    "Glass",
    "Swept",
    "Wide",
    "Bead",
    "Blade",
    "Soft",
    "Arc",
    "None",
    "Tracking",
    "Fawn",
    "Kite",
    "Joy",
    "Compound",
    "Buckram",
  ],
  brows: ["Classic", "Arched", "Soft", "None", "Dot", "Wisp", "Block", "Petal"],
  muzzle: [
    "Vixen",
    "Short",
    "Puppy",
    "Long",
    "Taper",
    "Feline",
    "Split",
    "Sleek",
    "Broad",
    "Hook",
    "Bill",
    "Scoop",
    "Flat",
    "None",
    "Chisel",
    "Square",
    "Roman",
    "Brush fox",
    "Clover",
    "River",
    "Hart",
    "Lupine",
    "Drake",
    "Reef",
    "Grazier",
  ],
  nose: [
    "Velvet",
    "Button",
    "Rose",
    "Heart",
    "Pebble",
    "Wide",
    "None",
    "Nares",
    "Saddle",
    "Petite",
    "Leather",
    "Notched",
    "River pad",
    "Hart pad",
  ],
  mouth: ["Smile", "Open", "Line", "Frown", "Tongue", "Parted"],
  fringe: [
    "Sweep",
    "Tuft",
    "Split",
    "None",
    "Crest",
    "Brush",
    "Part",
    "Quiff",
    "Swoop",
    "Wave",
    "Curtain",
    "Flame",
    "Pinions",
  ],
  visor: ["Off", "Sweep", "Dome", "Shield", "Wedge"],
  forehead: ["Natural", "Heart", "Shield", "Mask", "Blaze"],
  teeth: ["None", "Pair", "Fangs", "Grin", "Tusks", "Underbite", "Shark"],
  whiskers: ["None", "Short", "Sweep", "Long", "Spots"],
  cheeks: [
    "Flare",
    "Soft",
    "Clean",
    "Brush",
    "Round",
    "Cushion",
    "Ruff",
    "Satin",
    "Sweep",
    "Mallow",
    "Vaned",
    "Tines",
    "Tapered",
    "Sideburn",
  ],
  crown: ["Natural", "Windswept", "Cowlick", "Cascade", "Crest", "Hackles", "Crop", "Mane"],
  ruff: ["Natural", "Shawl", "Bib", "Double", "Mantle", "Frill", "Tuft"],
};
export type FaceFeature = keyof typeof faceOptions;
export const expressions = [
  "Happy",
  "Serious",
  "Sad",
  "Wink",
  "Dreamy",
  "Curious",
  "Alert",
  "Calm",
] as const;
export const regions: Record<FaceRegion, string> = {
  eyes: "Eyes",
  brows: "Eyebrows",
  ears: "Ears",
  visor: "Visor",
  muzzle: "Muzzle",
  nose: "Nose",
  mouth: "Mouth",
  cheeks: "Cheeks",
  fringe: "Forelock",
  tongue: "Tongue",
  forehead: "Forehead",
  crown: "Scalp",
  ruff: "Ruff",
  teeth: "Teeth",
  whiskers: "Whiskers",
};
export const dual = (key: FaceRegion) => ["eyes", "brows", "ears", "cheeks"].includes(key);
export const faceLimits: Record<
  Exclude<keyof FaceFit, "color" | "flow" | "form" | "patch" | "inner">,
  [number, number, number]
> = {
  width: [35, 195, 100],
  height: [35, 195, 100],
  depth: [30, 220, 100],
  x: [-85, 85, 0],
  y: [-95, 95, 0],
  z: [-90, 100, 0],
  pitch: [-75, 75, 0],
  roll: [-100, 100, 0],
  yaw: [-75, 75, 0],
  taper: [-70, 70, 0],
  curve: [-60, 60, 0],
  padding: [0, 55, 0],
  pile: [0, 95, 8],
  shortPile: [0, 95, 4],
  barePile: [0, 95, 0],
  fold: [-165, 167, 0],
  hinge: [22, 85, 54],
  coverage: [5, 165, 100],
  pixel: [2, 12, 5],
  hood: [0, 38, 0],
  lid: [0, 100, 0],
  slant: [-85, 85, 0],
  pupil: [20, 160, 100],
  slit: [-100, 100, 0],
  lashes: [0, 5, 0],
  lash: [15, 185, 100],
  irisSize: [35, 215, 100],
  gazeX: [-100, 100, 0],
  gazeY: [-100, 100, 0],
};
export const napFlows = ["pattern", "down", "out", "up", "back"] as const;
export type Face = Record<
  Exclude<FaceFeature, "teeth" | "whiskers" | "forehead" | "visor" | "crown" | "ruff">,
  number
> &
  FaceAdjustments & {
    expression: number;
    iris: string;
    cheekDepth?: number;
    muzzleDepth?: number;
    muzzleWidth?: number;
  };
export const moods = [
  { mouth: 1, lid: 0, slope: 0, brow: 0.08 },
  { mouth: 2, lid: 0.342, slope: -0.076, brow: -0.23 },
  { mouth: 3, lid: 0.17, slope: 0.24, brow: 0.33 },
  { mouth: 4, lid: 0.04, slope: 0.04, brow: 0.18 },
  { mouth: 0, lid: 0.52, slope: 0.04, brow: 0 },
  { mouth: 0, lid: 0.07, slope: -0.08, brow: 0.21 },
  { mouth: 5, lid: 0.02, slope: -0.29, brow: -0.37 },
  { mouth: 2, lid: 0.02, slope: 0.02, brow: 0.22 },
];
export const adornments = [
  "Bow",
  "Blossom",
  "Star",
  "Heart",
  "Wing",
  "Antler",
  "Horn",
  "Bell",
  "Sprout",
  "Tuft",
  "Moon",
  "Feather",
  "Spiral",
  "Antenna",
  "Feelers",
  "Fan",
  "Fin",
  "Glasses",
  "Beads",
  "Ring",
  "Port",
  "Plate",
  "Flare",
  "Sail",
  "Spine",
  "Sweep",
  "Spur",
  "Fluke",
  "Ridge",
  "Rod",
  "Vaned",
  "Sickle",
  "Fork",
  "Branch",
] as const;
export type Adornment = string;
// A location belongs to the material of the surface, not a vertex index.
export type Support = {
  // Weights on the head or paws plus a fallback if the surface changes.
  kind: "head" | "paws";
  section?: string;
  index: number;
  u: number;
  v: number;
  key: string;
  position: [number, number, number];
};
export type Accessory = {
  support?: Support;
  kind: Adornment;
  u: number;
  v: number;
  roll: number;
  size: number;
  lift: number;
  color: string;
  flip: boolean;
  pair?: boolean;
  upright?: boolean;
  width?: number;
  height?: number;
  depth?: number;
  pitch?: number;
  yaw?: number;
  bend?: number;
  trim?: string;
};
export const markings = [
  "Blaze",
  "Socks",
  "Stripes",
  "Rosettes",
  "Confetti",
  "Tuxedo",
  "Plain",
  "Mittens",
  "Sand",
  "Bib",
  "Cap",
  "Dapple",
  "Scallops",
  "Mantle",
  "Countershade",
  "Piebald",
  "Saddle",
  "Bands",
  "Pixels",
  "Scales",
  "Crescents",
  "Bands & dots",
  "Mosaic",
  "Tide",
  "Border",
  "Snowfall",
] as const;
export const channels = ["Coat", "Bib", "Points", "Accent", "Pads"] as const;
export type Colors = [string, string, string, string, string];
export type Selection = BodySelection & { links?: LinkEdit[] };
export const minDimension = 0.55,
  maxDimension = 1.65;
export const dimensionRange = (v: number) =>
  [Math.ceil(v * minDimension * 10) / 10, Math.floor(v * maxDimension * 10) / 10] as const;
export type Body = {
  family: Family;
  parts: Record<Socket, Selection>;
  face: Face;
  colors: Colors;
  marking: number;
  markingFit?: PatternFit;
  texture?: string;
  seed: number;
  stamps: MaskPlacement[];
  attachments: Accessory[];
};
// Fitted masks include brow and temple cloth shaped for their original
// apertures. A complete replacement mask has its own orbital surface.
export function openShell(b: Body) {
  return (
    !!option("head", b.parts.head.style)?.pattern &&
    (!!b.face.visor || (b.face.muzzle >= 6 && b.face.eyes >= 6))
  );
}
export function headColors(b: Body): Colors {
  if (b.parts.head.fabricColor !== undefined) {
    const color = b.colors[b.parts.head.fabricColor];
    return [color, color, color, color, b.colors[4]];
  }
  if (option("head", b.parts.head.style)?.pattern) return b.colors;
  const [base, bib, points, accent, pads] = b.colors;
  // A cropped guard pile on the face reveals more of the lighter backing.
  const coat =
    b.marking === 7
      ? hex(rgb(base).map((c, i) => c + [9, 19, 2][i]))
      : b.marking === 8
        ? hex(rgb(base).map((c, i) => c + [13, 13, 9][i]))
        : base;
  return [coat, bib, points, accent, pads];
}
export function choices(f: Family, p: Part) {
  const all = catalog[p];
  const explicit = bodyTypes.get(f)?.defaults?.[p] ?? [];
  return [
    ...new Set([
      ...explicit.filter((id) => all.some((a) => a.id === id)),
      ...all.filter((a) => a.family === f).map((a) => a.id),
      ...all.filter((a) => baseOf(a.family) === baseOf(f)).map((a) => a.id),
      ...all.map((a) => a.id),
    ]),
  ];
}
export const option = (p: Part, id: string) => catalog[p].find((a) => a.id === id)!;
export function profile(b: Body, p: Part, side: Side = 0): Profile {
  const { style, width, length, depth, pile, volume, peak, angle, swing, drape, pitch, turn, paw } =
    b.parts[socket(p, side)];
  const base = option(p, style);
  return {
    ...base,
    ...(base.paw && paw ? { paw: { ...base.paw, ...paw } } : {}),
    length: length ?? base.length,
    pile: pile ?? base.pile,
    width: width ?? base.width,
    depth: depth ?? (width && base.width ? (base.depth * width) / base.width : base.depth),
    volume,
    peak,
    angle,
    swing,
    drape,
    pitch,
    turn,
  };
}
export function partOf(key: Socket) {
  return key.replace(/[LR]$/, "") as Part;
}
export function newBody(family: Family, template?: BodyPreset): Body {
  const custom = bodyTypes.get(family);
  if (!custom) throw Error("Body type is not installed: " + family);
  template ??= custom.starter;
  const parts = {} as Body["parts"];
  for (const k of sockets) {
    const p = partOf(k);
    const a = template?.parts?.[p];
    const style = a?.style ?? choices(family, p)[0];
    if (!style) throw Error("Install a component for " + labels[p].toLowerCase());
    parts[k] = { ...a, style };
  }
  return {
    family,
    parts,
    seed: 0,
    attachments: [],
    stamps: template?.stamps?.map((a) => ({ ...a })) ?? [],
    marking: template?.marking ?? custom.marking ?? 0,
    ...(template?.markingFit ? { markingFit: { ...template.markingFit } } : {}),
    ...(custom?.texture ? { texture: custom.texture } : {}),
    colors: [...(template?.colors ?? custom.colors)],
    face: {
      ears: 0,
      eyes: 0,
      brows: 0,
      muzzle: 0,
      nose: 0,
      mouth: 1,
      fringe: 0,
      cheeks: 0,
      expression: 0,
      iris: "#47898e",
      ...template?.face,
    },
  };
}
export function replacePart(
  b: Body,
  p: Part,
  side: Side,
  link: boolean,
  selection: Selection,
): Body {
  const parts = { ...b.parts, [socket(p, side)]: selection };
  if (link && paired(p)) parts[socket(p, side === 1 ? -1 : 1)] = { ...selection };
  return { ...b, parts };
}
export function setStance(b: Body, stance: NonNullable<Profile["stance"]>) {
  let next = b;
  for (const p of ["thigh", "shin", "foot"] as const) {
    for (const side of [1, -1] as const) {
      if (profile(b, p, side).stance === stance) continue;
      const style = choices(b.family, p).find((id) => option(p, id).stance === stance);
      if (style) next = replacePart(next, p, side, false, { style });
    }
  }
  return next;
}
export const attachmentBudget: Partial<Record<(typeof adornments)[number], number>> = {
  Fan: 3160,
  Fin: 2200,
  Beads: 6530,
  Sail: 4700,
  Fluke: 3450,
  Vaned: 5980,
};
export function validateBody(b: Body) {
  const check = (v: unknown) => {
    if (!v) throw Error("Invalid character component");
  };
  const between = (x: number, min: number, max: number) =>
    Number.isFinite(x) && x >= min && x <= max;
  const idx = (x: number, n: number) => Number.isInteger(x) && between(x, 0, n - 1);
  const color = (v: string) => typeof v === "string" && /^#[a-f0-9]{6}$/i.test(v);
  check(
    b && families.includes(b.family) && idx(b.marking, markings.length) && idx(b.seed, 4294967296),
  );
  check(b.parts && typeof b.parts === "object" && Object.keys(b.parts).length === sockets.length);
  for (const k of sockets) {
    const a = b.parts[k];
    const d = option(partOf(k), a?.style);
    check(d);
    if (a.links !== undefined) check(validLinks(partOf(k), a.links));
    for (const field of ["width", "length", "depth"] as const) {
      const v = a[field];
      if (v !== undefined)
        check(between(v, d[field] * minDimension - 1e-8, d[field] * maxDimension + 1e-8));
    }
    if (a.fabricColor !== undefined) check(idx(a.fabricColor, 5));
    if (a.paw !== undefined) {
      check(d.paw && a.paw && typeof a.paw === "object" && !Array.isArray(a.paw));
      const p = a.paw;
      check(
        Object.keys(p).every((k) =>
          [
            "digits",
            "curl",
            "curls",
            "lengths",
            "padColor",
            "outsole",
            "spread",
            "pads",
            "clawMm",
            "contrast",
            "claw",
          ].includes(k),
        ),
      );
      if (p.digits !== undefined) check(idx(p.digits, 8) && p.digits >= 2);
      if (p.spread !== undefined) check(between(p.spread, 50, 175));
      if (p.pads !== undefined) check(between(p.pads, 0, 145));
      if (p.curl !== undefined) check(between(p.curl, 0, 1.6));
      if (p.curls !== undefined)
        check(
          Array.isArray(p.curls) &&
            p.curls.length <= 7 &&
            p.curls.every((v) => between(v, -1.6, 1.6)),
        );
      if (p.lengths !== undefined)
        check(
          Array.isArray(p.lengths) &&
            p.lengths.length <= 7 &&
            p.lengths.every((v) => between(v, 65, 155)),
        );
      if (p.padColor !== undefined) check(color(p.padColor));
      if (p.outsole !== undefined) check(partOf(k) === "foot" && typeof p.outsole === "boolean");
      if (p.clawMm !== undefined) check(between(p.clawMm, 0, 60));
      if (p.contrast !== undefined) check(idx(p.contrast + 1, 6));
      if (p.claw !== undefined) check(color(p.claw));
    }
    if (a.volume !== undefined) check(between(a.volume, -45, 70));
    if (a.peak !== undefined) check(between(a.peak, 15, 85));
    if (a.angle !== undefined) check(between(a.angle, -45, 75));
    if (a.pitch !== undefined) check(between(a.pitch, -70, 108));
    if (a.turn !== undefined) check(between(a.turn, -160, 160));
    if (a.drape !== undefined) check(between(a.drape, 0, 100));
    if (a.swing !== undefined) check(between(a.swing, -100, 100));
    if (a.pile !== undefined) check(between(a.pile, 0, 120));
  }
  if (b.markingFit !== undefined) {
    const p = b.markingFit;
    check(p && typeof p === "object" && !Array.isArray(p));
    if (p.bib !== undefined) check(between(p.bib, 0, 180));
    if (p.socks !== undefined) check(between(p.socks, 0, 100));
    if (p.scale !== undefined) check(between(p.scale, 45, 210));
    if (p.tail !== undefined)
      check(["match", "solid", "tip", "bands", "rings", "dip", "folds", "brush"].includes(p.tail));
  }
  check(Array.isArray(b.colors) && b.colors.length === channels.length && b.colors.every(color));
  check(b.face && idx(b.face.expression, expressions.length) && color(b.face.iris));
  for (const v of [b.face.cheekDepth, b.face.muzzleDepth, b.face.muzzleWidth])
    if (v !== undefined) check(between(v, -35, 35));
  for (const k of Object.keys(faceOptions) as FaceFeature[])
    if (
      !["teeth", "whiskers", "forehead", "visor", "crown", "ruff"].includes(k) ||
      b.face[k] !== undefined
    )
      check(idx(b.face[k]!, faceOptions[k].length));
  if (b.face.fur !== undefined) check(["pattern", "short", "bare"].includes(b.face.fur));
  for (const [index, set] of [b.face.fit, b.face.left, b.face.right].entries()) {
    if (set === undefined) continue;
    check(set && typeof set === "object" && !Array.isArray(set));
    for (const [key, fit] of Object.entries(set)) {
      check(Object.hasOwn(regions, key) && (!index || dual(key as FaceRegion)));
      check(fit && typeof fit === "object" && !Array.isArray(fit));
      for (const [name, value] of Object.entries(fit)) {
        if (value === undefined) continue;
        if (name === "color" || name === "inner" || name === "patch")
          check(typeof value === "string" && color(value));
        else if (name === "form")
          check(
            dual(key as FaceRegion) &&
              typeof value === "number" &&
              idx(value, faceOptions[key as FaceFeature].length),
          );
        else if (name === "flow") check(napFlows.some((v) => v === value));
        else {
          check(Object.hasOwn(faceLimits, name));
          const [min, max] = faceLimits[name as keyof typeof faceLimits];
          check(typeof value === "number" && between(value, min, max));
        }
      }
    }
  }
  check(Array.isArray(b.attachments) && Array.isArray(b.stamps));
  for (const t of b.stamps)
    check(
      t &&
        parts.includes(t.slot) &&
        textures.get(t.mask)?.kind === "mask" &&
        idx(t.color, channels.length) &&
        between(t.x, 0, 1) &&
        between(t.y, 0, 1) &&
        between(t.width, 0.01, 2) &&
        between(t.height, 0.01, 2) &&
        between(t.angle ?? 0, -180, 180),
    );
  if (b.texture !== undefined) check(textures.get(b.texture)?.kind === "coat");
  let vertices = 0,
    indices = 0;
  for (const a of b.attachments) {
    check(
      a &&
        models.has(a.kind) &&
        between(a.u, -0.5, 0.5) &&
        between(a.v, -0.5, 0.5) &&
        between(a.roll, -180, 180) &&
        between(a.size, 1, 70) &&
        between(a.lift, -4, 16) &&
        color(a.color) &&
        typeof a.flip === "boolean",
    );
    for (const k of ["width", "height", "depth"] as const)
      if (a[k] !== undefined) check(between(a[k], 20, 225));
    for (const k of ["pitch", "yaw"] as const)
      if (a[k] !== undefined) check(between(a[k], -180, 180));
    if (a.bend !== undefined) check(between(a.bend, -100, 100));
    if (a.pair !== undefined) check(typeof a.pair === "boolean");
    if (a.upright !== undefined) check(typeof a.upright === "boolean");
    if (a.trim !== undefined) check(color(a.trim));
    const d = a.support;
    if (d)
      check(
        (d.kind === "head" || d.kind === "paws") &&
          (d.section === undefined ||
            (d.kind === "head" && typeof d.section === "string" && d.section.length <= 270)) &&
          idx(d.index, 393216) &&
          d.index % 3 === 0 &&
          between(d.u, 0, 1) &&
          between(d.v, 0, 1) &&
          d.u + d.v <= 1.000001 &&
          typeof d.key === "string" &&
          d.key.length < 200 &&
          Array.isArray(d.position) &&
          d.position.length === 3 &&
          d.position.every((p) => between(p, -50, 50)),
      );
    const m = models.get(a.kind)!;
    const copies = a.pair ? 2 : 1;
    // Each sewn ring contributes at most six indices per vertex. Count
    // both instances of a paired item against the same draw allocation.
    const extra = m.shape ? (attachmentBudget[m.shape] ?? 2048) : 0;
    // Shape budgets include the post. Raw triangle packs add it here.
    vertices += copies * (m.shape ? extra : m.triangles!.length * 3 + 66);
    indices += copies * (m.shape ? extra * 6 : m.triangles!.length * 3 + 384);
  }
  if (vertices > 65536 || indices > 393216)
    throw Error("These attachments exceed one Whatever mesh. Remove one before adding more.");
}
