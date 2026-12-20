import { headAnchor, type HeadMesh, locateAnchor } from "./head.ts";
import { guides } from "./sculpted.ts";
import { articulation } from "./articulation.ts";
import { rad } from "../math.ts";
import { cross, dot, sub, unit, type Surface, type Vec } from "../model/sheet.ts";
import { trianglePicker } from "../model/picking.ts";
import type { View } from "../render/view.ts";
import { models, profile, type Accessory, type Body, type Support } from "./catalog.ts";
import { faceRegion, blank, builder, place, scaleVec, type DetailMesh } from "./geometry.ts";
import { chartAt, materialAt, mirrorUV } from "./surface.ts";
import { ornament } from "./ornaments.ts";

type Parts = { head: DetailMesh; paw: DetailMesh };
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
      let best = Infinity,
        k = 0;
      for (let i = 0; i < mesh.vertices.length; i++) {
        const p = mesh.vertices[i];
        const e = (p[0] - target[0]) ** 2 + (p[1] - target[1]) ** 2 + (p[2] - target[2]) ** 2;
        if (e < best) {
          k = i;
          best = e;
        }
      }
      const p = mesh.vertices[k];
      return { p: [p[0], p[1], p[2]] as Vec, n: [p[5], p[6], p[7]] as Vec, pile: 6 };
    }
  }
  const at = s.sample(a.u, a.v),
    face = s.body!.cage.faces[chartAt(a.u, a.v)];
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
      o: pose.world(o),
      frame: (x: number, y: number, z: number) => pose.world(frame(x, y, z)),
    };
  return { o, frame };
}
export function accessories(s: Surface, parts: Parts) {
  const mesh = blank(),
    ends: number[] = [];
  const anchors: Vec[] = [];
  const pins: { start: number; point: Vec; slot: AttachmentPoint }[] = [];
  let fluffy = false;
  for (const a of s.shape.body!.attachments) {
    const { o, frame } = mount(s, parts, a);
    const model = models.get(a.kind)!;
    for (const mirror of a.pair ? [false, true] : [false]) {
      let at = frame,
        slot: AttachmentPoint = a;
      if (mirror) {
        if (!a.support) {
          // Mirror in the garment charts, not just space. Opposite sleeves
          // need not have the same size, length, or elbow angle.
          const [u, v] = mirrorUV(s.body!, a.u, a.v);
          slot = { u, v };
          const other = mount(s, parts, {
            ...a,
            u,
            v,
            yaw: -(a.yaw ?? 0),
            roll: -a.roll,
            flip: !a.flip,
          });
          at = other.frame;
        } else if (a.support.kind === "head" && s.body!.cage.pose) {
          const pose = s.body!.cage.pose;
          at = (x, y, z) => pose.reflect(frame(x, y, z));
        } else
          at = (x, y, z) => {
            const p = frame(x, y, z);
            p[0] *= -1;
            return p;
          };
      }
      pins.push({ start: mesh.vertices.length, point: at(0, 0, 0), slot });
      const g = builder(mesh, at, a.flip !== mirror);
      ornament(g, model, a.color, a);
      g.finish();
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
