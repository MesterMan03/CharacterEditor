import type { Swatch } from "../mods/editor/scripts/model/swatch.ts";
import { articulation } from "../mods/editor/scripts/character/articulation.ts";
import { chartRotation } from "../mods/editor/scripts/character/chain.ts";
import { sub, dot, unit, type Vec } from "../mods/editor/scripts/model/sheet.ts";
import {
  profile,
  socket,
  type Socket,
  type Part,
} from "../mods/editor/scripts/character/catalog.ts";
import { detailParts, placedItems } from "../mods/editor/scripts/character/appearance.ts";
import { stops } from "../mods/editor/scripts/character/links.ts";
import { chartAt, atlasHeight } from "../mods/editor/scripts/character/surface.ts";
import type { DetailMesh } from "../mods/editor/scripts/character/geometry.ts";
import type { CharacterRig, RigLink } from "../mods/fur/scripts/sdk.ts";

// A body may have more editable links than physical bodies. Keep the two
// long bones of each limb stiff while the spine and tail can articulate.
const grouped = (p: Part) => !["chest", "waist", "tail"].includes(p);
const swingLimit: Partial<Record<Part, number>> = {
  tail: 36,
  thigh: 54,
  arm: 73,
  neck: 27,
  head: 32,
  foot: 24,
  hand: 40,
};
const mass: Record<Part, number> = {
  hips: 11,
  waist: 7,
  chest: 15,
  neck: 1.6,
  head: 5,
  arm: 2.4,
  forearm: 1.6,
  hand: 0.7,
  thigh: 7,
  shin: 3.3,
  foot: 1.3,
  tail: 3.5,
};
const bytes = (v: ArrayBufferView) =>
  Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64");
export function bindRig(
  lab: Swatch,
  mesh: DetailMesh,
  anchors: Float32Array,
  pile?: { data: Float32Array; detailed: number },
): CharacterRig {
  const s = lab.surface,
    { cage, net } = s.body!,
    body = s.shape.body!;
  const links: RigLink[] = [],
    groups = new Map<Socket, number[]>();
  for (const b of cage.bones) {
    const ids: number[] = [];
    const dims = profile(body, b.part, b.side);
    const cuts = stops[b.part];
    const parent = b.parent ? groups.get(b.parent) : undefined;
    const branch = b.part === "arm" ? 2 : b.part === "tail" || b.part === "thigh" ? 0 : -1;
    for (let i = 0; i < cuts.length; i++) {
      const up = i ? ids[i - 1] : parent?.at(branch);
      const origin = b.path[i],
        end = b.path[i + 1];
      const parentPoint = up === undefined ? [0, 0, 0] : links[up].origin;
      const name = i ? b.id + "." + String(i + 1) : b.id;
      const width = Math.min(dims.width, dims.depth) * 0.004;
      const taper =
        b.part === "tail" ? 0.49 + 0.51 * Math.sin((Math.PI * (i + 0.5)) / cuts.length) : 1;
      const edit = body.parts[b.id].links?.[i];
      const r = width * taper * Math.min(edit?.width ?? 100, edit?.depth ?? 100) * 0.01;
      const hinge = (b.part === "forearm" || b.part === "shin") && !i;
      const angle = ((dims.pitch ?? 0) * Math.PI) / 180;
      // The local hinge follows the posed bend plane, including an elbow
      // swung across the torso and upstream section edits.
      const axis =
        b.part === "forearm"
          ? articulation(
              (dims.turn ?? 0) * b.side,
              body.parts[socket("arm", b.side)].pitch ?? 0,
            ).vector(1, 0, 0)
          : ([1, 0, 0] as Vec);
      const hingeAxis = chartRotation(cage.frames, b.id, 0)?.vector(...axis) ?? axis;
      const limit = swingLimit[b.part] ?? 13;
      const rigid = grouped(b.part);
      ids.push(links.length);
      links.push({
        name,
        parent: up === undefined ? null : links[up].name,
        position: sub(origin, parentPoint),
        origin,
        end,
        owner: rigid ? b.id : name,
        radius: Math.max(0.009, r),
        mass: mass[b.part] / (rigid ? 1 : cuts.length),
        limit: (limit * Math.PI) / 180,
        ...(hinge
          ? {
              hingeAxis,
              hinge:
                b.part === "shin"
                  ? [-0.06 - angle, 2.1 - angle]
                  : [-2.4 + angle, Math.max(0, 0.08 + angle)],
            }
          : {}),
      });
    }
    groups.set(b.id, ids);
  }
  const weights = new Uint8Array(mesh.vertices.length * 3);
  const bind = (k: number, j: number, z = j, f = 0) => {
    weights[k * 3] = j;
    weights[k * 3 + 1] = z;
    weights[k * 3 + 2] = Math.round(255 * f);
  };
  const byName = new Map(links.map((v, i) => [v.name, i]));
  function chart(p: number, v: number) {
    const f = cage.faces[p],
      id = socket(f.part, f.side);
    const ids = groups.get(id);
    if (!ids) return [0, 0, 0];
    const t = f.along + v * f.step,
      cuts = stops[f.part];
    let i = 0;
    while (i + 1 < cuts.length && t > cuts[i]) i++;
    const a = cuts[i - 1] ?? 0,
      u = (t - a) / (cuts[i] - a);
    const adjacent = u > 0.5 ? ids[i + 1] : (ids[i - 1] ?? byName.get(links[ids[0]].parent ?? ""));
    // Fade across socket cuffs on the child side. All welded vertices
    // are bound once, irrespective of how many material charts share them.
    const w = adjacent === undefined ? 0 : Math.min(1, Math.abs(u - 0.5) * 2);
    return [ids[i], adjacent ?? ids[i], w * w * (3 - 2 * w) * (i === 0 && u < 0.5 ? 1 : 0.5)];
  }
  const count = s.vertices.length;
  for (let k = 0; k < count; k++) {
    const [a, b, t] = chart(net.owners[k], Math.floor(net.positions[k] / 17) / 16);
    bind(k, a, b, t);
  }
  const { head, paw } = detailParts(lab),
    hat = groups.get("head")!.at(-1)!;
  const first = count + head.vertices.length,
    last = first + paw.vertices.length;
  // Keep the jaw and crown connected when a clip rotates the upper
  // skull independently. Accessories inherit the same blend at their pin.
  const skull = links[hat],
    lower = groups.get("head")![0];
  const direction = unit(sub(skull.origin, links[lower].origin), [0, 1, 0]);
  const span = Math.max(0.02, Math.hypot(...sub(skull.origin, links[lower].origin)) * 0.55);
  const crown = (p: number[]) =>
    Math.min(1, Math.max(0, 0.5 + dot(sub(p, skull.origin), direction) / (span * 2)));
  for (let i = count; i < first; i++) bind(i, lower, hat, crown(mesh.vertices[i]));
  for (const [j, g] of paw.groups.entries()) {
    const id = socket(g.foot ? "foot" : "hand", g.index ? -1 : 1);
    const joint = groups.get(id)!.at(-1)!;
    for (let i = g.start; i < (paw.groups[j + 1]?.start ?? paw.vertices.length); i++)
      bind(first + i, joint);
  }
  const { pins, mesh: extra, fluffy } = placedItems(lab);
  for (const [j, { slot, point, start }] of pins.entries()) {
    let joint = hat,
      second = hat,
      weight = 0;
    if (slot.support?.kind === "paws") {
      let distance = Infinity;
      for (const g of paw.groups) {
        const id = socket(g.foot ? "foot" : "hand", g.index ? -1 : 1);
        const index = groups.get(id)!.at(-1)!;
        const d = Math.hypot(...sub(links[index].end, point));
        if (d < distance) {
          distance = d;
          joint = index;
        }
      }
    } else if (!slot.support) {
      const [a, b, w] = chart(chartAt(slot.u, slot.v), ((slot.v + 0.5) * atlasHeight) % 1);
      joint = a;
      second = b;
      weight = w;
    } else {
      joint = lower;
      second = hat;
      weight = crown(point);
    }
    for (let i = start; i < (pins[j + 1]?.start ?? extra.vertices.length); i++)
      bind(last + i, joint, second, weight);
  }
  const points = new Float32Array(mesh.vertices.length * 8);
  for (let i = 0; i < mesh.vertices.length; i++) points.set(mesh.vertices[i], i * 8);
  return {
    version: 1,
    links,
    points: bytes(points),
    indices: bytes(new Uint32Array(mesh.indices)),
    weights: bytes(weights),
    anchors: bytes(anchors),
    pile: pile ? bytes(pile.data) : undefined,
    pileStart: pile?.detailed ? 98304 : 49152,
    pileVertices: last - count + (fluffy ? extra.vertices.length : 0),
  };
}
