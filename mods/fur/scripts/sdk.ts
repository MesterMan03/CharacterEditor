import {
  Graphics as G,
  Scene,
  Engine,
  Message,
  Mods,
  type Entity,
  AnimationController,
  Skeleton,
  PoseMath as P,
  Physics,
  BuiltInComponents as C,
  type Point3,
  type Rotation4,
  type AnimationPose,
  type AnimationClip,
  type JointPose,
} from "@whatever-engine/api";

// Character extensions are plain data. Each importer has its own VM, so a
// consumer subscribes to providers and receives both existing and late entries.
// Nothing starts or allocates a scene in a game that only uses attachBakedCoat.
export type BodySlot =
  | "head"
  | "neck"
  | "chest"
  | "waist"
  | "hips"
  | "arm"
  | "forearm"
  | "hand"
  | "thigh"
  | "shin"
  | "foot"
  | "tail";
export type BodyBase = "Human" | "Furry" | "Fursuit";
export type BodyColors = [coat: string, bib: string, points: string, accent: string, pads: string];
export type MaskPlacement = {
  slot: BodySlot;
  mask: string;
  color: number;
  /** Center and size on the front of a part, in normalized local coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
};
/** Digit count excludes the thumb. Spread and pad size are percentages.
 * Contrast is an index in the current palette, or -1 to inherit the sleeve. */
export type PawFit = {
  digits?: number;
  /** Finger flexion from 0 (open) to 1.6 (cupped). */
  curl?: number;
  /** Per-finger offsets from the shared curl, starting next to the thumb. */
  curls?: number[];
  /** Finger or toe lengths in percent of the original cut. */
  lengths?: number[];
  /** Leave unset to follow the fifth palette color. */
  padColor?: string;
  /** A continuous outdoor sole with an inset tread under the toe pads. */
  outsole?: boolean;
  spread?: number;
  pads?: number;
  clawMm?: number;
  contrast?: number;
  claw?: string;
};
export type PatternFit = {
  bib?: number;
  socks?: number;
  scale?: number;
  tail?: "match" | "solid" | "tip" | "bands" | "rings" | "dip" | "folds" | "brush";
};
export type BodySelection = {
  /** Optional proximal-to-distal section overrides. Angles in degrees, sizes in percent. */
  links?: Partial<Record<"bend" | "sway" | "roll" | "length" | "width" | "depth", number>>[];
  /** Optional solid fabric palette slot below brush paint. */
  fabricColor?: number;
  paw?: PawFit;
  style: string;
  width?: number;
  depth?: number;
  length?: number;
  pile?: number;
  /** Local cross-section adjustment in percent, centered at peak % of the segment. */
  volume?: number;
  peak?: number;
  /** Degrees from the starting pose, for arms and tails. */
  angle?: number;
  swing?: number;
  /** Gravity along the tail, in percent. Keep its tip above the soles. */
  drape?: number;
  /** Shoulder, elbow or wrist flexion, plus wrist or foot yaw, in degrees. */
  pitch?: number;
  turn?: number;
};
/** Head inserts share the same controls as procedural face parts. Distances
 * are millimetres. Paired X and roll point outwards on each side. */
export type FaceRegion =
  | "visor"
  | "eyes"
  | "brows"
  | "ears"
  | "cheeks"
  | "muzzle"
  | "nose"
  | "mouth"
  | "tongue"
  | "fringe"
  | "crown"
  | "ruff"
  | "forehead"
  | "teeth"
  | "whiskers";
export type FaceFit = {
  width?: number;
  height?: number;
  depth?: number;
  x?: number;
  y?: number;
  z?: number;
  roll?: number;
  pitch?: number;
  yaw?: number;
  taper?: number;
  curve?: number;
  color?: string;
  /** Foam relief above the underlying skull in millimetres. */
  padding?: number;
  /** Preserve the original cut when trying another starting coat. */
  pile?: number;
  shortPile?: number;
  barePile?: number;
  flow?: "pattern" | "down" | "out" | "up" | "back";
  /** Display cell pitch in mm. */
  pixel?: number;
  hood?: number;
  lid?: number;
  slant?: number;
  pupil?: number;
  slit?: number;
  lashes?: number;
  lash?: number;
  irisSize?: number;
  gazeX?: number;
  gazeY?: number;
  /** Optional independent style on a paired feature. */
  form?: number;
  /** Ear flexion and the point where it starts. */
  fold?: number;
  hinge?: number;
  inner?: string;
  /** Color and placement of a contrasting fabric inset. */
  patch?: string;
  coverage?: number;
};
export type FaceAdjustments = {
  crown?: number;
  ruff?: number;
  teeth?: number;
  whiskers?: number;
  forehead?: number;
  visor?: number;
  fit?: Partial<Record<FaceRegion, FaceFit>>;
  left?: Partial<Record<FaceRegion, FaceFit>>;
  right?: Partial<Record<FaceRegion, FaceFit>>;
  fur?: "pattern" | "short" | "bare";
};
export type BodyPreset = {
  /** Optional local asset stem under assets/previews. */
  portrait?: string;
  description?: string;
  /** A complete editable character file for a starter with sculpt or grooming. */
  project?: string;
  id: string;
  name: string;
  parts?: Partial<Record<BodySlot, BodySelection>>;
  markingFit?: PatternFit;
  colors?: BodyColors;
  marking?: number;
  stamps?: MaskPlacement[];
  face?: Partial<
    Record<
      "ears" | "eyes" | "brows" | "muzzle" | "nose" | "mouth" | "fringe" | "cheeks" | "expression",
      number
    >
  > &
    FaceAdjustments & {
      iris?: string;
      cheekDepth?: number;
      muzzleDepth?: number;
      muzzleWidth?: number;
    };
};
export type BodyTypeDefinition = {
  portrait?: string;
  id: string;
  name: string;
  description: string;
  base: BodyBase;
  order?: number;
  /** Reusable base proportions before any named example is chosen. */
  starter?: BodyPreset;
  examples?: BodyPreset[];
  /** Coordinated sets of coat, bib, points, accent and pad colors for Shuffle. */
  palettes?: BodyColors[];
  colors: BodyColors;
  marking?: number;
  texture?: string;
  /** Ordered component IDs per socket. Omitted sockets inherit the base family. */
  defaults?: Partial<Record<BodySlot, string[]>>;
};
/** A shaped insert for a suit. One insert can have several fabric panels.
 * Coordinates are thousandths of the head's half-extents, referred to its
 * centre. A point is [x,y,z,channel,rgb,combX,combY,combZ]. Channel -1
 * keeps RGB, 0..4 tint it by the ratio of the current to the reference
 * palette. The comb vector gives both direction and pile length in mm.
 * Lenses instead store local UV in 1/64 iris radii and a reserved zero.
 */
export type SuitPanel = {
  role:
    | "cheek"
    | "lens"
    | "temple"
    | "ear"
    | "forehead"
    | "crown"
    | "bridge"
    | "upper"
    | "jaw"
    | "nose"
    | "tongue"
    | "lining"
    | "brow"
    | "collar";
  points: number[];
  indices: number[];
  mirror?: boolean;
  fabric?: "pile" | "velvet" | "matte";
};
export type SuitPattern = {
  palette: BodyColors;
  styles: Partial<
    Record<
      "ears" | "eyes" | "brows" | "muzzle" | "nose" | "mouth" | "fringe" | "cheeks" | "expression",
      number
    >
  >;
  panels: SuitPanel[];
};
export type BodyComponent = {
  id: string;
  name: string;
  family: string;
  slot: BodySlot;
  width: number;
  length: number;
  depth: number;
  pile: number;
  stance?: "plantigrade" | "digitigrade";
  bias?: number;
  bend?: number;
  end?: number;
  /** Cross sections in root-to-tip order. Radius multipliers and center offsets in cm. */
  sections?: [at: number, width: number, depth: number, lateralCm: number, forwardCm: number][];
  /** Torso foam. Squareness in percent, front and rear pads and centre dart
   * as percentages of the panel depth. A negative rear value draws in the back. */
  contour?: [square: number, front: number, back: number, dart: number];
  texture?: string;
  pattern?: SuitPattern;
  /** Omit kind for the fitted, curled mitt or four-toed slipper. */
  paw?: PawFit & {
    kind?: "round" | "tapered" | "split" | "fan" | "web";
    claw: string;
    clawMm: number;
  };
  /** Optional xyz cage offsets per control in thousandths of the part's
   * width, length and depth. Mirrored parts use the positive-X order.
   * Shared edge controls are blended with the neighbouring pattern.
   */
  sculpt?: number[];
  /** Optional guide combs in mm, one xyz triplet per control, +Y up.
   * A different pile length scales the comb, preserving its lean. */
  groom?: number[];
  /** Optional per-chart local groom. Each 8x8 grid stores four base64
   * digits per cell in row order. Decode the indices as (x-32)*2 mm
   * across the comb, y*2 mm of lift, (z-6)*3 mm along it and a/63
   * cavity visibility. Comb data is independent of the dye layer. */
  guideMap?: string[];
  /** A removable undercoat pattern, in the part's own chart order.
   * Each chart is a palette index 0..4, or an 8 by 8 row-major mask.
   * Mirrored limbs reflect the chart automatically. */
  lining?: { marking: number; charts: string[] };
};
export type CoatTexture = {
  id: string;
  name: string;
  kind: "mask" | "coat";
  /** Indexed pixels, one hex digit per texel, top row first. For a mask 0..f is opacity. */
  rows: string[];
  palette?: string[];
  repeat?: number;
};
export type BodyAttachment = {
  id: string;
  name: string;
  size: number;
  color: string;
  /** A built-in construction primitive or an indexed mesh supplied below. */
  shape?:
    | "Bow"
    | "Blossom"
    | "Star"
    | "Heart"
    | "Wing"
    | "Antler"
    | "Horn"
    | "Bell"
    | "Sprout"
    | "Tuft"
    | "Moon"
    | "Feather"
    | "Spiral"
    | "Antenna"
    | "Feelers"
    | "Fan"
    | "Fin"
    | "Glasses"
    | "Beads"
    | "Ring"
    | "Port"
    | "Plate"
    | "Flare"
    | "Sail"
    | "Spine"
    | "Sweep"
    | "Spur"
    | "Fluke"
    | "Ridge"
    | "Rod"
    | "Vaned"
    | "Sickle"
    | "Fork"
    | "Branch";
  /** Local xyz in units of size. +Y up, +Z away from the surface. Face color is optional. */
  vertices?: [number, number, number][];
  triangles?: [number, number, number, string?][];
};
export type CharacterPack = {
  bodyTypes: BodyTypeDefinition[];
  components: BodyComponent[];
  textures: CoatTexture[];
  attachments: BodyAttachment[];
};
const libraryTopic = "fur:character-library/1";
const localPack: CharacterPack = { bodyTypes: [], components: [], textures: [], attachments: [] };
const followers = new Set<string>();
let dirty = false,
  packDepth = 0;
function publish() {
  if (!packDepth && dirty) {
    for (const id of followers) publishPack(id);
    dirty = false;
  }
}
function publishPack(id: string) {
  Message.notify(id, { topic: libraryTopic, pack: JSON.stringify(localPack) });
}
function registerEntry<T extends { id: string }>(list: T[], data: T) {
  if (!/^[a-z][a-z0-9_-]{0,47}$/.test(data.id) || list.some((entry) => entry.id === data.id))
    throw Error("Invalid or duplicate character extension ID: " + data.id);
  list.push(JSON.parse(JSON.stringify(data)));
  dirty = true;
  publish();
}
// Listen at module load, including providers that register on a later tick.
// A dormant consumer never sends anything and owns no graphics resources.
Message.onNotification(({ message, sourceModId }) => {
  if (message === libraryTopic) {
    followers.add(sourceModId);
    if (
      localPack.bodyTypes.length ||
      localPack.components.length ||
      localPack.textures.length ||
      localPack.attachments.length
    )
      publishPack(sourceModId);
  } else if (message === libraryTopic + "/leave") followers.delete(sourceModId);
});
export function registerComponent(data: BodyComponent) {
  registerEntry(localPack.components, data);
}
export function registerBodyType(data: BodyTypeDefinition) {
  registerEntry(localPack.bodyTypes, data);
}
export function registerTexture(data: CoatTexture) {
  registerEntry(localPack.textures, data);
}
export function registerAttachment(data: BodyAttachment) {
  registerEntry(localPack.attachments, data);
}
export function registerCharacterPack(data: CharacterPack) {
  const old = [
    localPack.textures.length,
    localPack.components.length,
    localPack.bodyTypes.length,
    localPack.attachments.length,
  ];
  packDepth++;
  try {
    for (const t of data.textures) registerTexture(t);
    for (const c of data.components) registerComponent(c);
    for (const b of data.bodyTypes) registerBodyType(b);
    for (const a of data.attachments) registerAttachment(a);
  } catch (error) {
    [
      localPack.textures.length,
      localPack.components.length,
      localPack.bodyTypes.length,
      localPack.attachments.length,
    ] = old;
    dirty = false;
    throw error;
  } finally {
    packDepth--;
    publish();
  }
}

/** Call at init or later. The engine supplies the namespace, never the provider's payload. */
export function watchCharacterLibrary(receive: (provider: string, pack: CharacterPack) => void) {
  const peers = Mods.all()
    .filter((m) => Object.hasOwn(m.dependencies, "fur") && (m.script?.client || m.script?.entry))
    .map((m) => m.id);
  const stop = Message.onNotification(({ sourceModId, message }) => {
    if (
      !peers.includes(sourceModId) ||
      !message ||
      typeof message !== "object" ||
      !("topic" in message) ||
      message.topic !== libraryTopic ||
      !("pack" in message) ||
      typeof message.pack !== "string"
    )
      return;
    try {
      receive(sourceModId, JSON.parse(message.pack));
    } catch (error) {
      Engine.log("warn", "Ignored character content from " + sourceModId + ": " + String(error));
    }
  });
  for (const id of peers) Message.notify(id, libraryTopic);
  return () => {
    stop();
    for (const id of peers) Message.notify(id, libraryTopic + "/leave");
  };
}

// Width in physical pixels, effective guides, curve segments, width multiplier.
// Adjacent anchors share the same fibers. Only submission sizes are quantized.
const levels = [
  [28, 0, 2, 4.2],
  [60, 2048, 2, 4.2],
  [96, 6144, 2.5, 3.6],
  [144, 12288, 3, 2.8],
  [220, 24576, 3.6, 2.1],
  [320, 40960, 4.2, 1.58],
  [460, 65536, 5, 1.26],
  [650, 98304, 6, 1.07],
  [880, 131072, 9, 1],
  [1200, 131072, 13, 1],
];
function ramp(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
export function distant(span: number, _previous = false) {
  return span <= levels[0][0];
}

// At shallow angles even a short pile has a distinct silhouette.
export function coatLod(span: number, mesh = true, grazing = 0, lengthRatio = 1) {
  // Bound the extra pixels so detail stays monotone even for very long coats.
  const extra =
    Math.min(span, 145) *
    (1 - ramp(145, 650, span)) *
    (0.48 * grazing * grazing + Math.min(0.7, Math.max(0, lengthRatio - 1) * 0.35));
  const p = Math.max(mesh ? 28 : 96, span + extra);
  let i = 1;
  while (i < levels.length - 1 && p > levels[i][0]) ++i;
  const a = levels[i - 1],
    b = levels[i];
  const t = Math.min(1, (p - a[0]) / (b[0] - a[0]));
  const lerp = (j: number) => a[j] + (b[j] - a[j]) * t;
  const guides = lerp(1),
    segments = lerp(2);
  return {
    n: Math.ceil(guides / 4096) * 4096,
    guides,
    segments,
    steps: Math.ceil(segments),
    widthScale: lerp(3),
    meshMix: mesh ? 1 - ramp(58, 155, p) : 0,
    far: guides === 0,
  };
}

// Find a common screen scale that fits the submitted block budget. Solving
// against rounded costs prevents equal-size actors trading places at a cutoff.
// No actor needs frame history, so reversing the camera retraces the same LOD.
export function planCoats(
  spans: readonly number[],
  _previous: readonly boolean[] = [],
  budget = 131072,
) {
  if (!Number.isSafeInteger(budget) || budget < 0) throw Error("Invalid crowd budget");
  const widths = spans.map((s) => (s > 0 && Number.isFinite(s) ? s : 0));
  function fits(scale: number) {
    let used = 0;
    for (const width of widths) {
      used += coatLod(width * scale).n;
      if (used > budget) return false;
    }
    return true;
  }
  let scale = 1;
  if (!fits(1)) {
    let upper = 1;
    scale = 0;
    for (let i = 0; i < 18; i++) {
      const mid = (scale + upper) / 2;
      if (fits(mid)) scale = mid;
      else upper = mid;
    }
  }
  return widths.map((span) => ({ ...coatLod(span * scale), span, visible: span > 0 }));
}

// Return fractional density. The shader tapers only the last child lane.
export function amplification(span: number, limit = 8, motion = 0) {
  const target = Math.min(limit, Math.max(1, (span / 860) ** 2));
  return target - motion * Math.max(0, target - 2);
}

// LOD is expressed per unit of area. Scale the progressive prefix before
// optional close-up fluff, preserving the budget for physical roots first.
export function surfaceDetail(population: number, guideCount: number, requested: Detail) {
  const block = Math.min(4096, Math.max(1, Math.ceil(population / 32)));
  const fraction = Math.min(1, (requested.guides ?? requested.n ?? guideCount) / guideCount);
  const guides = population * fraction;
  const n = Math.min(population, Math.ceil(guides / block) * block);
  // Leave room in the PNG pass for the backing mesh. Prefer shorter strips
  // to dropping physical roots when the per-pass vertex budget is tight.
  const vertexBudget = (32 << 20) - 147456;
  const perStrand = Math.floor(vertexBudget / (2 * Math.max(n, 1)));
  const steps = Math.min(requested.steps ?? 9, perStrand - 1);
  // Reserve for the entire near LOD when deriving the fluff ceiling. Zooming
  // past a segment threshold must never abruptly remove a whole child lane.
  const near = Math.max(population, 1);
  const extra = Math.max(0, Math.floor((vertexBudget / (2 * near) - 14) / 6));
  const densityCopies = Math.min(
    requested.densityCopies ?? requested.copies ?? 1,
    1 + extra,
    Math.floor(2097152 / near),
  );
  return {
    n,
    guides,
    block,
    steps,
    segments: Math.min(steps, requested.segments ?? steps),
    copies: Math.ceil(densityCopies),
    densityCopies,
  };
}

export type FiberMaterial = (
  | {
      lengthMm: number;
      diameterUm: number;
      tipUm: number;
      /** Nominal density in fibers per square metre of authored surface. */
      guides: number;
    }
  | {
      // Existing packaged coats use the original relative sizes.
      side: number;
      length: number;
      thickness: number;
      density: number;
      taper: number;
    }
) & {
  exposure: number;
  shadow: number;
  sheen: number;
  rough: number;
  trans: number;
  variation: number;
  /** Blend from round filaments toward flat, tapered fleece locks. */
  bundle?: number;
};
export function dimensions(m: FiberMaterial, count: number) {
  if ("lengthMm" in m)
    return {
      scale: m.lengthMm / 25000,
      width: m.diameterUm * 1e-6,
      density: m.guides / count,
      taper: 1 - m.tipUm / m.diameterUm,
    };
  return {
    scale: m.length / (1000 * m.side),
    width: 0.00106 * m.thickness * 0.01 * (25 / m.side) ** 0.44,
    density: m.density * 0.01,
    taper: m.taper * 0.01,
  };
}
export interface CoatData {
  fiber: Float32Array; // twenty floats per root in mesh-local space
  colors: Uint8Array; // 32 RGBA samples per shaft
  order: Uint32Array; // progressive LOD draw order
  material: FiberMaterial;
}
export interface Detail {
  block?: number;
  n?: number;
  guides?: number;
  segments?: number;
  meshMix?: number;
  densityCopies?: number;
  visibleGuides?: number;
  aggressive?: boolean;
  far?: boolean;
  visible?: boolean;
  copies?: number;
  steps?: number;
  span?: number;
  widthScale?: number;
  solo?: number;
  tip?: number;
  inspectMm?: number;
}
type Vec = readonly number[];
function dot(a: Vec, b: Vec) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function unit(a: Vec) {
  const k = Math.hypot(...a) || 1;
  return a.map((v) => v / k);
}
function cross(a: Vec, b: Vec) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function basis([x, y, z, w]: Vec) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  ];
}

// Both maps use the same light-space footprint. Each pair occupies 8 MiB.
export const shadowSize = 1024;

export function ribbonPipeline(
  vertex: string,
  fragment: string,
  bindings: G.BindingType[],
  additive = false,
) {
  return G.createPipeline({
    shader: "fur://shaders/coat.wgsl",
    vertex,
    fragment,
    bindings,
    topology: "triangle-strip",
    blend: additive ? "add" : "opaque",
    depthCompare: "less-equal",
    buffers: vertex.startsWith("shadow")
      ? [
          {
            stride: 4,
            stepMode: "instance",
            attributes: [{ location: 0, offset: 0, format: "uint32" }],
          },
        ]
      : [],
  });
}

// The second strip range starts at vertex 32. Group all children of a guide
// together for depth rejection and cache locality. Split at the engine's
// per-draw vertex budget without changing the GPU instance index.
export function coatDraws(
  pipeline: G.Pipeline,
  bindings: G.Binding[],
  ids: G.Buffer,
  n: number,
  steps: number,
  copies: number,
): G.Draw[] {
  if (
    !Number.isInteger(copies) ||
    copies < 1 ||
    copies > 16 ||
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > 15 ||
    !Number.isInteger(n) ||
    n < 0 ||
    n * copies > 2097152
  )
    throw Error("Invalid fiber detail");
  if (!n) return [];
  const draws: G.Draw[] = [];
  const streams = [...bindings.slice(0, 6), ids, ...bindings.slice(6)];
  const childSteps = Math.min(steps, 5);
  const vertices = n * 2 * (steps + 1 + (copies - 1) * (childSteps + 1));
  if (vertices > 32 << 20) throw Error("Fiber pass exceeds vertex budget");
  for (const children of [false, true]) {
    const vertexCount = 2 * ((children ? childSteps : steps) + 1);
    const total = children ? n * (copies - 1) : n;
    const limit = Math.floor((16 << 20) / vertexCount);
    for (let first = 0; first < total; first += limit)
      draws.push({
        pipeline,
        bindings: streams,
        firstVertex: children ? 32 : 0,
        vertexCount,
        firstInstance: first,
        instanceCount: Math.min(total - first, limit),
      });
  }
  return draws;
}

export function coatShadows(
  frame: G.Buffer,
  roots: G.Buffer,
  anchors: G.Buffer,
  dye: G.Buffer,
  ids: G.Buffer,
) {
  const light = ribbonPipeline("shadow", "depthOnly", ["uniform", "storage", "storage"]);
  const accumulate = ribbonPipeline(
    "shadowMass",
    "accumulateMass",
    ["uniform", "storage", "storage", "storage", "depth"],
    true,
  );
  const size = { width: shadowSize, height: shadowSize };
  const depth = G.createRenderTarget({ ...size, format: "depth32float" });
  const opacity = G.createRenderTarget({ ...size, format: "rgba8unorm" });
  const front = G.createRenderPass({ depth, update: "manual", draws: [] });
  const layers = G.createRenderPass({ color: opacity, update: "manual", draws: [] });
  let shape = "",
    state = "",
    enabled = true;
  function visible(value: boolean) {
    if (value === enabled) return;
    front.setEnabled(value);
    layers.setEnabled(value);
    enabled = value;
    if (!value) state = "";
  }
  function update(n: number, segments: number, key: string, active: boolean) {
    visible(active);
    if (!active) return;
    const next = [n, segments].join();
    if (shape !== next) {
      const draw = { buffers: [ids], vertexCount: (segments + 1) * 2, instanceCount: n };
      front.setDraws([{ ...draw, pipeline: light, bindings: [frame, roots, anchors] }]);
      layers.setDraws([
        { ...draw, pipeline: accumulate, bindings: [frame, roots, anchors, dye, depth] },
      ]);
      shape = next;
    } else if (state !== key) {
      front.invalidate();
      layers.invalidate();
    }
    state = key;
  }
  function destroy() {
    for (const r of [layers, front, opacity, depth, accumulate, light]) r.destroy();
  }
  return { depth, opacity, visible, update, destroy };
}

// GPU storage is owned by the importing game. An editor can populate it incrementally.
// Short combed pile on secondary meshes. In the distance the original
// colored geometry stays visible with no strand draw. At close range the
// GPU grows a stable prefix of triangular fibers in the authored direction.
export type PileData = {
  area: number;
  detailed?: number;
  data: Float32Array | string;
  words?: number;
};
function detailPile(transform: G.Buffer) {
  const world = G.createPipeline({
    shader: "fur://shaders/character.wgsl",
    vertex: "worldPile",
    fragment: "fs_main",
    bindings: ["uniform", "uniform", "storage"],
    cull: "none",
    depthCompare: "less-equal",
  });
  const pass = G.createRenderPass({ draws: [] });
  const frame = G.createBuffer({ size: 32 });
  let print: G.Pipeline | undefined;
  let stream: G.Buffer | undefined,
    capacity = 0,
    area = 0,
    previous = 0,
    scale = "";
  let detailed = 0,
    previousDetail = 0;
  function set(input: PileData) {
    detailed = input.detailed ?? 0;
    const { data } = input;
    const words = typeof data === "string" ? (input.words ?? 0) : data.length;
    if (
      !Number.isInteger(words) ||
      words < 49152 ||
      words > 2 * 49152 + 131072 * 8 + 65536 * (4 * 41 + 3) ||
      !(detailed >= 0 && detailed <= 1) ||
      (detailed > 0 && words < 98304) ||
      !(input.area > 0) ||
      !Number.isFinite(input.area)
    )
      throw Error("Invalid pile surface");
    const size =
      typeof data === "string"
        ? words
        : Math.max(capacity, 49152 + 131072 * 8, Math.ceil(words / 131072) * 131072);
    if (!stream || capacity !== size) {
      if (previous) pass.setDraws([]);
      previous = 0;
      stream?.destroy();
      stream = G.createBuffer({ size: size * 4 });
      capacity = size;
    }
    if (typeof data === "string") stream.loadAsset(data);
    else stream.write(data);
    area = input.area;
  }
  function count(span: number) {
    if (span <= 100) return 0;
    return Math.floor(Math.min(287000, area * span * span * 0.51) * ramp(100, 288, span));
  }
  function batches(n: number) {
    const split = Math.round(n * detailed);
    return [
      { firstVertex: 0, vertexCount: 3, instanceCount: n - split },
      { firstVertex: 3, vertexCount: 48, instanceCount: split },
    ].filter((b) => b.instanceCount);
  }
  function update(span: number, params: number[] = []) {
    const n = count(span);
    const values = [span, ...params];
    const key = values.join();
    if (n && key !== scale) {
      scale = key;
      frame.write(new Float32Array(values));
    }
    if (n !== previous || previousDetail !== detailed) {
      pass.setDraws(
        batches(n).map((draw) => ({
          pipeline: world,
          bindings: [frame, transform, stream!],
          ...draw,
        })),
      );
      previousDetail = detailed;
      previous = n;
    }
  }
  function photo(frame: G.Buffer, span: number, depth: G.RenderTarget): G.Draw[] {
    const n = count(span);
    if (!n) return [];
    print ??= G.createPipeline({
      shader: "fur://shaders/character.wgsl",
      vertex: "printPile",
      fragment: "printShade",
      bindings: ["uniform", "depth", "storage"],
      cull: "none",
      depthCompare: "less-equal",
    });
    return batches(n).map((draw) => ({
      pipeline: print!,
      bindings: [frame, depth, stream!],
      ...draw,
    }));
  }
  return {
    set,
    update,
    photo,
    destroy() {
      for (const resource of [pass, print, world, frame, stream]) resource?.destroy();
    },
  };
}
export function allocateCoat(count: number, capacity = count, maxVertices = 0, packedWords = 0) {
  if (!Number.isSafeInteger(count) || count < 1) throw Error("Invalid strand count");
  if (!Number.isSafeInteger(capacity) || capacity < count) throw Error("Invalid instance capacity");
  const buffer = (size: number) => G.createBuffer({ size });
  const roots = buffer(count * 80),
    dye = buffer(count * 128),
    ids = buffer(capacity * 4);
  const frame = buffer(320),
    transform = buffer(64);
  // Bind a single unused record for legacy flat coats. Only a deformable
  // surface allocates per-guide frames or a manual compute pass.
  const anchors = buffer(maxVertices || packedWords ? count * 64 : 64);
  function createAttachment() {
    const grid = buffer(32),
      vertices = buffer(packedWords * 4 || maxVertices * 48);
    const pipeline = G.createComputePipeline({
      shader: "fur://shaders/anchor.wgsl",
      entry: "anchor",
      bindings: ["uniform", "storage", "storage", "writeStorage"],
    });
    const pass = G.createComputePass({
      pipeline,
      bindings: [grid, vertices, roots, anchors],
      groups: [Math.ceil(count / 64), 1, 1],
      enabled: false,
      update: "manual",
    });
    return {
      pass,
      grid,
      vertices,
      destroy() {
        for (const resource of [pass, pipeline, vertices, grid]) resource.destroy();
      },
    };
  }
  const attachment = maxVertices || packedWords ? createAttachment() : undefined;
  let bound = false,
    extent = 1,
    revisionGrid = 0;
  const params = new Uint32Array(8);
  let lastAnchor = "";
  function prepareSurface(m: FiberMaterial, revision = 0) {
    if (!bound || !attachment) return;
    const { scale } = dimensions(m, count);
    const key = [revisionGrid, scale, revision].join();
    if (key === lastAnchor) return;
    new Float32Array(params.buffer)[4] = scale;
    attachment.grid.write(params);
    attachment.pass.invalidate();
    lastAnchor = key;
  }
  function setSurface(
    data?: Float32Array | string,
    columns = 0,
    rows = 0,
    closed = false,
    radius = 1,
    packed = false,
  ) {
    if (data === undefined) {
      if (bound) {
        attachment!.pass.setEnabled(false);
        bound = false;
        extent = 1;
        revisionGrid++;
      }
      return;
    }
    const stride = columns + Number(!closed);
    const size = stride * (rows + 1);
    if (
      !attachment ||
      !Number.isInteger(columns) ||
      columns < 3 ||
      !Number.isInteger(rows) ||
      rows < 1 ||
      !Number.isFinite(radius) ||
      radius <= 0 ||
      (packed
        ? !packedWords ||
          (typeof data !== "string" && (data.length > packedWords || data.length < 4))
        : size > maxVertices ||
          (typeof data === "string" ? size !== maxVertices : data.length !== size * 12))
    )
      throw Error("Invalid sheet grid");
    params.set([columns, rows, packed ? 0 : stride, count]);
    if (typeof data === "string") attachment.vertices.loadAsset(data);
    else attachment.vertices.write(data);
    if (!bound) attachment.pass.setEnabled(true);
    attachment.pass.invalidate();
    bound = true;
    extent = 1 / Math.max(1, radius + 0.22);
    revisionGrid++;
  }
  const shadow = coatShadows(frame, roots, anchors, dye, ids);
  const world = ribbonPipeline("worldStrand", "worldShade", [
    "uniform",
    "storage",
    "storage",
    "storage",
    "depth",
    "texture",
    "storage",
    "uniform",
  ]);
  const main = G.createRenderPass({ draws: [] });
  let pile: ReturnType<typeof detailPile> | undefined;
  let piled = false;
  function setPile(input?: PileData) {
    piled = !!input;
    if (input) (pile ??= detailPile(transform)).set(input);
    else pile?.update(0);
  }
  function printPile(frame: G.Buffer, span: number, depth: G.RenderTarget) {
    return piled ? pile!.photo(frame, span, depth) : [];
  }
  let lastShape = "",
    lastPose = "",
    lastFrame = "",
    enabled = true;
  function visible(value: boolean) {
    if (value !== enabled) {
      main.setEnabled(value);
      if (!value) {
        shadow.visible(false);
        pile?.update(0);
      }
      enabled = value;
    }
  }
  function update(entity: Entity, m: FiberMaterial, options: Detail = {}, revision = 0) {
    if (!entity.exists || options.visible === false) {
      visible(false);
      return;
    }
    const pose = entity.getComponent("core:world_transform");
    const eye = Engine.getMainCamera()?.getComponent("core:world_transform");
    if (
      !pose ||
      !eye ||
      !entity.getComponent("core:entity")?.active ||
      !entity.hasComponent("core:mesh_renderer")
    ) {
      visible(false);
      return;
    }
    visible(true);
    const {
      n = count,
      visibleGuides = n,
      copies = 1,
      densityCopies = copies,
      guides = n,
      steps = 9,
      segments: resolution = steps,
      span = 1000,
      widthScale = 1,
      solo = 0,
      tip = 1,
    } = options;
    if (visibleGuides > n || n > capacity || n < 1 || !Number.isInteger(n))
      throw Error("Invalid guide prefix");
    const d = dimensions(m, count);
    if (piled)
      pile!.update(span, [
        d.scale * 1000,
        d.density,
        solo,
        options.inspectMm ?? 0,
        d.width / 0.00398,
        d.taper,
        (m.bundle ?? 0) * 0.01,
      ]);
    const axes = basis(pose.rotation);
    const matrix = [
      ...axes.flatMap((a, i) => [...a.map((x) => x * pose.scale[i]), 0]),
      ...pose.position,
      1,
    ];
    if (matrix.join() !== lastPose) {
      transform.write(new Float32Array(matrix));
      lastPose = matrix.join();
    }
    const view = unit(eye.position.map((v, i) => v - pose.position[i]));
    const sun = Scene.query({ light: "core:directional_light" })[0]?.light;
    const direction = sun?.direction ?? [0, 1, 0];
    const key = unit(axes.map((a) => dot(a, direction)));
    const right = unit(cross(Math.abs(key[1]) > 0.999 ? [1, 0, 0] : [0, 1, 0], key));
    const up = cross(key, right);
    prepareSurface(m, revision);
    const length = d.scale,
      width = d.width * widthScale;
    const segments = 4;
    const u = [
      1,
      0,
      0,
      span,
      0,
      1,
      0,
      steps,
      ...view,
      solo,
      ...right,
      tip,
      ...up,
      length,
      ...key,
      d.density,
      1,
      1,
      1,
      d.taper,
      0,
      0,
      0,
      width,
      0,
      0,
      0,
      2 ** (m.exposure / 100),
      1,
      1,
      0,
      0,
      0,
      0,
      0,
      m.shadow * 0.01,
      m.sheen * 0.01,
      m.rough * 0.01,
      m.trans * 0.01,
      m.variation * 0.01,
      shadowSize / 2,
      segments,
      copies,
      densityCopies ** -0.32,
      guides,
      resolution,
      densityCopies,
      n,
      +bound,
      extent,
      (options.inspectMm ?? 0) * 0.001,
      options.block ?? 4096,
      // Local lights for offscreen views come from the studio only.
      ...new Array<number>(18).fill(0),
      (m.bundle ?? 0) * 0.01,
      0,
    ];
    const state = u.join();
    if (state !== lastFrame) {
      frame.write(new Float32Array(u));
      lastFrame = state;
    }
    const shape = [visibleGuides, steps, copies].join();
    const shadowKey = [
      ...key,
      guides,
      revision,
      revisionGrid,
      options.block,
      length,
      width,
      d.density,
      d.taper,
      options.inspectMm,
      solo,
      tip,
    ].join();
    shadow.update(n, segments, shadowKey, m.shadow > 0);
    if (shape !== lastShape) {
      main.setDraws(
        coatDraws(
          world,
          [frame, roots, anchors, dye, shadow.depth, shadow.opacity, transform],
          ids,
          visibleGuides,
          steps,
          copies,
        ),
      );
      lastShape = shape;
    }
  }
  function destroy() {
    pile?.destroy();
    const resources = [
      main,
      shadow,
      world,
      frame,
      transform,
      ...(attachment ? [attachment] : []),
      anchors,
      roots,
      dye,
      ids,
    ];
    for (const resource of resources) resource.destroy();
  }
  return {
    roots,
    anchors,
    dye,
    ids,
    setSurface,
    setPile,
    printPile,
    prepareSurface,
    update,
    visible,
    destroy,
    get sheet() {
      return [+bound, extent] as const;
    },
    get surfaceRevision() {
      return revisionGrid;
    },
  };
}

// Call update on ticks so the attachment follows the mesh hierarchy and the active camera.
export function attachCoat(entity: Entity, data: CoatData) {
  const count = data.order.length;
  if (
    data.fiber.length !== count * 20 ||
    data.colors.length !== count * 128 ||
    data.order.some((i) => i >= count)
  )
    throw Error("Inconsistent coat buffers");
  const gpu = allocateCoat(count);
  gpu.roots.write(data.fiber);
  gpu.dye.write(data.colors);
  gpu.ids.write(data.order);
  const update = (detail?: Detail) => gpu.update(entity, data.material, detail);
  update();
  return { update, destroy: gpu.destroy };
}

export interface BakedCoat {
  version: number;
  surfaceWords?: number;
  character?: boolean;
  pile?: { area: number; words: number; detailed?: number };
  sheet?: {
    columns: number;
    rows: number;
    closed: boolean;
    radius: number;
    packedWords?: number;
    population?: number;
  };
  count: number;
  material: FiberMaterial;
}

// The batch owns one map, irrespective of character count. Matrices are
// column-major affine transforms with nonzero scales, in world space.
export function distantBatch(surface: string | Uint32Array, capacity: number) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw Error("Invalid batch capacity");
  const atlas = G.createBuffer({ size: 10880 * 4 });
  function setSurface(source: string | Uint32Array) {
    if (typeof source === "string") atlas.loadAsset(source);
    else {
      if (source.byteLength !== atlas.size) throw Error("Invalid surface map");
      atlas.write(source);
    }
  }
  try {
    setSurface(surface);
  } catch (error) {
    atlas.destroy();
    throw error;
  }
  const poses = G.createBuffer({ size: capacity * 64 });
  const material = G.createBuffer({ size: 16 });
  const pipeline = G.createPipeline({
    shader: "fur://shaders/distant.wgsl",
    blend: "alpha",
    bindings: ["storage", "storage", "uniform"],
    depthCompare: "less-equal",
  });
  const pass = G.createRenderPass({ draws: [] });
  let count = 0,
    exposure = NaN,
    shadow = NaN,
    mix = NaN,
    enabled = true,
    lastPose = "";
  function visible(value: boolean) {
    if (value !== enabled) pass.setEnabled(value);
    enabled = value;
  }
  function update(matrices: Float32Array, m: FiberMaterial, changed = true, coverage = 1) {
    const n = matrices.length / 16;
    if (!Number.isInteger(n) || n > capacity) throw Error("Invalid pose data");
    visible(n > 0);
    if (!n) return;
    if (changed || n !== count) poses.write(matrices);
    if (m.exposure !== exposure || m.shadow !== shadow || coverage !== mix) {
      exposure = m.exposure;
      shadow = m.shadow;
      mix = coverage;
      material.write(new Float32Array([2 ** (exposure / 100), shadow * 0.01, mix, 0]));
    }
    if (n !== count) {
      pass.setDraws([
        { pipeline, bindings: [atlas, poses, material], vertexCount: 576, instanceCount: n },
      ]);
      count = n;
    }
  }
  const single = new Float32Array(16);
  function follow(entity: Entity, m: FiberMaterial, coverage = 1) {
    const pose = entity.exists && entity.getComponent("core:world_transform");
    if (
      !pose ||
      !entity.getComponent("core:entity")?.active ||
      !entity.hasComponent("core:mesh_renderer")
    )
      return visible(false);
    const key = [...pose.position, ...pose.rotation, ...pose.scale].join();
    if (key !== lastPose) {
      const axes = basis(pose.rotation);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) single[4 * i + j] = axes[i][j] * pose.scale[i];
      single.set(pose.position, 12);
      single[15] = 1;
    }
    update(single, m, key !== lastPose, coverage);
    lastPose = key;
  }
  function destroy() {
    for (const r of [pass, pipeline, material, poses, atlas]) r.destroy();
  }
  return { setSurface, visible, follow, update, destroy };
}

// Binary files are game-owned assets. The client only needs this SDK and the baked streams.
export function attachBakedCoat(entity: Entity, base: string, data: BakedCoat) {
  const { sheet } = data;
  if (
    data.version !== (sheet?.population !== undefined ? 4 : sheet?.packedWords ? 3 : sheet ? 2 : 1)
  )
    throw Error("Unsupported coat version");
  let vertexCount = 0;
  if (sheet) {
    const { columns, rows, closed, radius } = sheet;
    vertexCount = (columns + Number(!closed)) * (rows + 1);
    if (
      !Number.isInteger(columns) ||
      columns < 3 ||
      !Number.isInteger(rows) ||
      rows < 1 ||
      typeof closed !== "boolean" ||
      !Number.isFinite(radius) ||
      radius <= 0 ||
      vertexCount > 65536 ||
      (sheet.population !== undefined &&
        (!sheet.packedWords ||
          !Number.isSafeInteger(sheet.population) ||
          sheet.population < 1 ||
          sheet.population > 1572864)) ||
      (sheet.packedWords !== undefined &&
        (!Number.isSafeInteger(sheet.packedWords) ||
          sheet.packedWords < 4 ||
          sheet.packedWords > 786432))
    )
      throw Error("Invalid baked sheet");
  }
  const gpu = allocateCoat(
    data.count,
    Math.max(data.count, sheet?.population ?? 0),
    vertexCount,
    sheet?.packedWords,
  );
  let batch: ReturnType<typeof distantBatch> | undefined;
  const update = (detail: Detail = {}) => {
    if (detail.visible === false) {
      batch?.visible(false);
      return gpu.visible(false);
    }
    const canBake =
      !sheet &&
      data.surfaceWords === 10880 &&
      !detail.solo &&
      !detail.inspectMm &&
      (detail.tip ?? 1) === 1;
    const auto = detail.aggressive && detail.span !== undefined && detail.far === undefined;
    let lod = detail;
    if (auto) {
      const pose = entity.exists && entity.getComponent("core:world_transform");
      const camera = Engine.getMainCamera()?.getComponent("core:world_transform");
      let grazing = 0;
      if (pose && camera) {
        const view = unit(camera.position.map((v, i) => v - pose.position[i]));
        grazing = 1 - Math.abs(dot(view, basis(pose.rotation)[1]));
      }
      const choice = coatLod(
        detail.span!,
        canBake,
        grazing,
        dimensions(data.material, data.count).scale * 250,
      );
      const n = Math.min(choice.n, detail.n ?? data.count, data.count);
      const segments = Math.min(choice.segments, detail.steps ?? 9);
      const densityCopies = amplification(detail.span!, detail.copies ?? 1);
      lod = {
        ...detail,
        ...choice,
        densityCopies,
        copies: Math.ceil(densityCopies),
        n,
        guides: Math.min(n, choice.guides),
        segments,
        steps: Math.ceil(segments),
        widthScale: Math.max(detail.widthScale ?? 1, choice.widthScale),
      };
    }
    const far = canBake && lod.far;
    const coverage = canBake ? (far ? 1 : (lod.meshMix ?? 0)) : 0;
    if (coverage > 0) {
      batch ??= distantBatch(base + ".surface.bin", 1);
      batch.follow(entity, data.material, coverage);
    } else batch?.visible(false);
    if (far) gpu.visible(false);
    else {
      const n = Math.min(data.count, lod.n || (lod.far ? 4096 : data.count));
      const settings = { ...lod, n, guides: Math.min(n, lod.guides || n) };
      if (sheet?.population) {
        const plan = surfaceDetail(sheet.population, data.count, settings);
        gpu.update(entity, data.material, { ...settings, ...plan, visibleGuides: plan.n });
      } else gpu.update(entity, data.material, settings);
    }
  };
  try {
    gpu.roots.loadAsset(base + ".roots.bin");
    gpu.dye.loadAsset(base + ".dye.bin");
    gpu.ids.loadAsset(base + ".order.bin");
    if (data.pile) gpu.setPile({ ...data.pile, data: base + ".pile.bin" });
    if (sheet)
      gpu.setSurface(
        base + ".anchors.bin",
        sheet.columns,
        sheet.rows,
        sheet.closed,
        sheet.radius,
        !!sheet.packedWords,
      );
    update();
    return {
      update,
      deform(frame: SkinFrame) {
        if (
          !sheet?.packedWords ||
          frame.anchors.length !== sheet.packedWords ||
          frame.pile?.length !== data.pile?.words
        )
          throw Error("Rig does not match the baked character");
        entity.setMeshGeometry(frame.vertices, frame.indices, true);
        gpu.setSurface(frame.anchors, sheet.columns, sheet.rows, sheet.closed, sheet.radius, true);
        if (data.pile && frame.pile) gpu.setPile({ ...data.pile, data: frame.pile });
      },
      destroy() {
        batch?.destroy();
        gpu.destroy();
      },
    };
  } catch (error) {
    gpu.destroy();
    throw error;
  }
}
/** Poseable digits follow the palm or sole for collision and branch physics.
 * Axes are fitted to the user's rest pose. Both segments can be keyed by name. */
export interface DigitJoint {
  kind: "thumb" | "finger" | "toe" | "hoof" | "feather";
  index: number;
  segment: 1 | 2;
  curlAxis: Point3;
  spreadAxis: Point3;
}
export interface RigLink {
  digit?: DigitJoint;
  name: string;
  parent: string | null;
  position: Point3;
  origin: Point3;
  end: Point3;
  owner: string;
  mass: number;
  radius: number;
  limit: number;
  hinge?: [number, number];
  hingeAxis?: Point3;
}
export interface CharacterRig {
  version: number;
  links: RigLink[];
  points: string;
  indices: string;
  weights: string;
  anchors: string;
  pile?: string;
  pileStart: number;
  pileVertices: number;
}
export interface SkinFrame {
  vertices: Float32Array;
  indices: Uint32Array;
  anchors: Float32Array;
  pile?: Float32Array;
}
// The game VM can import JSON but does not expose a browser or Node decoder.
function decode(data: string) {
  const lookup = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < 64; i++) table[lookup.charCodeAt(i)] = i;
  const n = data.length - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (data.length % 4 || n % 4 === 1) throw Error("Invalid rig stream");
  const bytes = new Uint8Array(Math.floor((n * 6) / 8));
  let bits = 0,
    v = 0,
    j = 0;
  for (let i = 0; i < n; i++) {
    const k = table[data.charCodeAt(i)];
    if (!(k >= 0)) throw Error("Invalid rig byte");
    v = (v << 6) | k;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[j++] = (v >> bits) & 255;
    }
  }
  return bytes.buffer;
}
const one: Point3 = [1, 1, 1],
  id: Rotation4 = [0, 0, 0, 1];
const origin: JointPose = { position: [0, 0, 0], rotation: id, scale: one };
function refit(a: Float32Array) {
  // Packed tree uses preorder skip pointers. Children precede their parent
  // in reverse order, so this needs neither recursion nor a scratch stack.
  for (let k = a[2] - 8; k >= a[1]; k -= 8) {
    if (a[k + 3]) {
      for (let q = 0; q < 3; q++) {
        let lo = Infinity,
          hi = -Infinity;
        for (let j = a[k + 3]; j < a[k + 7]; j++) {
          const v = a[4 + (a[j] & 32767) * 12 + q];
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
        a[k + q] = lo;
        a[k + 4 + q] = hi;
      }
    } else {
      const l = k + 8,
        r = a[l + 3] ? l + 8 : a[l + 7];
      for (let q = 0; q < 3; q++) {
        a[k + q] = Math.min(a[l + q], a[r + q]);
        a[k + 4 + q] = Math.max(a[l + 4 + q], a[r + 4 + q]);
      }
    }
  }
}
function nap(value: number, m: Float64Array, at: number, other: number, t: number) {
  if (value > -2097152) return value;
  const code = -value - 2097152;
  let x = (code & 255) / 127.5 - 1,
    y = ((code >> 8) & 255) / 127.5 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  x += Math.sign(x) * Math.min(z, 0);
  y += Math.sign(y) * Math.min(z, 0);
  const row = (k: number) => x * m[k] + y * m[k + 1] + z * m[k + 2];
  const a = row(at) * (1 - t) + row(other) * t,
    b = row(at + 4) * (1 - t) + row(other + 4) * t,
    c = row(at + 8) * (1 - t) + row(other + 8) * t;
  const len = Math.abs(a) + Math.abs(b) + Math.abs(c) || 1;
  const packed = (v: number, w: number) =>
    Math.round(127.5 + 127.5 * (c >= 0 ? v / len : Math.sign(v || 1) * (1 - Math.abs(w) / len)));
  return -(2097152 + (code & ~65535) + packed(a, b) + 256 * packed(b, a));
}
function skinning(data: CharacterRig, skeleton: Skeleton) {
  const points = new Float32Array(decode(data.points)),
    weights = new Uint8Array(decode(data.weights));
  const rest = new Float32Array(decode(data.anchors)),
    count = -rest[3];
  const frame: SkinFrame = {
    vertices: points.slice(),
    indices: new Uint32Array(decode(data.indices)),
    anchors: rest.slice(),
    pile: data.pile ? new Float32Array(decode(data.pile)) : undefined,
  };
  const { vertices, anchors, pile } = frame;
  const matrices = new Float64Array(12 * data.links.length);
  const total = points.length / 8;
  if (
    !Number.isInteger(total) ||
    weights.length !== 3 * total ||
    !Number.isInteger(count) ||
    count <= 0 ||
    count > total ||
    rest[0] !== count * 12 + 4 ||
    rest[2] !== rest.length ||
    rest[1] < rest[0] ||
    (rest[2] - rest[1]) % 8 ||
    data.links.length > 255 ||
    frame.indices.some((v) => v >= total) ||
    weights.some((w, i) => i % 3 !== 2 && w >= data.links.length)
  )
    throw Error("Inconsistent character rig streams");
  for (let k = rest[1]; k < rest[2]; k += 8) {
    const start = rest[k + 3],
      end = rest[k + 7];
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      (start
        ? start < rest[0] || start >= end || end > rest[1]
        : end < k + 24 || end > rest[2] || (end - k) % 8)
    )
      throw Error("Invalid rig surface tree");
  }
  const offset = data.pileStart;
  if (
    !Number.isInteger(data.pileVertices) ||
    data.pileVertices < 0 ||
    data.pileVertices > total - count
  )
    throw Error("Invalid number of pile vertices");
  if (pile && (data.pileVertices + count > total || offset + 8 * data.pileVertices > pile.length))
    throw Error("Invalid pile binding");
  const records = new Uint32Array(data.pileVertices);
  if (pile)
    for (let k = 0; k < records.length; k++) {
      const i = offset + 8 * k + 4;
      records[k] = pile[i] >= offset + 8 * records.length ? pile[i] : i;
    }
  return function skin(pose: AnimationPose) {
    const world = skeleton.evaluate(pose);
    for (let i = 0; i < data.links.length; i++) {
      const link = data.links[i],
        p = world[link.name],
        r = p.rotation;
      const a = P.rotate(r, [p.scale[0], 0, 0]),
        b = P.rotate(r, [0, p.scale[1], 0]),
        c = P.rotate(r, [0, 0, p.scale[2]]);
      for (let j = 0; j < 3; j++) {
        const n = 12 * i + j * 4;
        matrices[n] = a[j];
        matrices[n + 1] = b[j];
        matrices[n + 2] = c[j];
        matrices[n + 3] = p.position[j] - P.dot([a[j], b[j], c[j]], link.origin);
      }
    }
    for (let i = 0; i < total; i++) {
      const k = 8 * i,
        t = weights[3 * i + 2] / 255,
        a = weights[3 * i] * 12,
        b = weights[3 * i + 1] * 12;
      const x = points[k],
        y = points[k + 1],
        z = points[k + 2],
        nx = points[k + 5],
        ny = points[k + 6],
        nz = points[k + 7];
      const q = 4 + i * 12;
      for (let axis = 0; axis < 3; axis++) {
        const ia = a + axis * 4,
          ib = b + axis * 4;
        const u = matrices[ia] * (1 - t) + matrices[ib] * t,
          v = matrices[ia + 1] * (1 - t) + matrices[ib + 1] * t,
          w = matrices[ia + 2] * (1 - t) + matrices[ib + 2] * t;
        vertices[k + axis] =
          u * x + v * y + w * z + matrices[ia + 3] * (1 - t) + matrices[ib + 3] * t;
        vertices[k + axis + 5] = u * nx + v * ny + w * nz;
        if (i < count) {
          anchors[q + axis] = vertices[k + axis];
          anchors[q + 8 + axis] = u * rest[q + 8] + v * rest[q + 9] + w * rest[q + 10];
        }
      }
      const l = Math.hypot(vertices[k + 5], vertices[k + 6], vertices[k + 7]) || 1;
      for (let j = 0; j < 3; j++) {
        vertices[k + 5 + j] /= l;
        if (i < count) anchors[q + 4 + j] = vertices[k + 5 + j];
      }
      if (i < count) continue;
      vertices[k + 4] = nap(points[k + 4], matrices, a, b, t);
      if (pile && i - count < records.length) {
        const o = offset + 8 * (i - count);
        for (let j = 0; j < 3; j++) {
          pile[o + j] = vertices[k + j];
          pile[o + j + 5] = vertices[k + j + 5];
        }
        pile[records[i - count]] = vertices[k + 4];
      }
    }
    refit(anchors);
    return frame;
  };
}
export type RagdollOptions = {
  world?: Physics.EntityInput;
  groups?: Physics.Groups;
  transform?: JointPose;
  massKg?: number;
  /** Simulate just this rigid link and its descendants. The animated
   * parent drives a collider-free kinematic socket. Pass the current
   * animation and root to read() each tick to move that socket. */
  branch?: string;
};
function physicsRig(
  links: RigLink[],
  skeleton: Skeleton,
  pose: AnimationPose,
  options: RagdollOptions,
) {
  const root = options.transform ?? origin;
  if (options.massKg !== undefined && (!Number.isFinite(options.massKg) || options.massKg <= 0))
    throw Error("Invalid ragdoll mass");
  if ([...Object.values(pose), root].some((p) => p.scale.some((s) => s !== 1)))
    throw Error("Bake proportions before starting physics");
  const bound = skeleton.pose(pose);
  const world = skeleton.evaluate(bound, root);
  const byName = new Map(links.map((l) => [l.name, l]));
  const all = links.filter((l) => l.owner === l.name);
  const total = all.reduce((a, b) => a + b.mass, 0);
  const branch = options.branch ? byName.get(options.branch) : undefined;
  if (options.branch && (!branch || branch.owner !== branch.name || !branch.parent))
    throw Error("Expected a non-root physical branch");
  const included = new Set<string>();
  for (const l of links)
    if (!branch || l === branch || (l.parent && included.has(l.parent))) included.add(l.name);
  let socket: Entity | undefined;
  let previous: Point3 | undefined;
  const bodies = new Map<string, Entity>();
  const destroy = () => {
    for (const e of Array.from(bodies.values()).reverse()) if (e.exists) e.destroy();
    bodies.clear();
    if (socket?.exists) socket.destroy();
    socket = undefined;
  };
  try {
    for (const l of all) {
      if (!included.has(l.name)) continue;
      const tr = world[l.name],
        inv = P.inverse(tr.rotation);
      // Digit branches belong to the same rigid hand or foot. Keep their
      // lengths and orientations out of the parent capsule.
      const group = links.filter((j) => j.owner === l.name && !j.digit);
      const tail = group.at(-1)!;
      const end = P.plus(
        world[tail.name].position,
        P.rotate(world[tail.name].rotation, P.minus(tail.end, tail.origin)),
      );
      const delta = P.rotate(inv, P.minus(end, tr.position)),
        length = P.length(delta);
      const radius = group.reduce((a, b) => a + b.radius, 0) / group.length;
      const entity = Scene.createEntity();
      bodies.set(l.name, entity);
      entity
        .setComponent(new C.Transform({ position: tr.position, rotation: tr.rotation }))
        .setComponent(
          Physics.RigidBody.dynamic({
            world: options.world,
            linearDamping: 0.28,
            angularDamping: 2.6,
            ccd: true,
          }),
        )
        .setComponent(
          new Physics.Collider({
            shape:
              length > 2 * radius
                ? Physics.Shape.capsule({ height: length, radius })
                : Physics.Shape.sphere(radius),
            rotation: P.between([0, 1, 0], P.unit(delta, [0, 1, 0])),
            position: P.scale(delta, 0.5),
            mass: (l.mass * (options.massKg ?? 75)) / total,
            friction: 0.7,
            rapier: {
              collisionGroups: options.groups ?? { memberships: 0x40000000, filter: 0xbfffffff },
            },
          }),
        );
      if (!l.parent) continue;
      const parent = byName.get(l.parent)!.owner;
      let parentTR = world[parent];
      if (l === branch) {
        parentTR = { ...world[l.parent], position: tr.position };
        previous = tr.position;
        socket = Scene.createEntity();
        socket
          .setComponent(new C.Transform(parentTR))
          .setComponent(Physics.RigidBody.kinematicPosition({ world: options.world }));
      }
      const ib = P.inverse(parentTR.rotation);
      // Child owns the joint. Local frames coincide in the transfer pose,
      // so enabling dynamics never snaps an already posed limb to zero.
      const direction = l.hingeAxis ?? [1, 0, 0];
      const frame = l.hinge
        ? P.between([1, 0, 0], direction)
        : P.between([0, 1, 0], P.unit(delta, [0, 1, 0]));
      const joint: Physics.JointOptions = {
        connectedBody: l === branch ? socket! : bodies.get(parent)!,
        anchorA: [0, 0, 0],
        anchorB: P.rotate(ib, P.minus(tr.position, parentTR.position)),
        rotationA: frame,
        rotationB: P.combine(P.combine(ib, tr.rotation), frame),
        contactsEnabled: false,
      };
      const limits = { min: -l.limit, max: l.limit };
      // Rapier measures B relative to A (the child). Account for the
      // animated twist before reversing the child-relative limits.
      const q = bound[l.name].rotation;
      const projected = q[0] * direction[0] + q[1] * direction[1] + q[2] * direction[2];
      const animated = 2 * Math.atan2(q[3] < 0 ? -projected : projected, Math.abs(q[3]));
      entity.setComponent(
        l.hinge
          ? Physics.Joint.revolute({
              ...joint,
              limits: {
                min: Math.min(0, animated - l.hinge[1]),
                max: Math.max(0, animated - l.hinge[0]),
              },
            })
          : Physics.Joint.generic({
              ...joint,
              rapier: {
                lockedAxes: ["linearX", "linearY", "linearZ"],
                limits: {
                  angularX: limits,
                  angularY: { min: -l.limit * 0.7, max: l.limit * 0.7 },
                  angularZ: limits,
                },
              },
            }),
      );
    }
  } catch (e) {
    destroy();
    throw e;
  }
  function read(animated?: AnimationPose, transform = root) {
    if (!bodies.size) throw Error("Ragdoll has been released");
    const result = skeleton.pose(branch && animated ? animated : bound);
    if (branch && socket && animated) {
      const current = skeleton.evaluate(animated, transform);
      const at = current[branch.name].position;
      const q = current[branch.parent!].rotation;
      const delta = P.minus(at, previous!);
      if (P.length(delta) > 0.8) {
        // A teleport or a mount must not turn a metre-scale discontinuity
        // into one tick of kinematic velocity at the shoulder.
        for (const e of bodies.values()) {
          const b = Physics.body(e);
          b.teleport(P.plus(b.state().position, delta));
        }
        Physics.body(socket).teleport(at, { rotation: q });
      } else Physics.body(socket).setKinematicTarget(at, q);
      previous = at;
    }
    const rotation = new Map<string, Rotation4>();
    for (const l of links) {
      const up = l.parent ? rotation.get(l.parent)! : transform.rotation;
      if (!included.has(l.name)) {
        rotation.set(l.name, P.combine(up, result[l.name].rotation));
        continue;
      }
      if (l.owner === l.name) {
        const state = Physics.body(bodies.get(l.name)!).state();
        if (!l.parent)
          result[l.name].position = P.rotate(
            P.inverse(up),
            P.minus(state.position, transform.position),
          );
        result[l.name].rotation = P.combine(P.inverse(up), state.rotation);
        rotation.set(l.name, state.rotation);
      } else {
        result[l.name].rotation = [...bound[l.name].rotation];
        rotation.set(l.name, P.combine(up, bound[l.name].rotation));
      }
    }
    return result;
  }
  return { bodies, read, destroy, included };
}
// A single immutable bind definition can be used by multiple actors. The
// working skin buffers are private to each instance and reused every frame.
export function createCharacterRig(data: CharacterRig, clips: Record<string, AnimationClip> = {}) {
  if (data.version !== 1) throw Error("Unsupported character rig");
  const rig = createCharacterSkeleton(data.links, clips);
  return { ...rig, skin: skinning(data, rig.skeleton) };
}

// Games with a GPU skin, or a headless server, only need the small joint table.
export function createCharacterSkeleton(
  links: RigLink[],
  clips: Record<string, AnimationClip> = {},
) {
  if (!links.length) throw Error("Empty character skeleton");
  const owners = new Set<string>();
  for (const link of links) {
    if (link.name === link.owner) owners.add(link.name);
    if (
      !owners.has(link.owner) ||
      !(link.radius > 0 && link.mass > 0 && link.limit > 0) ||
      ![
        ...link.origin,
        ...link.end,
        link.radius,
        link.mass,
        link.limit,
        ...(link.hinge ?? []),
        ...(link.hingeAxis ?? []),
      ].every(Number.isFinite) ||
      (link.hinge && link.hinge[0] >= link.hinge[1])
    )
      throw Error("Invalid physics link " + link.name);
  }
  const skeleton = new Skeleton(links);
  const animation = new AnimationController(skeleton, clips);
  return {
    skeleton,
    animation,
    ragdoll: (pose: AnimationPose = animation.pose, options: RagdollOptions = {}) =>
      physicsRig(links, skeleton, pose, options),
  };
}
