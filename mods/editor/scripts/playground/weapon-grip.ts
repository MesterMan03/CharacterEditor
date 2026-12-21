import type { Weapon } from "@mods/playground";
import {
  P,
  clamp,
  forward,
  pose,
  worldPoint,
  type Point3,
  type JointPose,
  type Rotation4,
} from "./space.ts";
import type { Fitted } from "./skeleton.ts";
import type { Actor } from "./actor.ts";

const perpendicular = (n: Point3, axis: Point3, otherwise: Point3) =>
  P.unit(P.plus(n, axis, -P.dot(n, axis)), otherwise);
// Palm normals come from the actual fitted finger hinges. This works with
// custom wrist twists, left/right hands and different digit counts.
function glove(f: Fitted, side: "L" | "R", along: Point3, palm: Point3) {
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
function grasp(
  f: Fitted,
  side: "L" | "R",
  frame: JointPose,
  where: Point3,
  pole: Point3,
  along: Point3,
  palm: Point3,
) {
  const { joint, rotation, contact } = glove(f, side, along, palm);
  const q = P.combine(frame.rotation, rotation),
    offset = P.rotate(q, contact);
  const desired = worldPoint(frame, where);
  const wrist = P.minus(desired, offset);
  f.reach({ joint }, wrist, pole, 1, false);
  f.setRotation(joint, q);
  return P.plus(f.world[joint].position, P.rotate(f.world[joint].rotation, contact));
}
// Both hand contacts live in the weapon model's grip frame. Resolve the
// dominant wrist before the support arm, including the unreachable case.
export function holdWeapon(
  a: Actor,
  w: Weapon,
  view: JointPose,
  zoom: number,
  kick: number,
  reload: number,
) {
  const spec = w.grip;
  const rest: Point3 = spec?.rest ?? [-0.2, -0.26, 0.34],
    aim: Point3 = spec?.aim ?? [0, -0.17, 0.35];
  const f = a.fit;
  const p = P.lerp(rest, aim, zoom);
  const offset: Point3 = [
    p[0] - 0.035 * reload,
    p[1] - 0.084 * reload - 0.006 * kick,
    p[2] - 0.054 * reload - 0.012 * kick,
  ];
  const roll = (spec?.roll ?? -4) * (1 - zoom);
  const base = pose(
    worldPoint(view, offset),
    P.combine(view.rotation, P.euler(19 * reload - kick * 1.72, 10 * reload, roll + 38 * reload)),
  );
  const active = !a.frozen && !a.motion.action;
  const trigger = (base: JointPose) => {
    const at = active
      ? grasp(
          f,
          "R",
          base,
          [-0.02, -0.026, -0.009],
          worldPoint(view, [-0.58, -0.59, -0.34]),
          [0.19, 0.08, 1],
          [1, 0.11, 0],
        )
      : f.point({ joint: "handR", fraction: 0.72 });
    return pose(P.minus(at, P.rotate(base.rotation, [-0.02, -0.026, -0.009])), base.rotation);
  };
  let grip = trigger(base);
  if (w.support && active && !a.limbs.has("armL")) {
    const t = ((spec?.palm ?? 63) * Math.PI) / 180;
    const palm: Point3 = [-Math.cos(t), Math.sin(t), 0.32];
    const where = P.plus(w.support, palm, -0.027);
    const slide = P.lerp(where, spec?.reload ?? [0.025, -0.116, 0.02], reload);
    // Wrap an underhand grip across the barrel, while a vertical handle
    // brings the index finger round its front and keeps the thumb on top.
    const wrap = Math.sin(t);
    const cradle = () =>
      grasp(
        f,
        "L",
        grip,
        slide,
        worldPoint(view, [0.51, -0.61, -0.18]),
        [-0.48 - 0.35 * wrap, 0.19 - 0.18 * wrap, 1 - 0.34 * wrap],
        palm,
      );
    const hit = cradle();
    // A very long fore-end can sit outside the other arm's reach. Tuck
    // the stock into the shoulder and carry it closer to the midline.
    // Avoid moving a sight away from the reticle during a zoom.
    if (zoom < 1 && reload < 0.98) {
      const error = P.rotate(P.inverse(view.rotation), P.minus(hit, worldPoint(grip, slide)));
      const tuck: Point3 = [
        clamp(error[0], 0, 0.045),
        clamp(error[1], -0.012, 0.016),
        clamp(error[2], -0.053, 0),
      ];
      if (P.length(tuck) > 0.001) {
        const q = P.plus(
          grip.position,
          P.rotate(view.rotation, tuck),
          (1 - zoom) * (1 - reload) * 0.91,
        );
        grip = trigger(pose(q, base.rotation));
        cradle();
      }
    }
  }
  return grip;
}
