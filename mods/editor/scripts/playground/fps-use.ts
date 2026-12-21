import type { Grab } from "./grip.ts";
import type { Command } from "@mods/playground";
import { P, angles, turn } from "./space.ts";
import { motions } from "./motion.ts";
import { check } from "./rules.ts";
import type { Session } from "./session.ts";
import type { Actor } from "./actor.ts";
import { type Action, type BuildOptions } from "./fps-items.ts";
import { type Contact, propAt, planAt } from "./fps-placement.ts";

// Shared by the keyboard player, local seats and network guests. The only
// mutable scene is the host's. Every edit passes through the usual journal.
export function useItem(
  s: Session,
  actor: Actor,
  peer: string,
  grab: Grab,
  item: Action,
  contact: Contact,
  options: BuildOptions,
  slot?: number,
  secondary = false,
) {
  const auth = s.authority,
    origin = { peer },
    shelf = s.mod.shelf,
    guest = peer !== auth.host;
  const issue = (...commands: Command[]) =>
    s.submit(origin, {
      session: auth.session,
      tick: auth.tick,
      serial: auth.next(origin),
      commands,
    });
  const { op } = item,
    ref = item.ref ?? "";
  const { aim: hit, direction, anchor } = contact;
  const target = hit.id ? s.objects.get(hit.id) : undefined;
  if (op === "emote") {
    check(motions.some((id) => id === ref) || shelf.animations.has(ref), "Unknown animation");
    return issue({
      op: "animate",
      id: actor.id,
      clip: ref,
      loop: false,
      region: "upper",
      layer: true,
    });
  }
  check(!actor.doll && !actor.limbs.has("armR"), "You need your right hand to use this item");
  if (op === "gravity") {
    if (secondary) return grab.release();
    if (grab.current) return grab.release(direction);
    check(
      target && !target.frozen && (target.kind === "prop" || target.doll),
      "Aim at a loose prop or ragdoll",
    );
    check(
      target.kind === "prop" || !guest || !auth.claims.get(target.id)?.controller,
      "That player is in control",
    );
    check(
      grab.start(
        { ...hit, distance: P.length(P.minus(actor.position, hit.at)), object: target, anchor },
        true,
        true,
        s.tuning.carry,
      ),
      "Can't lift that",
    );
    return;
  }
  if (op === "mod") {
    const tool = shelf.tools.get(ref);
    check(tool && !tool.continuous && (!guest || tool.guest), "This tool is host-only");
    check(!secondary || (tool.item && tool.item.secondary), "No alternate action");
    const self = tool.target === "self";
    if (tool.target === "actor" || tool.target === "prop")
      check(target?.kind === tool.target, "Aim at a " + tool.target);
    if (tool.target === "surface") check(hit.surface, "Aim at a surface");
    return s.extensions.use(tool, {
      slot,
      secondary,
      actor: actor.id,
      id: self ? actor.id : target?.id,
      at: self ? actor.position : hit.at,
      normal: hit.normal,
      direction,
      joint: self ? undefined : anchor?.joint,
      anchor: self ? undefined : anchor,
    });
  }
  const capacity = (n: number) => {
    if (guest)
      check(
        [...s.props.keys()].filter((id) => auth.claims.get(id)?.owner === peer).length + n <= 96,
        "Guest prop limit reached",
      );
  };
  if (op === "build") {
    const plan = shelf.blueprints.get(ref);
    check(plan, "Missing blueprint");
    capacity(plan.parts.length);
    return issue({ op: "build", plan: ref, ...planAt(hit, options) });
  }
  if (op === "spawn") {
    const p = shelf.props.get(ref);
    check(p, "Missing prop");
    capacity(1);
    return issue({ op: "spawn", prop: ref, ...propAt(p, hit, options, guest) });
  }
  check(
    target?.kind === "prop" && (!guest || auth.claims.get(target.id)?.owner === peer),
    guest ? "Aim at one of your props" : "Aim at a prop",
  );
  const id = target.id;
  switch (op) {
    case "paint":
      return issue({ op: "paint", id, color: options.color });
    case "turn":
      return issue({
        op: "move",
        id,
        at: target.position,
        angles: angles(P.combine(target.rotation, turn(15))),
      });
    case "clone":
      capacity(1);
      return issue({ op: "clone", id });
    case "freeze":
      return issue({ op: "freeze", id, enabled: !target.frozen });
    case "remove":
      return issue({ op: "remove", id });
    case "activate":
      return issue({ op: "activate", id });
    case "grow":
    case "shrink": {
      const size = P.scale(target.size, op === "grow" ? 1.25 : 0.8);
      check(
        Math.min(...size) >= 0.01 && Math.max(...size) <= (guest ? 16 : 100),
        "Scale limit reached",
      );
      return issue({ op: "resize", id, size });
    }
    default:
      throw Error("Unknown tool");
  }
}
