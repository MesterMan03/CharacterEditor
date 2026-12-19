import { hex, rgb } from "../math.ts";
import type {
  BodyBase,
  BodyPreset,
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
};
export const catalog = Object.fromEntries(parts.map((p) => [p, [] as Profile[]])) as Record<
  Part,
  Profile[]
>;
export const faceOptions = {
  ears: ["Point", "Round", "Drop", "Long", "Rimmed", "Cub"],
  eyes: ["Oval", "Round", "Almond", "Button", "Inset", "Doll"],
  brows: ["Classic", "Arched", "Soft", "None"],
  muzzle: ["Vixen", "Short", "Puppy", "Long", "Taper", "Feline"],
  nose: ["Velvet", "Button", "Rose"],
  mouth: ["Smile", "Open", "Line", "Frown", "Tongue", "Parted"],
  fringe: ["Sweep", "Tuft", "Split", "None", "Crest"],
  cheeks: ["Flare", "Soft", "Clean", "Brush", "Round"],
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
export type Face = Record<FaceFeature, number> & {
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
] as const;
export type Adornment = string;
// A location belongs to the material of the surface, not a vertex index.
export type Support = {
  // Weights on the head or paws plus a fallback if the surface changes.
  kind: "head" | "paws";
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
] as const;
export const channels = ["Coat", "Bib", "Points", "Accent", "Pads"] as const;
export type Colors = [string, string, string, string, string];
export type Selection = { style: string; width?: number; length?: number; pile?: number };
export type Body = {
  family: Family;
  parts: Record<Socket, Selection>;
  face: Face;
  colors: Colors;
  marking: number;
  texture?: string;
  seed: number;
  stamps: MaskPlacement[];
  attachments: Accessory[];
};
export function headColors(b: Body): Colors {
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
  const { style, width, length, pile } = b.parts[socket(p, side)];
  const base = option(p, style);
  return {
    ...base,
    length: length ?? base.length,
    pile: pile ?? base.pile,
    width: width ?? base.width,
    depth: width && base.width ? (base.depth * width) / base.width : base.depth,
  };
}
export function partOf(key: Socket) {
  return key.replace(/[LR]$/, "") as Part;
}
export function newBody(family: Family, template?: BodyPreset): Body {
  const custom = bodyTypes.get(family);
  if (!custom) throw Error("Body type is not installed: " + family);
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
    ...(custom?.texture ? { texture: custom.texture } : {}),
    colors: [...(template?.colors ?? custom.colors)],
    face: {
      ears: 0,
      eyes: 0,
      brows: 0,
      muzzle: 0,
      nose: 0,
      mouth: 2,
      fringe: 0,
      cheeks: 0,
      expression: 1,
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
    if (a.width !== undefined) check(between(a.width, d.width * 0.65, d.width * 1.4));
    if (a.length !== undefined) check(between(a.length, d.length * 0.65, d.length * 1.4));
    if (a.pile !== undefined) check(between(a.pile, 0, 120));
  }
  check(Array.isArray(b.colors) && b.colors.length === channels.length && b.colors.every(color));
  check(b.face && idx(b.face.expression, expressions.length) && color(b.face.iris));
  for (const v of [b.face.cheekDepth, b.face.muzzleDepth, b.face.muzzleWidth])
    if (v !== undefined) check(between(v, -35, 35));
  for (const k of Object.keys(faceOptions) as FaceFeature[])
    check(idx(b.face[k], faceOptions[k].length));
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
    const d = a.support;
    if (d)
      check(
        (d.kind === "head" || d.kind === "paws") &&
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
    vertices += m.shape ? 2048 : m.triangles!.length * 3;
    indices += m.shape ? 12288 : m.triangles!.length * 3;
  }
  if (vertices > 65536 || indices > 393216)
    throw Error("These attachments exceed one Whatever mesh. Remove one before adding more.");
}
