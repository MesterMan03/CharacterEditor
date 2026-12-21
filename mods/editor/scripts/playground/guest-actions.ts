import type { Command } from "@mods/playground";
import { trace } from "./fps-placement.ts";
import type { Link, Listen } from "./listen.ts";
import type { GuestAction } from "./protocol.ts";
import { useItem } from "./fps-use.ts";
import { check } from "./rules.ts";
import { buildDefaults, readOptions } from "./fps-items.ts";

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
  check(m.op === "emote" || server.tools, "Building is disabled by the host");
  if (m.op === "mod") {
    check(link.lastTool <= 0, "Tool is cooling down");
    link.lastTool = 0.42;
  }
  const contact =
    m.sample === undefined ? trace(s, view, actor.id, link.key) : link.contacts.get(m.sample);
  check(contact, "Aim again before placing");
  const opts = m.options === undefined ? buildDefaults() : readOptions(m.options);
  useItem(s, actor, link.key, link.seat!.play.grab, m, contact, opts, m.slot, m.secondary);
}
