import {
  baseOf,
  bodyTypes,
  choices,
  models,
  moods,
  newBody,
  option,
  paired,
  parts,
  profile,
  replacePart,
  textures,
  validateBody,
  type Family,
  type Part,
  type Side,
} from "./catalog.ts";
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

export function randomBody(family: Family, seed: number) {
  const rand = stream(seed);
  const pick = <T>(values: readonly T[]) => values[Math.floor(rand() * values.length)];
  const style = baseOf(family),
    suit = style === "Fursuit",
    human = style === "Human";
  const def = bodyTypes.get(family)!;
  let b = newBody(family);
  b.seed = seed >>> 0;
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
    const group = options(p),
      matches = group.filter((v) => !v.stance || v.stance === stance);
    const q = pick(matches.length ? matches : group);
    const size = (p === "head" || p === "neck" ? 1 : widths) * (0.968 + 0.064 * rand());
    const height = (p === "head" ? 1 : 1 - compact * 0.048) * (0.968 + 0.064 * rand());
    const selection = q.width
      ? {
          style: q.id,
          width: q.width * size,
          length: q.length * height,
          pile: Math.min(120, q.pile * (0.847 + 0.291 * rand())),
        }
      : { style: q.id };
    b = replacePart(b, p, paired(p) ? 1 : 0, true, selection);
  }
  const set = pick(def.palettes?.length ? def.palettes : [def.colors]);
  b.colors = [...set];
  b.marking = human
    ? 6
    : pick(suit ? [0, 0, 1, 1, 2, 3, 4, 4, 5, 7, 8] : [0, 0, 1, 2, 2, 3, 3, 5, 6]);
  if (suit) {
    const group = pick([
      [0, 0, 0, 0, 0, 0],
      [1, 1, 2, 2, 0, 1],
      [2, 0, 2, 2, 0, 1],
      [3, 1, 0, 1, 2, 1],
      [4, 4, 1, 4, 0, 3],
      [5, 5, 2, 5, 2, 4],
      [4, 4, 1, 4, 0, 3],
      [5, 5, 2, 5, 2, 4],
    ]);
    const [ears, eyes, brows, muzzle, nose, cheeks] = group;
    const expression = pick([0, 0, 0, 1, 2, 3, 4, 5, 5, 6, 7]);
    const fringe =
      muzzle === 4 ? pick([3, 4]) : muzzle === 5 ? pick([1, 3, 3]) : pick([0, 1, 2, 3]);
    const iris = pick([
      "#2c9fba",
      "#af6541",
      "#6988b8",
      "#af6ab3",
      "#5e9167",
      "#dd9845",
      b.colors[3],
    ]);
    b.face = {
      ears,
      eyes,
      brows,
      muzzle,
      nose,
      cheeks,
      fringe,
      expression,
      mouth: moods[expression].mouth,
      iris,
    };
  }
  const sort = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const masks = [...textures.values()].filter((t) => t.kind === "mask").sort(sort);
  if (!human && masks.length && rand() < (suit ? 0.84 : 0.31)) {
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
  if (list.length && rand() < (suit ? 0.72 : human ? 0.21 : 0.44)) {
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
