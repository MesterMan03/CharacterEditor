import type { Fitted } from "./skeleton.ts";
import { P, clamp, forward, type Point3, type Rotation4 } from "./space.ts";
const perpendicular = (n: Point3, axis: Point3, otherwise: Point3) =>
  P.unit(P.plus(n, axis, -P.dot(n, axis)), otherwise);
// Palm normals come from the actual fitted finger hinges. This works with
// custom wrist twists, left/right hands and different digit counts.
export function glove(f: Fitted, side: "L" | "R", along: Point3, palm: Point3) {
  const joint = "hand" + side;
  const hand = f.bones.get(joint)!;
  const reach = P.minus((f.bones.get(joint + ".2") ?? hand).end, hand.origin),
    size = P.length(reach);
  let normal: Point3 = [0, 0, 0];
  for (const d of f.digits.paws.get(joint) ?? []) {
    if (!d.digit?.index) continue;
    normal = P.plus(normal, P.unit(P.cross(d.digit.curlAxis, P.minus(d.end, d.origin))));
  }
  const pad = P.unit(normal, [side === "L" ? -1 : 1, 0, 0]);
  const direction = P.unit(along, forward),
    swing = P.between(P.unit(reach, [0, -1, 0]), direction);
  const from = perpendicular(P.rotate(swing, pad), direction, [1, 0, 0]);
  const to = perpendicular(palm, direction, [1, 0, 0]);
  const half = 0.5 * Math.atan2(P.dot(direction, P.cross(from, to)), P.dot(from, to));
  const twist: Rotation4 = [...P.scale(direction, Math.sin(half)), Math.cos(half)];
  const rotation = P.normalize(P.combine(twist, swing));
  const thickness = clamp(Math.max(hand.radius * 0.76, size * 0.28), 0.026, 0.082);
  const contact = P.plus(P.scale(reach, side === "L" ? 1.06 : 0.69), pad, thickness);
  return { joint, rotation, contact };
}
