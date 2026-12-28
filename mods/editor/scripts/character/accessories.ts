import type { paws } from "./paws.ts";
import { nearest } from "./nearest.ts";
import { headAnchor, type HeadMesh, locateAnchor } from "./head.ts";
import { guides } from "./sculpted.ts";
import { articulation } from "./articulation.ts";
import { rad } from "../math.ts";
import { cross, dot, sub, unit, type Surface, type Vec } from "../model/sheet.ts";
import { trianglePicker } from "../model/picking.ts";
import type { View } from "../render/view.ts";
import { models, profile, type Accessory, type Body, type Support } from "./catalog.ts";
import {
  faceRegion,
  type Frame,
  metal,
  tint,
  blank,
  builder,
  place,
  scaleVec,
  type DetailMesh,
} from "./geometry.ts";
import { chartAt, materialAt, mirrorUV } from "./surface.ts";
import { ornament } from "./ornaments.ts";

type Parts = { head: DetailMesh; paw: ReturnType<typeof paws> };
export type AttachmentPoint = Pick<Accessory, "u" | "v" | "support">;
export function newAccessory(kind: string, anchor: AttachmentPoint): Accessory {
  const m = models.get(kind)!;
  return { kind, ...anchor, roll: 0, lift: 0, size: m.size, color: m.color, flip: false };
}

function supportKey(b: Body, kind: Support["kind"], mesh: DetailMesh) {
  const f = b.face;
  return [
    mesh.indices.length,
    ...(kind === "head"
      ? [f.eyes, f.muzzle, f.fringe, f.cheeks, f.ears, f.nose, f.mouth, f.brows, f.expression]
      : []),
  ].join();
}
function triangle(mesh: DetailMesh, index: number, u: number, v: number) {
  const a = mesh.vertices[mesh.indices[index]],
    b = mesh.vertices[mesh.indices[index + 1]],
    c = mesh.vertices[mesh.indices[index + 2]];
  const interp = (k: number): Vec =>
    [0, 1, 2].map((i) => a[i + k] * (1 - u - v) + b[i + k] * u + c[i + k] * v) as Vec;
  const length = (p: typeof a) => {
    const mm = Math.max(0, -p[4] - 2097152) >>> 16;
    return guides.get(p)?.groom?.[0] ?? (mm >= 96 ? mm - 96 : mm);
  };
  return {
    p: interp(0),
    n: unit(interp(5), [0, 1, 0]),
    pile: length(a) * (1 - u - v) + length(b) * u + length(c) * v,
  };
}
// When a component changes topology, relocate the support in local head
// coordinates instead of trusting a triangle ID from a different expression.
function onSurface(s: Surface, parts: Parts, a: Accessory) {
  const d = a.support,
    b = s.shape.body!;
  const mesh = d?.kind === "head" ? parts.head : parts.paw;
  if (d && mesh.indices.length) {
    if (d.section) {
      const hit = locateAnchor(mesh, d.section, d.index, d.u, d.v);
      if (hit) return triangle(mesh, hit[0], hit[1], hit[2]);
    } else if (d.index < mesh.indices.length && d.key === supportKey(b, d.kind, mesh))
      return triangle(mesh, d.index, d.u, d.v);
    if (d.kind === "head") {
      const h = s.body!.cage.head;
      const local: Vec = [
        d.position[0] * h.width,
        h.chin + d.position[1] * h.height,
        h.z + d.position[2] * h.depth,
      ];
      const target = s.body!.cage.pose?.world(local) ?? local;
      const hit = nearest(mesh, target);
      return triangle(mesh, hit.index, hit.u, hit.v);
    }
  }
  const at = s.sample(a.u, a.v),
    face = s.body!.cage.faces[chartAt(a.u, a.v)];
  // A port pinned to the side of the skull sits on the outside of its
  // visor. Resolve the shell again when changing styles or head width.
  // An explicit triangle picked by the user always takes precedence.
  if (!d && b.face.visor && face.part === "head" && models.get(a.kind)?.shape === "Port") {
    const { pose, head } = s.body!.cage;
    const local = pose ? pose.local(at) : at;
    const section = (parts.head as HeadMesh).sections?.find((item) =>
      item.id.includes("/display" + b.face.visor + "/"),
    );
    if (
      section &&
      Math.abs(local[0]) > head.width * 0.31 &&
      local[2] > head.z - 0.12 * head.depth
    ) {
      const target: Vec = [Math.sign(local[0]) * head.width * 0.691, local[1], local[2]];
      const hit = nearest(parts.head, pose?.world(target) ?? target, section.first, section.last);
      return triangle(parts.head, hit.index, hit.u, hit.v);
    }
  }
  return {
    p: at.slice(0, 3) as Vec,
    n: at.slice(3, 6) as Vec,
    pile: profile(b, face.part, face.side).pile,
  };
}
export function mount(s: Surface, parts: Parts, a: Accessory) {
  const hit = onSurface(s, parts, a),
    cage = s.body!.cage;
  const onHead = a.support
    ? a.support.kind === "head"
    : cage.faces[chartAt(a.u, a.v)].part === "head";
  const pose = onHead ? cage.pose : undefined;
  const { pile } = hit,
    p = pose ? pose.local(hit.p) : hit.p,
    n = pose ? pose.undo(...hit.n) : hit.n;
  const axis: Vec = a.upright ? [0, 0, 1] : n;
  const flat = unit(cross([0, 1, 0], axis), [1, 0, 0]);
  const up = unit(cross(axis, flat), [0, 0, -1]);
  const c = Math.cos(a.roll * rad),
    t = Math.sin(a.roll * rad),
    size = a.size * 0.01;
  const right = flat.map((x, i) => x * c + up[i] * t) as Vec;
  // A fastener compresses the pile. Long locks under a little clip
  // should not lift it clear of its anchor when the user brushes a tuft.
  const offset = a.lift * 0.01 + Math.min(pile * 0.00047, size * 0.106);
  const o = p.map((x, i) => x + n[i] * offset) as Vec;
  const orient = articulation(a.yaw ?? 0, a.pitch ?? 0);
  const local = place(
    o,
    scaleVec(right, size),
    scaleVec(cross(axis, right), size),
    scaleVec(axis, size),
  );
  const frame = (x: number, y: number, z: number) =>
    local(
      ...orient.vector(
        x * (a.width ?? 100) * 0.01 * (a.flip ? -1 : 1),
        y * (a.height ?? 100) * 0.01,
        z * (a.depth ?? 100) * 0.01,
      ),
    );
  if (pose)
    return {
      p: hit.p,
      o: pose.world(o),
      frame: (x: number, y: number, z: number) => pose.world(frame(x, y, z)),
    };
  return { p: hit.p, o, frame };
}
// A popper bridges the compressed nap between the chosen point and the
// back of the ornament. Use the actual nearest triangle, since e.g. a
// ring or a feather can have an empty centre. The little shoulder at the
// foot beds into the cloth even if the wearer turns the brooch on edge.
function popper(mesh: DetailMesh, first: number, point: Vec, frame: Frame, a: Accessory) {
  if (first === mesh.indices.length) return;
  const { delta } = nearest(mesh, point, first);
  const gap = Math.hypot(...delta);
  if (gap < 1e-6) return;
  // A buried fitting needs only a stitch. A full-size head exposed
  // a dark dot where antler roots and small spurs entered the scalp.
  const radius = Math.min(a.lift < 0 ? 0.00069 : 0.0032, Math.max(0.0004, a.size * 0.00019));
  const axis = scaleVec(delta, 1 / gap);
  const o = frame(0, 0, 0);
  const across = unit(
    cross(axis, sub(frame(0, 1, 0), o)),
    unit(cross(axis, sub(frame(1, 0, 0), o)), [1, 0, 0]),
  );
  const g = builder(mesh, place(point, across, axis, cross(across, axis)));
  const c = tint(a.color, 0.61);
  g.sweep(
    [
      [0, -radius * 1.6, 0, radius * 0.82],
      [0, 0, 0, radius * 1.6],
      [0, 0.64 * gap, 0, radius],
      [0, gap + radius, 0, radius * 0.93],
    ],
    c,
    metal,
    8,
    7,
  );
  g.finish();
}

// A matching pin is another surface attachment. Reflection alone misses
// the opposite cheek after a one-sided edit, and can leave a badge at
// the old wrist position when only one arm is raised.
function counterpart(s: Surface, parts: Parts, a: Accessory, p: Vec): AttachmentPoint {
  const [u, v] = mirrorUV(s.body!, a.u, a.v);
  const d = a.support;
  if (!d) return { u, v };
  const b = s.shape.body!;
  if (d.kind === "head") {
    const mesh = parts.head;
    if (!mesh.indices.length) return { u, v };
    const position: Vec = [-d.position[0], d.position[1], d.position[2]];
    const section = d.section?.replace(/\/(-?1)(?=[a-z])/, (_, side) =>
      side === "1" ? "/-1" : "/1",
    );
    if (section && section !== d.section && locateAnchor(mesh, section, d.index, d.v, d.u)) {
      // The opposite half reverses the winding of the base triangle.
      return { u, v, support: { ...d, section, u: d.v, v: d.u, position } };
    }
    const target = s.body!.cage.pose?.reflect(p) ?? ([-p[0], p[1], p[2]] as Vec);
    const hit = nearest(mesh, target);
    return {
      u,
      v,
      support: {
        kind: "head",
        position,
        key: supportKey(b, d.kind, mesh),
        index: hit.index,
        u: hit.u,
        v: hit.v,
        ...headAnchor(mesh, hit.index, hit.u, hit.v),
      },
    };
  }
  const paw = parts.paw;
  const { groups, indices } = paw;
  if (d.key !== supportKey(b, d.kind, paw) || d.index >= indices.length) return { u, v };
  const k = indices[d.index];
  const i = groups.findIndex(
    (g, j) => k >= g.start && k < (groups[j + 1]?.start ?? paw.vertices.length),
  );
  if (i < 0) return { u, v };
  const j = groups.findIndex((g) => g.foot === groups[i].foot && g.index !== groups[i].index);
  if (j < 0) return { u, v };
  const length = (n: number) => (groups[n + 1]?.start ?? paw.vertices.length) - groups[n].start;
  if (length(i) === length(j)) {
    const shift = groups[j].start - groups[i].start;
    for (let n = 0; n < indices.length; n += 3) {
      if (
        indices[n] !== k + shift ||
        indices[n + 1] !== indices[d.index + 2] + shift ||
        indices[n + 2] !== indices[d.index + 1] + shift
      )
        continue;
      return { u, v, support: { ...d, index: n, u: d.v, v: d.u } };
    }
  }
  // With different digit counts follow the mirrored glove's cloth chart.
  return { u, v };
}

export function accessories(s: Surface, parts: Parts) {
  const mesh = blank(),
    ends: number[] = [];
  const anchors: Vec[] = [];
  const pins: { start: number; point: Vec; slot: AttachmentPoint }[] = [];
  let fluffy = false;
  for (const a of s.shape.body!.attachments) {
    const { p, o, frame } = mount(s, parts, a);
    const model = models.get(a.kind)!;
    for (const mirror of a.pair ? [false, true] : [false]) {
      let seat = p,
        at = frame,
        slot: AttachmentPoint = a;
      if (mirror) {
        slot = counterpart(s, parts, a, p);
        const other = mount(s, parts, {
          ...a,
          u: slot.u,
          v: slot.v,
          support: slot.support,
          yaw: -(a.yaw ?? 0),
          roll: -a.roll,
          flip: !a.flip,
        });
        seat = other.p;
        at = other.frame;
      }
      pins.push({ start: mesh.vertices.length, point: at(0, 0, 0), slot });
      const first = mesh.indices.length;
      const g = builder(mesh, at, a.flip !== mirror);
      ornament(g, model, a.color, a);
      g.finish();
      popper(mesh, first, seat, at, a);
    }
    fluffy ||= ["Tuft", "Feelers", "Vaned", "Rod", "Sickle", "Fork", "Branch"].includes(
      model.shape ?? "",
    );
    anchors.push(o);
    ends.push(mesh.indices.length);
  }
  return { mesh, ends, anchors, fluffy, pins };
}
export type Placed = ReturnType<typeof accessories>;

// Freeze the support faces at press time. During a drag the moving item
// cannot select itself, and ray hits can pass from skull to ear or muzzle.
export function mountPicker(s: Surface, parts: Parts, v: View, placed?: Placed) {
  const project = (x: number, y: number, z: number) => {
    const [u, w] = v.project(x, y, z);
    return [...v.screen(u, w), dot([x, y, z], v.B.v)];
  };
  const skin = trianglePicker(s, project, v.distance);
  const picture = placed?.ends.length ? trianglePicker(placed.mesh, project, v.distance) : null;
  const details = (["head", "paws"] as const).map((kind) => {
    const m = kind === "head" ? parts.head : parts.paw;
    return { kind, m, picker: trianglePicker(m, project, v.distance) };
  });
  return (x: number, y: number, items = false) => {
    const hit = skin.hit(x, y);
    let feature: ReturnType<typeof faceRegion.get>;
    let depth = hit?.[2] ?? -Infinity;
    let anchor: AttachmentPoint | undefined = hit
      ? { u: hit[0], v: hit[1], support: undefined }
      : undefined;
    let part = hit ? s.body!.cage.faces[s.body!.net.chart[hit[3] / 3]] : undefined;
    for (const { kind, m, picker } of details) {
      const r = picker.hit(x, y);
      if (!r || r[2] <= depth) continue;
      const index = r[3],
        u = r[4],
        w = r[5],
        p = triangle(m, index, u, w).p;
      feature =
        kind === "head" ? faceRegion.get((m as HeadMesh).rest[m.indices[index]]) : undefined;
      const h = s.body!.cage.head;
      const local = s.body!.cage.pose?.local(p) ?? p;
      // Keep a material coordinate behind the auxiliary mesh as a fallback.
      let best = Infinity,
        near = 0;
      for (let k = 0; k < s.vertices.length; k++) {
        const z = s.vertices[k];
        const d = (p[0] - z[0]) ** 2 + (p[1] - z[1]) ** 2 + (p[2] - z[2]) ** 2;
        if (d < best) {
          near = k;
          best = d;
        }
      }
      const { owners, positions } = s.body!.net;
      const [a, b] = materialAt(
        owners[near],
        (positions[near] % 17) / 16,
        Math.floor(positions[near] / 17) / 16,
      );
      part = s.body!.cage.faces[owners[near]];
      anchor = {
        u: a,
        v: b,
        support: {
          kind,
          key: supportKey(s.shape.body!, kind, m),
          index,
          u,
          v: w,
          ...(kind === "head" ? headAnchor(m, index, u, w) : undefined),
          position:
            kind === "head"
              ? [local[0] / h.width, (local[1] - h.chin) / h.height, (local[2] - h.z) / h.depth]
              : sub(p, s.vertices[near]),
        },
      };
      depth = r[2];
    }
    let id = -1;
    if (items && picture && placed) {
      const p = picture.hit(x, y);
      if (p && p[2] >= depth - 1e-4) id = placed.ends.findIndex((end) => end > p[3]);
    }
    return {
      anchor,
      feature,
      id,
      part: anchor?.support?.kind === "head" ? { part: "head" as const, side: 0 as const } : part,
    };
  };
}
