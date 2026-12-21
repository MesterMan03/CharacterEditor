import { bodyHit, support } from "./stagger.ts";
import { BuiltInComponents as C, type Entity } from "@whatever-engine/api";
import type { InputHit, Weapon } from "@mods/playground";
import {
  P,
  clamp,
  distance,
  ease,
  forward,
  limit,
  place,
  pose,
  rad,
  turn,
  up,
  worldPoint,
  type JointPose,
  type Point3,
  type Ray,
} from "./space.ts";
import { type Lens, rotateView } from "./camera.ts";
import { equip, propEntity } from "./shapes.ts";
import type { Entry } from "./content.ts";
import type { Hit } from "./room.ts";
import type { Session } from "./session.ts";
import type { Actor } from "./actor.ts";
import { limbLabel, limbOf } from "./limbs.ts";
import { group, jointLabel } from "./skeleton.ts";
import { check } from "./rules.ts";

export type Loadout = {
  shooter: string;
  ref: string;
  rounds: number;
  cooldown: number;
  loading: number;
  shots: number;
};
export type Tracer = {
  from: Point3;
  at: Point3;
  age: number;
  color: string;
  radius: number;
  projectile?: string;
};
export type Gun = Entry<Weapon>;
type Flight = {
  weapon: Gun;
  shooter?: string;
  at: Point3;
  direction: Point3;
  muzzleOffset: Point3;
  travelled: number;
};
const flightLimit = 32;
type Equipped = Loadout & {
  model?: Entity;
  scoped?: boolean;
  source?: Gun;
  kick: number;
  zoom: number;
  aim: boolean;
  muzzle?: Point3;
  display?: JointPose;
  target?: Point3;
};
const able = (a: Actor) => !a.frozen && !a.doll && !a.limbs.has("armR");

// Integer sequence + low discrepancy disc. A replay uses the same pellet
// directions as the authority, independent of the client's random stream.
function scatter(axis: Point3, i: number, w: Gun, n: number, aim: boolean) {
  const count = w.pellets ?? 1;
  if (!w.spread || (count > 1 && !i)) return axis;
  const phase = 2.39996323 * (n * count + i),
    radius = Math.sqrt(
      count === 1 ? 0.06 + 0.94 * ((Math.imul(n, 2654435761) >>> 0) / 4294967296) : i / count,
    );
  const x = P.unit(P.cross(axis, Math.abs(axis[1]) < 0.97 ? up : forward));
  const y = P.cross(axis, x),
    f = Math.tan(rad * w.spread) * (aim ? (count > 1 ? 0.84 : 0.33) : 1) * radius;
  return P.unit(P.plus(P.plus(axis, x, Math.cos(phase) * f), y, Math.sin(phase) * f), axis);
}

export class Armory {
  readonly held = new Map<string, Equipped>();
  readonly tracers: Tracer[] = [];
  readonly flights: Flight[] = [];
  intensity = 1;
  duration = 1;
  endless = false;
  affectActors = true;
  damage = true;
  feedback?: {
    shooter?: string;
    marker: number;
    name: string;
    label: string;
    damage: number;
    disabled: boolean;
    down: boolean;
    id: string;
  };
  constructor(readonly session: Session) {}
  get(id = "") {
    return this.held.get(id);
  }
  weapon(id = "") {
    return this.session.mod.shelf.weapons.get(this.held.get(id)?.ref ?? "");
  }
  equip(shooter = "", ref?: string) {
    if (!ref) {
      this.drop(shooter);
      return;
    }
    const w = this.session.mod.shelf.weapons.get(ref);
    check(w, "This weapon pack is unavailable");
    check(!shooter || this.session.actors.has(shooter), "Choose a character");
    if (this.held.get(shooter)?.ref === ref) return;
    this.drop(shooter);
    const gun: Equipped = {
      shooter,
      ref,
      rounds: w.magazine,
      cooldown: 0,
      loading: 0,
      shots: 0,
      kick: 0,
      zoom: 0,
      aim: false,
    };
    this.held.set(shooter, gun);
    return gun;
  }
  show(on: boolean) {
    if (!on) for (const g of this.held.values()) g.model?.setEnabled(false);
  }
  drop(shooter = "") {
    const g = this.held.get(shooter);
    if (!g) return;
    g.model?.destroy();
    const a = this.session.actors.get(shooter);
    if (a) {
      a.heldLimb = "";
      a.scoped = false;
    }
    this.held.delete(shooter);
  }
  save(): Loadout[] {
    return [...this.held.values()].map(({ ref, shooter, rounds, cooldown, loading, shots }) => ({
      ref,
      shooter,
      rounds,
      cooldown,
      loading,
      shots,
    }));
  }
  clear() {
    for (const shooter of this.held.keys()) this.drop(shooter);
    this.feedback = undefined;
    this.tracers.length = 0;
    this.flights.length = 0;
  }
  reload(shooter = "") {
    const g = this.get(shooter),
      w = this.weapon(shooter);
    if (!g || !w || g.loading || g.rounds >= w.magazine || this.endless) return;
    g.loading = w.reload;
    this.session.event({ kind: "reload", weapon: w.ref, shooter: shooter || undefined });
  }
  tick(dt: number) {
    for (const g of this.held.values()) {
      const w = this.weapon(g.shooter);
      if (!w || (g.shooter && !this.session.actors.has(g.shooter))) {
        this.drop(g.shooter);
        continue;
      }
      g.cooldown = Math.max(0, g.cooldown - dt);
      g.kick *= Math.exp(-dt * 17);
      g.zoom += (+(g.aim && !g.loading) - g.zoom) * ease(19, dt);
      if (g.loading) {
        g.loading = Math.max(0, g.loading - dt);
        if (!g.loading) g.rounds = w.magazine;
      }
    }
    if (dt > 0 && this.flights.length) this.advance(dt);
    for (const t of this.tracers) t.age += dt;
    while (this.tracers.length && this.tracers[0].age > 0.205) this.tracers.shift();
    if (this.feedback && (this.feedback.marker -= dt) <= 0) this.feedback = undefined;
  }
  private drawRay(from: Point3, at: Point3, color: string, radius: number) {
    this.tracers.push({ from, at, age: 0, color, radius });
    if (this.tracers.length > 192) this.tracers.shift();
  }
  // A near-muzzle offset is visual only. Collision tests cover the entire
  // sight line from the eye, even if a long barrel is sticking through a wall.
  traces(): Tracer[] {
    if (!this.flights.length) return this.tracers;
    const live = this.flights.map((r): Tracer => {
      const at = P.plus(r.at, r.muzzleOffset, Math.max(0, 1 - r.travelled / 4) ** 2);
      return {
        projectile: r.weapon.ref,
        at,
        from: P.plus(at, r.direction, -0.38),
        age: 0,
        radius: 0.083,
        color: r.weapon.color,
      };
    });
    return this.tracers.slice(live.length - 192).concat(live);
  }
  private advance(dt: number) {
    const s = this.session;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const r = this.flights[i],
        w = r.weapon,
        flight = w.projectile!;
      const range = w.range ?? 130;
      const span = Math.min(flight.speed * dt, range - r.travelled);
      const hit = s.pick({ origin: r.at, direction: r.direction }, span, r.shooter);
      r.at = hit.surface ? hit.at : P.plus(origin, r.direction, span);
      r.travelled += hit.surface ? hit.distance : span;
      if (!hit.surface && r.travelled < range - 1e-6) continue;
      this.flights.splice(i, 1);
      const tail = Math.min(3.2, r.travelled - 0.8);
      if (tail > 0) this.drawRay(P.plus(r.at, r.direction, -tail), r.at, w.color, 0.036);
      if (hit.object) this.impact(w, r.shooter, hit, r.direction, new Set(), 0, 0);
      s.blast(r.at, flight.power * this.intensity, flight.radius, {
        shooter: r.shooter,
        self: flight.self ?? 1,
        color: w.color,
      });
      s.event({
        kind: "detonate",
        weapon: w.ref,
        shooter: r.shooter,
        at: r.at,
        radius: flight.radius,
        hit: hit.surface
          ? {
              at: r.at,
              normal: hit.normal,
              direction: r.direction,
              joint: hit.anchor?.joint,
              id: hit.object?.id,
            }
          : undefined,
      });
    }
  }
  private impact(
    w: Gun,
    shooter: string | undefined,
    hit: Hit,
    axis: Point3,
    struck: Set<string>,
    i: number,
    bounce: number,
  ) {
    const s = this.session,
      o = hit.object,
      joint = hit.anchor?.joint,
      pellets = w.pellets ?? 1;
    if (!o || (o.kind === "actor" && !this.affectActors)) return;
    const force = P.scale(
      P.plus(P.scale(axis, w.impulse), up, w.lift ?? 0),
      (this.intensity * 0.77 ** bounce) / pellets,
    );
    const limb = joint && limbOf(joint);
    let label = joint ? jointLabel(group(joint)) : "",
      damage = 0,
      disabled = false,
      down = false;
    if (o.kind === "actor") {
      if (this.damage && joint && limb && !o.doll && !o.frozen) {
        const key = o.id + "/" + limb;
        if (!struck.has(key)) {
          const state = o.limbs.strike(
            joint,
            1 / w.hits,
            clamp(w.seconds * this.duration, 0.1, 60),
            force,
            hit.at,
          );
          struck.add(key);
          if (state) {
            label = limbLabel(limb);
            damage = state.damage;
            disabled = !!state.doll;
            if (disabled) {
              s.event({ kind: "limb", id: o.id, limb, remaining: state.remaining });
              down = support(s, o);
              if (down) label = "Legs";
            }
          }
        }
        if (!disabled && !o.limbs.has(joint)) o.impulse(P.scale(force, 0.35), hit.at);
      } else if (
        this.damage &&
        joint &&
        !limb &&
        !o.doll &&
        !o.frozen &&
        !struck.has(o.id + "/body")
      ) {
        struck.add(o.id + "/body");
        ({ label, damage, down } = bodyHit(s, o, joint, w, force, hit.at));
        disabled = down;
      } else o.impulse(limit(force, 18), hit.at, joint);
    } else o.impulse(limit(force, Math.max(3, o.mass * 26)), hit.at);
    if (!i || !this.feedback || damage > this.feedback.damage || this.feedback.marker < 0.81)
      this.feedback = {
        shooter,
        marker: 0.82,
        name: o.name,
        label,
        damage,
        disabled,
        down,
        id: o.id,
      };
    s.circuit.pulse(o.id, "impact", P.length(force) * 125);
    s.joints.impact(o.id, P.length(force) * 110);
    if (i === 0)
      s.event({
        kind: "impact",
        a: shooter || "camera",
        b: o.id,
        force: P.length(force) * 125,
      });
  }
  ready(shooter = "") {
    const g = this.get(shooter);
    return (
      g &&
      !g.loading &&
      g.cooldown < 1e-5 &&
      (!this.weapon(shooter)?.projectile || this.flights.length < flightLimit)
    );
  }
  fire(shooter: string | undefined, ray: Ray, aim = false) {
    const s = this.session,
      a = shooter ? s.actors.get(shooter) : undefined,
      g = this.get(shooter),
      w = this.weapon(shooter);
    check(g && w, "Equip a weapon first");
    if (!this.ready(shooter)) return;
    if (shooter) {
      check(a, "Shooter has left the scene");
      if (!able(a)) return;
      check(
        distance(a.fit.eye(), ray.origin) < Math.max(0.79, a.shape.height * 0.48),
        "Aim origin too far from character",
      );
    }
    if (!this.endless && g.rounds <= 0) {
      this.reload(shooter);
      return;
    }
    g.aim = aim;
    g.target = ray.direction;
    g.shots++;
    g.kick = Math.min(9, g.kick + (w.recoil ?? 1));
    g.cooldown = w.interval;
    if (!this.endless) g.rounds--;
    const hits: InputHit[] = [];
    const struck = new Set<string>();
    const pellets = w.pellets ?? 1;
    const start = g.muzzle ?? P.plus(ray.origin, ray.direction, 0.14);
    if (a && g.muzzle) s.flash(start, 0.093, w.color);
    if (w.projectile) {
      const direction = scatter(ray.direction, 0, w, g.shots, aim);
      this.flights.push({
        weapon: w,
        shooter: shooter || undefined,
        at: [...ray.origin],
        direction,
        muzzleOffset: P.minus(start, ray.origin),
        travelled: 0,
      });
      if (a)
        a.impulse(P.scale(direction, -a.mass * Math.min(50, w.projectile.kick * this.intensity)));
    } else
      for (let i = 0; i < pellets; i++) {
        let axis = scatter(ray.direction, i, w, g.shots, aim),
          p = ray.origin;
        let remaining = w.range ?? 130;
        for (let bounce = 0; bounce <= (w.bounces ?? 0) && remaining > 0.01; bounce++) {
          const hit = s.pick({ origin: p, direction: axis }, remaining, shooter);
          const point = hit.surface ? hit.at : P.plus(p, axis, remaining);
          this.drawRay(!bounce ? start : p, point, w.color, pellets > 1 ? 0.0045 : 0.0085);
          if (!hit.surface) break;
          const o = hit.object,
            joint = hit.anchor?.joint;
          if (hits.length < 32)
            hits.push({ at: hit.at, normal: hit.normal, direction: axis, joint, id: o?.id });
          if (i < 6) s.flash(hit.at, pellets > 1 ? 0.08 : 0.155, w.color);
          this.impact(w, shooter, hit, axis, struck, i, bounce);
          if (o?.kind === "actor" || !w.bounces || P.length(hit.normal) < 0.45) break;
          remaining -= hit.distance + 0.02;
          axis = P.unit(P.plus(axis, hit.normal, -2 * P.dot(axis, hit.normal)), axis);
          p = P.plus(hit.at, hit.normal, 0.012);
        }
      }
    s.event({
      kind: "shot",
      weapon: w.ref,
      shooter: shooter || undefined,
      origin: ray.origin,
      direction: ray.direction,
      hits,
    });
    if (!g.rounds && !this.endless) this.reload(shooter);
  }
  // An equipped prop is one real mesh, under the same animated hand in the
  // main view and mirror. Align the wrist with the lens without stretching
  // the arm. A disabled hand lowers the gun and blocks the trigger.
  pose(active?: Lens, seatView?: (id: string) => Lens | undefined) {
    const s = this.session;
    for (const g of this.held.values()) {
      g.display = undefined;
      const w = this.weapon(g.shooter),
        a = s.actors.get(g.shooter);
      if (!w || !a) continue;
      if ((!s.onscreen && !seatView) || !a.visible || a.doll || a.limbs.has("armR")) {
        g.model?.setEnabled(false);
        continue;
      }
      if (!g.model || g.source !== w) {
        g.model?.destroy();
        g.model = propEntity();
        equip(g.model, { ...w, shape: "box", size: [1, 1, 1], boundsOnly: true }, { shine: 0.32 });
        g.source = w;
        g.scoped = false;
      }
      const primary = a === s.player && active;
      const main = primary || seatView?.(a.id);
      const view = main
        ? rotateView(main)
        : g.target
          ? P.between([0, 0, -1], g.target)
          : turn(a.yaw + 180);
      const q = P.combine(view, turn(180)),
        reload = g.loading ? Math.sin(Math.PI * clamp(g.loading / w.reload, 0, 1)) : 0;
      const kick = g.kick * (s.prefs.values.reduced ? 0.25 : 1);
      const rot = P.combine(
        q,
        P.euler(reload * 43 - kick * 1.52, 0, reload * 43 - 5 * (1 - g.zoom)),
      );
      const eye = main ? main.at : a.fit.eye();
      const p = pose(eye, q);
      const anchor = worldPoint(p, [
        -0.212 + 0.207 * g.zoom,
        -0.226 + 0.068 * g.zoom - 0.19 * reload,
        0.3 - 0.108 * g.zoom - 0.018 * kick,
      ]);
      const hold = { joint: "handR", fraction: 0.79 };
      if (!a.frozen && !a.motion.action) {
        a.fit.reach(hold, anchor, worldPoint(p, [-0.62, -0.63, -0.43]), 1, false);
      }
      const tr = pose(a.fit.point(hold), rot);
      if (w.support && !a.frozen && !a.motion.action && !a.limbs.has("armL"))
        a.fit.reach(
          { joint: "handL", fraction: 0.78 },
          worldPoint(tr, w.support),
          worldPoint(p, [0.58, -0.68, -0.08]),
          1,
          false,
        );
      if (!a.frozen && !a.motion.action && !a.motion.state.hold) {
        const fingers = a.fit.digits;
        fingers.play(a.fit, "handR", "Trigger", 1 - 0.42 * reload, a.motion.state.pose);
        if (w.support && !a.limbs.has("armL"))
          fingers.play(a.fit, "handL", "Grip", 1 - 0.64 * reload, a.motion.state.pose);
      }
      const scoped = !!primary && (w.zoom ?? 1) > 2.25 && g.zoom > 0.36;
      if (scoped !== g.scoped) {
        g.model.editComponent(C.MeshRenderer, (m) => (m.visibility = scoped ? "camera" : "both"));
        g.scoped = scoped;
      }
      a.scoped = scoped;
      a.heldLimb = scoped ? "" : w.support && !a.limbs.has("armL") ? "arms" : "armR";
      g.muzzle = worldPoint(tr, w.muzzle);
      if (main) {
        main.fov = clamp(main.fov / (1 + ((w.zoom ?? 1.5) - 1) * g.zoom), 12, 128);
        main.pitch += kick * 0.32;
      }
      g.display = tr;
      place(g.model, tr);
      g.model.setEnabled(s.onscreen);
    }
  }
}
