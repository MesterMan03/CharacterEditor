import { maxJoints } from "./rules.ts";
import type { Actor } from "./actor.ts";
import { P, type Point3, type Rotation4 } from "./space.ts";
import { sideChange, type AnimationPose, type Fitted } from "./skeleton.ts";
import { check, jointKey, vector, number } from "./rules.ts";
import { type Region, inMask } from "./motion.ts";

// Store rotations relative to each rig's rest transforms. Applying the same
// pose to a differently shaped actor never imports another suit's lengths.
export type SavedPose = { rotations: Record<string, Rotation4>; hips: Point3 };
export function capturePose(fit: Fitted, source = fit.local): SavedPose {
  const rest = fit.rig.skeleton.rest,
    rotations: Record<string, Rotation4> = {};
  for (const k of fit.list)
    rotations[k] = P.combine(P.inverse(rest[k].rotation), source[k].rotation);
  return { rotations, hips: P.minus(source.hips.position, rest.hips.position) };
}
export function checkPose(saved: SavedPose) {
  check(
    saved?.rotations &&
      typeof saved.rotations === "object" &&
      !Array.isArray(saved.rotations) &&
      saved.rotations.hips &&
      vector(saved.hips, 100) &&
      Object.keys(saved.rotations).length <= maxJoints,
    "Invalid pose",
  );
  for (const [k, q] of Object.entries(saved.rotations))
    check(
      jointKey(k) &&
        Array.isArray(q) &&
        q.length === 4 &&
        q.every((n) => number(n, -1.01, 1.01)) &&
        Math.abs(Math.hypot(...q) - 1) < 0.01,
      "Invalid pose joint",
    );
}
export function turned(saved: SavedPose) {
  const rotations: Record<string, Rotation4> = {};
  for (const [k, r] of Object.entries(saved.rotations))
    rotations[sideChange(k)] = [r[0], -r[1], -r[2], r[3]];
  return { rotations, hips: [-saved.hips[0], saved.hips[1], saved.hips[2]] as Point3 };
}
export function restorePose(fit: Fitted, p: SavedPose, region: Region = "all", blend = 1) {
  checkPose(p);
  const rig = fit.rig.skeleton;
  const out = rig.pose(fit.local);
  for (const k of fit.list) {
    if (!inMask(k, region) || !p.rotations[k]) continue;
    const q = P.combine(rig.rest[k].rotation, p.rotations[k]);
    out[k].rotation = blend === 1 ? q : P.slerp(fit.local[k].rotation, q, blend);
    if (k === "hips")
      out[k].position = P.lerp(fit.local[k].position, P.plus(rig.rest[k].position, p.hips), blend);
  }
  return out;
}
export function hold(a: Actor, pose: AnimationPose) {
  if (a.doll) a.recover(undefined, true);
  if (a.frozen) a.freeze(false);
  a.goal = undefined;
  const m = a.motion;
  m.fade(0);
  m.state.hold = a.fit.rig.skeleton.pose(pose);
  m.state.pose = {};
  m.state.poseWeight = 1;
  m.state.pins = [];
  m.state.overlay = undefined;
  m.action = undefined;
  m.locomotion.active = false;
  a.fit.begin(a.fit.rig.skeleton.pose(pose), a.root);
}
export function unpose(a: Actor, fade = 0.2) {
  const m = a.motion;
  if (a.frozen) a.freeze(false);
  m.state.hold = undefined;
  m.state.pose = {};
  m.state.pins = [];
  m.state.poseWeight = 1;
  m.fade(fade);
}
