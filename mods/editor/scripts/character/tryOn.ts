import { buildSheetSteps, cross, dot, type Surface, type Vertex } from "../model/sheet.ts";
import { axes } from "../math.ts";
import { makeView } from "../render/view.ts";
import {
  dual,
  models,
  openShell,
  paired,
  replacePart,
  type Face,
  type FaceFeature,
  type Part,
  type Side,
} from "./catalog.ts";
import { changeFit } from "./fit.ts";
import { detailParts, undercoatSteps, placedItems, type Appearance } from "./appearance.ts";
import { headMeshSteps } from "./head.ts";
import { mountPicker, newAccessory } from "./accessories.ts";
import { packedComb, packPile, type DetailMesh } from "./geometry.ts";
import { dyeField } from "./coat.ts";

type Form = { kind: "face"; feature: FaceFeature; form: number; side: Side; link: boolean };
export type TryOn =
  | Form
  | { kind: "part"; part: Part; style: string; side: Side; link: boolean }
  | { kind: "extra"; id: string };

// Shared with the actual click handler. Relinking clears only the per-side
// form overrides, preserving the user's independent shaping and colors.
export function faceChoice(face: Face, { feature, form, side, link }: Form): Face {
  if (!dual(feature)) return { ...face, [feature]: form };
  if (!link) return changeFit(face, feature, side, false, { form });
  return { ...changeFit(face, feature, side, true, { form: undefined }), [feature]: form };
}

function pin(lab: Appearance, id: string) {
  const s = lab.surface,
    { head: h, pose } = s.body!.cage;
  const shape = models.get(id)!.shape ?? "";
  const glasses = shape === "Glasses";
  const back = [
    "Wing",
    "Vaned",
    "Fan",
    "Sail",
    "Spine",
    "Ridge",
    "Fin",
    "Fluke",
    "Sickle",
    "Fork",
  ].includes(shape);
  const chest =
    back || ["Bow", "Bell", "Beads", "Blossom", "Heart", "Moon", "Star", "Ring"].includes(shape);
  const view = makeView(
    { yaw: back ? 180 : 0, tilt: chest || glasses ? 0 : 38, zoom: 1, x: 0, y: 0 },
    320,
    250,
    { free: true },
  );
  const pick = mountPicker(s, detailParts(lab), view);
  const pt = chest
    ? [0, h.chin - h.height * 0.65, 0]
    : [glasses ? 0 : h.width * 0.19, h.chin + h.height * (glasses ? 0.674 : 0.91), h.z];
  const focus = !chest && pose ? pose.world(pt) : pt;
  for (const point of [focus, [0, h.chin - h.height, 0], [0, 0, 0]]) {
    const [x, y] = view.project(point[0], point[1], point[2]);
    const hit = pick(...view.screen(x, y));
    if (hit.anchor) {
      const item = newAccessory(id, hit.anchor);
      if (glasses) item.upright = true;
      return item;
    }
  }
  throw Error("No supporting surface for " + id);
}

// The candidate shares immutable topology, sculpt edits and painted guide
// data. It has its own appearance cache and never enters the live swatch.
export function* tryOn(lab: Appearance, option: TryOn): Generator<void, Appearance> {
  const s = lab.surface,
    before = s.shape.body!;
  const body =
    option.kind === "part"
      ? replacePart(before, option.part, option.side, option.link, { style: option.style })
      : option.kind === "face"
        ? { ...before, face: faceChoice(before.face, option) }
        : { ...before, attachments: [...before.attachments, pin(lab, option.id)] };
  const shape = { ...s.shape, body };
  const surface =
    body.parts === before.parts && openShell(body) === openShell(before)
      ? { ...s, shape }
      : yield* buildSheetSteps(shape, s, 8192);
  const { painted, fiber, colors, dyeRevision } = lab;
  return { surface, painted, fiber, colors, dyeRevision };
}

const cuts: Record<Part, [number, number, number]> = {
  head: [-40, 4, 0.65],
  neck: [32, 2, 0.61],
  chest: [17, 3, 0.87],
  waist: [36, 3, 0.75],
  hips: [38, 4, 0.76],
  arm: [31, 3, 0.6],
  forearm: [34, 2, 0.58],
  hand: [37, -7, 0.42],
  thigh: [35, 3, 0.66],
  shin: [51, 2, 0.72],
  foot: [40, 17, 0.47],
  tail: [124, 9, 0.69],
};
// Aim in the posed head frame. Use a constant scale per feature so changing
// cheek depth or muzzle length stays apparent across the row.
const features: Partial<Record<FaceFeature, [number, number, number, number, number, number]>> = {
  eyes: [23, 3, 0.39, 0.12, 0.87, 0.94],
  brows: [20, 5, 0.38, 0.38, 0.85, 0.96],
  nose: [13, 1, 0, -0.25, 1.4, 0.91],
  mouth: [-13, -10, 0, -0.51, 1.46, 1.03],
  teeth: [12, -12, 0, -0.51, 1.4, 0.91],
  muzzle: [47, 1, 0, -0.32, 1.18, 1.31],
  cheeks: [51, 2, 0.59, -0.13, 0.37, 1.42],
  crown: [141, 8, 0, 0.2, -0.37, 1.7],
  fringe: [-22, 5, 0, 0.78, 0.28, 1.44],
  ruff: [38, 0, 0, -1.13, 0.13, 1.82],
  forehead: [-9, 8, 0, 0.43, 0.81, 1.14],
  whiskers: [22, 1, 0.62, -0.28, 1.13, 1.26],
  visor: [-37, 4, 0, 0.04, 0.5, 1.81],
  ears: [19, 5, 0.63, 1.05, 0, 1.56],
};

function framing(
  s: Surface,
  option: TryOn,
  { head, paw }: ReturnType<typeof detailParts>,
  items: ReturnType<typeof placedItems>,
) {
  const { cage, net } = s.body!,
    h = cage.head;
  let yaw = 18,
    tilt = 3,
    width = 0.44;
  const points: number[][] = [];
  if (option.kind === "face") {
    const side = dual(option.feature) ? option.side : 1;
    const [az, el, x, y, z, scale] = features[option.feature] ?? [16, 3, 0, 0, 0, 1.8];
    const signal = s.shape.body!.face.visor && ["eyes", "brows"].includes(option.feature);
    yaw = side * (signal ? 34 : az);
    tilt = el;
    width = h.height * scale;
    const p = [
      ((signal ? 0.65 : x) * side * h.width) / 2,
      h.chin + ((1 + y) * h.height) / 2,
      h.z + ((signal ? 1.27 : z) * h.depth) / 2,
    ];
    points.push(cage.pose?.world(p) ?? p);
  } else if (option.kind === "extra") {
    const start = items.pins.at(-1)!.start;
    for (let i = start; i < items.mesh.vertices.length; i++) points.push(items.mesh.vertices[i]);
    const p = items.pins.at(-1)!.point;
    yaw = p[2] < -0.04 ? 149 : 16;
    tilt = p[1] > h.chin + h.height * 0.65 ? 19 : 3;
    width = 0.34;
  } else {
    const { part, side } = option;
    [yaw, tilt, width] = cuts[part];
    if (paired(part)) yaw *= side;
    for (let i = 0; i < s.vertices.length; i++) {
      const face = cage.faces[net.owners[i]];
      if (face.part === part && (!paired(part) || face.side === side)) points.push(s.vertices[i]);
    }
    if (part === "head") for (const v of head.vertices) points.push(v);
    if (part === "hand" || part === "foot") {
      const index = paw.groups.findIndex(
        (g) => g.foot === (part === "foot") && g.index === Number(side < 0),
      );
      if (index >= 0) {
        const group = paw.groups[index],
          end = paw.groups[index + 1]?.start ?? paw.vertices.length;
        for (let i = group.start; i < end; i++) points.push(paw.vertices[i]);
      }
    }
  }
  if (!points.length) points.push([0, 0, 0]);
  const basis = axes(yaw, tilt);
  if (option.kind === "face" && cage.pose)
    for (const key of ["r", "u", "v"] as const) {
      const d = basis[key];
      basis[key] = cage.pose.vector(d[0], d[1], d[2]);
    }
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const p of points) {
    const x = dot(p, basis.r),
      y = dot(p, basis.u);
    x0 = Math.min(x, x0);
    x1 = Math.max(x, x1);
    y0 = Math.min(y, y0);
    y1 = Math.max(y, y1);
  }
  width = Math.max(width, x1 - x0 + 0.071, (y1 - y0 + 0.071) * 1.28);
  return { ...basis, x: (x0 + x1) / 2, y: (y0 + y1) / 2, width };
}

// Reject only triangles wholly outside a common plane. Keep crossing
// triangles and the surrounding pile, even when all corners lie offscreen.
function* crop(meshes: DetailMesh[], camera: ReturnType<typeof framing>, surface: Surface) {
  const vertices: Vertex[] = [],
    indices: number[] = [];
  // Sample the sewing chart at visible vertices. This lets the same strand
  // shader draw body fabric and edited face panels without cloning a swatch.
  const { net, cage } = surface.body!;
  const field = dyeField(surface.shape.body!, cage),
    sample: number[] = [];
  function cloth(i: number, v: Vertex): Vertex {
    const uv = net.positions[i];
    field(net.owners[i], (uv % 17) / 16, Math.floor(uv / 17) / 16, sample);
    if (sample[3] < 0.5) return v;
    const t = surface.axes[i],
      b = cross(t, [v[5], v[6], v[7]]);
    const along = sample[6] === -10 ? sample[5] : sample[6];
    const d = (j: number) => v[5 + j] + sample[11] * t[j] + along * b[j];
    const code = packedComb(96 + Math.min(127, sample[3]), d(0), d(1), d(2));
    return [v[0], v[1], v[2], v[3], code, v[5], v[6], v[7]];
  }
  for (const mesh of meshes) {
    const map = new Int32Array(mesh.vertices.length),
      codes = new Uint8Array(map.length);
    const dx = camera.width / 2 + 0.033,
      dy = camera.width / 2.56 + 0.033;
    for (let i = 0; i < map.length; i++) {
      const v = mesh.vertices[i],
        x = dot(v, camera.r) - camera.x,
        y = dot(v, camera.u) - camera.y;
      codes[i] = (x < -dx ? 1 : x > dx ? 2 : 0) | (y < -dy ? 4 : y > dy ? 8 : 0);
    }
    const ids = mesh.indices;
    for (let i = 0; i < ids.length; i += 3) {
      if (codes[ids[i]] & codes[ids[i + 1]] & codes[ids[i + 2]]) continue;
      for (let j = i; j < i + 3; j++) {
        const id = ids[j];
        if (!map[id])
          map[id] = vertices.push(
            mesh === meshes[0] ? cloth(id, mesh.vertices[id]) : mesh.vertices[id],
          );
        indices.push(map[id] - 1);
      }
    }
    yield;
  }
  const stream = new Float32Array(vertices.length * 8);
  for (let i = 0; i < vertices.length; i++) stream.set(vertices[i], i * 8);
  return { stream, indices: new Uint32Array(indices), pile: packPile({ vertices, indices }) };
}

export function* previewGeometry(model: Appearance, option: TryOn) {
  const candidate = yield* tryOn(model, option);
  yield;
  // Warm the same section cache used by the main renderer. The individual
  // panels can be generated over several ticks and abandoned on a page turn.
  yield* headMeshSteps(candidate.surface);
  yield;
  const parts = detailParts(candidate),
    items = placedItems(candidate);
  const camera = framing(candidate.surface, option, parts, items);
  yield;
  const skin = yield* undercoatSteps(
    candidate.surface.vertices === model.surface.vertices ? model : candidate,
    8192,
  );
  yield;
  const geometry = yield* crop(
    [skin, parts.head, parts.paw, items.mesh],
    camera,
    candidate.surface,
  );
  // Part the pile for the sample mount. Small pins would otherwise
  // disappear inside a long bib before the user can choose the pin height.
  return { ...geometry, camera, inspect: option.kind === "extra" ? 6 : 0 };
}
