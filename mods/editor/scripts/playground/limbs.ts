import { Physics, type Entity } from "@whatever-engine/api";
import type { Actor, Doll } from "./actor.ts";
import { arm, leg, isLeft, group, jointLabel } from "./skeleton.ts";
import { P, clamp, limit, type Point3 } from "./space.ts";
import { check } from "./rules.ts";

export const limbNames = ["armL", "armR", "thighL", "thighR", "tail"] as const;
export type Limb = (typeof limbNames)[number];
export function limbOf(joint: string): Limb | undefined {
  const side = isLeft(joint) ? "L" : "R";
  if (arm(joint)) return ("arm" + side) as Limb;
  if (leg(joint)) return ("thigh" + side) as Limb;
  if (group(joint) === "tail") return "tail";
}
export const limbLabel = (k: Limb) => jointLabel(k).replace("Thigh", "Leg");
export type LimbState = { limb: Limb; damage: number; remaining: number; delay: number };
type State = LimbState & { doll?: Doll };
const recovery = 0.38;

// This layer is applied after animation, pose pins and bilateral IK. Only the
// rigid owners in a disabled branch get bodies. A shoulder/hip socket follows
// the moving animated parent, so knockback never owns the whole character.
export class Limbs {
  readonly states = new Map<Limb, State>();
  constructor(readonly actor: Actor) {}
  has(joint: string) {
    const limb = limbOf(joint);
    return !!limb && !!this.states.get(limb)?.doll;
  }
  body(joint: string): Entity | undefined {
    const limb = limbOf(joint),
      owner = this.actor.fit.bones.get(joint)?.owner;
    if (limb && owner) return this.states.get(limb)?.doll?.bodies.get(owner);
  }
  *entities() {
    for (const state of this.states.values()) if (state.doll) yield* state.doll.bodies.values();
  }
  private release(s: State) {
    if (s.doll) {
      for (const name of s.doll.included) this.actor.fit.passive.delete(name);
      s.doll.destroy();
      s.doll = undefined;
    }
    this.states.delete(s.limb);
  }
  clear() {
    for (const s of this.states.values()) this.release(s);
  }
  strike(joint: string, damage: number, duration: number, impulse?: Point3, at?: Point3) {
    const a = this.actor,
      limb = limbOf(joint);
    if (!limb || !a.fit.bones.has(joint) || a.doll || a.frozen) return;
    let s = this.states.get(limb);
    if (duration === 0) {
      if (s) this.release(s);
      return;
    }
    if (!s) {
      s = { limb, damage: 0, remaining: 0, delay: 0 };
      this.states.set(limb, s);
    }
    s.delay = 3.5;
    s.damage = Math.min(1, s.damage + damage);
    if (s.damage >= 1 - 1e-6) {
      s.remaining = Math.max(s.remaining, duration);
      s.damage = 1;
      if (!s.doll) {
        const pose = a.fit.rig.skeleton.pose(a.fit.local);
        for (const row of Object.values(pose)) row.scale = [1, 1, 1];
        try {
          s.doll = a.fit.rig.ragdoll(pose, {
            world: a.space.world,
            transform: a.root,
            massKg: a.mass,
            branch: limb,
            groups: { memberships: a.layer, filter: ~a.layer >>> 0 },
          });
          for (const e of s.doll.bodies.values()) Physics.body(e).setLinearVelocity(a.velocity);
        } catch (e) {
          this.release(s);
          throw e;
        }
      }
      // A fresh hit during the recovery blend must suspend IK again.
      for (const name of s.doll.included) a.fit.passive.add(name);
      const e = this.body(joint);
      if (e && impulse) Physics.body(e).applyImpulse(limit(impulse, 8), { point: at });
    }
    return s;
  }
  update(dt: number) {
    const a = this.actor;
    if (!this.states.size || a.doll || a.frozen) return;
    const target = a.fit.local;
    for (const s of this.states.values()) {
      if (!s.doll) {
        s.delay -= dt;
        if (s.delay <= 0) s.damage = Math.max(0, s.damage - dt * 0.42);
        if (s.damage === 0) this.release(s);
        continue;
      }
      s.remaining = Math.max(0, s.remaining - dt);
      if (!s.remaining) {
        this.release(s);
        continue;
      }
      const local = s.doll.read(target, a.root);
      const blend = clamp(s.remaining / recovery, 0, 1);
      const weight = blend * blend * (3 - 2 * blend);
      for (const k of s.doll.included)
        target[k].rotation = P.slerp(target[k].rotation, local[k].rotation, weight);
      a.fit.refresh(s.limb);
      // Resume the suspended targets while there is still time to blend.
      if (s.remaining < recovery) for (const name of s.doll.included) a.fit.passive.delete(name);
    }
  }
  save(): LimbState[] {
    return [...this.states.values()].map(({ limb, damage, remaining, delay }) => ({
      limb,
      damage,
      remaining,
      delay,
    }));
  }
  restore(previous: LimbState[]) {
    this.clear();
    for (const s of previous) {
      check(limbNames.includes(s.limb) && !this.states.has(s.limb), "Unknown or duplicate limb");
      if (!this.actor.fit.bones.has(s.limb)) continue;
      if (s.remaining > 0) this.strike(s.limb, 1, s.remaining);
      else
        this.states.set(s.limb, { limb: s.limb, damage: s.damage, remaining: 0, delay: s.delay });
    }
  }
}
