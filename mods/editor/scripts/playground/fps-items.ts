import type { InventoryItem } from "@mods/playground";
import type { Content } from "./content.ts";
import type { Drive } from "./drive.ts";
import type { Preferences } from "./preferences.ts";
import { check, number } from "./rules.ts";

export type Action = { op: string; ref?: string };
export type Item = Action & {
  id: string;
  name: string;
  hint: string;
  icon: string;
  color: string;
  group: string;
  source: string;
  label: string;
  secondary?: string;
  slot?: number;
};
export const placement = (item?: Action) => item?.op === "spawn" || item?.op === "build";
export const weaponKey = (ref: string) => "weapon/" + ref;
const names = ["wave", "dance", "cheer", "bow", "point", "float"];
const tools = [
  ["freeze", "Freeze", "freeze", "Toggle physics on a prop."],
  ["remove", "Remove", "trash", "Delete a prop."],
  ["activate", "Switch", "bolt", "Toggle a lamp, belt or another device."],
  ["grow", "Enlarge", "scale", "Make a prop 25% larger."],
  ["shrink", "Shrink", "scale", "Make a prop 20% smaller."],
  ["turn", "Rotate", "rotate", "Turn a prop 15° about its own up axis."],
  ["clone", "Duplicate", "copy", "Make a copy of the prop."],
  ["paint", "Paint", "brush", "Apply the color from the inventory."],
] as const;
export type BuildOptions = {
  scale: number;
  yaw: number;
  pitch: number;
  roll: number;
  lift: number;
  snap: number;
  fixed: "Default" | "Fixed" | "Loose";
  color: string;
  paint: boolean;
  bounce: number;
  friction: number;
  gravity: number;
  physics: boolean;
};
export const buildDefaults = (): BuildOptions => ({
  scale: 1,
  yaw: 0,
  pitch: 0,
  roll: 0,
  lift: 0,
  snap: 0,
  fixed: "Default",
  color: "#bc9bff",
  paint: false,
  bounce: 0.35,
  friction: 0.5,
  gravity: 1,
  physics: false,
});
// Only scalar overrides cross the network. The host resolves installed
// definitions and selects the hit, size bounds and writable properties.
export function readOptions(value: string): BuildOptions {
  const o = JSON.parse(value) as BuildOptions;
  check(
    o &&
      number(o.scale, 0.1, 5) &&
      number(o.yaw, -360, 360) &&
      number(o.pitch, -180, 180) &&
      number(o.roll, -180, 180) &&
      number(o.lift, -1, 3) &&
      (o.snap === 0 || number(o.snap, 0.005, 3)) &&
      ["Default", "Fixed", "Loose"].includes(o.fixed) &&
      typeof o.color === "string" &&
      /^#[a-fA-F0-9]{6}$/.test(o.color) &&
      typeof o.paint === "boolean" &&
      typeof o.physics === "boolean" &&
      number(o.bounce, 0, 1) &&
      number(o.friction, 0, 2) &&
      number(o.gravity, 0, 3),
    "Invalid build settings",
  );
  return o;
}
export function catalog(content: Content, guest: boolean, allow: boolean) {
  const m = content.shelf;
  const items = new Map<string, Item>();
  function add(
    op: string,
    ref: string | undefined,
    name: string,
    group: string,
    icon: string,
    color: string,
    hint: string,
    entry?: InventoryItem & { provider: string },
  ) {
    if (entry?.item === false) return;
    const style = entry?.item;
    const id = op + (ref ? "/" + ref : "");
    items.set(id, {
      op,
      ref,
      id,
      name,
      hint,
      icon: style?.icon ?? icon,
      color: style?.color ?? color,
      group,
      label: style?.label ?? name,
      source: entry?.provider ?? "Playground",
      secondary: style?.secondary,
      slot: style?.slot,
    });
  }
  for (const v of m.weapons.values())
    add(
      "weapon",
      v.ref,
      v.name,
      "Weapons",
      v.projectile ? "rocket" : "gun",
      v.color,
      v.description ??
        v.magazine +
          " rounds   ·   " +
          (v.projectile ? "Projectile" : v.automatic ? "Automatic" : "Single shot"),
      v,
    );
  if (allow) {
    add(
      "gravity",
      undefined,
      "Gravity Gun",
      "Tools",
      "physics",
      "#85eeff",
      "Click a loose prop or ragdoll to pick it up. Click again to launch. Right-click drops it.",
    );
    Object.assign(items.get("gravity")!, { secondary: "Drop", slot: 8, label: "Grab" });
    for (const [op, name, icon, desc] of tools)
      add(op, undefined, name, "Tools", icon, "#98e6d8", guest ? desc + " Your props only." : desc);
    for (const p of m.props.values())
      add(
        "spawn",
        p.ref,
        p.name,
        "Props",
        p.device === "mirror" ? "show" : p.device ? "bolt" : p.shape === "ball" ? "world" : "cube",
        p.color,
        (p.category ?? "Prop") +
          "   ·   " +
          p.size.map((v) => +v.toFixed(2)).join(" × ") +
          " m" +
          (p.description ? "\n" + p.description : ""),
        p,
      );
    for (const p of m.blueprints.values())
      if (!guest || p.parts.length <= 96)
        add(
          "build",
          p.ref,
          p.name,
          "Plans",
          "stamp",
          "#ffcd8b",
          p.parts.length + " parts" + (p.description ? "\n" + p.description : ""),
          p,
        );
    for (const t of m.tools.values())
      if (!t.continuous && (!guest || t.guest))
        add(
          "mod",
          t.ref,
          t.name,
          "Mods",
          "spark",
          "#e1aaff",
          t.hint ?? t.description ?? "Click to use.",
          t,
        );
  }
  for (const ref of names)
    add(
      "emote",
      ref,
      ref[0].toUpperCase() + ref.slice(1),
      "Emotes",
      "motion",
      "#f7a7bd",
      "Click to play this emote.",
    );
  for (const a of m.animations.values())
    add(
      "emote",
      a.ref,
      a.name,
      "Emotes",
      "motion",
      "#f7a7bd",
      a.description ?? "Click to play this animation.",
      a,
    );
  return items;
}
export function initialBar(items: Map<string, Item>) {
  const ids = Array<string>(9).fill("");
  for (const item of items.values())
    if (item.slot && !ids[item.slot - 1]) ids[item.slot - 1] = item.id;
  for (const op of ["weapon", "spawn", "freeze", "mod", "build", "emote"])
    for (const item of items.values())
      if (item.op === op && !ids.includes(item.id)) {
        const index = ids.indexOf("");
        if (index < 0) return ids;
        ids[index] = item.id;
      }
  return ids;
}
export function restoreBar(value: unknown) {
  if (!Array.isArray(value) || value.length !== 9) return [];
  return value.map((id) =>
    typeof id === "string" &&
    /^[a-z]{1,14}(\/[A-Za-z0-9_-]{1,64}(:[A-Za-z0-9_-]{1,64})?)?$/.test(id)
      ? id
      : "",
  );
}
export type UseItem = (item: Item, slot: number, secondary: boolean, options: BuildOptions) => void;
export class Belt {
  items = new Map<string, Item>();
  slots: string[] = [];
  selected = 0;
  options = buildDefaults();
  allow = true;
  private stamp = -1;
  private saved?: string[];
  private pending = false;
  private cooldown = 0;
  constructor(
    readonly prefs: Preferences,
    readonly guest = false,
    readonly player = 0,
  ) {
    this.refresh();
  }
  refresh(allow = true) {
    const mod = this.prefs.mods;
    if (
      this.stamp === mod.revision &&
      allow === this.allow &&
      this.prefs.belts[this.player] === this.saved
    )
      return;
    this.stamp = mod.revision;
    this.allow = allow;
    this.items = catalog(mod, this.guest, allow);
    const saved = (this.saved = this.prefs.belts[this.player]);
    this.slots = saved?.length === 9 ? saved.slice() : initialBar(catalog(mod, false, true));
    if (this.selected && !this.current) this.select(0);
  }
  at(slot: number) {
    return this.items.get(this.slots[slot - 1]);
  }
  get current() {
    return this.at(this.selected);
  }
  get tool() {
    const v = this.current;
    return v?.op === "weapon" ? undefined : v;
  }
  get pointing() {
    const v = this.tool;
    return !!v && v.op !== "emote";
  }
  select(n: number) {
    this.selected = this.at(n) ? n : 0;
    this.pending = true;
  }
  sync(weapon?: string) {
    this.refresh(this.allow);
    this.selected = weapon ? Math.max(0, this.slots.indexOf(weaponKey(weapon)) + 1) : 0;
    this.pending = false;
  }
  assign(slot: number, key: string) {
    if (slot < 1 || slot > 9 || (key && !this.items.has(key))) return;
    const prev = this.slots.indexOf(key);
    if (key && prev >= 0) this.slots[prev] = this.slots[slot - 1];
    this.slots[slot - 1] = key;
    this.store();
    this.select(slot);
  }
  reset() {
    this.slots = initialBar(catalog(this.prefs.mods, false, true));
    this.store();
    this.select(0);
  }
  private store() {
    this.saved = this.prefs.belts[this.player] = this.slots.slice();
    this.prefs.changed();
  }
  apply(d: Drive, dt: number, use: UseItem) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (d.slot !== undefined) this.select(d.slot);
    const item = this.current;
    if (this.pending) {
      this.pending = false;
      d.slot = item?.op === "weapon" ? this.selected : 0;
      d.weapon = item?.op === "weapon" ? item.ref : undefined;
    }
    if (!item || item.op === "weapon") return;
    const primary = d.press.includes("trigger"),
      other = d.press.includes("secondary");
    if (other && placement(item))
      this.options.yaw = ((this.options.yaw + this.prefs.values.snapAngle + 540) % 360) - 180;
    else if ((primary || (other && item.secondary)) && this.cooldown <= 0) {
      this.cooldown = item.op === "mod" ? 0.43 : 0.15;
      use(item, this.selected, other, this.options);
    }
    d.aim = d.fire = false;
    d.press = d.press.filter((k) => k !== "trigger" && k !== "secondary" && k !== "reload");
  }
}
