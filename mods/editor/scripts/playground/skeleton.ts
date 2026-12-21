import { Digits } from "./digits.ts";
import { arm, leg } from "./rules.ts";
export { arm, leg };
import { createCharacterSkeleton, type RigLink } from "@mods/fur";
import type { AnimationPose } from "@whatever-engine/api";
import type { Attachment } from "@mods/playground";
import type { BodyMetrics } from "./wardrobe.ts";
import {
  P,
  clamp,
  distance,
  worldPoint,
  pose,
  zero,
  up,
  type Point3,
  type Rotation4,
  type JointPose,
  type Ray,
} from "./space.ts";
export type { AnimationPose };
export type Rotations = Record<string, Point3>;
export type Pin = import("@mods/playground").IKPin;
export function axisFilter(d: Point3, mask?: boolean[]): Point3 {
  return mask ? [mask[0] ? d[0] : 0, mask[1] ? d[1] : 0, mask[2] ? d[2] : 0] : d;
}
export function localAnchor(l: RigLink, a: Attachment) {
  return P.plus(a.offset ?? zero(), P.minus(l.end, l.origin), a.fraction ?? 0);
}
export const group = (s: string) => s.split(".")[0];
export const isLeft = (s: string) => group(s).endsWith("L");
export function sideChange(name: string) {
  return name.replace(/[LR](?=\.|$)/, (c) => (c === "L" ? "R" : "L"));
}
export function jointLabel(name: string) {
  const k = group(name),
    n = name.slice(k.length + 1),
    side = /[LR]$/.test(k);
  const d = /^(finger|toe|thumb)(\d*)[LR]$/.exec(k);
  if (d)
    return (
      (isLeft(k) ? "L " : "R ") +
      (d[1] === "finger" ? "Finger " : d[1] === "toe" ? "Toe " : "Thumb") +
      d[2] +
      (n ? " tip" : " base")
    );
  const title = k.charAt(0).toUpperCase() + k.slice(1, side ? -1 : undefined);
  return (side ? (isLeft(k) ? "L " : "R ") : "") + title + (n ? " " + n : "");
}
export function rotateBy(local: AnimationPose, name: string, angles: Point3, weight = 1) {
  const t = local[name];
  if (t) t.rotation = P.combine(t.rotation, P.euler(...P.scale(angles, weight)));
}
export function mixPose(local: AnimationPose, rotations: Rotations, weight = 1) {
  for (const [name, v] of Object.entries(rotations)) {
    const row = local[name];
    if (row) row.rotation = P.slerp(row.rotation, P.euler(...v), weight);
  }
}

// The ray is unit length. Test the finite cylinder and both end caps. A
// closest-point/sphere approximation loses the front of a link at grazing
// angles, particularly along an extended arm.
export function rayCapsule(ray: Ray, start: Point3, end: Point3, radius: number) {
  const offset = P.minus(ray.origin, start),
    axis = P.minus(end, start);
  const a = P.dot(axis, axis),
    b = P.dot(axis, ray.direction),
    c = P.dot(axis, offset);
  const e = P.dot(offset, ray.direction),
    f = P.dot(offset, offset) - radius * radius;
  const n = a - b * b,
    m = a * e - b * c,
    disc = m * m - n * (a * f - c * c);
  let t = Infinity,
    fraction = 0;
  if (n > 1e-10 && disc >= 0) {
    const hit = (-m - Math.sqrt(disc)) / n;
    const k = c + hit * b;
    if (hit >= 0 && k >= 0 && k <= a) {
      t = hit;
      fraction = k / a;
    }
  }
  for (const k of [0, 1]) {
    const dot = e - b * k;
    const sphere = dot * dot - f + k * (2 * c - a);
    if (sphere < 0) continue;
    const hit = -dot - Math.sqrt(sphere);
    if (hit >= 0 && hit < t) {
      t = hit;
      fraction = k;
    }
  }
  if (!Number.isFinite(t)) return;
  const at = P.plus(ray.origin, ray.direction, t);
  const center = P.plus(start, axis, fraction);
  return { distance: t, at, normal: P.unit(P.minus(at, center), up), fraction };
}

// The editable body may have several links along one upper arm. Solve
// around the anatomical hinge, preserving all authored intermediate bends.
// Keep world transforms for both participants so pins use identical units.
export class Fitted {
  readonly rig;
  readonly digits: Digits;
  readonly bones = new Map<string, RigLink>();
  private branches = new Map<string, RigLink[]>();
  readonly list: string[] = [];
  readonly groups: string[] = [];
  readonly restArm: Record<string, Rotation4> = {};
  readonly model: BodyMetrics;
  world: AnimationPose;
  local: AnimationPose;
  root: JointPose;
  protected = new Set<string>();
  readonly passive = new Set<string>();
  constructor(model: BodyMetrics) {
    this.model = model;
    this.digits = new Digits(model.links);
    this.rig = createCharacterSkeleton(model.links);
    for (const l of model.links) {
      this.bones.set(l.name, l);
      this.list.push(l.name);
      if (!l.name.includes(".")) this.groups.push(l.name);
      this.branches.set(l.name, [l]);
      let up = l.parent;
      while (up) {
        this.branches.get(up)!.push(l);
        up = this.bones.get(up)!.parent;
      }
    }
    this.root = pose([0, model.ground, 0]);
    this.local = this.rig.skeleton.pose();
    this.world = this.rig.skeleton.evaluate(this.local, this.root);
    for (const s of ["L", "R"]) {
      const a = this.bones.get("arm" + s)!.origin,
        b = this.bones.get("forearm" + s)!.origin,
        c = this.bones.get("hand" + s)!.origin;
      const sign = s === "L" ? 1 : -1;
      const q = P.between(P.minus(b, a), [sign * 0.31, -0.945, -0.046]);
      this.restArm["arm" + s] = q;
      this.restArm["forearm" + s] = P.between(
        P.minus(c, b),
        P.rotate(P.inverse(q), [sign * 0.185, -0.943, 0.27]),
      );
    }
  }
  begin(local = this.local, root = this.root) {
    this.root = root;
    this.local = local;
    this.world = this.rig.skeleton.evaluate(local, root);
  }
  evaluate() {
    return this.rig.skeleton.evaluate(this.local);
  }
  refresh(start: string) {
    for (const l of this.branches.get(start) ?? []) {
      const p = l.parent ? this.world[l.parent] : this.root;
      this.world[l.name] = P.compose(p, this.local[l.name]);
    }
  }
  setRotation(name: string, target: Rotation4, weight = 1) {
    const l = this.bones.get(name);
    if (!l || weight <= 0 || this.protected.has(name) || this.passive.has(name)) return;
    const parent = l.parent ? this.world[l.parent] : this.root;
    const q = P.combine(P.inverse(parent.rotation), target);
    this.local[name].rotation = P.normalize(
      weight >= 1 ? q : P.slerp(this.local[name].rotation, q, weight),
    );
    this.refresh(name);
  }
  aim(name: string, axis: Point3, target: Point3, weight = 1, max = 180) {
    const p = this.world[name];
    if (!p) return;
    const v = P.minus(target, p.position);
    if (P.length(v) < 1e-5) return;
    const diff = P.between(P.rotate(p.rotation, axis), v);
    const degrees = (2 * Math.acos(clamp(Math.abs(diff[3]), 0, 1)) * 180) / Math.PI;
    this.setRotation(
      name,
      P.combine(diff, p.rotation),
      weight * Math.min(1, max / Math.max(0.0001, degrees)),
    );
  }
  point(a: Attachment) {
    const l = this.bones.get(a.joint);
    if (!l) throw Error("Missing attachment point " + a.joint);
    return worldPoint(this.world[a.joint], localAnchor(l, a));
  }
  segment(l: RigLink) {
    const joint = this.world[l.name];
    return { start: joint.position, end: worldPoint(joint, P.minus(l.end, l.origin)) };
  }
  pick(ray: Ray, radius = 1) {
    let best: { distance: number; anchor: Attachment; at: Point3; normal: Point3 } | undefined;
    for (const l of this.model.links) {
      const { start, end } = this.segment(l);
      const hit = rayCapsule(ray, start, end, Math.max(l.digit ? 0.005 : 0.025, l.radius * radius));
      if (hit && (!best || hit.distance < best.distance)) {
        const { distance, at, normal, fraction } = hit;
        best = { distance, at, normal, anchor: { joint: l.name, fraction } };
      }
    }
    return best;
  }
  private rotatePoint(joint: string, from: Point3, to: Point3, weight: number, limit = 180) {
    const t = this.world[joint];
    if (!t || this.protected.has(joint) || weight <= 0) return;
    const x = P.minus(from, t.position),
      y = P.minus(to, t.position);
    if (P.length(x) < 1e-6 || P.length(y) < 1e-6) return;
    const q = P.between(x, y);
    const span = (2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 180) / Math.PI;
    this.setRotation(
      joint,
      P.combine(q, t.rotation),
      weight * Math.min(1, limit / Math.max(1e-4, span)),
    );
  }
  private hinge(
    a: Attachment,
    target: Point3,
    base: string,
    mid: string,
    pole: Point3,
    amount: number,
  ) {
    const start = this.world[base].position,
      bend = this.world[mid].position,
      end = this.point(a);
    const l1 = distance(start, bend),
      l2 = distance(bend, end);
    if (Math.min(l1, l2) < 0.0001) return false;
    const t = P.minus(target, start),
      axis = P.unit(t, P.unit(P.minus(end, start), up));
    const max = l1 + l2 - 0.0001,
      min = Math.abs(l2 - l1) + 0.0001;
    const l = clamp(P.length(t), min, max);
    const d = (l * l + l1 * l1 - l2 * l2) / (2 * l);
    const height = Math.sqrt(Math.max(0, l1 * l1 - d * d));
    const project = (v: Point3) => P.plus(v, axis, -P.dot(axis, v));
    let across = project(P.minus(pole, start));
    if (P.length(across) < 1e-4) across = project(P.minus(bend, start));
    if (P.length(across) < 1e-4) across = P.cross(axis, Math.abs(axis[1]) < 0.9 ? up : [1, 0, 0]);
    const pivot = P.plus(P.plus(start, axis, d), P.unit(across), height);
    this.rotatePoint(base, bend, pivot, amount);
    this.rotatePoint(mid, this.point(a), P.plus(start, axis, l), amount);
    return true;
  }
  // Pole is a WORLD point. Zero-length anchor offsets are legitimate,
  // especially on shoulders. Solve the nearest useful upstream joints.
  reach(a: Attachment, target: Point3, pole?: Point3, weight = 1, spine = true) {
    let at = this.point(a);
    const name = a.joint;
    if (this.passive.has(name) || weight <= 0 || distance(at, target) < 0.00005)
      return distance(at, target);
    const s = isLeft(name) ? "L" : "R",
      sign = s === "L" ? 1 : -1;
    const arms = arm(name),
      legs = leg(name),
      base = (arms ? "arm" : "thigh") + s,
      mid = (arms ? "forearm" : "shin") + s;
    if (arms || legs) {
      // Let the two short links spend a little of the reach first. The
      // elbow / knee solver takes the remainder and respects existing locks.
      const distal = this.bones.get(name);
      if (distal?.digit) {
        if (distal.digit.segment === 2) this.rotatePoint(name, at, target, weight, 22);
        this.rotatePoint(
          distal.digit.segment === 2 ? distal.parent! : name,
          this.point(a),
          target,
          weight,
          18,
        );
        at = this.point(a);
      }
      const pivot = this.world[base].position;
      const toward =
        pole ??
        P.plus(
          pivot,
          P.rotate(
            this.root.rotation,
            arms ? [sign * 0.26, -0.46, -0.57] : [sign * 0.09, -0.08, 1],
          ),
        );
      if (group(name) === base || !this.hinge(a, target, base, mid, toward, weight))
        this.rotatePoint(base, at, target, weight);
      const miss = distance(this.point(a), target);
      if (!spine || legs || miss < 0.009) return miss;
      // Give a stretched arm a little torso reach. Never rotate hips or
      // lower limbs as a side effect of a carrying or shoulder constraint.
      for (const root of ["chest", "waist"]) {
        this.rotatePoint(root, this.point(a), target, 0.37 * weight, 6);
      }
    } else {
      let row = this.bones.get(name),
        depth = 0;
      while (row && row.name !== "hips" && depth++ < 12) {
        if (!this.protected.has(row.name)) {
          const long = row.name.startsWith("tail");
          this.rotatePoint(
            row.name,
            this.point(a),
            target,
            weight * (long ? 0.78 : 0.56),
            long ? 33 : 15,
          );
        }
        row = row.parent ? this.bones.get(row.parent) : undefined;
      }
    }
    return distance(this.point(a), target);
  }
  pin(pin: Pin, target = pin.at) {
    const a = pin.anchor,
      from = this.point(a),
      d = axisFilter(P.minus(target, from), pin.axes);
    const p = P.plus(from, d);
    this.reach(a, p, pin.pole, pin.weight);
    if (pin.rotation) {
      this.setRotation(a.joint, pin.rotation, pin.weight);
      const off = P.minus(this.point(a), this.world[a.joint].position);
      this.reach({ joint: a.joint }, P.minus(p, off), pin.pole, pin.weight);
      this.setRotation(a.joint, pin.rotation, pin.weight);
    }
    return distance(p, this.point(a));
  }
  eye() {
    const l = this.bones.get("head.2") ?? this.bones.get("head");
    if (!l) return worldPoint(this.root, this.model.eye);
    return worldPoint(this.world[l.name], P.minus(this.model.eye, l.origin));
  }
}
