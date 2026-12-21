import { clearDamage } from "./stagger.ts";
import { connectionTools } from "./network-tools.ts";
import { limbMode } from "./preferences.ts";
import { padNames, type PadAction } from "./padmap.ts";
import type { Toolbox } from "./toolbox.ts";
import { type List, fmt, cyan, mute, accent } from "./ui.ts";
import { subject, rowItem } from "./widgets.ts";
import { defaults } from "./play.ts";
export function playTools(b: Toolbox) {
  const s = b.s,
    g = b.game,
    t = s.tuning,
    h = s.weapons;
  const tabs = ["Control", "Blasters", "Tuning", "Party"] as const;
  let tab: (typeof tabs)[number] = "Control";
  let actor = false;
  const change = (fn: () => void) => s.edit("gameplay settings", fn);
  function control(l: List) {
    const a = subject(l, s, b.dialogs),
      i = l.ui.input;
    if (!a) {
      l.button("+   Add character", g.nav.add, "accent");
      return;
    }
    l.button(
      "Play as " + a.name + "     " + i.label("possess"),
      () => g.play.take(a),
      "accent",
      36,
    );
    b.button(l, "possess", "Pick in scene");
    l.select(
      "Show limbs",
      [0, 1, 2],
      s.prefs.values.limbs,
      (v) => {
        s.prefs.values.limbs = v;
        s.prefs.changed();
      },
      limbMode,
    );
    l.note("Mirrors always show your full character.");
    const gun = s.weapons.weapon(a.id);
    rowItem(
      l,
      gun?.name ?? "Empty hands",
      gun ? "Click to change equipment" : "Punch, kick and pick up props",
      () => {
        actor = true;
        tab = "Blasters";
      },
      gun ? "gun" : "hand",
      false,
      gun?.color ?? cyan,
    );
    l.header("Controls");
    for (const [name, keys] of [
      ["Move", ["forward", "left", "back", "right"].map((x) => i.label(x as "forward")).join("  ")],
      ["Sprint / crouch", i.label("sprint") + "  /  " + i.label("crouch")],
      ["Jump", i.label("jump")],
      ["Pick up or use", i.label("use")],
      ["Punch or throw", (s.prefs.values.swapMouse ? "RMB" : "LMB") + "  /  " + i.label("punch")],
      ["Kick", (s.prefs.values.swapMouse ? "LMB" : "RMB") + "  /  " + i.label("kick")],
      ["Reload", i.label("reload")],
      ["Ragdoll / stand", i.label("ragdoll")],
      ["Release mount", i.label("release")],
      ["Switch / holster", "1 – 9  /  0"],
      ["Leave first person", "Esc"],
    ]) {
      if (l.visible) {
        l.w.text(name, l.x + 1, l.y + 11.5, 12.5, mute);
        l.w.text(keys, l.right - 1, l.y + 11.5, 12.5, accent, true, 1);
      }
      l.space(24);
    }
    l.space();
    l.button("Change controls     F6", g.nav.controls);
  }
  function blasters(l: List) {
    const a = s.subject;
    if (!a) actor = false;
    const id = actor ? a?.id : undefined;
    const guns = [...s.mod.shelf.weapons.values()];
    l.row([
      ["Freecam", () => (actor = false), !actor ? "on" : ""],
      [a?.name ?? "Character", a ? () => (actor = true) : null, actor ? "on" : ""],
    ]);
    if (!guns.length) {
      l.note("Enable a blaster pack from Mods.");
      l.button("Manage packs", g.nav.mods);
      return;
    }
    const active = h.get(id)?.ref;
    if (actor)
      l.button(
        "Empty hands   ·   0",
        () => s.issue({ op: "equip", shooter: id }),
        active ? "" : "on",
      );
    else
      l.note(
        "Choose a blaster, then click in the scene to fire. " +
          l.ui.input.label("reload") +
          " reloads. Escape puts it away.",
      );
    guns.forEach((v, n) => {
      const label = (n < 9 && actor ? n + 1 + "    " : "") + v.name;
      const detail =
        v.hits +
        " hits   ·   " +
        fmt(v.seconds * h.duration, 1) +
        " s limp   ·   " +
        v.magazine +
        " shots";
      rowItem(
        l,
        label,
        detail,
        () => {
          if (actor) s.issue({ op: "equip", shooter: id, weapon: v.ref });
          else b.arm("gun-" + v.ref);
        },
        "gun",
        active === v.ref && (actor || b.tool === "gun-" + v.ref),
        v.color,
        v.description,
      );
    });
    if (actor && a) l.button("Take control", () => g.play.take(a), "accent");
    l.header("Effects");
    l.toggle("Unlimited ammo", h.endless, (v) => change(() => (h.endless = v)));
    l.toggle("Affect characters", h.affectActors, (v) => change(() => (h.affectActors = v)));
    damageSwitch(l);
    l.slider("Knockback", h.intensity, 0, 6, 0.05, (v) => change(() => (h.intensity = v)), "×");
    l.slider("Recovery time", h.duration, 0.1, 5, 0.05, (v) => change(() => (h.duration = v)), "×");
    l.button("Clear damage & get up", () => s.edit("clear damage", () => clearDamage(s)));
  }
  function damageSwitch(l: List) {
    l.toggle("Character damage", h.damage, (v) =>
      change(() => {
        h.damage = v;
        if (!v) clearDamage(s);
      }),
    );
    l.note(
      h.damage
        ? "Head and torso hits build up to a knockdown. Losing both legs also sends you tumbling. You get up automatically."
        : "Hits still push. Shots won't disable limbs or knock you down. Punches and kicks only push.",
    );
  }
  function tuning(l: List) {
    l.header("Movement");
    l.slider("Walk", t.walk, 0.25, 15, 0.05, (v) => change(() => (t.walk = v)), " m/s");
    l.slider("Run", t.run, 0.25, 35, 0.05, (v) => change(() => (t.run = v)), " m/s");
    l.slider("Jump impulse", t.jump, 0.25, 25, 0.05, (v) => change(() => (t.jump = v)), " m/s");
    l.slider("Air control", t.air, 0, 2, 0.02, (v) => change(() => (t.air = v)));
    l.header("Hands & feet");
    damageSwitch(l);
    l.slider("Punch", t.power, 0, 48, 0.25, (v) => change(() => (t.power = v)));
    l.slider("Kick", t.kick, 0, 65, 0.25, (v) => change(() => (t.kick = v)));
    l.slider("Reach", t.reach, 0.25, 4, 0.02, (v) => change(() => (t.reach = v)), " m");
    l.slider("Carry distance", t.carry, 0.5, 5, 0.02, (v) => change(() => (t.carry = v)), " m");
    l.toggle("Hit other characters", t.hitFriends, (v) => change(() => (t.hitFriends = v)));
    l.toggle("Knock characters down", t.knockdown, (v) => change(() => (t.knockdown = v)));
    l.toggle("Assist short limbs", t.assist, (v) => change(() => (t.assist = v)));
    l.button("Restore defaults", () => change(() => Object.assign(t, defaults())));
  }
  let controllers = false;
  b.multiplayer = () => {
    b.open("Play");
    tab = "Party";
    controllers = false;
  };
  b.party = () => {
    controllers = true;
    b.open("Play");
    tab = "Party";
  };
  b.additional.add(() => [
    {
      label: "Multiplayer",
      detail: "Host server or join a separate window · LAN",
      icon: "world",
      run: b.multiplayer!,
    },
    {
      label: "Local party",
      detail: "Gamepads, guests and shared camera",
      icon: "cast",
      run: b.party!,
    },
  ]);
  function party(l: List) {
    l.row([
      ["Host / Join", () => (controllers = false), !controllers ? "on" : ""],
      ["Controllers", () => (controllers = true), controllers ? "on" : ""],
    ]);
    if (!controllers) return connectionTools(b, l);
    const p = g.party,
      prefs = s.prefs,
      v = prefs.values;
    l.header("Local party", 1 + p.seats.size + " / 4");
    l.note("Keep the keyboard and mouse for P1. Invite up to three friends on controllers.");
    l.button(
      p.open ? "Stop accepting players" : "Invite players",
      () => (p.open = !p.open),
      p.open ? "on" : "accent",
      34,
    );
    const pads = l.ui.input.pads.length;
    l.note(
      (pads
        ? pads + " controller" + (pads > 1 ? "s" : "") + " connected. "
        : "No controller detected. ") +
        (p.open
          ? "Press Start to join. Press Back to leave."
          : "Open invitations to let a controller join."),
    );
    if (p.open) {
      const free = p.available();
      const names = ["", ...free.map((a) => a.id)];
      if (!names.includes(p.prefer)) p.prefer = "";
      l.select(
        "Next player",
        names,
        p.prefer,
        (k) => (p.prefer = k),
        (k) => s.actors.get(k)?.name ?? "Auto",
      );
      l.note("Auto keeps a character free for P1 and makes a copy when needed.");
    }
    for (const seat of p.seats.values()) {
      if (!seat.device) continue;
      const a = seat.play.actor!;
      l.header("P" + seat.index + "   ·   " + a.name);
      l.row([
        [
          "Find",
          () => {
            s.choose(a.id);
            b.frame(a);
          },
        ],
        ["Disconnect", () => p.leave(seat.peer)],
      ]);
    }
    if (p.pending) l.button("Cancel mount request", () => (p.pending = undefined));
    l.header("View");
    l.toggle("Frame the group", p.group, (k) => (p.group = k));
    if (p.group) l.toggle("Keep group view while playing", p.together, (k) => (p.together = k));
    l.toggle("Player labels & aim", p.labels, (k) => (p.labels = k));
    l.note(
      "While the keyboard player is in first person, enable group view while playing to show everyone. Placed cameras override group framing.",
    );
    l.header("Controller");
    l.button("Change controller bindings", g.nav.gamepad);
    const label = (k: PadAction) => padNames[prefs.padKeys[k]];
    l.slider(
      "Look speed",
      v.padLook,
      30,
      450,
      5,
      (k) => {
        v.padLook = k;
        prefs.changed();
      },
      "°/s",
    );
    l.slider("Stick deadzone", v.deadzone, 0.05, 0.48, 0.01, (k) => {
      v.deadzone = k;
      prefs.changed();
    });
    l.toggle("Invert Y", v.padInvert, (k) => {
      v.padInvert = k;
      prefs.changed();
    });
    for (const [name, keys] of [
      ["Move / look", "Left / right stick"],
      ["Sprint / crouch", label("sprint") + " or " + label("boost") + " / " + label("crouch")],
      ["Jump / use", label("jump") + " / " + label("use")],
      ["Fire or throw / aim", label("fire") + " / " + label("aim")],
      ["Punch / kick", label("punch") + " / " + label("kick")],
      ["Reload", label("reload")],
      ["Change weapon", label("previous") + " / " + label("next")],
      ["Ragdoll / stand", label("ragdoll")],
      ["Leave mount", label("release")],
      ["Approve / decline", "Y  /  B"],
      ["Join / leave", "Start  /  Back"],
    ]) {
      if (l.visible) {
        l.w.text(name, l.x + 1, l.y + 11.5, 12.5, mute);
        l.w.text(keys, l.right - 1, l.y + 11.5, 12.5, accent, true, 1);
      }
      l.space(24);
    }
    if ([...p.seats.values()].some((t) => t.device))
      l.button("End controller party", () => {
        p.open = false;
        for (const seat of p.seats.values()) if (seat.device) p.leave(seat.peer);
      });
  }
  b.install({
    page: "Play",
    draw: (l) => {
      l.options(tabs, tab, (v) => (tab = v), 4);
      if (tab === "Blasters") blasters(l);
      else if (tab === "Tuning") tuning(l);
      else if (tab === "Party") party(l);
      else control(l);
    },
    enter: () => {
      if (b.tool.startsWith("gun-")) {
        tab = "Blasters";
        actor = false;
      }
    },
  });
}
