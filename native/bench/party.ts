import type { GamepadSnapshot, PadButton } from "@whatever-engine/api";
import { app, info, run, type Step, idle, press, shot, setPads, click } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { distance, type Point3 } from "../../mods/editor/scripts/playground/space.ts";
import { neutral } from "../../mods/editor/scripts/playground/drive.ts";
function pad(id: string, key?: PadButton, my = 0, rx = 0): GamepadSnapshot {
  return {
    id,
    layout: "xbox",
    leftStick: [0, my],
    rightStick: [rx, 0],
    leftTrigger: 0,
    rightTrigger: key === "rightTrigger" ? 1 : 0,
    isDown: (k) => k === key,
    wasPressed: (k) => k === key,
    wasReleased: () => false,
  };
}
const pads = [pad("one"), pad("two"), pad("three")];
function denied(fn: () => unknown) {
  try {
    fn();
  } catch {
    return;
  }
  throw Error("Permission check failed");
}
run("party", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    p = g.party,
    host = s.subject!;
  setPads(pads);
  b.party!();
  yield* idle();
  const start = pads.map((t) => pad(t.id, "start"));
  yield { pads: start };
  check(!p.seats.size, "Pad joined with lobby closed");
  p.open = true;
  yield { pads: start };
  yield* idle(8);
  check(
    Number(p.seats.size) === 3 && s.actors.size === 4 && s.shared,
    "Failed to add local party: " + app.message,
  );
  const [a, c, e] = [...p.seats.values()];
  const u = a.play.actor!,
    v = c.play.actor!,
    w = e.play.actor!;
  check(
    !s.authority.claims.get(host.id)?.controller && new Set([u, v, w, host]).size === 4,
    "Controller collision",
  );
  check(s.assets.size === 1, "Copies rebuilt an appearance");
  denied(() => s.beginEdit(u.id));
  denied(() => s.issue({ op: "remove", id: u.id }));
  denied(() => g.play.take(v));
  yield* shot("party");
  g.nav.gamepad();
  yield* idle();
  check(app.settings.group === "Gamepad", "Controller jumping to wrong menu");
  yield* shot("gamepad");
  yield* click(526, 294);
  check(app.settings.pad.action === "jump", "Controller capture missing");
  yield { pads: [pad("one", "dpadDown"), pads[1], pads[2]] };
  yield* shot("button");
  check(!u.doll && app.settings.pad.target === "dpadDown", "Input leaked into actor");
  yield* click(611, 240);
  check(
    s.prefs.padKeys.jump === "dpadDown" && s.prefs.padKeys.ragdoll === "south",
    "Pad swap failed",
  );
  yield* press("Escape");
  yield { pads: [pad("one", "south"), pads[1], pads[2]] };
  yield;
  check(u.doll, "Remapped controller did not toggle ragdoll");
  yield { pads: [pad("one", "south"), pads[1], pads[2]] };
  yield* idle(9);
  check(!u.doll, "Controller could not recover");
  g.nav.gamepad();
  yield* idle();
  yield* click(677, 237);
  check(
    String(s.prefs.padKeys.jump) === "south" && String(s.prefs.padKeys.ragdoll) === "dpadDown",
    "Pad reset failed",
  );
  yield* press("Escape");
  const from = [...u.position] as Point3;
  for (let n = 0; n < 21; n++)
    yield { pads: [pad("one", undefined, 0.92), pad("two", undefined, 0, 0.7), pads[2]] };
  info.travel = distance(u.position, from);
  check(
    Number(info.travel) > 0.21 && Math.abs(c.play.yaw - v.yaw) < 18 && Math.abs(c.play.yaw) > 6,
    "Guest controls failed",
  );
  yield { pads: [pads[0], pads[1], pad("three", "dpadRight")] };
  yield;
  const gun = s.weapons.get(w.id)!;
  check(gun && !s.weapons.get(u.id), "Weapon assigned to wrong seat");
  yield { pads: [pads[0], pads[1], pad("three", "rightTrigger")] };
  yield;
  check(gun.shots === 1, "Guest did not fire");
  g.play.take(host);
  p.together = true;
  yield* idle(10);
  yield* shot("group");
  yield* press("Escape");
  b.open("Mount");
  const d = b.mount!;
  d.choose(u.id, v.id);
  d.apply();
  const nonce = p.pending!.id;
  check(p.pending?.waiting.size === 2 && !d.active, "Mounted without approvals");
  denied(() => p.answer(e.peer, nonce, true));
  yield* shot("approve");
  yield { pads: [pad("one", "north"), pads[1], pads[2]] };
  check(!d.active && Number(p.pending?.waiting.size) === 1, "One approval mounted both players");
  yield { pads: [pads[0], pad("two", "east"), pads[2]] };
  check(!p.pending && !d.active, "Decline ignored");
  d.apply();
  denied(() => p.answer(c.peer, nonce, true));
  yield { pads: [pad("one", "north"), pad("two", "north"), pads[2]] };
  yield* idle();
  check(d.active && v.riding && !u.riding, "Approved mount failed: " + app.message);
  yield { pads: [pads[0], pad("two", "dpadUp"), pads[2]] };
  yield* idle(2);
  check(!d.active && !v.riding, "Rider could not leave");
  b.party!();
  const old = a.stream.packet(neutral());
  const ticket = s.beginEdit(u.id, a.peer);
  const swap = s.commitEdit(ticket, u.asset, "New suit", a.peer);
  denied(() => a.stream.receive(a.peer, old));
  check(
    swap.nextRevision === 1 && a.play.actor !== u && a.play.actor?.id === u.id,
    "Swap lost possession",
  );
  const before = s.authority.tick;
  app.editActor(host.id);
  check(!s.onscreen && app.editing, "Editor failed to hide");
  yield* idle(16);
  while (app.editing?.draft.editor.job) yield;
  check(s.authority.tick > before && p.seats.size === 3, "Editor stopped shared simulation");
  app.editing.draft.editor.navigation!.play();
  yield* idle(12);
  while (app.busy) yield;
  check(
    !app.editing &&
      s.onscreen &&
      p.seats.size === 3 &&
      s.authority.claims.get(host.id)?.revision === 1,
    "Live editor did not resume " + app.message,
  );
  info.edits = s.authority.edits.length;
  d.choose(a.play.actor!.id, host.id);
  d.apply();
  yield { pads: [pad("one", "north"), pads[1], pads[2]] };
  check(d.active, "Missing second mount");
  setPads(pads.slice(1));
  yield;
  check(
    !d.active && !p.seats.has(a.peer) && !s.authority.claims.get(u.id)?.controller,
    "Lost pad did not detach",
  );
  yield { pads: [pad("two", "select"), pad("three", "select")] };
  check(!s.shared && !p.seats.size && s.actors.size === 4, "Leaving party removed characters");
  const remote = p.invite("peer", v);
  const m = remote.stream.packet({ ...neutral(), forward: 1 });
  denied(() => p.receive("spoof", m));
  p.receive(remote.peer, m);
  denied(() => p.receive(remote.peer, m));
  yield* idle(31);
  check(!remote.stream.drain(0).forward, "Stuck inputs after timeout");
  p.close();
  info.ok = true;
});
