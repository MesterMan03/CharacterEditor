import { Belt } from "./fps-items.ts";
import { trace, type Contact } from "./fps-placement.ts";
import { useItem } from "./fps-use.ts";
import type { Command } from "@mods/playground";
import { keyboard, neutral, type Drive } from "./drive.ts";
import { Physics, Window } from "@whatever-engine/api";
import {
  P,
  clamp,
  deltaAngle,
  distance,
  ease,
  forward,
  limit,
  turn,
  up,
  yawOf,
  zero,
  type Point3,
} from "./space.ts";
import { lens, rotateView, type Lens } from "./camera.ts";
import { Grab } from "./grip.ts";
import type { Controls } from "./input.ts";
import { propLayer, type Actor } from "./actor.ts";
import type { Session } from "./session.ts";

const horizontal = (v: Point3): Point3 => [v[0], 0, v[2]];
const speed = (v: Point3) => Math.hypot(v[0], v[2]);
export type Tuning = {
  walk: number;
  run: number;
  jump: number;
  air: number;
  power: number;
  kick: number;
  knockdown: boolean;
  reach: number;
  carry: number;
  hitFriends: boolean;
  assist: boolean;
};
export const defaults = (): Tuning => ({
  walk: 3.25,
  run: 6.7,
  jump: 5.25,
  air: 0.24,
  power: 5.6,
  kick: 9.6,
  knockdown: true,
  reach: 1.04,
  carry: 1.48,
  hitFriends: true,
  assist: true,
});
function steer(
  a: Actor,
  dir: Point3,
  wanted: number,
  dt: number,
  running: boolean,
  ground: boolean,
  air = 0.26,
) {
  const v = horizontal(a.velocity);
  const target = P.scale(dir, wanted);
  const acceleration = (running ? 39 : 28) * dt * (ground ? 1 : air);
  const belt = a.conveyor;
  if (belt && speed(belt.direction) > 0.001) {
    // Mechanisms already applied the belt impulse to every body. Steer
    // relative to it without replacing the capsule's world velocity.
    const axis = P.unit(horizontal(belt.direction), forward);
    const error = P.minus(target, v);
    const across = limit(P.plus(error, axis, -P.dot(error, axis)), acceleration);
    const extra = P.plus(across, axis, P.dot(target, axis) * belt.grip);
    if (P.length(extra) > 1e-5) a.impulse(P.scale(extra, a.mass));
    a.motion.move(
      dt,
      P.rotate(turn(-a.yaw), P.unit(target, forward)),
      speed(target),
      running,
      a.crouched,
      ground,
    );
    return;
  }
  const dv = limit(P.minus(target, v), acceleration);
  const next = P.plus(v, dv);
  // Add this frame's steering to other forces already queued by the host.
  // Setting an absolute velocity here would erase an explosion from pre().
  if (P.length(dv) > 1e-5) a.impulse(P.scale(dv, a.mass));
  const local = P.rotate(turn(-a.yaw), P.unit(next, forward));
  a.motion.move(dt, local, speed(next), running, a.crouched, ground);
}
export function direct(s: Session, dt: number, controlled = "") {
  for (const a of s.actors.values()) {
    const g = a.goal;
    if (
      a.id === controlled ||
      s.authority.claims.get(a.id)?.controller ||
      a.riding ||
      a.doll ||
      a.frozen
    )
      continue;
    const m = a.motion.locomotion;
    if (!g || g.mode === "look") {
      if (m.active) {
        m.active = false;
        a.motion.fade(0.17);
      }
      continue;
    }
    const route = g.points;
    const at =
      g.mode === "patrol" && route?.length
        ? route[g.step ?? 0]
        : g.target
          ? s.objects.get(g.target)?.position
          : g.at;
    if (!at) {
      a.goal = undefined;
      continue;
    }
    const v = horizontal(P.minus(at, a.position)),
      d = P.length(v);
    const remain = d - (g.distance ?? (g.mode === "follow" ? 1.5 : 0.1));
    if (remain < 0.12) {
      if (g.mode === "patrol" && route?.length) g.step = ((g.step ?? 0) + 1) % route.length;
      else if (g.mode === "walk") a.goal = undefined;
      if (m.active) {
        m.active = false;
        a.motion.fade(0.19);
      }
      continue;
    }
    if (!m.active) a.motion.fade(0.16);
    m.active = true;
    const yaw = yawOf(v);
    a.yaw += deltaAngle(a.yaw, yaw) * ease(9, dt);
    a.root.rotation = turn(a.yaw);
    const direction = P.unit(v, forward);
    const grounded = a.grounded();
    if (grounded && d > 0.45 && speed(a.velocity) < 0.65) {
      const look = P.plus(a.position, [0, -a.shape.ground + 0.24, 0]);
      const wall = a.world.castRay(look, direction, {
        maxDistance: a.shape.radius + 0.33,
        excludeBody: a.capsule,
      });
      if (wall && wall.normal[1] < 0.3)
        Physics.body(a.capsule).setLinearVelocity([0, 4.2, 0], { axes: ["y"] });
    }
    steer(a, direction, Math.min(g.run ? 5.7 : 2.52, remain * 3.4), dt, !!g.run, grounded);
  }
}

// Camera control and actor ownership are independent. A saved shot can
// follow a moving actor while a free spectator later takes over that actor.
export class Play {
  readonly grab: Grab;
  readonly belt: Belt;
  contact?: Contact;
  interaction?: string;
  active = false;
  yaw = 0;
  pitch = 0;
  get settings() {
    return this.session.tuning;
  }
  lastHit = "";
  marker = 0;
  private grace = 0;
  private buffer = 0;
  private smoothedHeight = 0;
  private jumpLock = 0;
  private pointerWasDown = false;
  private assigned = "";
  private lastEye?: Point3;
  constructor(
    readonly session: Session,
    readonly peer = session.authority.host,
    playerIndex = 0,
  ) {
    this.belt = new Belt(session.prefs, false, playerIndex);
    this.grab = new Grab(session);
    this.grab.force = 2500;
    this.grab.strength = 24;
  }
  get primary() {
    return this.peer === this.session.authority.host;
  }
  get actor() {
    return this.primary ? this.session.player : this.session.actors.get(this.assigned);
  }
  take(a: Actor) {
    const s = this.session;
    s.authority.assign(s.authority.host, this.peer, a.id);
    this.lastEye = this.contact = this.interaction = undefined;
    this.belt.sync(s.weapons.get(a.id)?.ref);
    if (this.actor && this.actor !== a) this.restore(this.actor);
    if (a.frozen) a.freeze(false);
    this.grab.release();
    this.yaw = a.yaw;
    this.pitch = 0;
    this.smoothedHeight = 0;
    this.grace = this.buffer = this.jumpLock = 0;
    if (this.primary) {
      s.possessed = a.id;
      s.choose(a.id);
      s.cameras.use();
    } else this.assigned = a.id;
    this.active = true;
    this.pointerWasDown = true;
    a.motion.fade(0.16);
    if (this.primary) Window.setInputMode("game");
  }
  private restore(a: Actor) {
    a.heldLimb = "";
    if (!a.doll && !a.riding) {
      a.setCrouch(false);
      a.motion.locomotion.active = false;
      a.motion.fade(0.18);
    }
    a.motion.locomotion.pitch = 0;
    a.motion.locomotion.turn = 0;
  }
  release() {
    const a = this.actor,
      s = this.session;
    if (a) this.restore(a);
    this.grab.release();
    s.authority.possess(this.peer);
    if (this.primary) s.possessed = "";
    this.assigned = "";
    this.active = false;
    this.smoothedHeight = 0;
    if (this.primary) Window.setInputMode("pointer");
  }
  suspend() {
    this.grab.release();
    this.active = false;
    if (this.primary) Window.setInputMode("pointer");
  }
  resume() {
    if (!this.actor) return;
    this.active = true;
    this.pointerWasDown = true;
    if (this.primary) Window.setInputMode("game");
  }
  private issue(...commands: Command[]) {
    const s = this.session;
    if (this.primary) s.issue(...commands);
    else {
      const a = s.authority,
        origin = { peer: this.peer };
      s.submit(origin, { session: a.session, tick: a.tick, serial: a.next(origin), commands });
    }
  }
  private ray(a: Actor) {
    const eye = a.fit.eye();
    const origin = this.lastEye && distance(this.lastEye, eye) < 0.65 ? this.lastEye : eye;
    return {
      origin,
      direction: P.rotate(rotateView(lens(origin, this.yaw + 180, this.pitch)), [0, 0, -1]),
    };
  }
  private use(a: Actor) {
    const s = this.session;
    const target = this.interactable(a);
    if (!target) return;
    s.activate(target);
    if (this.primary)
      s.report(target.name + (target.device ? (target.on ? " on" : " off") : " triggered"));
  }
  private interactable(a: Actor) {
    const s = this.session;
    if (
      !s.circuit.wires.size &&
      ![...s.props.values()].some((t) => t.device && t.device !== "mirror")
    )
      return;
    const target = s.pick(this.ray(a), 3.4, a.id).object;
    if (
      target?.kind === "prop" &&
      ((target.device && target.device !== "mirror") ||
        [...s.circuit.wires.values()].some((c) => c.source === target.id))
    )
      return target;
  }
  private walk(a: Actor, d: Drive, dt: number) {
    const s = this.settings,
      b = Physics.body(a.capsule),
      m = a.motion.locomotion;
    a.root.rotation = turn(this.yaw);
    a.yaw = this.yaw;
    m.active = true;
    m.pitch = this.pitch;
    m.turn = (m.turn - d.turn * 0.094) * Math.exp(-dt * 12);
    m.lean += (clamp(-m.turn * 0.34, -6, 6) - m.lean) * ease(11, dt);
    const dir = P.rotate(a.root.rotation, P.unit([d.across, 0, d.forward], zero()));
    const run = d.sprint && !d.crouch;
    a.setCrouch(d.crouch);
    const ground = a.grounded();
    this.grace = ground ? 0.105 : Math.max(0, this.grace - dt);
    this.buffer = d.press.includes("jump") ? 0.14 : Math.max(0, this.buffer - dt);
    this.jumpLock = Math.max(0, this.jumpLock - dt);
    if (this.buffer && this.grace && !this.jumpLock) {
      b.setLinearVelocity([0, s.jump, 0], { axes: ["y"] });
      this.buffer = this.grace = 0;
      this.jumpLock = 0.19;
    }
    const throttle = clamp(Math.hypot(d.across, d.forward), 0, 1);
    const wanted = throttle * (a.crouched ? s.walk * 0.48 : run ? s.run : s.walk);
    steer(a, dir, wanted, dt, run, ground, s.air);
  }
  input(i: Controls, dt: number, locked: boolean) {
    if (!i.focused) this.buffer = 0;
    const v = this.session.prefs.values;
    const d =
      this.active && i.focused && !locked
        ? keyboard(i, v.sensitivity, v.invert, v.swapMouse)
        : neutral();
    if (this.active && !locked && i.focused) this.local(d, dt);
    else this.drive(d, dt);
  }
  local(d: Drive, dt: number) {
    const s = this.session,
      a = this.actor;
    if (!a) return this.drive(d, dt);
    this.belt.refresh();
    let action: (() => void) | undefined;
    this.belt.apply(d, dt, (item, slot, other, options) => {
      const h =
        this.contact ?? trace(s, lens(a.fit.eye(), this.yaw + 180, this.pitch), a.id, this.peer);
      action = () => useItem(s, a, this.peer, this.grab, item, h, options, slot, other);
    });
    this.drive(d, dt);
    if (action && dt > 0) {
      try {
        action();
      } catch (e) {
        s.report(e instanceof Error ? e.message : String(e));
      }
    }
  }
  drive(d: Drive, dt: number) {
    const s = this.session,
      a = this.actor;
    if (!a) {
      if (this.active) this.release();
      return;
    }
    if (!this.active) return;
    const pulse = d.press;
    if (d.slot !== undefined) {
      const weapon = d.slot ? (d.weapon ?? [...s.mod.shelf.weapons.keys()][d.slot - 1]) : undefined;
      if ((weapon && s.mod.shelf.weapons.has(weapon)) || !d.slot) {
        this.grab.release();
        this.issue({ op: "equip", shooter: a.id, weapon });
      }
    }
    const slot = s.weapons.get(a.id),
      gun = s.weapons.weapon(a.id);
    if (slot) slot.aim = d.aim;
    const gain = 1 / (1 + (slot?.zoom ?? 0) * ((gun?.zoom ?? 1.5) - 1));
    this.yaw -= d.turn * gain;
    this.pitch = clamp(this.pitch - d.tilt * gain, -86, 86);
    if (pulse.includes("release") && s.mounts.related(a.id).length) {
      this.issue({ op: "unmount", id: a.id });
      this.yaw = a.yaw;
    }
    if (pulse.includes("ragdoll") && !a.stagger?.remaining) {
      this.grab.release();
      this.issue({ op: a.doll ? "recover" : "ragdoll", id: a.id });
    }
    if (!(dt > 0) || a.frozen) return;
    this.marker = Math.max(0, this.marker - dt);
    if (!a.doll) {
      if (!a.riding) this.walk(a, d, dt);
      const ray = this.ray(a);
      if (slot) slot.target = ray.direction;
      if (gun && pulse.includes("reload")) this.issue({ op: "reload", shooter: a.id });
      const fire = !this.pointerWasDown && pulse.includes("trigger");
      if (gun && !this.grab.current && (fire || (gun.automatic && d.fire))) {
        if (s.weapons.ready(a.id) && !a.limbs.has("armR"))
          this.issue({ op: "fire", shooter: a.id, ...ray, aim: d.aim });
      } else if (fire || pulse.includes("punch")) {
        if (this.grab.current) this.grab.release(ray.direction);
        else a.motion.strike("punch", this.pitch);
      }
      if ((!gun && pulse.includes("secondary")) || pulse.includes("kick"))
        a.motion.strike("kick", this.pitch);
      if (pulse.includes("use")) this.use(a);
    }
    this.pointerWasDown = d.fire;
  }
  private hit(a: Actor, view: Lens) {
    const s = this.session,
      k = a.motion.action;
    if (!k || k.hit || k.age < (k.kind === "punch" ? 0.205 : 0.295)) return;
    k.hit = true;
    const power = k.kind === "kick" ? this.settings.kick : this.settings.power;
    const bone = (k.kind === "kick" ? "foot" : "hand") + k.side;
    if (a.limbs.has(bone)) return;
    const here = a.fit.point({ joint: bone, fraction: 0.9 });
    const origin = P.plus(view.at, [0, k.kind === "kick" ? -0.44 : -0.19, 0]);
    const d = P.rotate(rotateView(view), [0, 0, -1]);
    const reach = this.settings.reach * (k.kind === "kick" ? 1.25 : 1);
    // Evaluate a small sweep at the end of the actual animated chain.
    // Aim assist extends it along the view ray for very short fitted limbs.
    const probes = [
      {
        origin: a.fit.world[k.kind === "kick" ? "thigh" + k.side : "arm" + k.side].position,
        direction: P.unit(
          P.minus(
            here,
            a.fit.world[k.kind === "kick" ? "thigh" + k.side : "arm" + k.side].position,
          ),
          d,
        ),
      },
    ];
    if (this.settings.assist)
      probes.push({ origin, direction: d }, { origin: view.at, direction: d });
    for (const ray of probes) {
      const hit = s.pick(ray, reach, a.id);
      if (!hit.object) continue;
      const o = hit.object;
      if (o.kind === "actor" && (!this.settings.hitFriends || o.riding)) continue;
      if (o.kind === "actor" && s.weapons.damage && this.settings.knockdown && !o.frozen && !o.doll)
        s.ragdoll(o);
      const force = P.unit(P.plus(d, up, k.kind === "kick" ? 0.32 : 0.13), d);
      const kick = P.scale(force, Math.min(o.mass, o.kind === "actor" ? 2.9 : 14) * power);
      if (o.kind === "actor") o.impulse(kick, hit.at, hit.anchor?.joint);
      else o.impulse(kick, hit.at);
      s.flash(hit.at, 0.18, "#ffe4a8");
      this.marker = 0.14;
      this.lastHit = o.name;
      s.circuit.pulse(o.id, "impact", P.length(kick) * 10);
      s.event({ kind: "impact", a: a.id, b: o.id, force: P.length(kick) * 10 });
      return;
    }
  }
  view(dt: number): Lens | undefined {
    const a = this.actor;
    if (!a) return;
    if (this.grab.current && (a.doll || a.limbs.has("armR"))) this.grab.release();
    a.scoped = false;
    a.heldLimb = this.grab.current ? "armR" : "";
    const { values: v } = this.session.prefs;
    const eye = a.fit.eye(),
      m = a.motion.locomotion;
    const nominal = a.position[1] + a.shape.eye[1] - m.duck * 0.21 - m.land * 0.17;
    const bob = v.reduced ? 0 : v.bob;
    const height = a.doll || a.riding ? eye[1] : nominal + (eye[1] - nominal) * bob;
    if (!this.smoothedHeight || Math.abs(height - this.smoothedHeight) > 1.35)
      this.smoothedHeight = height;
    else this.smoothedHeight += (height - this.smoothedHeight) * ease(28, dt);
    const anchor: Point3 =
      a.doll || a.riding
        ? eye
        : P.lerp(
            P.plus(a.position, P.rotate(turn(this.yaw), [0, 0, a.shape.eye[2]])),
            eye,
            0.18 + bob * 0.48,
          );
    let at: Point3 = [anchor[0], this.smoothedHeight, anchor[2]];
    // Looking down leans the eyes over the feet. Stop short of walls and
    // use this same viewpoint for aiming and picking up objects.
    if (!a.doll && !a.riding && this.pitch < -37) {
      const f = clamp((-this.pitch - 37) / 49, 0, 1);
      const reach = Math.min(0.47, a.shape.height * 0.244) * f * f * (3 - 2 * f);
      const direction = P.rotate(turn(this.yaw), forward);
      const hit = this.session.physics.castRay(at, direction, {
        maxDistance: reach + 0.085,
        groups: { memberships: 0xffffffff, filter: propLayer },
      });
      at = P.plus(at, direction, hit ? Math.max(0, hit.distance - 0.085) : reach);
    }
    this.lastEye = at;
    this.interaction = this.active && !a.doll ? this.interactable(a)?.name : undefined;
    const view = lens(
      at,
      this.yaw + 180,
      this.pitch,
      v.viewFov + 3 * m.drive * +m.boost * bob,
      m.lean * bob * 0.35,
    );
    this.contact =
      this.active && this.belt.pointing ? trace(this.session, view, a.id, this.peer) : undefined;
    const dir = P.rotate(rotateView(view), [0, 0, -1]);
    if (this.active && dt > 0 && this.grab.current) {
      const target = P.plus(P.plus(at, dir, this.grab.current.depth), [0, -0.22, 0]);
      this.grab.drag({ origin: at, direction: dir }, dt, 0, target);
      if (this.grab.current && !a.doll && !a.limbs.has("armR")) {
        a.fit.digits.play(a.fit, "handR", "Grip", 1, a.motion.state.pose);
        const hand = P.plus(at, dir, Math.min(0.62, distance(target, at)));
        a.fit.reach(
          { joint: "handR", fraction: 0.6 },
          P.plus(hand, P.rotate(turn(this.yaw), [-0.17, -0.31, 0])),
          undefined,
          1,
          false,
        );
      }
    }
    if (dt > 0) this.hit(a, view);
    return view;
  }
}
