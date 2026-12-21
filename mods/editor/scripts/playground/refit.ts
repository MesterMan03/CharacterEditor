import { Physics, type AnimationPose } from "@whatever-engine/api";
import { Actor } from "./actor.ts";
import type { Asset } from "./closet.ts";
import type { Session } from "./session.ts";
import { angles, duplicate, P } from "./space.ts";
import { check } from "./rules.ts";
import { validatePair } from "./mount.ts";

// Preserve animation deltas relative to the old skeleton, never its link
// lengths. This also handles a new body with more or fewer tail sections.
function retarget(p: AnimationPose, from: Actor, to: Actor) {
  const rig = to.fit.rig.skeleton;
  const prev = from.fit.rig.skeleton.rest;
  const result = rig.pose();
  for (const name of to.fit.list) {
    if (!p[name] || !prev[name]) continue;
    const dest = result[name];
    dest.position = P.plus(dest.position, P.minus(p[name].position, prev[name].position));
    dest.rotation = P.combine(
      dest.rotation,
      P.combine(P.inverse(prev[name].rotation), p[name].rotation),
    );
  }
  return result;
}
export function prepareReplacement(s: Session, old: Actor, asset: Asset, name: string) {
  const at = P.plus(old.root.position, [
    0,
    old.riding || old.doll ? 0 : asset.costume.model.ground - old.shape.ground,
    0,
  ]);
  const next = new Actor(s, old.id, asset, at, old.layer);
  try {
    // Do all potentially failing work while the previous actor remains
    // authoritative. A failed bake or an incompatible pin costs no scene state.
    for (const p of s.mounts.related(old.id)) {
      const c = p.carrier === old.id ? next : s.actors.get(p.carrier)!;
      const r = p.rider === old.id ? next : s.actors.get(p.rider)!;
      validatePair(c.fit, r.fit, p.mount);
    }
    const m = next.motion;
    m.state = duplicate(old.motion.state);
    for (const p of m.state.pins)
      check(
        next.fit.bones.has(p.anchor.joint),
        "Release the pin on " + p.anchor.joint + " before changing this rig",
      );
    for (const a of s.actors.values())
      for (const p of a.motion.state.pins)
        if (p.follow === old.id && p.socket)
          check(
            next.fit.bones.has(p.socket),
            "Release the pin on " + p.socket + " before changing this rig",
          );
    if (m.state.hold) m.state.hold = retarget(m.state.hold, old, next);
    m.custom = new Map(old.motion.custom);
    m.locomotion = { ...old.motion.locomotion };
    if (old.motion.action) m.action = { ...old.motion.action };
    next.name = name;
    next.behavior = old.behavior;
    next.nextThink = old.nextThink;
    next.goal = old.goal && duplicate(old.goal);
    next.visible = old.visible;
    next.quality = old.quality;
    next.setMass(old.mass);
    next.place(at, angles(old.root.rotation));
    next.yaw = old.yaw;
    next.velocity = [...old.velocity];
    next.fit.begin(retarget(old.fit.local, old, next), next.root);
    if (old.doll) {
      next.limp();
      for (const [joint, e] of next.doll!.bodies) {
        const previous = old.doll.bodies.get(joint);
        if (!previous) continue;
        const state = Physics.body(previous).state();
        Physics.body(e)
          .setLinearVelocity(state.linearVelocity)
          .setAngularVelocity(state.angularVelocity);
      }
    } else {
      next.limbs.restore(old.limbs.save());
      if (old.crouched) next.setCrouch(true);
      if (old.riding) next.mount(true);
      else Physics.body(next.capsule).setLinearVelocity(next.velocity);
    }
    if (old.stagger) next.stagger = { ...old.stagger };
    if (old.frozen) next.freeze(true);
    return next;
  } catch (e) {
    next.destroy();
    throw e;
  }
}
