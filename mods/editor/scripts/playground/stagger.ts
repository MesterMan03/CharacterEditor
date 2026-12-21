import { Physics } from "@whatever-engine/api";
import type { Weapon } from "@mods/playground";
import type { Actor } from "./actor.ts";
import type { Session } from "./session.ts";
import { P, clamp, limit, up, type Point3 } from "./space.ts";
import { group } from "./skeleton.ts";
import { number } from "./rules.ts";

export type Stagger = {
  zone: "Head" | "Torso" | "Legs";
  damage: number;
  delay: number;
  remaining: number;
};
export function validStagger(s: Stagger) {
  return (
    s &&
    ["Head", "Torso", "Legs"].includes(s.zone) &&
    number(s.damage, 0, 1) &&
    number(s.delay, 0, 5) &&
    number(s.remaining, 0, 60)
  );
}
// Transition from the fitted pose to a single full-body physics owner. It
// inherits the current branch transforms and drops mount constraints first.
function collapse(s: Session, a: Actor, zone: Stagger["zone"], seconds: number) {
  s.ragdoll(a);
  if (!a.doll) return;
  a.stagger = { zone, remaining: seconds, damage: 1, delay: 0 };
  s.event({ kind: "knockdown", id: a.id, zone, remaining: seconds });
}
export function support(s: Session, a: Actor) {
  if (a.doll || a.frozen || !a.limbs.has("thighL") || !a.limbs.has("thighR")) return false;
  const seconds = Math.max(
    a.limbs.states.get("thighL")!.remaining,
    a.limbs.states.get("thighR")!.remaining,
  );
  collapse(s, a, "Legs", seconds);
  return true;
}
export function bodyHit(s: Session, a: Actor, joint: string, w: Weapon, force: Point3, at: Point3) {
  const zone = group(joint) === "head" ? "Head" : "Torso";
  const threshold =
    zone === "Head" ? (w.headHits ?? Math.max(1, w.hits - 1)) : (w.torsoHits ?? w.hits);
  const damage = Math.min(1, (a.stagger?.damage ?? 0) + 1 / threshold);
  if (damage < 1 - 1e-6) {
    a.stagger = { zone, damage, delay: 3.5, remaining: 0 };
    a.impulse(limit(force, 18), at, joint);
  } else {
    collapse(s, a, zone, clamp((w.knockdownSeconds ?? w.seconds) * s.weapons.duration, 0.1, 60));
    // Give the whole ragdoll a small hop and apply the hit off-centre
    // to the struck part. A pull weapon keeps its signed direction.
    if (a.doll) {
      const pop = zone === "Head" ? 2.45 : 1.55;
      const v = limit(P.plus(P.scale(force, 0.165), up, pop * s.weapons.intensity), 6);
      for (const body of a.doll.bodies.values())
        Physics.body(body).setLinearVelocity(P.plus(a.velocity, v));
      a.impulse(limit(force, 14), at, joint);
      s.flash(at, 0.38, w.color);
    }
  }
  return { label: zone, damage, down: !!a.doll };
}
export function tickDamage(s: Session, dt: number) {
  if (dt <= 0) return;
  for (const a of s.actors.values()) {
    if (a.frozen) continue;
    if (a.limbs.states.size && support(s, a)) continue;
    const t = a.stagger;
    if (!t) continue;
    if (t.remaining) {
      t.remaining = Math.max(0, t.remaining - dt);
      if (!t.remaining) s.recover(a);
    } else {
      t.delay = Math.max(0, t.delay - dt);
      if (!t.delay) t.damage = Math.max(0, t.damage - dt * 0.42);
      if (!t.damage) a.stagger = undefined;
    }
  }
}
export function clearDamage(s: Session) {
  for (const a of s.actors.values()) {
    if (a.stagger?.remaining && a.doll) s.recover(a);
    a.stagger = undefined;
    a.limbs.clear();
  }
  s.weapons.feedback = undefined;
}
