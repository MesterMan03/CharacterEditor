import { Physics, Scene, type Entity } from "@whatever-engine/api";
import type { JointSettings } from "@mods/playground";
import {
  P,
  clamp,
  distance,
  duplicate,
  place,
  pose,
  localPoint,
  worldPoint,
  right,
  zero,
  up,
  type Point3,
} from "./space.ts";
import { check, checkJoint } from "./rules.ts";
import { equip, propEntity } from "./shapes.ts";
import type { Room, Object3D } from "./room.ts";

export type Connection = { id: string; spec: JointSettings; enabled: boolean };
export type Link = Connection & {
  joint: Entity;
  line?: Entity;
  strain: number;
  peak: number;
  age: number;
};
const axes: Physics.JointAxis[] = ["linearX", "linearY", "linearZ"];
const cable = (s: JointSettings) => ["spring", "winch", "rope"].includes(s.kind);
function makeJoint(s: JointSettings, a: Object3D, b: Object3D) {
  const at = s.localA ?? zero(),
    bt = s.localB ?? zero();
  const common = {
    bodyA: a.physical(),
    connectedBody: b.physical(),
    anchorA: at,
    anchorB: bt,
    contactsEnabled: s.contacts ?? false,
  };
  if (s.kind === "ball") return Physics.Joint.spherical(common);
  if (s.kind === "nocollide")
    return Physics.Joint.generic({ ...common, contactsEnabled: false, rapier: { lockedAxes: [] } });
  const q = P.combine(P.inverse(b.rotation), a.rotation);
  if (s.kind === "weld") return Physics.Joint.fixed({ ...common, rotationB: q });
  const x = P.unit(s.axis ?? right);
  const local = { axisA: x, axisB: P.rotate(q, x) };
  const length = s.length ?? 1;
  if (s.kind === "slider")
    return Physics.Joint.prismatic({ ...common, ...local, limits: { min: -length, max: length } });
  const motor: Physics.Motor = {
    targetVelocity: s.speed ?? 3,
    maxForce: s.force ?? 200,
    damping: s.damping ?? 22,
    stiffness: 0,
  };
  if (s.kind === "motor" || s.kind === "hinge")
    return Physics.Joint.revolute({
      ...common,
      ...local,
      motor: s.kind === "motor" ? motor : undefined,
    });
  // One coupled linear distance, with free angular motion. These are native
  // solver constraints and react to contacts between script updates.
  return Physics.Joint.generic({
    ...common,
    rapier: {
      lockedAxes: [],
      coupledAxes: axes,
      limits: s.kind === "spring" ? {} : { linearX: { min: 0, max: length } },
      motors:
        s.kind === "spring"
          ? {
              linearX: {
                targetPosition: length,
                stiffness: s.stiffness ?? 65,
                damping: s.damping ?? 6,
                maxForce: s.force ?? 1800,
                model: "ForceBased",
              },
            }
          : {},
    },
  });
}
export function lineBetween(e: Entity, a: Point3, b: Point3, width = 0.011) {
  const v = P.minus(b, a);
  place(
    e,
    pose(P.lerp(a, b, 0.5), P.between(up, P.unit(v, up)), [
      width,
      Math.max(P.length(v), 0.0001),
      width,
    ]),
  );
}
export function rod(color: string) {
  const line = propEntity();
  equip(line, { name: "Link", id: "link", shape: "cylinder", size: [1, 1, 1], color });
  return line;
}
export class Joints {
  readonly all = new Map<string, Link>();
  constructor(
    readonly room: Room,
    readonly report: (s: string) => void,
  ) {}
  get(a: string) {
    return [...this.all.values()].filter((l) => l.spec.a === a || l.spec.b === a);
  }
  add(spec: JointSettings, id = this.room.authority.id("joint"), enabled = true) {
    checkJoint(spec);
    const a = this.room.objects.get(spec.a),
      b = this.room.objects.get(spec.b);
    check(
      a && b && a.kind === "prop" && b.kind === "prop",
      "Connect two props. Use Mount for characters.",
    );
    check(this.all.size < 2048, "Too many connections");
    const s = duplicate(spec);
    s.localA ??= zero();
    const point = worldPoint(a.root, s.localA);
    s.localB ??= cable(s) ? zero() : localPoint(b.root, point);
    s.length ??= Math.max(0.01, distance(point, worldPoint(b.root, s.localB)));
    const joint = Scene.createEntity();
    try {
      joint.setComponent(makeJoint(s, a, b));
      if (!enabled) joint.getComponent(Physics.Joint)!.enabled = false;
      const link: Link = { id, spec: s, joint, enabled, age: 0, peak: 0, strain: 0 };
      if (cable(s))
        link.line = rod(
          s.kind === "spring" ? "#f9b772" : s.kind === "rope" ? "#b2845e" : "#acbbd4",
        );
      this.remove(id);
      if (!this.room.onscreen) link.line?.setEnabled(false);
      this.all.set(id, link);
      return link;
    } catch (e) {
      joint.destroy();
      throw e;
    }
  }
  remove(id: string) {
    const l = this.all.get(id);
    if (!l) return;
    l.joint.destroy();
    l.line?.destroy();
    this.all.delete(id);
  }
  drop(object: string) {
    for (const l of this.get(object)) this.remove(l.id);
  }
  clear() {
    for (const id of this.all.keys()) this.remove(id);
  }
  enable(l: Link, on: boolean) {
    l.enabled = on;
    l.joint.getComponent(Physics.Joint)!.enabled = on;
    l.line?.setEnabled(on && this.room.onscreen);
  }
  show(on: boolean) {
    for (const l of this.all.values()) l.line?.setEnabled(on && l.enabled);
  }
  impact(id: string, strength: number) {
    for (const l of this.all.values()) {
      if (l.enabled && l.spec.breakForce && (l.spec.a === id || l.spec.b === id))
        l.peak = Math.max(strength, l.peak);
    }
  }
  update(dt: number) {
    for (const l of this.all.values()) {
      const s = l.spec,
        a = this.room.objects.get(s.a),
        b = this.room.objects.get(s.b);
      if (!a || !b) {
        this.remove(l.id);
        continue;
      }
      if (!l.enabled) continue;
      l.age += dt;
      const left = worldPoint(a.root, s.localA!),
        right = worldPoint(b.root, s.localB!);
      if (l.line) lineBetween(l.line, left, right, s.kind === "spring" ? 0.023 : 0.015);
      if (s.kind === "winch" && dt > 0) {
        const n = clamp(s.length! - (s.speed ?? 0.82) * dt, 0.05, 160);
        if (n !== s.length) {
          s.length = n;
          l.joint.editComponent(Physics.Joint, (j) => {
            j.rapier = { ...j.rapier, limits: { linearX: { min: 0, max: n } } };
          });
        }
      }
      const d = distance(left, right);
      const error =
        s.kind === "spring"
          ? Math.abs(d - s.length!)
          : cable(s) || s.kind === "slider"
            ? Math.max(0, d - s.length!)
            : s.kind === "nocollide"
              ? 0
              : d;
      l.strain = Math.max(l.peak, error * (s.stiffness ?? (s.kind === "spring" ? 65 : 15000)));
      l.peak = 0;
      if (s.breakForce && l.age > 0.12 && l.strain > s.breakForce) {
        this.remove(l.id);
        this.report("Connection broke under load");
      }
    }
  }
  export(): Connection[] {
    return [...this.all.values()].map(({ id, spec, enabled }) => ({
      id,
      spec: duplicate(spec),
      enabled,
    }));
  }
}
