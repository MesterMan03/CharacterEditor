import type { Behavior } from "@mods/playground";
import type { Object3D } from "./room.ts";
import type { Session } from "./session.ts";
import { type List, cyan, honey, mute, ink, short } from "./ui.ts";
export function matchesBehavior(d: Behavior, o: Object3D) {
  return (
    !d.target || d.target === o.kind || (d.target === "dynamic" && o.kind === "prop" && !o.frozen)
  );
}
export function behaviorList(s: Session, l: List, o?: Object3D) {
  const mods = s.mod.shelf.behaviors;
  if (!mods.size && !o?.behavior) return;
  l.rule();
  l.header("Behaviors", o ? short(o.name, 122, 11.5) : "Select an object");
  l.note(
    "A behavior runs automatically on the selected object while time is running. Attach one at a time.",
  );
  if (o?.behavior) {
    const active = mods.get(o.behavior);
    l.button(
      "Detach " + (active?.name ?? o.behavior),
      () =>
        s.edit("detach behavior", () => {
          o.behavior = undefined;
        }),
      "danger",
    );
  }
  for (const d of mods.values()) {
    const label =
      d.target === "actor"
        ? "Character"
        : d.target === "dynamic"
          ? "Loose prop"
          : d.target === "prop"
            ? "Prop"
            : "Character or prop";
    const active = o?.behavior === d.ref;
    const valid = o && matchesBehavior(d, o);
    const thaw = d.target === "dynamic" && o?.kind === "prop" && o.frozen;
    l.header(short(d.name, 155, 13.5, true), label, active ? cyan : ink);
    if (d.description) l.note(d.description, active ? ink : mute);
    if (!o || (!valid && !thaw)) {
      l.note(
        "Select " +
          (label === "Character or prop" ? "a character or prop" : "a " + label.toLowerCase()) +
          " to use this.",
        honey,
      );
      continue;
    }
    if (!active || thaw) {
      l.button(
        thaw ? (active ? "Thaw to resume" : "Thaw & attach") : "Attach " + d.name,
        () =>
          s.edit("attach behavior", () => {
            if (thaw) o.freeze(false);
            o.behavior = d.ref;
            o.nextThink = 0;
          }),
        "accent",
      );
    } else {
      l.note(s.paused ? "Attached   ·   Resume time to run" : "Running   ·   " + d.provider, cyan);
      if (d.settings?.length) {
        l.fields(d.settings, s.mod.values[d.ref], () => s.prefs.changed());
        l.note("Settings apply to all objects using this behavior.");
      }
    }
  }
}
