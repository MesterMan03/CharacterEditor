import type { Guest } from "./guest.ts";
import { type List, accent, cyan, ink, honey } from "./ui.ts";
import { title } from "./motion.ts";

export function guestTools(c: Guest, l: List) {
  const r = c.replica!,
    shelf = r.room.mod.shelf,
    h = r.hud!;
  l.header("Emotes", "Your character");
  const animations = [
    "wave",
    "dance",
    "cheer",
    "bow",
    "point",
    "float",
    ...shelf.animations.keys(),
  ];
  l.options(
    animations,
    "",
    (ref) => {
      c.action({ op: "emote", ref });
      c.toggleMenu(false);
    },
    3,
    (v) => shelf.animations.get(v)?.name ?? title(v),
  );
  l.rule();
  if (!h.tools) {
    l.note(
      "The host has turned off guest building. Emotes and mount requests are still available.",
      honey,
      13,
    );
    return;
  }
  l.header("Build in first person", "Aim & click   ·   0 to put away");
  const edits: Record<string, string> = {
    freeze: "Freeze or free",
    activate: "Switch",
    remove: "Remove",
    grow: "Enlarge 25%",
    shrink: "Shrink 20%",
  };
  l.options(
    Object.keys(edits),
    c.tool?.op ?? "",
    (op) => c.equip({ op, name: edits[op] }),
    3,
    (id) => edits[id],
  );
  l.note("Changes apply to your own props. You can place up to 96 at a time.");
  const props = [...shelf.props.values()];
  const items = [
    ...[...shelf.tools.values()]
      .filter((t) => t.guest && !t.continuous)
      .map((t) => ({
        op: "mod",
        group: "Mod tools",
        name: t.name,
        ref: t.ref,
        hint: t.hint ?? t.description,
      })),
    ...[...shelf.blueprints.values()].map((t) => ({
      op: "build",
      group: "Blueprints",
      name: t.name,
      ref: t.ref,
      hint: t.description,
    })),
    ...props.map((t) => ({
      op: "spawn",
      group: t.category ?? "Objects",
      name: t.name,
      ref: t.ref,
      hint: t.description,
    })),
  ];
  const groups = [...new Set(items.map((x) => x.group))];
  if (!groups.includes(c.group)) c.group = groups[0] ?? "";
  l.select("Spawn menu", groups, c.group, (v) => (c.group = v));
  const matching = items.filter((t) => t.group === c.group);
  for (let k = 0; k < matching.length; k += 2)
    l.row(
      matching
        .slice(k, k + 2)
        .map((t) => [
          t.name,
          () => c.equip(t),
          t.ref === c.tool?.ref ? "on" : "",
          t.hint ?? t.name,
        ]),
    );
  if (c.group === "Mod tools")
    l.note("These mods allow guest use. The host chooses their settings.", cyan);
}

export function guestMount(c: Guest, l: List) {
  const r = c.replica!,
    roster = r.roster!,
    mounts = r.room.mod.shelf.mounts;
  const others = roster.actors.filter((a) => a.id !== c.welcome!.actor);
  if (!others.some((a) => a.id === c.subject)) c.subject = others[0]?.id ?? "";
  if (!mounts.has(c.pose)) c.pose = mounts.keys().next().value ?? "";
  const choice = mounts.get(c.pose);
  const who = others.find((a) => a.id === c.subject);
  const send = () => {
    c.action({ op: c.riding ? "ride" : "carry", target: c.subject, ref: c.pose });
    c.toggleMenu(false);
  };
  l.header("Mount together", "Approval required");
  l.select(
    "Partner",
    others.map((a) => a.id),
    c.subject,
    (id) => (c.subject = id),
    (id) => others.find((a) => a.id === id)?.name ?? "Partner",
  );
  l.row([
    ["Ride with them", () => (c.riding = true), c.riding ? "on" : ""],
    ["Carry them", () => (c.riding = false), !c.riding ? "on" : ""],
  ]);
  l.header("Pose");
  l.options(
    [...mounts.keys()],
    c.pose,
    (id) => (c.pose = id),
    2,
    (id) => mounts.get(id)!.name,
  );
  if (choice?.description) l.note(choice.description, accent, 13);
  l.rule();
  l.button("Request mount", who && choice ? send : null, "accent", 35);
  l.button("Dismount     " + l.ui.input.label("release"), () => {
    c.action({ op: "release" });
    c.toggleMenu(false);
  });
  l.note(
    "The other player gets 15 seconds to agree. The host can also adjust each contact in the Mount editor. Either of you can dismount at any time.",
    ink,
    13,
  );
}
