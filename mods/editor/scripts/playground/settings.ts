import { limbMode } from "./preferences.ts";
import { PadSettings } from "./pad-settings.ts";
import { Mods, Window } from "@whatever-engine/api";
import { type Preferences } from "./preferences.ts";
import { bodyTypes } from "../character/catalog.ts";
import {
  bindings,
  keyName,
  nameFor,
  keyGroups,
  labels,
  propose,
  type Binding,
  type Keymap,
} from "./keymap.ts";
import { type List, UI, bar, mute, ink, accent, cyan, rose, short } from "./ui.ts";
import { memory, mebibyte } from "./closet.ts";

const tabs = ["Display", "Camera", "Controls"] as const;
type Group = keyof typeof keyGroups | "Gamepad";
export class Settings {
  tab: (typeof tabs)[number] = "Display";
  group: Group = "First person";
  binding?: Binding;
  swap?: Keymap;
  notice = "";
  readonly pad: PadSettings;
  get capturing() {
    return !!(this.binding || this.pad.action);
  }
  constructor(readonly preferences: Preferences) {
    this.pad = new PadSettings(preferences);
  }
  resetCapture() {
    this.pad.reset();
    this.binding = undefined;
    this.swap = undefined;
    this.notice = "";
  }
  private commit(keys: Keymap) {
    Object.assign(this.preferences.keys, keys);
    this.preferences.repairs = [];
    this.preferences.changed();
    const k = this.binding;
    this.resetCapture();
    if (k) this.notice = labels[k] + "   ·   " + nameFor(keys, k);
  }
  private change(k: Binding, code?: string) {
    this.binding = k;
    this.swap = undefined;
    this.notice = "";
    if (!code) return;
    if (code === "Escape") {
      this.resetCapture();
      return;
    }
    const keys = this.preferences.keys,
      next = propose(keys, k, code);
    const key = keyName(next.code);
    if (next.reason === "reserved") {
      this.notice = key + " is reserved. Try another key.";
    } else if (next.conflicts.length) {
      this.swap = next.next;
      this.notice =
        key +
        " is used by " +
        next.conflicts.map((a) => labels[a]).join(" and ") +
        (this.swap ? ". Swap with " + keyName(keys[k]) + "?" : ". Try another key.");
    } else this.commit(next.next!);
  }
  bind(ui: UI) {
    if (!this.binding) return;
    const i = ui.input;
    if (i.edge("Escape")) return this.resetCapture();
    const next = [...i.keys].find((code) => i.edge(code));
    if (next) this.change(this.binding, next);
  }
  draw(ui: UI, done: () => void, mods = false, online = false) {
    const { w, width } = ui;
    this.bind(ui);
    const wide = mods ? 640 : 574,
      x = (width - wide) / 2,
      y = 57;
    ui.modal();
    w.box(0, 0, width, 720, "#0a0911", 0, 0, 0.72);
    w.box(x, y, wide, 606, bar, 18);
    w.box(x, y, wide, 606, ink, 18, 1, 0.14);
    w.text(mods ? "Installed mods" : "Settings", x + 27, y + 37, 26, ink, true);
    ui.button(
      x + wide - 111,
      y + 21,
      84,
      34,
      "Done",
      () => {
        this.resetCapture();
        done();
      },
      "accent",
      13,
    );
    if (mods) {
      w.text("Choose which contributions appear in Playground.", x + 28, y + 75, 13, mute);
    } else {
      const width = (wide - 64) / 3;
      tabs.forEach((v, k) =>
        ui.button(
          x + 26 + (width + 6) * k,
          y + 69,
          width,
          32,
          v,
          () => {
            this.tab = v;
            this.resetCapture();
          },
          this.tab === v ? "on" : "clear",
          13,
        ),
      );
    }
    if (!mods && this.tab === "Controls") {
      this.controls(ui, x + 28, y + 115, wide - 56, y + 580);
      return;
    }
    const l = ui.list(
      "settings/" + (mods ? "mods" : this.tab),
      x + 29,
      y + (mods ? 95 : 115),
      wide - 60,
      y + 580,
    );
    if (mods) this.mods(l, online);
    else if (this.tab === "Display") this.display(l);
    else if (this.tab === "Camera") this.view(l);
    l.finish();
  }
  display(l: List) {
    const settings = this.preferences,
      v = settings.values;
    const set =
      <K extends keyof typeof v>(k: K) =>
      (n: (typeof v)[K]) => {
        v[k] = n;
        settings.changed();
      };
    const mem = memory();
    l.header("Window mode");
    l.options(
      ["Windowed", "Borderless"] as const,
      v.borderless ? "Borderless" : "Windowed",
      (choice) => {
        const borderless = choice === "Borderless";
        if (v.borderless === borderless) return;
        set("borderless")(borderless);
        Window.setMode(borderless ? "borderless" : "windowed");
      },
      2,
    );
    l.rule();
    l.header(
      "Playground",
      "Graphics   " +
        Math.round(mem.bytes / mebibyte) +
        " / " +
        Math.floor(mem.limit / mebibyte) +
        " MiB",
    );
    l.slider("Coat detail", v.quality, 0.35, 1.7, 0.05, set("quality"), "×");
    l.select(
      "Mirror resolution",
      [256, 384, 512, 640, 768, 896, 1024],
      v.mirror,
      set("mirror"),
      (k) => k + " px",
    );
    l.toggle("Smooth edges   ·   4× MSAA", v.msaa, set("msaa"));
    l.toggle("Contact shadows", v.shadows, set("shadows"));
    l.toggle("Floor grid", v.grid, set("grid"));
    l.toggle("Show performance", v.fps, set("fps"));
    l.toggle("Show tool hints", v.hints, set("hints"));
    l.toggle("Pause when the window loses focus", v.autoPause, set("autoPause"));
    l.toggle("Autosave Playground scenes", v.autosave, set("autosave"));
    l.rule();
    l.header("Main menu");
    l.toggle("Animate random characters", v.menu, set("menu"));
    l.slider("Change character every", v.menuDelay, 5, 45, 1, set("menuDelay"), " s");
    l.toggle("Reduce motion", v.reduced, set("reduced"));
    l.note("Reduced motion pauses menu scenes and removes camera bob.");
  }
  view(l: List) {
    const settings = this.preferences,
      v = settings.values;
    const set =
      <K extends keyof typeof v>(k: K) =>
      (n: (typeof v)[K]) => {
        v[k] = n;
        settings.changed();
      };
    l.slider("Mouse sensitivity", v.sensitivity, 0.02, 0.56, 0.01, set("sensitivity"));
    l.toggle("Invert Y axis", v.invert, set("invert"));
    l.slider("Flight speed", v.flySpeed, 1, 25, 0.5, set("flySpeed"), " m/s");
    l.slider("Default freecam field of view", v.flyFov, 22, 105, 1, set("flyFov"), "°");
    l.header("First person");
    l.slider("Field of view", v.viewFov, 51, 110, 1, set("viewFov"), "°");
    l.slider("Head movement", v.bob, 0, 1, 0.05, set("bob"));
    l.toggle("Centre reticle", v.reticle, set("reticle"));
    l.select("Show limbs", [0, 1, 2], v.limbs, set("limbs"), limbMode);
    l.header("Construction");
    l.slider("Move snap", v.snap, 0.01, 1, 0.01, set("snap"), " m");
    l.slider("Angle snap", v.snapAngle, 1, 90, 1, set("snapAngle"), "°");
  }
  controls(ui: UI, x: number, top: number, width: number, bottom: number) {
    const { w } = ui,
      p = this.preferences;
    const tabs = [...Object.keys(keyGroups), "Gamepad"] as Group[],
      span = (width + 4) / tabs.length;
    tabs.forEach((v, n) =>
      ui.button(
        x + span * n,
        top,
        span - 4,
        30,
        v,
        () => {
          this.group = v;
          this.resetCapture();
        },
        this.group === v ? "on" : "clear",
        12.5,
      ),
    );
    if (this.group === "Gamepad") return this.pad.draw(ui, x, top, width, bottom);
    const k = this.binding,
      chord = this.group === "Shortcuts";
    const y = top + 39,
      actionWidth = k && this.swap ? 160 : 113;
    w.box(x, y, width, 58, k ? "#403650" : "#242331", 10);
    const title = k ? "Press a key for " + labels[k].toLowerCase() : "Click a binding to change it";
    const detail =
      this.notice ||
      (k
        ? "Esc cancels. Conflicts are never applied automatically."
        : p.repairs.length
          ? "Restored   " + p.repairs.map((v) => labels[v]).join(", ")
          : chord
            ? "Only active with the pointer free. Hold Shift to save as."
            : this.group === "First person"
              ? p.values.swapMouse
                ? "Right click fires. Left click aims."
                : "Left click fires or punches. Right click aims or kicks."
              : this.group === "Freecam"
                ? "Right drag to look. Middle drag to pan. Wheel to travel."
                : "Use 1–0 for tools. In first person, 0 puts the weapon away.");
    const tx = width - 24 - actionWidth;
    w.text(short(title, tx, 13), x + 13, y + 18, 13, ink, true);
    w.text(
      short(detail, tx, 12),
      x + 13,
      y + 39,
      12,
      k && this.notice ? rose : this.notice || p.repairs.length ? cyan : mute,
    );
    if (k) {
      if (this.swap)
        ui.button(
          x + width - 159,
          y + 13,
          72,
          32,
          "Swap",
          () => {
            if (this.swap) this.commit(this.swap);
          },
          "accent",
          12.5,
        );
      ui.button(x + width - 82, y + 13, 72, 32, "Cancel", () => this.resetCapture(), "", 12);
    } else
      ui.button(
        x + width - 112,
        y + 13,
        102,
        32,
        "Reset all",
        () => {
          this.commit(bindings);
          this.notice = "Default keys restored";
        },
        "",
        12,
        "Restore all Playground keyboard defaults",
      );
    const l = ui.list("settings/keys/" + this.group, x + 3, top + 107, width - 10, bottom);
    for (const action of keyGroups[this.group]) {
      if (l.visible) {
        const on = k === action,
          changed = bindings[action] !== p.keys[action];
        const hot = ui.hit(l.x, l.y, l.width - (changed ? 81 : 0), 32, () => this.change(action));
        if (hot || on) w.box(l.x, l.y, l.width - (changed ? 81 : 0), 32, accent, 7, 0, 0.07);
        w.text(labels[action], l.x + 7, l.y + 16, 13, on ? accent : ink);
        ui.button(
          l.right - 213,
          l.y + 1,
          134,
          30,
          on ? "Listening…" : nameFor(p.keys, action),
          () => this.change(action),
          on ? "accent" : changed ? "on" : "",
          12.5,
        );
        if (changed)
          ui.button(
            l.right - 73,
            l.y + 1,
            72,
            30,
            "Reset",
            () => this.change(action, bindings[action]),
            "clear",
            12,
            "Default " + nameFor(bindings, action),
          );
      }
      l.y += 36;
    }
    if (this.group === "First person")
      l.toggle("Swap first-person mouse buttons", p.values.swapMouse, (v) => {
        p.values.swapMouse = v;
        p.changed();
      });
    if (chord) {
      l.header("Fixed shortcuts");
      l.note(
        "F6 opens Controls. Esc cancels. In tools, 1–0 selects a slot and Ctrl + number assigns it. Scroll over the hotbar to switch rows. In first person, 0 puts the weapon away.",
      );
      l.note(
        "Ctrl scene shortcuts stay off in first person and during mouse look. F1, F2 and F3 belong to the desktop player.",
      );
    }
    l.finish();
  }
  mods(l: List, online = false) {
    const p = this.preferences,
      registry = p.mods;
    l.note(
      "Disabled packs stop contributing tools and assets. Existing objects stay in the scene. The engine keeps installed scripts loaded.",
    );
    for (const mod of Mods.all()) {
      const { id } = mod,
        pack = registry.packs.get(id),
        active = !registry.disabled.has(id);
      l.rule();
      if (l.visible) {
        const caption = short(mod.name, l.width - 108, 15, true);
        l.w.text(caption, l.x, l.y + 14, 15, ink, true);
        if (caption !== mod.name) l.ui.help(l.x, l.y, l.width, 30, mod.name);
        l.w.text("v" + mod.version, l.right, l.y + 14, 12, mute, false, 1);
      }
      l.y += 32;
      if (mod.description) l.note(mod.description);
      if (pack) {
        const parts = Object.entries(pack).filter(
          ([k, v]) => k !== "settings" && k !== "events" && Array.isArray(v) && v.length,
        );
        if (parts.length)
          l.note(
            parts.map(([k, v]) => (v as unknown[]).length + " " + k).join("   ·   "),
            active ? cyan : mute,
          );
        if (online)
          l.note(
            (active ? "Enabled" : "Disabled") + "   ·   Leave the server to change active packs.",
            mute,
          );
        else
          l.toggle("Enable in Playground", active, (on) => {
            registry.enable(id, on);
            p.changed();
          });
        if (active) l.fields(pack.settings, registry.values[id], () => p.changed());
      } else {
        const families = [...bodyTypes.entries()].filter(([k]) => k.startsWith(id + ":"));
        if (families.length)
          l.note(
            families
              .map(([, v]) => v.name + "   ·   " + (v.examples?.length ?? 0) + " examples")
              .join(", "),
            accent,
          );
      }
    }
  }
}
