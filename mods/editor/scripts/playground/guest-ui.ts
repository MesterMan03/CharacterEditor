import { drawReadouts } from "./readouts.ts";
import { equipmentHud, itemHint } from "./inventory.ts";
import { steamAddress, routeLabel } from "./lobby-code.ts";
import type { Guest } from "./guest.ts";
import { guestTools, guestMount } from "./guest-tools.ts";
import {
  type UI,
  type List,
  short,
  measure,
  ink,
  mute,
  bar,
  deep,
  cyan,
  accent,
  honey,
  rose,
} from "./ui.ts";
import { crosshair, scope } from "./reticle.ts";
import { limbLabel } from "./limbs.ts";
import { Guides } from "./guides.ts";
import { P } from "./space.ts";
const title = (c: Guest, id: string) =>
  c.replica?.roster?.actors.find((a) => a.id === id)?.name ?? "Player";
const invitation = (c: Guest) => {
  const q = c.replica?.hud?.request;
  if (q)
    return (
      title(c, q.rider) +
      " on " +
      title(c, q.carrier) +
      (q.preset ? "   ·   " + (c.replica?.room.mod.shelf.mounts.get(q.preset)?.name ?? "") : "") +
      "   ·   " +
      Math.ceil(q.seconds) +
      " s"
    );
};
export function guestHud(c: Guest, ui: UI) {
  const r = c.replica!,
    h = r.hud!,
    g = h.gun,
    s = r.room,
    v = s.prefs.values,
    i = ui.input,
    { w, width } = ui,
    x = width / 2;
  const def = g && s.mod.shelf.weapons.get(g.ref);
  const scopeOn = c.fps && r.player.sample.scope;
  if (c.fps) {
    if (scopeOn) scope(ui, def?.color ?? accent, def?.zoom ?? 1);
    if (v.reticle) {
      if (g && def && !scopeOn)
        crosshair(ui, x, 360, ink, 4 + Math.min(11, def.spread ?? 0) * (1 - g.zoom * 0.78));
      else {
        w.ring(x, 360, 4, 4, deep, 0, 0.7);
        w.ring(x, 360, 2.4, 2.4, def?.color ?? ink);
      }
    }
    equipmentHud(ui, c.inventory.belt, !!scopeOn, h.held, h.interaction, h.aim);
    if (!c.tool && g && def) {
      const shift = width >= 1080 ? 0 : 87;
      w.box(width - 251, 631 - shift, 230, 65, bar, 10, 0, 0.9);
      w.text(short(def.name, 138, 14, true), width - 236, 652 - shift, 14, ink, true);
      w.text(
        g.loading ? "Reload" : g.rounds + " / " + def.magazine,
        width - 35,
        652 - shift,
        15,
        g.loading ? honey : def.color,
        true,
        1,
      );
      const amount = g.loading ? 1 - g.loading / def.reload : g.rounds / def.magazine;
      w.box(width - 236, 666 - shift, 200, 4, ink, 2, 0, 0.17);
      if (amount > 0) w.box(width - 236, 666 - shift, 200 * Math.min(1, amount), 4, def.color, 2);
      w.text(i.label("reload") + "   Reload       0   Hands", width - 236, 682 - shift, 11, mute);
    }
    if (h.hit) ui.badge(x - 84, scopeOn ? 621 : 427, short(h.hit, 212, 12, true), honey);
    if (h.stagger)
      ui.badge(
        19,
        645 - 28 * h.hurt.length,
        h.stagger.remaining
          ? "Down  ·  " + h.stagger.remaining.toFixed(1) + " s"
          : "Knockdown  ·  " + Math.round(h.stagger.damage * 100) + "%",
        rose,
      );
    h.hurt.forEach((limb, k) => ui.badge(19, 645 - 28 * k, limbLabel(limb) + "  ·  Limp", rose));
  }
  if (!scopeOn) {
    drawReadouts(ui, h.readings, 72);
    const g = new Guides(ui, s.cameras);
    for (const a of r.roster?.actors ?? []) {
      if (!a.player || a.id === r.player.sample.player) continue;
      const actor = s.actors.get(a.id);
      if (actor?.preview && r.player.sample.actors.has(a.id))
        g.label(
          P.plus(actor.preview.eye(), [0, 0.21, 0]),
          c.game.net.voice.label(a.player) + "   ·   " + a.name,
          cyan,
          -11,
        );
    }
    if (v.hints) {
      const label = c.fps
        ? (h.status === "Ragdoll" && !h.stagger?.remaining
            ? i.label("ragdoll") + "  Get up    ·    "
            : "") +
          (c.tool ? itemHint(c.inventory.belt, i, h.held) + "     " : "") +
          i.label("inventory") +
          "  Inventory     0  Hands     " +
          i.label("possess") +
          "  Freecam     " +
          i.label("edit") +
          "  Edit     Esc  Party"
        : i.label("possess") +
          "  First person     " +
          i.label("camera") +
          "  Place camera     " +
          i.label("cycle") +
          "  Switch     Esc  Party";
      const span = Math.min(width - 64, Math.max(410, measure(label, 11.5) + 30));
      w.box(x - span / 2, 15, span, 31, bar, 8, 0, 0.85);
      w.text(short(label, span - 20, 11.5), x, 31, 11.5, ink, false, 0.5);
    }
    const note =
      h.status === "Riding"
        ? i.label("release") + "  Dismount"
        : c.pending
          ? c.progress === undefined
            ? "Preparing character…"
            : "Sharing character · " + Math.floor(c.progress * 100) + "%"
          : r.downloading
            ? "Receiving character · " + Math.floor(r.downloading * 100) + "%"
            : r.remaining
              ? "Preparing " + r.remaining + " character" + (r.remaining === 1 ? "" : "s") + "…"
              : h.paused
                ? "Paused by host"
                : c.fps
                  ? "First person"
                  : s.cameras.current
                    ? s.cameras.shot?.name
                    : "Freecam";
    ui.badge(18, 684, "P" + c.index + "   ·   " + note, cyan);
  }
  const q = invitation(c);
  if (q) {
    w.box(x - 198, 115, 396, 65, bar, 10, 0, 0.96);
    w.text(short(q, 370, 14, true), x, 135, 14, ink, true, 0.5);
    w.text("Enter   Accept         Backspace   Decline", x, 162, 13, accent, true, 0.5);
  }
}
function session(c: Guest, l: List) {
  const g = c.game,
    r = c.replica!,
    i = l.ui.input;
  l.button("Resume", () => c.toggleMenu(false), "accent", 37);
  l.row([
    ["First person", () => c.view(true), c.fps ? "on" : ""],
    ["Freecam", () => c.view(false), !c.fps ? "on" : ""],
  ]);
  l.button(
    "Edit my character     " + i.label("edit"),
    c.pending
      ? null
      : () => {
          c.toggleMenu(false);
          g.nav.editActor(c.id);
        },
  );
  l.row([
    ["Controls", g.nav.controls],
    ["Settings", g.nav.settings],
  ]);
  if (steamAddress(c.address)) g.net.voice.settings(l);
  const delay = c.inputDelay.ms;
  if (delay !== undefined)
    l.header("Input round trip", Math.round(delay) + " ms", delay < 160 ? cyan : honey);
  l.button(
    "Inventory     " + i.label("inventory"),
    () => {
      c.view(true);
      c.inventory.show();
    },
    "on",
  );
  l.header("In this scene", r.roster!.actors.length + " characters");
  for (const a of r.roster!.actors) {
    l.button(
      (a.player ? "P" + a.player + "   ·   " : "") + a.name,
      () => {
        if (a.id === c.welcome!.actor) c.view(true);
        else {
          const f = r.room.actors.get(a.id)?.preview;
          if (!f) return;
          c.view(false);
          r.room.cameras.focus(f.eye(), 1.45);
        }
      },
      a.player === c.index ? "on" : "",
    );
  }
  l.rule();
  l.button("Leave server", () => g.net.leave(), "danger");
  l.note("Leaving takes you back to your own scene or the main menu.");
}
export function guestMenu(c: Guest, ui: UI) {
  const { w, width } = ui,
    x = width * 0.5;
  ui.modal();
  if (!c.live) {
    w.box(0, 0, width, 720, deep);
    w.box(x - 227, 239, 454, 242, bar, 17);
    w.text("Joining Playground", x, 282, 24, ink, true, 0.5);
    w.text(short(routeLabel(c.address), 380), x, 321, 13, mute, false, 0.5);
    const progress = c.progress;
    w.text(
      progress === undefined
        ? c.status
        : "Sharing your character · " + Math.floor(progress * 100) + "%",
      x,
      365,
      15,
      cyan,
      false,
      0.5,
    );
    if (progress !== undefined) {
      w.box(x - 148, 386, 296, 5, mute, 2, 0, 0.24);
      if (progress > 0) w.box(x - 148, 386, Math.max(4, 296 * progress), 5, cyan, 2);
    }
    ui.button(x - 81, 409, 162, 38, "Cancel", () => c.game.net.leave(), "");
    return;
  }
  w.box(0, 0, width, 720, "#0b0813", 0, 0, 0.57);
  const left = x - 212;
  w.box(left, 59, 424, 602, deep, 17);
  w.box(left, 59, 424, 602, ink, 17, 1, 0.16);
  w.text("Multiplayer", left + 24, 96, 23, ink, true);
  w.text(
    "P" + c.index + "   ·   " + short(routeLabel(c.address), 144, 12),
    left + 400,
    96,
    12,
    cyan,
    true,
    1,
  );
  (["Session", "Tools", "Mount"] as const).forEach((tab, k) =>
    ui.button(
      left + 24 + 127 * k,
      119,
      122,
      31,
      tab,
      () => (c.tab = tab),
      c.tab === tab ? "on" : "",
    ),
  );
  const l = ui.list("guest/" + c.tab, left + 24, 161, 376, 640);
  const q = invitation(c);
  if (q) {
    l.note(q, ink, 14);
    l.row([
      ["Accept mount", () => c.answer(true), "go"],
      ["Decline", () => c.answer(false), "danger"],
    ]);
    l.rule();
  }
  if (c.tab === "Tools") guestTools(c, l);
  else if (c.tab === "Mount") guestMount(c, l);
  else session(c, l);
  l.finish();
}
