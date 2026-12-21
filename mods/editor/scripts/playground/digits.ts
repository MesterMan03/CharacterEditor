import type { DigitJoint, RigLink } from "@mods/fur";
import type { Fitted, Rotations } from "./skeleton.ts";
import { P, angles, rad, deltaAngle, type Point3, type Rotation4 } from "./space.ts";
export const handSigns = ["Open", "Fist", "Grip", "Point", "Peace", "Spread"] as const;
export const footSigns = ["Rest", "Curl", "Lift", "Spread"] as const;
export type Gesture = (typeof handSigns)[number] | (typeof footSigns)[number] | "Trigger";
export type Flex = { base: number; tip: number; spread: number };
function turn(axis: Point3, v: number): Rotation4 {
  const q = v * rad * 0.5,
    s = Math.sin(q);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(q)];
}
export function digitRotation(j: DigitJoint, v: Flex) {
  const curl = turn(j.curlAxis, j.segment === 1 ? v.base : v.tip);
  return j.segment === 1 && v.spread ? P.combine(turn(j.spreadAxis, v.spread), curl) : curl;
}
function read(axis: Point3, v?: Point3) {
  if (!v) return 0;
  const [x, y, z, w] = P.euler(...v);
  return (
    Math.round(
      deltaAngle(0, (2 * Math.atan2(x * axis[0] + y * axis[1] + z * axis[2], w)) / rad) * 10,
    ) / 10
  );
}
export function flexValues(f: Fitted, root: RigLink, pose: Rotations) {
  const tip = f.bones.get(root.name + ".2")!;
  return {
    base: read(root.digit!.curlAxis, pose[root.name]),
    tip: read(tip.digit!.curlAxis, pose[tip.name]),
    spread: read(root.digit!.spreadAxis, pose[root.name]),
  };
}
export function gesture(j: DigitJoint, name: Gesture, count: number): Flex {
  const thumb = j.kind === "thumb",
    i = j.index;
  const fan = thumb ? -1 : count > 1 ? (2 * (i - 1)) / (count - 1) - 1 : 0;
  let base = 0,
    tip = 0,
    spread = 0;
  switch (name) {
    case "Open":
      base = thumb ? -7 : -12;
      tip = -10;
      spread = fan * 5;
      break;
    case "Lift":
      base = -17;
      tip = -6;
      break;
    case "Spread":
      base = -4;
      spread = fan * 19;
      break;
    case "Curl":
      base = 18;
      tip = 14;
      break;
    case "Point":
    case "Peace":
    case "Fist":
      if (((name === "Point" || name === "Peace") && i === 1) || (name === "Peace" && i === 2)) {
        base = -14;
        tip = -11;
        spread = name === "Peace" ? (i === 1 ? -13 : 12) : 0;
      } else {
        base = thumb ? 22 : 47;
        tip = thumb ? 14 : 44;
        spread = thumb ? 9 : 0;
      }
      break;
    case "Trigger":
    case "Grip":
      base = thumb ? 17 : i === 1 && name === "Trigger" ? 9 : 28;
      tip = thumb ? 13 : i === 1 && name === "Trigger" ? 19 : 26;
      break;
  }
  const scale = j.kind === "hoof" ? 0.26 : j.kind === "feather" ? 0.62 : 1;
  return { base: base * scale, tip: tip * scale, spread: spread * scale };
}
export function poseDigit(f: Fitted, root: RigLink, values: Flex, target: Rotations) {
  for (const name of [root.name, root.name + ".2"]) {
    const j = f.bones.get(name)!.digit!;
    target[name] = angles(digitRotation(j, values));
  }
}
// Precompute per fitted rig. The action layer leaves manually keyed or
// disabled digits alone and never changes the collision capsule.
export class Digits {
  readonly paws = new Map<string, RigLink[]>();
  private cache = new Map<string, [string, Rotation4][]>();
  constructor(links: RigLink[]) {
    for (const l of links)
      if (l.digit?.segment === 1) {
        let list = this.paws.get(l.owner);
        if (!list) this.paws.set(l.owner, (list = []));
        list.push(l);
      }
  }
  play(f: Fitted, owner: string, sign: Gesture, amount: number, locked?: Rotations) {
    const list = this.paws.get(owner);
    if (!list || amount <= 0 || f.passive.has(owner) || f.protected.has(owner)) return;
    const k = owner + sign;
    let targets = this.cache.get(k);
    if (!targets) {
      const count = list.filter((l) => l.digit!.index).length;
      this.cache.set(k, (targets = []));
      for (const l of list) {
        const v = gesture(l.digit!, sign, count);
        for (const name of [l.name, l.name + ".2"])
          targets.push([name, digitRotation(f.bones.get(name)!.digit!, v)]);
      }
    }
    for (const [name, q] of targets)
      if (!locked?.[name] && !f.protected.has(name) && !f.passive.has(name)) {
        const p = f.local[name];
        p.rotation = amount >= 1 ? [...q] : P.slerp(p.rotation, q, amount);
      }
    f.refresh(owner);
  }
}
