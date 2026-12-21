import { Window } from "@whatever-engine/api";
import {
  type UI,
  type List,
  short,
  measure,
  icon,
  ink,
  accent,
  deep,
  bar,
  control,
  cyan,
  honey,
  mute,
  rose,
} from "./ui.ts";
import { type Controls } from "./input.ts";
import { Belt, buildDefaults, placement, type Item } from "./fps-items.ts";
import { BuildPreview, type Aim } from "./fps-placement.ts";

const palette = [
  "#ff968b",
  "#ffb469",
  "#ffe493",
  "#8ce4ac",
  "#92e9ff",
  "#7fb1ff",
  "#b899ff",
  "#ff9cce",
  "#ffffff",
  "#252434",
];
function paint(l: List, b: Belt) {
  const o = b.options;
  const y = l.space(33);
  for (let n = 0; n < palette.length; n++) {
    const x = l.x + (n * l.width) / palette.length,
      c = palette[n];
    const over = l.ui.hit(
      x,
      y,
      l.width / palette.length,
      27,
      () => {
        o.color = c;
        o.paint = true;
      },
      false,
      c,
    );
    if (c === o.color || over) l.w.ring(x + 12, y + 12, 12, 12, ink, 1.3);
    l.w.ring(x + 12, y + 12, 9, 9, c);
  }
}
function inspector(l: List, b: Belt, item: Item | undefined) {
  const o = b.options;
  if (!item) {
    l.note(
      "Choose an item on the left to fill this slot. A missing pack keeps its saved place until you replace it.",
    );
    return;
  }
  l.note(item.name, ink, 17);
  l.note(item.hint, mute, 12.5);
  if (item.secondary) l.note("Alternate   ·   " + item.secondary, cyan, 12);
  if (item.op === "paint") paint(l, b);
  if (item.op === "mod") {
    const mod = b.prefs.mods,
      t = mod.shelf.tools.get(item.ref!);
    if (t?.settings?.length) {
      if (b.guest) l.note("The host chooses settings for this tool.");
      else {
        l.rule();
        l.fields(t.settings, mod.values[t.ref], () => b.prefs.changed());
      }
    }
  }
  if (!placement(item)) return;
  l.rule();
  l.header("Placement", item.op === "build" ? "Whole plan" : "Single prop");
  if (item.op === "spawn") {
    l.options(["Default", "Fixed", "Loose"] as const, o.fixed, (v) => (o.fixed = v));
    l.slider("Scale", o.scale, 0.1, 5, 0.05, (v) => (o.scale = v), "×");
  }
  l.slider("Turn", o.yaw, -180, 180, 1, (v) => (o.yaw = v), "°");
  l.slider("Height", o.lift, -1, 3, 0.01, (v) => (o.lift = v), " m");
  l.toggle("Snap to grid", o.snap > 0, (v) => (o.snap = v ? b.prefs.values.snap : 0));
  if (o.snap) l.slider("Grid", o.snap, 0.025, 2, 0.025, (v) => (o.snap = v), " m");
  if (item.op === "spawn") {
    l.slider("Tilt", o.pitch, -180, 180, 1, (v) => (o.pitch = v), "°");
    l.slider("Roll", o.roll, -180, 180, 1, (v) => (o.roll = v), "°");
    l.toggle("Custom color", o.paint, (v) => (o.paint = v));
    if (o.paint) paint(l, b);
    l.toggle("Custom physics", o.physics, (v) => (o.physics = v));
    if (o.physics) {
      l.slider("Bounce", o.bounce, 0, 1, 0.05, (v) => (o.bounce = v));
      l.slider("Friction", o.friction, 0, 2, 0.05, (v) => (o.friction = v));
      l.slider("Gravity", o.gravity, 0, 3, 0.05, (v) => (o.gravity = v), "×");
    }
  }
  l.button("Reset placement", () => (b.options = buildDefaults()));
  if (b.guest) l.note("Up to 96 props per guest. Single props fit within 16 m.");
}

function slotName(it: Item, width: number) {
  const words = it.label.trim().split(/\s+/);
  const initials = words
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  for (const label of [
    it.label,
    words[0],
    words.length > 1 ? initials : words[0].slice(0, 4),
    initials.slice(0, 2),
  ])
    if (measure(label, 10.5, true) <= width) return label;
  return "";
}
function barSlots(
  ui: UI,
  b: Belt,
  y: number,
  step: number,
  selected: number,
  select?: (n: number) => void,
) {
  const { w, width } = ui;
  const start = width / 2 - step * 4.5;
  w.box(start - 6, y - 6, 9 * step + 12, 72, deep, 12, 0, 0.91);
  for (let n = 1; n <= 9; n++) {
    const x = start + step * (n - 1) + 2,
      span = step - 4,
      mid = x + span / 2;
    const it = b.at(n),
      on = n === selected;
    const color = it?.color ?? mute;
    const hot =
      select &&
      ui.hit(
        x,
        y,
        span,
        60,
        () => select(n),
        false,
        it ? it.name + "   ·   " + it.source : "Empty",
      );
    w.box(x, y, span, 60, on ? "#534768" : hot ? "#41394f" : "#2a2637", 7);
    if (on) w.box(x, y, span, 60, accent, 7, 2);
    w.text(String(n), x + 6, y + 10, 10, on ? ink : mute, true);
    if (it) {
      icon(w, it.icon, mid, y + 23, 22, color, 1.8);
      w.text(slotName(it, span - 6), mid, y + 47, 10.5, on ? ink : "#ddd6eb", true, 0.5);
    } else icon(w, b.slots[n - 1] ? "lock" : "plus", mid, y + 30, 17, mute);
  }
}
export function equipmentHud(
  ui: UI,
  b: Belt,
  scope: boolean,
  holding?: string,
  interaction?: string,
  aim?: Aim,
) {
  const { w, input: i, width } = ui;
  if (interaction && !scope) {
    const t = i.label("use") + "   ·   " + short(interaction, 226, 13, true);
    const tw = measure(t, 13, true) + 25;
    w.box(width / 2 - tw / 2, 393, tw, 30, deep, 8, 0, 0.9);
    w.text(t, width / 2, 408, 13, cyan, true, 0.5);
  }
  if (scope) return;
  const step = Math.max(42, Math.min(64, (width - 534) / 9));
  const item = b.current;
  const tool = b.tool;
  const detail = holding
    ? "Holding  ·  " + holding
    : tool && placement(tool)
      ? (tool.op === "spawn" ? b.options.scale + "×   ·   " + b.options.fixed + "   ·   " : "") +
        b.options.yaw +
        "°" +
        (aim?.surface ? "" : "   ·   Air")
      : tool && tool.op !== "emote" && tool.op !== "mod" && tool.op !== "gravity"
        ? aim?.own
          ? "Ready"
          : "Aim at your prop"
        : "";
  const caption = (item?.name ?? "Hands") + (detail ? "    ·    " + detail : "");
  const name = short(caption, step * 9 - 40, 12.5, true);
  const size = measure(name, 12.5, true) + 24;
  w.box(width / 2 - size / 2, 598, size, 26, deep, 7, 0, 0.9);
  w.text(name, width / 2, 611, 12.5, item?.color ?? ink, true, 0.5);
  barSlots(ui, b, 636, step, b.selected);
}
export function itemHint(b: Belt, i: Controls, holding?: string) {
  const t = b.tool;
  const [main, other] = b.prefs.values.swapMouse ? ["RMB", "LMB"] : ["LMB", "RMB"];
  if (t?.op === "gravity")
    return main + (holding ? "   Throw" : "   Grab") + "      " + other + "   Drop";
  if (placement(t)) return main + "   Place      " + other + "   Rotate";
  if (t)
    return (
      main +
      "   " +
      short(t.name, 167, 11.5) +
      (t.secondary ? "      " + other + "   " + short(t.secondary, 148, 11.5) : "")
    );
  return main + "   Punch      " + other + "   Kick      " + i.label("use") + "   Interact";
}
export class Inventory {
  readonly preview = new BuildPreview();
  open = false;
  slot = 1;
  group = "All";
  query = "";
  typing = false;
  private last = "";
  private pendingScroll = false;
  private pad?: Belt;
  constructor(private readonly own: Belt) {}
  get belt() {
    return this.pad ?? this.own;
  }
  show(pad?: Belt) {
    this.pad = pad;
    this.open = true;
    this.typing = false;
    this.slot = this.belt.selected || this.slot;
    this.preview.clear();
    Window.setInputMode("pointer");
  }
  close(capture = true) {
    this.open = false;
    this.typing = false;
    Window.setInputMode(capture && !this.pad ? "game" : "pointer");
    this.pad = undefined;
  }
  private search(on: boolean) {
    this.typing = on;
    Window.setInputMode(on ? "text" : "pointer");
  }
  private choose(slot: number) {
    this.slot = slot;
    this.belt.select(slot);
    this.search(false);
  }
  handle(i: Controls) {
    if (!this.open) {
      if (!i.tap("inventory")) return false;
      this.show();
      return true;
    }
    if (
      i.edge("Escape") ||
      i.edge("Enter") ||
      (!this.typing && (i.tap("inventory") || i.tap("tools")))
    ) {
      if (this.typing) {
        this.search(false);
        return true;
      }
      this.close();
      return true;
    }
    if (this.typing) {
      if (i.edge("Backspace")) this.query = this.query.slice(0, -1);
      if (i.ctrl && i.edge("KeyA")) this.query = "";
      if (!i.ctrl)
        this.query = (this.query + (i.p.text ?? "").replace(/[\x00-\x1f]/g, "")).slice(0, 55);
      if (this.query !== this.last) {
        this.last = this.query;
        this.pendingScroll = true;
      }
    } else {
      for (let k = 1; k <= 9; k++) if (i.edge("Digit" + k)) this.choose(k);
      if (i.edge("Delete")) this.belt.assign(this.slot, "");
    }
    return true;
  }
  draw(ui: UI) {
    const b = this.belt,
      { w, width } = ui;
    const wide = Math.min(946, width - 32),
      left = (width - wide) / 2,
      x = left + 22,
      end = left + wide - 22;
    const side = wide > 840 ? 290 : 257,
      sx = end - side,
      span = sx - x - 30;
    ui.modal();
    w.box(0, 0, width, 720, "#0a0813", 0, 0, 0.62);
    w.box(left, 31, wide, 658, bar, 18);
    w.box(left, 31, wide, 658, ink, 18, 1, 0.13);
    icon(w, "list", x + 13, 72, 24, accent);
    w.text(
      this.pad ? "P" + (this.pad.player + 1) + " items" : "Inventory",
      x + 36,
      72,
      24,
      ink,
      true,
    );
    const searchX = x + 175,
      sw = span - 175;
    w.box(searchX, 53, sw, 38, control, 8);
    if (this.typing) w.box(searchX, 53, sw, 38, accent, 8, 1.4);
    icon(w, "search", searchX + 19, 72, 16, mute);
    w.text(
      short(
        (this.query || (!this.typing ? "Find an item" : "")) + (this.typing ? "|" : ""),
        sw - 67,
        13,
      ),
      searchX + 35,
      72,
      13,
      this.query || this.typing ? ink : mute,
    );
    ui.hit(searchX, 53, sw - 32, 38, () => this.search(true));
    if (this.query)
      ui.symbol(
        searchX + sw - 33,
        56,
        30,
        31,
        "close",
        () => {
          this.query = "";
          this.pendingScroll = true;
        },
        "Clear search",
      );
    ui.button(end - 105, 52, 105, 39, "Done", () => this.close(), "accent");
    ui.button(
      sx,
      53,
      side - 114,
      37,
      "Restore defaults",
      () => {
        b.reset();
        this.slot = 1;
        this.search(false);
      },
      "",
      12,
    );
    const tabs = ["All", "Weapons", "Tools", "Props", "Plans", "Mods", "Emotes"];
    const cell = span / tabs.length;
    tabs.forEach((g, k) =>
      ui.button(
        x + cell * k,
        107,
        cell - 3,
        32,
        g,
        () => {
          this.group = g;
          this.pendingScroll = true;
          this.search(false);
        },
        this.group === g ? "on" : "clear",
        wide > 850 ? 12.5 : 11.5,
      ),
    );
    if (this.pendingScroll) {
      ui.scroll("inventory.items");
      this.pendingScroll = false;
    }
    const q = this.query.toLowerCase().trim().split(/\s+/);
    const items = [...b.items.values()].filter(
      (it) =>
        (this.group === "All" || this.group === it.group) &&
        q.every((t) =>
          (it.name + " " + it.source + " " + it.group + " " + it.hint).toLowerCase().includes(t),
        ),
    );
    const list = ui.list("inventory.items", x, 148, span, 542);
    if (!items.length)
      list.note(
        !b.allow
          ? "The host has disabled building. Try Weapons or Emotes."
          : "No matching items. Try another category or clear the search.",
        honey,
        13,
      );
    const cols = span > 530 ? 3 : 2,
      cw = (span + 7) / cols;
    for (let j = 0; j < items.length; j += cols) {
      const y = list.space(63);
      if (y < 90 || y > 542) continue;
      items.slice(j, j + cols).forEach((item, col) => {
        const tx = x + cw * col,
          ww = cw - 7;
        const where = b.slots.indexOf(item.id) + 1;
        const active = where === this.slot;
        const hot = ui.hit(
          tx,
          y,
          ww,
          56,
          () => {
            b.assign(this.slot, item.id);
            this.search(false);
            ui.scroll("inventory.item");
          },
          false,
          item.name + "   ·   " + item.source + "\n" + item.hint,
        );
        w.box(tx, y, ww, 56, active ? "#4d405e" : hot ? "#433a51" : "#302b3d", 9);
        if (active) w.box(tx, y, ww, 56, accent, 9, 1.3);
        w.box(tx + 9, y + 10, 35, 35, item.color, 7, 0, 0.1);
        icon(w, item.icon, tx + 26, y + 27, 21, item.color, 1.7);
        w.text(short(item.name, ww - 57, 13, true), tx + 52, y + 19, 13, ink, true);
        w.text(short(item.source, ww - 84, 11), tx + 52, y + 38, 11, mute);
        if (where) w.text(String(where), tx + ww - 14, y + 38, 11, cyan, true, 0.5);
      });
    }
    list.finish();
    w.box(sx - 11, 105, side + 20, 438, deep, 11, 0, 0.9);
    const current = b.at(this.slot);
    w.text("Slot " + this.slot, sx + 3, 126, 14, accent, true);
    ui.button(
      end - 80,
      111,
      75,
      29,
      "Clear",
      b.slots[this.slot - 1] ? () => b.assign(this.slot, "") : null,
      "clear",
      12,
    );
    const details = ui.list("inventory.item", sx + 3, 147, side - 11, 534);
    inspector(details, b, current);
    details.finish();
    w.box(x, 555, end - x, 1, ink, 0, 0, 0.13);
    w.text("Choose a slot, then click an item to equip it.", x, 576, 13, ink, true);
    w.text("1–9   Choose slot     ·     0   Empty hands", end, 576, 12, mute, false, 1);
    barSlots(ui, b, 604, Math.min(91, (wide - 61) / 9), this.slot, (n) => this.choose(n));
    if (b.guest && !b.allow) w.text("Building disabled", sx + side / 2, 564, 11, rose, false, 0.5);
  }
}
