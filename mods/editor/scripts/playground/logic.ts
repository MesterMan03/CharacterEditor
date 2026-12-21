import { Physics } from "@whatever-engine/api";
import type { Wire, CircuitGate } from "@mods/playground";
import {
  P,
  clamp,
  distance,
  duplicate,
  localPoint,
  up,
  forward,
  turn,
  type Point3,
} from "./space.ts";
import type { Session } from "./session.ts";
import { check, checkWire } from "./rules.ts";
import type { Thing } from "./prop.ts";
import type { Object3D } from "./room.ts";

export type Gate = CircuitGate;
export type Relay = Wire & {
  id: string;
  enabled: boolean;
  gate: Gate;
  interval: number;
  count: number;
  cooldown: number;
};
export type Trigger = Pick<Relay, "id" | "gate" | "interval" | "cooldown">;
export type Pulse = { id: string; when: number };
type Connection = Relay & { last: number; next: number };
// Edges are always queued. A self-wired device advances at most once per
// simulation tick, and a ring of mods cannot monopolise a client frame.
export class Circuit {
  readonly wires = new Map<string, Connection>();
  queue: Pulse[] = [];
  constructor(readonly session: Session) {}
  connect(w: Wire, options: Partial<Connection> = {}) {
    const s = this.session;
    checkWire(w);
    check(s.objects.has(w.source) && s.objects.has(w.target), "Select an input and output");
    check(this.wires.size < 4096, "Too many signals");
    const id = options.id ?? s.authority.id("wire");
    const interval = options.interval ?? 2;
    const c: Connection = {
      ...duplicate(w),
      id,
      gate: options.gate ?? "every",
      interval,
      enabled: options.enabled ?? true,
      count: options.count ?? 0,
      cooldown: options.cooldown ?? 0.2,
      last: options.last ?? -1e8,
      next: options.next ?? s.seconds + interval,
    };
    this.wires.set(id, c);
    return c;
  }
  remove(id: string) {
    this.wires.delete(id);
    this.queue = this.queue.filter((p) => p.id !== id);
  }
  drop(object: string) {
    for (const c of this.wires.values())
      if (c.source === object || c.target === object) this.remove(c.id);
  }
  clear() {
    this.wires.clear();
    this.queue = [];
  }
  pulse(id: string, event: Wire["event"] = "press", force = 0) {
    for (const c of this.wires.values()) {
      if (c.source !== id || (c.event ?? "press") !== event || force < (c.threshold ?? 0)) continue;
      this.pend(c);
    }
  }
  private pend(c: Connection) {
    const { seconds } = this.session;
    if (!c.enabled || this.queue.length >= 4096 || seconds - c.last < c.cooldown) return;
    const source = this.session.props.get(c.source);
    if (
      (c.gate === "once" && c.count > 0) ||
      (c.gate === "powered" && !source?.on) ||
      (c.gate === "off" && source?.on)
    )
      return;
    c.last = seconds;
    c.count++;
    if (c.gate === "alternate" && !(c.count % 2)) return;
    this.queue.push({ id: c.id, when: seconds + (c.delay ?? 0) });
  }
  fire(c: Relay) {
    const s = this.session;
    const o = s.objects.get(c.target);
    if (!o) return;
    switch (c.action) {
      case "activate":
        s.activate(o);
        break;
      case "dance":
        if (o.kind === "actor") o.motion.play("dance");
        break;
      case "ragdoll":
        if (o.kind === "actor") s.ragdoll(o);
        break;
      case "recover":
        if (o.kind === "actor") s.recover(o);
        break;
      case "release":
        s.mounts.release(o.id);
        s.joints.drop(o.id);
        if (o.frozen) o.freeze(false);
        break;
      case "jump":
      case "launch":
        launch(o, c.action === "jump" ? 5.4 : 12);
        break;
      case "blast":
        s.blast(o.position, 16, 5);
        break;
      case "camera": {
        const shot = s.cameras.shots.find((q) => q.track === o.id || q.attached === o.id);
        if (shot) s.cameras.use(shot.id, 0.28);
        else s.cameras.followShot(o.id);
        break;
      }
    }
  }
  update() {
    const time = this.session.seconds;
    for (const c of this.wires.values())
      if (c.event === "timer" && time >= c.next) {
        c.next = time + Math.max(0.06, c.interval);
        this.pend(c);
      }
    const due: Pulse[] = [],
      future: Pulse[] = [];
    for (const p of this.queue) (p.when <= time && due.length < 64 ? due : future).push(p);
    this.queue = future;
    for (const p of due) {
      const c = this.wires.get(p.id);
      if (c?.enabled) this.fire(c);
    }
  }
  export(): Relay[] {
    return [...this.wires.values()].map(({ last: _, next: __, ...w }) => duplicate(w));
  }
}
export function movable(o: Object3D) {
  return !o.frozen && (o.kind !== "actor" || !o.riding);
}
function apply(o: Object3D, v: Point3) {
  if (!movable(o)) return;
  if (o.kind === "actor" && o.doll) {
    for (const e of o.doll.bodies.values()) {
      const b = Physics.body(e);
      b.applyImpulse(P.scale(v, b.state().mass));
    }
  } else o.impulse(P.scale(v, o.mass));
}
function launch(o: Object3D, v: number, axis = up) {
  apply(o, P.scale(axis, Math.max(0, v - P.dot(o.velocity, axis))));
}
function device(s: Session, d: Thing, dt: number) {
  const axis = P.rotate(d.rotation, up);
  const k = d.power;
  switch (d.device) {
    case "thruster":
      apply(d, P.scale(axis, k * dt));
      return;
    case "balloon": {
      apply(d, [0, (k - s.gravity[1] * d.gravity) * dt, 0]);
      return;
    }
    case "motor": {
      const b = Physics.body(d.body);
      if (d.frozen)
        b.setKinematicTarget(d.position, P.combine(d.rotation, turn((k * dt * 180) / Math.PI)));
      else b.setAngularVelocity(P.scale(axis, k));
      return;
    }
    case "magnet":
    case "fan":
    case "conveyor":
    case "pad":
    case "plate":
      break;
    default:
      return;
  }
  let pressed = false;
  for (const target of s.objects.values()) {
    if (d === target || !movable(target)) continue;
    const delta = P.minus(d.position, target.position);
    if (d.device === "magnet") {
      const v = P.length(delta);
      if (v < d.radius && v > 0.02)
        apply(target, P.scale(delta, (k * dt * (1 - v / d.radius)) / v));
      continue;
    }
    const [x, y, z] = localPoint(d.root, target.position);
    const [sx, sy, sz] = d.size;
    const base =
      target.kind === "actor" ? (target.doll ? 0.17 : target.shape.ground) : target.size[1] / 2;
    if (Math.abs(x) > sx / 2 + 0.065 || Math.abs(z) > sz / 2 + 0.065 || y < 0) continue;
    const height = y - base - sy * 0.5;
    if (d.device === "fan") {
      if (height < d.radius)
        apply(target, P.scale(axis, dt * k * (1 - clamp(height / d.radius, 0, 1) * 0.86)));
      continue;
    }
    if (height > 0.14) continue;
    pressed = true;
    if (d.device === "pad" && P.dot(target.velocity, axis) < 1.9) launch(target, k, axis);
    if (d.device === "conveyor") {
      const dir = P.rotate(d.rotation, forward);
      const grip = clamp(13 * dt, 0, 1);
      if (target.kind === "actor" && !target.doll) target.conveyor = { direction: dir, grip };
      apply(target, P.scale(dir, (k - P.dot(target.velocity, dir)) * grip));
    }
  }
  if (pressed && d.cooldown <= 0) {
    s.circuit.pulse(d.id, "press");
    s.event({ kind: "activate", id: d.id });
  }
  if (pressed) d.cooldown = 0.17;
}
export function mechanisms(s: Session, dt: number) {
  for (const actor of s.actors.values()) actor.conveyor = undefined;
  for (const p of s.props.values()) {
    p.cooldown -= dt;
    if (p.device && p.on) device(s, p, dt);
  }
  for (const field of s.fields.values()) {
    const origin = field.attach ? (s.objects.get(field.attach)?.position ?? field.at) : field.at;
    if (!field.enabled) continue;
    for (const o of s.objects.values()) {
      if (!movable(o) || o.id === field.attach) continue;
      const d = distance(origin, o.position);
      if (d > field.radius) continue;
      apply(o, P.scale(fieldForce(field, P.minus(o.position, origin), s.gravity, o.velocity), dt));
    }
  }
}
// The editor samples this same force function for arrows and live targets.
export function fieldForce(
  f: Field,
  offset: Point3,
  gravity: Point3,
  velocity: Point3 = [0, 0, 0],
) {
  const d = P.length(offset);
  if (!f.enabled || d > f.radius) return [0, 0, 0] as Point3;
  const delta = P.unit(offset, up);
  let v: Point3;
  switch (f.mode) {
    case "vortex":
      v = P.plus(P.cross(up, delta), delta, -0.31);
      break;
    case "lift":
      v = up;
      break;
    case "wind":
      v = P.unit(f.axis, forward);
      break;
    case "float":
      v = P.plus(P.scale(gravity, -0.1), velocity, -0.24);
      break;
    case "attract":
      v = P.scale(delta, -1);
      break;
    default:
      v = delta;
  }
  return P.scale(v, f.strength * (f.falloff ? 1 - d / f.radius : 1));
}
export type Field = {
  id: string;
  at: Point3;
  mode: "lift" | "wind" | "vortex" | "float" | "attract" | "repel";
  strength: number;
  radius: number;
  axis: Point3;
  enabled: boolean;
  falloff: boolean;
  attach?: string;
};
