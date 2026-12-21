import { wrap, hotbars, hotkeys, rowLetters, cell } from "./hotbar.ts";
import { nameFor } from "./keymap.ts";
import { Window } from "@whatever-engine/api";
import type { InputHit } from "@mods/playground";
import { Dialogs, type Choice } from "./dialogs.ts";
import type { Game } from "./game.ts";
import { type List, type UI, type Click, accent, honey, rose, mute, ink, icon, bar } from "./ui.ts";
import { type Hit, type Object3D } from "./room.ts";
import type { Controls } from "./input.ts";
import { clamp, type Ray } from "./space.ts";
import type { Guides } from "./guides.ts";
import { drawAim } from "./reticle.ts";

export const pages = {
  Cast: ["cast", "Characters"],
  Play: ["target", "Play"],
  Multiplayer: ["multiplayer", "Multiplayer"],
  Physics: ["physics", "Physics"],
  Build: ["cube", "Build"],
  Wiring: ["wire", "Wiring"],
  Pose: ["pose", "Pose"],
  Mount: ["mount", "Mounting"],
  Motion: ["motion", "Animation"],
  Cameras: ["camera", "Cameras"],
  Takes: ["take", "Takes"],
  World: ["world", "World"],
  Mods: ["community", "Mod tools"],
  Scene: ["scene", "Scene"],
} as const;
export type Page = keyof typeof pages;
export const pageNames = Object.keys(pages) as Page[];
export type Cursor = { i: Controls; ui: UI; dt: number; ray: Ray; hit: Hit; x: number; y: number };
export type Tool = {
  id: string;
  name: string;
  page: Page;
  icon: string;
  hint: string;
  group?: string;
  color?: string;
  arm?: Click;
  mouse?: (p: Cursor) => void;
  use?: (p: Cursor) => void;
  idle?: Click;
  cancel?: Click;
  guide?: (g: Guides, p?: Cursor) => void;
};
export type Panel = {
  page: Page;
  draw: (l: List) => void;
  beforeSolve?: (dt: number) => void;
  afterSolve?: (dt: number) => void;
  enter?: Click;
  leave?: Click;
  guide?: (g: Guides, p?: Cursor) => void;
  destroy?: Click;
};

export function selectTool(box: Toolbox, id: string, run: Click = () => box.arm(id)): Choice {
  const t = box.tools.get(id)!;
  return {
    key: id,
    label: t.name,
    detail: t.hint,
    group: t.group ?? pages[t.page][1],
    icon: t.icon,
    color: t.color,
    run,
    active: id === box.tool,
  };
}
export class Toolbox {
  readonly dialogs: Dialogs;
  readonly panels = new Map<Page, Panel>();
  readonly tools = new Map<string, Tool>();
  readonly custom = new Set<string>();
  readonly additional = new Set<() => Choice[]>();
  readonly game: Game;
  party?: () => void;
  multiplayer?: () => void;
  page: Page = "Cast";
  tool = "select";
  sidebar = true;
  clean = false;
  flying = false;
  wheel = false;
  private needsScroll = false;
  private catalog = -1;
  private extensionId = "";
  private action?: InputHit;
  private extensionClock = 0;
  private captured = false;
  cursor?: Cursor;
  installProp?: (ref: string) => Tool;
  duplicateGroup?: () => void;
  keyframes?: () => void;
  mount?: import("./mount-draft.ts").MountDraft;
  constructor(game: Game) {
    this.game = game;
    this.dialogs = new Dialogs(this.s.prefs, () => this.interrupt());
    this.add({
      id: "select",
      name: "Select",
      icon: "select",
      page: "Cast",
      get hint() {
        return (
          "Click to select · Shift adds or removes · " +
          nameFor(game.room.prefs.keys, "focus") +
          " frames"
        );
      },
      use: ({ hit, i }) => {
        if (hit.object || !i.shift) this.s.choose(hit.object?.id, i.shift);
      },
    });
  }
  get s() {
    return this.game.room;
  }
  get width() {
    return this.sidebar && !this.clean && !this.flying ? 350 : 0;
  }
  get active() {
    return this.tools.get(this.tool) ?? this.tools.get("select")!;
  }
  get row() {
    return this.s.prefs.values.row;
  }
  get slots() {
    return this.rowSlots(this.row);
  }
  rowSlots(row: number) {
    const p = this.s.prefs;
    return hotbars[row].map((id, n) => p.slots[cell(row, n)] || id);
  }
  showRow(row: number) {
    const p = this.s.prefs;
    row = wrap(row);
    if (p.values.row === row) return;
    p.values.row = row;
    p.changed();
    if (this.flying || this.clean) this.s.report("Hotbar " + rowLetters[row]);
  }
  stack() {
    const p = this.s.prefs;
    p.values.stacked = !p.values.stacked;
    p.changed();
  }
  rowKeys(i: Controls) {
    if (i.tap("prevRow")) this.showRow(this.row - 1);
    else if (i.tap("nextRow")) this.showRow(this.row + 1);
    if (i.tap("stack")) this.stack();
  }
  resetRow() {
    for (let k = 0; k < hotkeys.length; k++) this.s.prefs.slots[cell(this.row, k)] = "";
    this.s.prefs.changed();
  }
  add(t: Tool) {
    this.tools.set(t.id, t);
    return t;
  }
  private extra(t: Tool) {
    this.add(t);
    this.custom.add(t.id);
  }
  install(panel: Panel) {
    this.panels.set(panel.page, panel);
  }
  refresh() {
    const { mod, prefs } = this.s;
    if (this.catalog === mod.revision) return;
    this.catalog = mod.revision;
    for (const id of this.custom) this.tools.delete(id);
    this.custom.clear();
    for (const p of mod.shelf.props.values())
      if (this.installProp) this.extra(this.installProp(p.ref));
    for (const w of mod.shelf.weapons.values())
      this.extra({
        id: "gun-" + w.ref,
        name: w.name,
        page: "Play",
        icon: "gun",
        get hint() {
          return (
            w.description ??
            "Fire at a limb · Hold right mouse to look · " +
              nameFor(prefs.keys, "reload") +
              " reloads"
          );
        },
        group: "Blasters",
        color: w.color,
        arm: () => this.s.issue({ op: "equip", weapon: w.ref }),
        mouse: ({ i, ray, x, y, ui }) => {
          const s = this.s;
          if (s.weapons.get()?.ref !== w.ref) s.issue({ op: "equip", weapon: w.ref });
          if (!this.clean) drawAim(ui, s, undefined, x, y);
          if ((i.pressed || (i.held && w.automatic)) && s.weapons.ready())
            s.issue({ op: "fire", ...ray });
        },
      });
    for (const tool of mod.shelf.tools.values()) {
      const id = "tool-" + tool.ref;
      this.extra({
        id,
        page: "Mods",
        name: tool.name,
        icon: "spark",
        color: honey,
        group: tool.category ?? "Mods",
        hint: tool.hint ?? tool.description ?? tool.provider,
        mouse: ({ i, hit, ray }) => {
          if (!i.pressed && !(this.extensionId === id && i.held)) return;
          const self = tool.target === "self" ? this.s.subject : undefined;
          const o = self ?? hit.object;
          if (i.pressed) {
            if ((tool.target === "actor" || tool.target === "prop") && o?.kind !== tool.target) {
              this.s.report(tool.target === "actor" ? "Click a character" : "Click a prop");
              return;
            }
            if (tool.target === "surface" && !hit.surface) {
              this.s.report("Aim at a surface");
              return;
            }
            if (tool.target === "self" && !self) {
              this.s.report("Choose a character");
              return;
            }
          }
          const input = {
            at: self?.position ?? hit.at,
            normal: hit.normal,
            id: o?.id,
            joint: hit.anchor?.joint,
            anchor: hit.anchor,
            direction: ray.direction,
          };
          if (!i.pressed && this.s.seconds < this.extensionClock) return;
          this.extensionClock = this.s.seconds + 0.028;
          this.s.extensions.use(tool, input, i.pressed ? "use" : "drag");
          if (tool.continuous) {
            this.action = input;
            this.extensionId = id;
          }
        },
        cancel: () => this.releaseExtension(),
      });
    }
    if (!this.tools.has(this.tool)) this.arm("select", false);
  }
  releaseExtension() {
    const t = this.s.mod.shelf.tools.get(this.extensionId.slice(5));
    if (t && this.action) this.s.extensions.use(t, this.action, "release");
    this.extensionId = "";
    this.action = undefined;
  }
  private clear() {
    this.active.cancel?.();
    this.game.grab.release();
    this.captured = false;
    this.cursor = undefined;
    this.releaseExtension();
  }
  cancelInput() {
    this.clear();
    this.wheel = false;
  }
  interrupt() {
    this.cancelInput();
    this.fly(false);
  }
  reset() {
    this.interrupt();
    this.active.idle?.();
    this.panels.get(this.page)?.leave?.();
    this.dialogs.close();
    this.tool = "select";
  }
  fly(value: boolean) {
    if (this.flying === value) return;
    this.flying = value;
    if (value) {
      this.game.party.free();
      this.s.cameras.detach();
      this.game.play.release();
    }
    Window.setInputMode(value ? "game" : "pointer");
  }
  open(page: Page) {
    if (!this.panels.has(page)) return;
    const changed = page !== this.page;
    if (changed) {
      if (this.game.party.framing && page !== "Multiplayer") this.s.cameras.detach();
      this.clear();
      this.panels.get(this.page)?.leave?.();
      this.page = page;
      this.tool = "select";
      this.panels.get(page)?.enter?.();
    }
    this.sidebar = true;
    this.clean = false;
    this.needsScroll = true;
  }
  scroll(ui: UI) {
    const key = "playground/" + this.page;
    if (this.needsScroll) {
      ui.scroll(key);
      this.needsScroll = false;
    }
    return key;
  }
  arm(id: string, reveal = false) {
    const t = this.tools.get(id);
    if (!t) {
      this.s.report("This tool is unavailable. Check your enabled packs.");
      return;
    }
    if (reveal && this.page !== t.page) this.open(t.page);
    this.clear();
    this.tool = id;
    t.arm?.();
  }
  button(l: List, id: string, name?: string) {
    const t = this.tools.get(id);
    if (t) l.button(name ?? t.name, () => this.arm(id), this.tool === id ? "on" : "", 30, t.hint);
  }
  grid(l: List, ids: string[], cols = 3) {
    for (let j = 0; j < ids.length; j += cols) {
      const tools = ids
        .slice(j, j + cols)
        .map((k) => this.tools.get(k))
        .filter((t): t is Tool => !!t);
      if (tools.length)
        l.row(
          tools.map((t) => [t.name, () => this.arm(t.id), this.tool === t.id ? "on" : "", t.hint]),
          30,
        );
    }
  }
  select(o: Object3D) {
    if (!this.s.multi.has(o.id) || !this.s.multi.has(this.s.selected)) this.s.choose(o.id);
    else this.s.selected = o.id;
  }
  apply(label: string, fn: (v: Object3D) => void) {
    const rows = this.s.selectionGroup();
    if (rows.length)
      this.s.edit(label, () => {
        for (const o of rows) fn(o);
      });
  }
  remove() {
    const rows = this.s.selectionGroup();
    if (!rows.length) return;
    if (this.s.player && rows.includes(this.s.player)) this.game.play.release();
    this.clear();
    this.s.edit("remove selection", () => {
      for (const o of rows) this.s.issue({ op: "remove", id: o.id });
    });
  }
  frame(o = this.s.selection ?? this.s.subject) {
    if (!o) return;
    this.game.party.free();
    if (o.kind === "actor") this.game.frame(o);
    else this.s.cameras.focus(o.position, Math.max(0.34, Math.hypot(...o.size) * 0.55), this.width);
  }
  choices() {
    return [...this.tools.keys()].map((id) => selectTool(this, id, () => this.arm(id, true)));
  }
  search() {
    this.dialogs.choose("Find anything", [
      ...pageNames
        .filter((k) => this.panels.has(k))
        .map((k) => ({
          label: pages[k][1],
          detail: "Open panel",
          icon: pages[k][0],
          run: () => this.open(k),
        })),
      ...this.choices(),
      ...[...this.additional].flatMap((f) => f()),
      ...[...this.s.objects.values()].map((o) => ({
        label: o.name,
        detail: o.type + "   ·   " + o.id,
        icon: o.kind === "actor" ? "cast" : "cube",
        run: () => {
          this.s.choose(o.id);
          this.frame(o);
        },
      })),
    ]);
  }
  configure(n: number, row = this.row) {
    const label = rowLetters[row] + hotkeys[n],
      current = this.tool;
    const assign = (id: string) => {
      const p = this.s.prefs;
      p.slots[cell(row, n)] = id;
      p.changed();
      this.s.report("Slot " + label + "  ·  " + (this.tools.get(id)?.name ?? "Restored default"));
    };
    this.dialogs.choose("Assign hotbar slot " + label, [
      {
        label: "Pin " + this.active.name,
        detail: "Use the active tool",
        icon: this.active.icon,
        run: () => assign(current),
      },
      {
        label: "Restore default",
        detail: this.tools.get(hotbars[row][n])?.name,
        run: () => assign(""),
        icon: "reset",
      },
      ...[...this.tools.keys()].map((id) => selectTool(this, id, () => assign(id))),
    ]);
  }
  aim(ui: UI, dt: number) {
    const i = ui.input,
      s = this.s,
      c = s.cameras;
    if (!i.held && this.action) this.releaseExtension();
    const allowed = i.focused && (this.flying || (!ui.blocked && i.p.inside) || this.captured);
    if (!allowed) {
      this.active.idle?.();
      this.cursor = undefined;
      return;
    }
    if (
      this.game.party.framing &&
      (i.right ||
        i.p.middle ||
        i.wheel ||
        (["forward", "left", "right", "back", "up", "down"] as const).some((k) => i.down(k)))
    )
      this.game.party.free();
    if (i.pressed) this.captured = true;
    const drag = this.game.grab.current;
    const moving = this.captured && i.held;
    if (!c.current && !c.follow && (!moving || this.flying || drag) && !i.shortcut(this.flying))
      c.flight(i);
    if (c.follow && i.right) {
      c.follow.angle -= i.dx * s.prefs.values.sensitivity;
      c.follow.pitch = clamp(c.follow.pitch - i.dy * s.prefs.values.sensitivity, -89, 89);
    }
    if (i.wheel && !drag && !moving && !(i.shift && this.tool.startsWith("prop-")))
      c.scroll(clamp(i.wheel, -6, 6), i.ctrl);
    const x = this.flying ? c.center : i.p.x,
      y = this.flying ? 360 : i.p.y;
    const ray = c.ray(x, y),
      hit = s.pick(ray);
    const p = (this.cursor = { i, ui, dt, ray, hit, x, y });
    if (this.tool.startsWith("gun-") && (this.flying || i.p.inside) && !ui.blocked)
      this.active.mouse?.(p);
    else if (!this.tool.startsWith("gun-")) {
      this.active.mouse?.(p);
      if (i.pressed) this.active.use?.(p);
    }
    if (!i.held) this.captured = false;
  }
  overlay(g: Guides) {
    const p = this.cursor;
    if (!this.clean && !this.flying) {
      if (["select", "freeze", "remove", "move", "rotate", "scale", "grab"].includes(this.tool)) {
        const group = this.s.selectionGroup();
        if (group.length <= 36)
          for (const o of group) if (o.visible) g.bracket(o, o.id === this.s.selected);
        const o = p?.hit.object;
        if (o && p && !p.i.held && !p.i.right && this.s.prefs.values.hints) {
          const name = o.name + (p.hit.anchor?.joint ? "   ·   " + p.hit.anchor.joint : "");
          g.label(p.hit.at, name, this.tool === "remove" ? rose : ink);
        }
      }
      this.panels.get(this.page)?.guide?.(g, p);
      this.active.guide?.(g, p);
    } else if (this.flying && !this.clean && !this.tool.startsWith("gun-")) {
      g.w.ring(g.camera.center, 360, 3, 3, bar, 0, 0.7);
      g.w.ring(g.camera.center, 360, 1.8, 1.8, ink);
    }
  }
  dial(ui: UI) {
    const { w, input: i } = ui;
    if (!this.wheel) return;
    if (i.focused && i.down("wheel")) {
      this.rowKeys(i);
      if (i.wheel) this.showRow(this.row - Math.sign(i.wheel));
    }
    const x = ui.width * 0.5,
      y = 360,
      slots = this.slots,
      dx = i.p.x - x,
      dy = i.p.y - y;
    const arc = (2 * Math.PI) / slots.length;
    const pick =
      Math.hypot(dx, dy) > 52 && i.p.inside
        ? Math.round((Math.atan2(dy, dx) + Math.PI * 2.5) / arc) % slots.length
        : -1;
    if (!i.down("wheel") || i.edge("Escape") || !i.focused) {
      this.wheel = false;
      if (i.focused && !i.edge("Escape") && pick >= 0) this.arm(slots[pick]);
      return;
    }
    ui.modal();
    w.box(0, 0, ui.width, 720, "#0b0914", 0, 0, 0.54);
    w.ring(x, y, 190, 190, bar, 0, 0.85);
    w.ring(x, y, 183, 183, accent, 1, 0.25);
    w.ring(x, y, 87, 87, bar);
    const choice = this.tools.get(slots[pick]);
    w.text("ROW  " + rowLetters[this.row], x, y - 34, 11.5, accent, true, 0.5);
    w.text(choice?.name ?? "Quick tools", x, y - 8, 15, ink, true, 0.5);
    w.text(pick < 0 ? "Move to select" : "Release to use", x, y + 13, 11.5, mute, false, 0.5);
    w.text("Scroll to switch rows", x, y + 36, 11, mute, false, 0.5);
    slots.forEach((v, n) => {
      const t = this.tools.get(v),
        a = n * arc,
        cx = x + Math.sin(a) * 137,
        cy = y - Math.cos(a) * 137;
      w.ring(cx, cy, 34, 34, n === pick ? accent : "#383347");
      icon(w, t?.icon ?? "plus", cx, cy - 5, 23, n === pick ? bar : (t?.color ?? ink));
      w.text(hotkeys[n], cx, cy + 17, 10.5, n === pick ? bar : mute, true, 0.5);
    });
  }
  destroy() {
    this.interrupt();
    for (const p of this.panels.values()) p.destroy?.();
  }
}
