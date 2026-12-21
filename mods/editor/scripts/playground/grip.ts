import { Physics, type Entity } from "@whatever-engine/api";
import {
  P,
  clamp,
  limit,
  localPoint,
  pose,
  worldPoint,
  zero,
  ease,
  type Point3,
  type Rotation4,
  type Ray,
} from "./space.ts";
import type { Object3D, Hit } from "./room.ts";
import type { Session } from "./session.ts";

type Grip = {
  object: Object3D;
  body: Entity;
  local: Point3;
  depth: number;
  rotation?: Rotation4;
  at: Point3;
  target: Point3;
  joint?: string;
  previous?: Point3;
};
export function spin(
  body: Physics.BodyHandle,
  state: Physics.BodyState,
  target: Rotation4,
  dt: number,
) {
  const q = P.combine(target, P.inverse(state.rotation));
  const rate = 31 * (q[3] >= 0 ? 1 : -1);
  const omega = limit([q[0] * rate, q[1] * rate, q[2] * rate], 12);
  body.setAngularVelocity(P.lerp(state.angularVelocity, omega, ease(21, dt)));
}
// A local-space handle lets off-centre grabs rotate props. Apply the
// impulse at that point, damping the actual velocity of the grabbed point.
export function spring(
  body: Physics.BodyHandle,
  at: Point3,
  target: Point3,
  dt: number,
  freq: number,
  force: number,
  gravity: Point3,
) {
  const s = body.state();
  const arm = P.minus(at, s.centerOfMass);
  const speed = P.plus(s.linearVelocity, P.cross(s.angularVelocity, arm));
  const delta = P.minus(target, at);
  const drive = P.scale(delta, freq * freq);
  const accel = P.minus(P.plus(drive, speed, -1.85 * freq), gravity);
  // Implicit damping tames the angular leverage of small, light bodies.
  const k = dt / (1 + 1.85 * freq * dt + (freq * dt) ** 2);
  const value = limit(P.scale(accel, k * Math.min(s.mass, 500)), Math.min(force * dt, s.mass * 12));
  body.applyImpulse(value, { point: at });
  return s;
}
export class Grab {
  current?: Grip;
  strength = 17;
  force = 3200;
  lockRotation = true;
  throwSpeed = 14;
  constructor(readonly session: Session) {}
  start(hit: Hit, limb = true, centre = false, depth = hit.distance) {
    const o = hit.object;
    if (!o || (o.kind === "actor" && o.riding)) return false;
    if (o.frozen) o.freeze(false);
    if (limb && o.kind === "actor") this.session.ragdoll(o);
    const joint = hit.anchor?.joint;
    const entity = o.physical(joint);
    const s = Physics.body(entity).state(),
      basis = pose(s.position, s.rotation);
    const at = centre ? s.centerOfMass : hit.at;
    this.current = {
      object: o,
      body: entity,
      local: localPoint(basis, at),
      at,
      target: at,
      joint,
      depth: clamp(depth, 0.28, 85),
      rotation: this.lockRotation && o.kind === "prop" ? [...s.rotation] : undefined,
    };
    return true;
  }
  rotate(dx: number, dy: number) {
    const g = this.current;
    if (!g || g.object.kind !== "prop") return;
    g.rotation = P.combine(P.euler(dy, -dx, 0), g.rotation ?? g.object.rotation);
  }
  drag(ray: Ray, dt: number, wheel = 0, target?: Point3) {
    const g = this.current;
    if (!g) return;
    const o = g.object;
    if (
      this.session.objects.get(o.id) !== o ||
      !g.body.exists ||
      o.frozen ||
      (o.kind === "actor" && o.riding)
    ) {
      this.release();
      return;
    }
    const b = Physics.body(g.body),
      s = b.state();
    const tr = pose(s.position, s.rotation);
    g.at = worldPoint(tr, g.local);
    g.depth = clamp(g.depth * 1.12 ** wheel, 0.28, 85);
    g.target = target ?? P.plus(ray.origin, ray.direction, g.depth);
    if (!dt) {
      const offset = P.rotate(g.rotation ?? s.rotation, g.local);
      const at = P.minus(g.target, offset);
      b.teleport(at, { rotation: g.rotation ?? s.rotation })
        .setLinearVelocity(zero())
        .setAngularVelocity(zero());
      return;
    }
    spring(b, g.at, g.target, dt, this.strength, this.force, this.session.gravity);
    if (g.rotation) spin(b, s, g.rotation, dt);
    else if (o.kind === "prop") b.setAngularVelocity(P.scale(s.angularVelocity, Math.exp(-dt * 3)));
    g.previous = g.target;
  }
  release(throwDirection?: Point3, freeze = false) {
    const g = this.current;
    this.current = undefined;
    if (!g || !g.body.exists || this.session.objects.get(g.object.id) !== g.object) return;
    if (throwDirection)
      Physics.body(g.body).setLinearVelocity(P.scale(throwDirection, this.throwSpeed));
    if (freeze) g.object.freeze(true);
  }
}
