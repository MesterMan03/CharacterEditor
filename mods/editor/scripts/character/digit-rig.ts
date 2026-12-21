import type { RigLink } from "@mods/fur";
import { cross, dot, sub, unit, type Vec } from "../model/sheet.ts";
import type { DigitPart } from "./digit-shapes.ts";
import type { paws } from "./paws.ts";

type Paw = ReturnType<typeof paws>;
type Group = Paw["groups"][number];
type Bind = (vertex: number, joint: number, second?: number, weight?: number) => void;
const blend = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
function center(vertices: number[][], start: number, end: number): Vec {
  const c: Vec = [0, 0, 0];
  for (let k = start; k < end; k++) for (let j = 0; j < 3; j++) c[j] += vertices[k][j];
  for (let j = 0; j < 3; j++) c[j] /= end - start;
  return c;
}
// Sample the *finished* rings. This includes rest curl, independently scaled
// digits, sculpt offsets, wrist twist and upstream section edits on either side.
function centerline(group: Group, part: DigitPart, vertices: number[][]): [Vec, Vec, Vec] {
  const { solid } = part;
  if ("steps" in solid) {
    const row = (t: number) => {
      const j = Math.round(solid.steps * t);
      if (j === solid.steps) return center(vertices, solid.end - 1, solid.end);
      // All digit sweeps start with a nonzero ring followed by one cap vertex.
      const k = solid.start + 1 + j * solid.n;
      return center(vertices, k, k + solid.n);
    };
    return [row(part.role === "feather" ? 0.12 : group.foot ? 0.27 : 0.31), row(0.65), row(1)];
  }
  // Rounded toe caps and split hooves are ellipsoids. Their latitude rows
  // cross the toe, so find the two poles along the fitted forward direction.
  const forward = unit(group.forward, [0, 0, 1]);
  const c = center(vertices, solid.start, solid.end);
  let min = 0,
    max = 0;
  for (let i = solid.start; i < solid.end; i++) {
    const t = dot(sub(vertices[i], c), forward);
    min = Math.min(min, t);
    max = Math.max(max, t);
  }
  const along = (t: number): Vec => [
    c[0] + forward[0] * t,
    c[1] + forward[1] * t,
    c[2] + forward[2] * t,
  ];
  return [along(min * 0.72), along(max * 0.17), along(max * 0.95)];
}

export function fitDigits(
  paw: Paw,
  group: Group,
  links: RigLink[],
  parent: number,
  first: number,
  bind: Bind,
) {
  const { foot, index, parts } = group,
    vertices = paw.vertices;
  const side = index ? "R" : "L",
    owner = links[parent].owner;
  const palm = unit(group.palm, [0, -1, 0]),
    outward = unit(group.outward, [1, 0, 0]);
  const pairs = new Map<number, number>();
  for (const part of parts) {
    const { role, ordinal, solid } = part;
    if (role === "web" || role === "cover") continue;
    const points = centerline(group, part, vertices);
    const kind = role === "digit" ? (foot ? "toe" : "finger") : role;
    const base = role === "thumb" ? "thumb" + side : (foot ? "toe" : "finger") + ordinal + side;
    const curl = role === "thumb" ? unit(sub(palm, outward), palm) : palm;
    const knuckle = links.length;
    pairs.set(ordinal, knuckle);
    for (const segment of [1, 2] as const) {
      const origin = points[segment - 1],
        end = points[segment];
      const up = links[segment === 1 ? parent : knuckle];
      const vector = sub(end, origin);
      const curlAxis = unit(cross(vector, curl), [1, 0, 0]);
      // Keep the two control axes perpendicular for independent curl and
      // spread values, even on a thumb fitted diagonally across the palm.
      const perpendicular = unit(cross(vector, curlAxis), [0, 1, 0]);
      const spreadAxis: Vec =
        dot(perpendicular, cross(vector, outward)) < 0
          ? [-perpendicular[0], -perpendicular[1], -perpendicular[2]]
          : perpendicular;
      const radius = Math.min(group.radius * (foot ? 0.106 : 0.179), Math.hypot(...vector) * 0.43);
      links.push({
        name: segment === 1 ? base : base + ".2",
        owner,
        parent: up.name,
        position: sub(origin, up.origin),
        origin,
        end,
        radius: Math.max(0.003, radius),
        mass: 0.012,
        limit: role === "hoof" ? 0.31 : 1.28,
        digit: { kind, index: ordinal, segment, curlAxis, spreadAxis },
      });
    }
    const a = points[0],
      m = points[1],
      b = points[2];
    const axis = sub(b, a),
      range = Math.max(1e-10, dot(axis, axis));
    const joint = dot(sub(m, a), axis) / range;
    for (let i = solid.start; i < part.end; i++) {
      const v = first + i;
      if (i >= part.nail) {
        bind(v, knuckle + 1);
        continue;
      }
      let progress = dot(sub(vertices[i], a), axis) / range,
        bend = joint;
      if ("steps" in solid && i < solid.end) {
        // Use the entire ring's position along the arc. On a curled glove,
        // projection alone can send the inner cushion to the wrong joint.
        const row = Math.min(solid.steps, Math.max(0, Math.floor((i - solid.start - 1) / solid.n)));
        const start = Math.round((role === "feather" ? 0.12 : foot ? 0.27 : 0.31) * solid.steps);
        progress = (row - start) / (solid.steps - start);
        bend = (Math.round(solid.steps * 0.65) - start) / (solid.steps - start);
      }
      if (progress < 0.24) bind(v, parent, knuckle, blend((progress + 0.19) / 0.43));
      else bind(v, knuckle, knuckle + 1, blend((progress - bend + 0.2) / 0.4));
    }
  }
  // Bridge adjacent knuckles for webbing and drive each short covert
  // feather with the primary under it. The palm pad and heel stay put.
  for (const part of parts) {
    if (part.role !== "web" && part.role !== "cover") continue;
    const left = pairs.get(part.ordinal)!;
    const right = part.role === "web" ? pairs.get(part.ordinal + 1)! : left;
    const origin = links[left].origin,
      axis = sub(links[right].origin, origin);
    const span = Math.max(1e-10, dot(axis, axis));
    for (let i = part.solid.start; i < part.end; i++)
      bind(first + i, left, right, blend(dot(sub(vertices[i], origin), axis) / span));
  }
}
