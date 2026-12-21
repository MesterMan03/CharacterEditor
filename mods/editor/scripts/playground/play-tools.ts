import { clearDamage } from "./stagger.ts";
import { limbMode } from "./preferences.ts";
import type { Toolbox } from "./toolbox.ts";
import { type List, fmt, cyan, mute, accent } from "./ui.ts";
import { subject, rowItem } from "./widgets.ts";
import { defaults } from "./play.ts";
export function playTools(b: Toolbox) {
  const s = b.s,
    g = b.game,
    t = s.tuning,
    h = s.weapons;
  const tabs = ["Character", "Weapons", "Rules"] as const;
  let tab: (typeof tabs)[number] = "Character";
  let actor = false;
  const change = (fn: () => void) => s.edit("gameplay settings", fn);
  function control(l: List) {
    const a = subject(l, s, b.dialogs),
      i = l.ui.input;
    if (!a) {
      l.button("+   Add character", g.nav.add, "accent");
      return;
    }
    l.header("First person");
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
      gun
        ? "Click to change equipment"
        : "Choose equipment or press " + i.label("inventory") + " in first person",
      () => {
        actor = true;
        tab = "Weapons";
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
      ["Inventory", i.label("inventory")],
      ["Interact", i.label("use")],
      ["Punch", (s.prefs.values.swapMouse ? "RMB" : "LMB") + "  /  " + i.label("punch")],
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
      l.note("Enable a weapon pack in Mods.");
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
        "Choose a weapon, then click in the scene to fire. " +
          l.ui.input.label("reload") +
          " reloads. Escape puts it away.",
      );
    guns.forEach((v) => {
      const n = g.play.belt.slots.indexOf("weapon/" + v.ref);
      const label = (n >= 0 && actor ? n + 1 + "    " : "") + v.name;
      const detail = v.projectile
        ? fmt(v.projectile.radius, 1) +
          " m blast   ·   " +
          fmt(v.projectile.kick, 1) +
          " m/s recoil"
        : v.hits +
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
  b.install({
    page: "Play",
    draw: (l) => {
      l.options(tabs, tab, (v) => (tab = v), 3);
      if (tab === "Weapons") blasters(l);
      else if (tab === "Rules") tuning(l);
      else control(l);
    },
    enter: () => {
      if (b.tool.startsWith("gun-")) {
        tab = "Weapons";
        actor = false;
      }
    },
  });
}
