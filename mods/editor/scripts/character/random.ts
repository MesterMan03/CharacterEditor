import {
  baseOf,
  bodyTypes,
  choices,
  models,
  newBody,
  option,
  paired,
  parts,
  profile,
  replacePart,
  textures,
  validateBody,
  type Family,
  type Body,
  type Profile,
  type Accessory,
  type Part,
  type Side,
} from "./catalog.ts";
import { poseParts } from "./proportions.ts";
import { buildCage, type Cage } from "./cage.ts";
import { materialAt } from "./surface.ts";
import { newAccessory } from "./accessories.ts";
import { combine } from "./geometry.ts";

// A 32-bit stream stored in the document. Sort extensions by namespaced ID
// wherever IPC arrival order could otherwise change a result.
function stream(seed: number) {
  let x = seed >>> 0;
  return () => {
    let t = (x = (x + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Choose an existing material chart by its local direction and height. A
// changed stance, an asymmetric limb or a new subdivision keeps that anchor.
export function positionOn(cage: Cage, part: Part, side: Side, azimuth: number, height: number) {
  let best = Infinity,
    u = 0,
    v = 0;
  const x = Math.sin(azimuth),
    z = Math.cos(azimuth);
  for (let i = 0; i < cage.faces.length; i++) {
    const a = cage.faces[i];
    if (a.part !== part || a.side !== side || !a.step) continue;
    const [l, r] = a.corners.map((k) => cage.nodes[k]);
    const dx = r.lateral - l.lateral,
      dz = r.front - l.front;
    const t = Math.max(
      0.001,
      Math.min(0.999, ((x - l.lateral) * dx + (z - l.front) * dz) / (dx * dx + dz * dz || 1)),
    );
    const s = Math.max(0.001, Math.min(0.999, (height - a.along) / a.step));
    const e =
      (l.lateral + t * dx - x) ** 2 +
      (l.front + t * dz - z) ** 2 +
      (height - a.along - s * a.step) ** 2;
    if (e >= best) continue;
    best = e;
    [u, v] = materialAt(i, t, s);
  }
  return { u, v };
}

// Match the hand and shoe construction before varying individual cuts.
// These are proportions and compatibility rules, never saved examples.
function suitTraits(value: number) {
  if (value < 0.12) return "cloven";
  if (value < 0.23) return "feather";
  if (value < 0.34) return "web";
  if (value < 0.47) return "display";
  if (value < 0.61) return "taper";
  return "soft";
}
type FamilyCut = ReturnType<typeof suitTraits>;
function coordinated(group: Profile[], part: Part, kind: FamilyCut) {
  const filtered = group.filter((c) => {
    const foot = part === "foot",
      tip = c.paw?.kind;
    if (part === "hand" || foot) {
      if (kind === "cloven") return tip === "split";
      if (kind === "feather") return foot ? tip === "tapered" : tip === "fan" || tip === "tapered";
      if (kind === "web") return tip === "web";
      return tip === "round" || tip === "tapered";
    }
    if (part === "head" && kind !== "soft") return !c.pattern;
    if (part === "neck" && kind === "display") return !c.sculpt && c.length <= 10;
    if (part === "tail" && kind === "cloven") return c.length < 48 && c.length > 12;
    if (part === "tail" && kind === "feather") return c.width > c.depth * 1.35;
    return !c.sculpt;
  });
  return filtered.length ? filtered : group;
}
function styleFace(b: Body, kind: FamilyCut, r: () => number) {
  const pick = <T>(q: readonly T[]) => q[Math.floor(r() * q.length)];
  const range = (a: number, b: number) => Math.round(a + (b - a) * r());
  const fitted = option("head", b.parts.head.style).pattern;
  const iris = pick(["#3ca2ab", "#cf8044", "#5784c9", "#b35589", "#559778", "#edaa3e", "#73d8da"]);
  if (fitted) {
    b.face = { ...b.face, ...fitted.styles, iris };
    return;
  }
  const feather = kind === "feather",
    hoof = kind === "cloven",
    visor = kind === "display",
    sharp = kind === "taper";
  const web = kind === "web";
  const muzzle = pick(
    visor
      ? [13]
      : feather
        ? [9, 9, 10, 11]
        : hoof
          ? [20, 20, 24, 24, 16]
          : sharp
            ? [17, 21, 22, 22, 14, 23]
            : web
              ? [19, 19, 21, 8, 23, 23]
              : [17, 17, 18, 18, 19, 20, 21, 22, 6, 8, 15],
  );
  const ears = pick(
    muzzle === 23
      ? [19, 21, 21]
      : feather
        ? [12, 12, 12, 20]
        : visor
          ? [15, 15, 13, 20]
          : hoof
            ? [18, 18, 8]
            : sharp
              ? [15, 19, 19, 20]
              : web
                ? [17, 17, 10, 19]
                : muzzle === 18
                  ? [16, 16, 11, 17]
                  : [15, 15, 17, 17, 18, 20, 6, 9, 13],
  );
  const eyes = pick(
    visor
      ? [7, 12, 14, 16, 17, 18, 19]
      : feather
        ? [14, 16, 16, 7]
        : [14, 14, 15, 15, 16, 17, 19, 19, 7, 8, 11],
  );
  const brows = visor ? 3 : pick([4, 5, 6, 7, 1]);
  const lid = range(0, feather ? 12 : eyes === 7 ? 27 : 16);
  const nose = pick(
    visor
      ? [2, 4, 8, 9]
      : feather
        ? [6]
        : muzzle === 23
          ? [6, 6, 7]
          : muzzle === 24
            ? [7, 10, 13, 13]
            : muzzle === 14
              ? [7]
              : muzzle === 18
                ? [9, 9, 2]
                : muzzle === 19
                  ? [10, 11, 12, 12]
                  : [8, 9, 10, 11, 0, 2, 4],
  );
  const crown = pick(
    feather
      ? [3, 4, 4]
      : sharp
        ? [1, 4, 5]
        : hoof
          ? [6, 7, 2]
          : web
            ? [2, 6]
            : [1, 2, 3, 4, 5, 6, 7],
  );
  const fringe = pick(
    feather ? [12, 12, 8] : web ? [9, 10, 11] : hoof ? [8, 9, 3, 10] : [8, 9, 10, 11, 8, 7, 5, 3],
  );
  const patch = combine(b.colors[2], b.colors[3], r() * 0.79);
  b.face = {
    ears,
    muzzle,
    nose,
    eyes,
    brows,
    cheeks: pick(
      visor
        ? [2]
        : feather
          ? [10, 10, 11]
          : web
            ? [9, 9, 12]
            : hoof
              ? [12, 13, 8]
              : sharp
                ? [8, 11, 12]
                : [8, 8, 9, 9, 11, 12, 13, 5, 6],
    ),
    crown,
    fringe,
    ruff: pick(visor ? [0, 1, 6] : feather ? [1, 4] : web ? [0, 6] : [0, 1, 2, 3, 4, 6]),
    expression: 0,
    mouth: feather ? 2 : pick([1, 1, 5]),
    iris: visor ? pick(["#2affed", "#ff5eae", "#ffad47", "#50d9ff"]) : iris,
    ...(visor ? { visor: pick([1, 2, 3, 4, 4]) } : {}),
    ...(muzzle === 23 ? { teeth: 6 } : sharp ? { teeth: pick([0, 2, 0]) } : {}),
    forehead: visor || feather ? 0 : pick([0, 0, 2, 4]),
    fit: {
      ...(visor ? { visor: { color: "#0c1022", inner: "#8b96af", pixel: 3 } } : {}),
      crown: { patch },
      eyes: {
        width: range(80, 99),
        height: range(88, 108),
        slant: sharp ? range(2, 24) : range(-34, 13),
        lid,
        irisSize: range(89, 115),
        x: range(-8, -2),
        ...(visor ? { lash: 139 } : {}),
        y: range(2, 7),
        ...(sharp ? { slit: range(41, 95) } : {}),
        ...(!visor && r() < 0.32 ? { patch: b.colors[2], coverage: range(69, 92) } : {}),
      },
      ears: {
        height: range(91, 119),
        width: range(86, 114),
        roll: range(-7, 16),
        patch,
        ...(visor ? { z: -34, pitch: -18 } : {}),
        inner: combine(b.colors[1], b.colors[4], r() * 0.73),
      },
      brows: { roll: range(-13, 10), y: range(-3, 4), color: b.colors[2] },
      ...(!feather && !visor ? { mouth: { height: 110, y: 2 } } : {}),
      muzzle: {
        width: range(92, 109),
        depth: range(87, sharp ? 101 : 107),
        y: feather ? -20 : -6,
        ...(feather ? { inner: "#ffbf47", patch: "#ab602b", height: 119 } : {}),
      },
      cheeks: { pile: range(9, 24), width: range(91, 106) },
      fringe: {
        width: range(88, 116),
        y: 8,
        roll: range(-20, 20),
        pile: range(19, 38),
        color: combine(b.colors[0], patch, r() * 0.94),
        patch: b.colors[3],
        ...(visor ? { z: -29, pitch: -22 } : {}),
      },
    },
  };
}

function suitAccessories(b: Body, kind: FamilyCut, rand: () => number) {
  const all = [...models.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const cage = buildCage(b),
    h = cage.head;
  const add = (
    shape: NonNullable<(typeof all)[number]["shape"]>,
    head: boolean,
    az: number,
    t: number,
    settings: Partial<Accessory>,
  ) => {
    const model = all.find((m) => m.shape === shape);
    if (!model) return;
    const at = positionOn(cage, head ? "head" : "chest", 0, az, t);
    b.attachments.push({ ...newAccessory(model.id, at), upright: true, ...settings });
  };
  if (kind === "cloven" || (kind === "taper" && rand() < 0.72)) {
    const rack = kind === "cloven";
    add(rack ? "Branch" : "Sweep", true, 0.74, 0.904, {
      pair: true,
      lift: -2.3,
      color: b.colors[2],
      trim: b.colors[3],
      size: Math.min(50, h.width * (rack ? 96 : 81)),
      pitch: 18,
      roll: rack ? 16 : -19,
      bend: 27,
    });
  }
  if (kind === "display" && b.face.visor !== 4)
    add("Port", true, 1.165, 0.456, {
      pair: true,
      lift: 1.08,
      size: h.width * 37,
      yaw: 83,
      color: "#55536a",
      trim: b.face.iris,
      bend: Math.round(rand() * 200 - 100),
    });
  if (
    (kind === "feather" || kind === "taper") &&
    rand() < 0.49 &&
    profile(b, "hand", 1).paw?.kind !== "fan"
  ) {
    add(kind === "feather" ? "Vaned" : "Sail", false, 2.52, 0.68, {
      pair: true,
      yaw: 21,
      roll: -7,
      bend: 22,
      color: b.colors[0],
      trim: b.colors[2],
      size: 49 + rand() * 18,
      lift: -1.27,
    });
  }
  if (kind !== "display" && rand() < 0.29) {
    const choices = ["Bow", "Bow", "Star", "Heart", "Bow"] as const;
    const shape = choices[Math.floor(rand() * choices.length)];
    add(shape, false, 0, 0.743, {
      size: shape === "Bow" ? 20 : 11,
      color: combine(b.colors[3], "#ffb25d", 0.216),
      lift: 1.04,
    });
  }
}

export function randomBody(family: Family, seed: number) {
  const rand = stream(seed);
  const pick = <T>(values: readonly T[]) => values[Math.floor(rand() * values.length)];
  const style = baseOf(family),
    suit = style === "Fursuit",
    human = style === "Human";
  const def = bodyTypes.get(family)!;
  let b = newBody(family, { id: "shuffle", name: "Shuffle" });
  b.seed = seed >>> 0;
  const kind = suitTraits(suit ? rand() : 1);
  const compact = rand() * 2 - 1;
  const widths = 1 + 0.089 * compact;
  const legs = ["thigh", "shin", "foot"] as const;
  function options(p: Part) {
    const list = choices(family, p).map((id) => option(p, id));
    const own = list.filter((c) => c.family === family || def.defaults?.[p]?.includes(c.id));
    if (own.length) return own;
    const inherited = list.filter((c) => baseOf(c.family) === style);
    return inherited.length ? inherited : list.slice(0, 1);
  }
  const stances = (["plantigrade", "digitigrade"] as const).filter((s) =>
    legs.every((p) => options(p).some((d) => !d.stance || d.stance === s)),
  );
  const stance = pick(stances);
  for (const p of parts) {
    const group = suit ? coordinated(options(p), p, kind) : options(p),
      matches = group.filter((v) => !v.stance || v.stance === stance);
    const q = pick(matches.length ? matches : group);
    const size = (p === "head" || p === "neck" ? 1 : widths) * (0.968 + 0.064 * rand());
    const height = (p === "head" ? 1 : 1 - compact * 0.048) * (0.968 + 0.064 * rand());
    const selection = q.width
      ? {
          style: q.id,
          width: q.width * size,
          length: q.length * height,
          pile: Math.min(
            120,
            (suit && ["arm", "chest", "waist", "hips", "thigh"].includes(p) && !q.guideMap
              ? 0.63 * q.pile + (kind === "web" ? 13 : kind === "display" ? 10 : 21)
              : q.pile) *
              (0.847 + 0.291 * rand()),
          ),
        }
      : { style: q.id };
    b = replacePart(b, p, paired(p) ? 1 : 0, true, selection);
  }
  const set = pick(def.palettes?.length ? def.palettes : [def.colors]);
  b.colors = [...set];
  b.marking = human
    ? 6
    : pick(
        suit ? [9, 9, 10, 11, 13, 13, 14, 15, 16, 20, 22, 23, 24, 25] : [0, 0, 1, 2, 2, 3, 3, 5, 6],
      );
  if (suit) {
    // Dark points and a restrained accent keep an unfamiliar combination
    // readable. Avoid a disconnected contrasting tail on a plain suit.
    const [main, bib, point, accent] = b.colors;
    b.colors[2] = combine(point, "#231b2a", 0.373);
    b.colors[3] = combine(accent, main, 0.302);
    b.colors[1] = combine(bib, "#fff4df", 0.155);
    const marks: Record<FamilyCut, number[]> = {
      soft: [9, 9, 10, 11, 13, 16, 9, 25],
      cloven: [9, 13, 22, 25],
      taper: [9, 14, 16, 13, 20],
      feather: [9, 12, 13, 24],
      display: [9, 18, 18],
      web: [9, 14, 23, 23],
    };
    b.marking = pick(marks[kind]);
    const neck = profile(b, "neck");
    b.parts.neck = {
      ...b.parts.neck,
      pile: Math.round(Math.min(20, neck.pile)),
      width: Math.max(neck.width * 0.69, Math.min(neck.width, profile(b, "head").width * 0.58)),
      length: Math.max(neck.length * 0.61, Math.min(kind === "display" ? 5 : 7, neck.length)),
    };
    const tail = profile(b, "tail");
    if (tail.length > 67)
      b.parts.tail = {
        ...b.parts.tail,
        drape: Math.round(34 + rand() * 55),
        swing: Math.round(38 * rand() - 21),
      };
    b.markingFit = {
      scale: Math.round(101 + rand() * 32),
      bib: Math.round(91 + rand() * 26),
      socks: kind === "cloven" ? 28 : kind === "display" ? 36 : pick([0, 0, 22, 36]),
      tail: tail.length > 45 ? pick(["tip", "solid", "bands"] as const) : "match",
    };
    const pose = pick(
      kind === "cloven" || kind === "feather"
        ? (["Relax", "Stride"] as const)
        : (["Relax", "Relax", "Stride", "Wave", "Reach", "Stand"] as const),
    );
    b.parts = poseParts(b, pose, rand() < 0.5 ? 1 : -1);
    // Keep a wave clear of the cheek in the default three-quarter view.
    if (pose === "Wave") {
      for (const side of ["L", "R"] as const) {
        const elbow = b.parts[`forearm${side}`];
        if ((elbow.pitch ?? 0) <= 92) continue;
        b.parts[`arm${side}`].angle = 44;
        elbow.pitch = 94;
        elbow.angle = 3;
      }
    }
    styleFace(b, kind, rand);
    // Seat narrow and flat snouts against short-pile cheek cuts.
    const { fit, muzzle, visor } = b.face;
    if (fit && !visor && (muzzle === 7 || muzzle === 12)) {
      fit.muzzle = {
        ...fit.muzzle,
        height: muzzle === 7 ? 109 : 102,
        depth: muzzle === 7 ? Math.min(91, fit.muzzle?.depth ?? 100) : fit.muzzle?.depth,
        y: -10,
        pitch: 1,
      };
      fit.mouth = { ...fit.mouth, height: muzzle === 7 ? 127 : 111, y: -3 };
      fit.cheeks = { ...fit.cheeks, pile: 18, width: 108, x: -3, y: -8, padding: 16 };
    }
    if (b.markingFit.tail === "bands" && b.marking === 9) b.markingFit.tail = "tip";
    if (kind === "feather") {
      if (profile(b, "hand", 1).paw?.kind === "fan") b.face.muzzle = 9;
      else if (b.face.muzzle === 11) {
        b.face.fit!.muzzle = { ...b.face.fit!.muzzle, width: 94, y: -27, height: 121, depth: 111 };
        b.face.fit!.mouth = { height: 132, y: -4 };
      }
    }
    if (kind === "display") {
      b.colors[3] = b.face.iris;
      b.colors[4] = combine(b.face.iris, b.colors[0], 0.436);
      b.parts.neck = { ...b.parts.neck, fabricColor: 2 };
    }
    suitAccessories(b, kind, rand);
  }
  const sort = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const masks = [...textures.values()].filter((t) => t.kind === "mask").sort(sort);
  if (!human && masks.length && (!suit || b.marking === 9) && rand() < 0.31) {
    const native = masks.filter((t) => t.id.startsWith(family.split(":")[0] + ":"));
    const mask = pick(native.length && rand() < 0.77 ? native : masks).id;
    const slot = pick(["thigh", "chest", "arm"] as const);
    const front = slot === "chest";
    const color = front ? 3 : 1;
    b.stamps.push({
      slot,
      mask,
      color,
      x: front ? 0.5 : 0.607,
      y: front ? 0.475 : 0.514,
      width: front ? 0.429 : 0.804,
      height: front ? 0.606 : 0.728,
      angle: front ? 0 : Math.round(32 * (rand() - 0.5)),
    });
  }
  const list = [...models.values()].sort(sort);
  if (!suit && list.length && rand() < (human ? 0.21 : 0.44)) {
    const cage = buildCage(b);
    const model = pick(list);
    const symmetric = model.shape === "Wing" || model.shape === "Horn" || model.shape === "Antler";
    const high =
      model.shape === "Antler" ||
      model.shape === "Sprout" ||
      model.shape === "Horn" ||
      model.shape === "Tuft";
    const back = model.shape === "Wing",
      collar = model.shape === "Bow" || model.shape === "Bell";
    for (const sign of symmetric ? [-1, 1] : [pick([1, -1])]) {
      const az = back ? Math.PI - sign * 0.526 : high ? sign * 1.815 : collar ? 0.001 : sign * 0.54;
      const a = newAccessory(
        model.id,
        positionOn(
          cage,
          high ? "head" : "chest",
          0,
          az,
          high ? 0.868 : back ? 0.64 : collar ? 0.823 : 0.603,
        ),
      );
      a.flip = sign === 1 && symmetric;
      if (!symmetric) a.roll = high ? sign * 22 : collar ? 0 : Math.round((rand() - 0.5) * 34);
      a.color = combine(model.color, b.colors[3], suit ? 0.233 : 0.11);
      a.size = Math.max(1, Math.min(70, a.size * (profile(b, "chest").width / 43) ** 0.6));
      b.attachments.push(a);
    }
  }
  validateBody(b);
  return b;
}
