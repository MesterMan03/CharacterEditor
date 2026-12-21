import type { Command } from "@mods/playground";
import { rotateView } from "./camera.ts";
import type { Link, Listen } from "./listen.ts";
import type { GuestAction } from "./protocol.ts";
import { motions } from "./motion.ts";
import { check } from "./rules.ts";
import { P, turn } from "./space.ts";

// The wire carries a shelf ID or a verb. A guest cannot send a command
// batch, pick someone else's origin, forge a world hit, or supply a model.
export function gesture(server: Listen, link: Link, m: GuestAction) {
  const game = server.game,
    s = game.room,
    auth = s.authority,
    actor = link.seat?.play.actor,
    view = link.seat?.view,
    shelf = s.mod.shelf;
  check(
    actor && actor.id === link.actor && view && auth.claims.get(actor.id)?.controller === link.key,
    "Choose your own character",
  );
  const origin = { peer: link.key };
  const issue = (...commands: Command[]) =>
    s.submit(origin, {
      session: auth.session,
      tick: auth.tick,
      serial: auth.next(origin),
      commands,
    });
  const ref = m.ref ?? "";
  if (m.op === "ride" || m.op === "carry") {
    const target = m.target && s.actors.get(m.target);
    check(target && target !== actor && shelf.mounts.has(ref), "Choose a partner and a mount");
    check(!actor.doll && !target.doll, "Get both characters up first");
    const carrier = m.op === "ride" ? target.id : actor.id;
    const rider = m.op === "ride" ? actor.id : target.id;
    game.party.propose(
      link.key,
      carrier,
      rider,
      () => s.issue({ op: "mount", carrier, rider, preset: ref }),
      ref,
    );
    server.tell(link, "Mount requested");
    return;
  }
  if (m.op === "release") return issue({ op: "unmount", id: actor.id });
  if (m.op === "emote") {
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
  check(server.tools, "Building is disabled by the host");
  const direction = P.rotate(rotateView(view), [0, 0, -1]);
  const hit = s.pick({ origin: view.at, direction }, 18, actor.id);
  const target = hit.object;
  const yaw = Math.round(view.yaw / 15) * 15;
  if (m.op === "mod") {
    const tool = shelf.tools.get(ref);
    check(tool?.guest && !tool.continuous, "This tool is host-only");
    check(link.lastTool <= 0, "Tool is cooling down");
    const self = tool.target === "self";
    if (tool.target === "actor" || tool.target === "prop")
      check(target?.kind === tool.target, "Aim at a " + tool.target);
    if (tool.target === "surface") check(hit.surface, "Aim at a surface");
    link.lastTool = 0.42;
    s.extensions.use(tool, {
      actor: actor.id,
      id: self ? actor.id : target?.id,
      at: self ? actor.position : hit.at,
      normal: hit.normal,
      direction,
      joint: self ? undefined : hit.anchor?.joint,
      anchor: self ? undefined : hit.anchor,
    });
    return;
  }
  if (m.op === "spawn" || m.op === "build") {
    const used = [...s.props.keys()].filter((id) => auth.claims.get(id)?.owner === link.key).length;
    if (m.op === "build") {
      const plan = shelf.blueprints.get(ref);
      check(plan, "Missing blueprint");
      check(used + plan.parts.length <= 96, "Guest prop limit reached");
      return issue({ op: "build", plan: ref, at: hit.at, yaw });
    }
    const p = shelf.props.get(ref);
    check(p, "Missing prop");
    check(used < 96, "Guest prop limit reached");
    const n = P.rotate(P.inverse(turn(yaw)), hit.normal);
    const lift = p.size.reduce((d, q, k) => d + 0.5 * q * Math.abs(n[k]), 0);
    const at = hit.surface ? P.plus(hit.at, hit.normal, lift + 0.015) : hit.at;
    return issue({ op: "spawn", prop: ref, at, angles: [0, yaw, 0] });
  }
  check(
    target?.kind === "prop" && auth.claims.get(target.id)?.owner === link.key,
    "Aim at one of your props",
  );
  const id = target.id;
  switch (m.op) {
    case "freeze":
      return issue({ op: "freeze", id, enabled: !target.frozen });
    case "remove":
      return issue({ op: "remove", id });
    case "activate":
      return issue({ op: "activate", id });
    case "grow":
    case "shrink": {
      const size = P.scale(target.size, m.op === "grow" ? 1.25 : 0.8);
      check(Math.min(...size) >= 0.01 && Math.max(...size) <= 16, "Guest scale limit reached");
      return issue({ op: "resize", id, size });
    }
    default:
      throw Error("Unknown tool");
  }
}
