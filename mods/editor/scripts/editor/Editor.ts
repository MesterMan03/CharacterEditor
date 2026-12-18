import type { Swatch } from "../model/swatch.ts";
import type { Tool } from "../model/recipe.ts";
import type { Renderer } from "../render/renderer.ts";
import type { View } from "../render/view.ts";
import { levels } from "../render/view.ts";
import { Engine, File, Graphics, Window } from "@whatever-engine/api";
import { gtools, ctools, presets, parseRecipe } from "../model/recipe.ts";
import { clamp } from "../math.ts";
import moonrise from "../model/Moonrise.json";
import type { Gesture, Pointer, Hit } from "./controls.ts";

type DialogKind =
  | "Settings"
  | "Open"
  | "Save swatch"
  | "Export PNG"
  | "Color"
  | "Discard edits?"
  | "Coat preset"
  | "Shortcuts";
type Dialog = {
  kind: DialogKind;
  value: string;
  page: number;
  names: string[];
  input?: boolean;
  select?: boolean;
  confirm?: string;
  ext?: string;
  change?: (v: string) => void;
  action?: () => void;
};
type Job = { it: Iterator<unknown>; message: string; done?: () => void };
const outside: Pointer = { x: 0, y: 0, inside: false };

const wrap = (a: number) => ((a % 360) + 360) % 360;
export const coats = [...presets, "Moonrise"];
export const tabs = ["Groom", "Color", "Fibers", "Light"];
export const modes = ["Brush", "Orbit", "Pan", "Light"];
export const qualities = levels.map((level) => level.name);
export const tools = [
  Object.keys(gtools) as (keyof typeof gtools)[],
  Object.keys(ctools) as (keyof typeof ctools)[],
] as const;
export const lights: [string, number, number, number, number, number, string][] = [
  ["Softbox", -48, 42, 117, 38, 50, "#fff1d9"],
  ["Low sun", 92, 13, 165, 24, 24, "#ffb779"],
  ["Rim light", 0, 18, 202, 18, 65, "#dbe9ff"],
  ["Neutral", 0, 78, 100, 55, 10, "#ffffff"],
];

export class Editor {
  width = 1280;
  panel = 320;
  hiddenUI = false;
  stage = 960;
  scale = 1;
  tab = 0;
  mode = 0;
  quality = 1;
  scroll = 0;
  maxScroll = 0;
  inspect = 100;
  isolate = false;
  crowd = 0;
  spin = false;
  time = 0;
  preset = 0;
  stop = 0;
  pointer = outside;
  hits: Hit[] = [];
  notice = "";
  until = 0;
  previous = new Set<string>();
  dirty = true;
  adaptive = false;
  vsync = true;
  preview = false;
  moving = false;
  private motion = 0;
  private previewMix = 0;
  private previousTick = 0;
  aggressive = false;
  maxCopies = 8;
  settleAt = 0;
  shift = false;
  alt = false;
  pressure = 1;
  private preferencesChanged = false;
  busy = false;
  reflow = false;
  customName?: string;
  saved: string;
  view!: View;
  dialog: Dialog | null = null;
  active: Gesture | null = null;
  job: Job | null = null;
  pending: Iterator<unknown> | null = null;
  png: string | null = null;
  readonly model: Swatch;
  readonly gpu: Renderer;
  constructor(model: Swatch, gpu: Renderer) {
    this.model = model;
    this.gpu = gpu;
    this.saved = JSON.stringify(model.save());
    this.resize(1280, 1);
  }
  async loadSettings() {
    try {
      const prefs: unknown = JSON.parse(await File.read("settings.json"));
      if (
        !this.preferencesChanged &&
        prefs &&
        typeof prefs === "object" &&
        "reduceWhileEditing" in prefs
      ) {
        this.adaptive = prefs.reduceWhileEditing === true;
        if ("aggressive" in prefs) this.aggressive = prefs.aggressive === true;
        if (
          "maxCopies" in prefs &&
          typeof prefs.maxCopies === "number" &&
          [1, 2, 4, 8, 16].includes(prefs.maxCopies)
        )
          this.maxCopies = prefs.maxCopies;
        if ("vsync" in prefs && typeof prefs.vsync === "boolean") {
          this.vsync = prefs.vsync;
          Engine.setVsync(this.vsync);
        }
        this.dirty = true;
      }
    } catch {
      /* A missing or unreadable preferences file uses the full-quality default. */
    }
  }
  setDetail(aggressive: boolean, maxCopies: number) {
    this.aggressive = aggressive;
    this.maxCopies = maxCopies;
    this.savePreferences();
  }
  setAdaptive(enabled: boolean) {
    this.adaptive = enabled;
    this.settleAt = 0;
    this.savePreferences();
  }
  setVsync(enabled: boolean) {
    Engine.setVsync(enabled);
    this.vsync = enabled;
    this.savePreferences();
  }
  private savePreferences() {
    this.preferencesChanged = true;
    this.dirty = true;
    const prefs = {
      aggressive: this.aggressive,
      maxCopies: this.maxCopies,
      reduceWhileEditing: this.adaptive,
      vsync: this.vsync,
    };
    File.writeAtomic("settings.json", JSON.stringify(prefs)).catch(() =>
      this.say("Could not save settings"),
    );
  }
  fit = 1;
  resize(width: number, scale: number, fit = 1) {
    this.fit = fit;
    this.width = width;
    this.scale = scale;
    this.panel = Math.min(340, Math.max(288, Math.round(width * 0.25)));
    this.stage = this.hiddenUI ? width : width - this.panel;
    this.dirty = true;
  }
  get projection() {
    const s = this.model.scene;
    return this.view.projection(s.length / (1000 * s.side), s.density * 0.01);
  }
  get tool() {
    const p = this.model.palette;
    return this.tab === 1 ? p.dye : p.groom;
  }
  get name() {
    return this.customName || coats[this.preset];
  }
  get editable() {
    return this.tab < 2 && !this.crowd;
  }
  say(message: unknown) {
    this.notice = String(message).slice(0, 82);
    this.until = this.time + 3;
    this.dirty = true;
  }
  setTab(i: number) {
    this.tab = i;
    this.mode = [0, 0, 1, 3][i];
    this.scroll = 0;
    this.setTool(this.tool);
  }
  setTool(tool: Tool) {
    const p = this.model.palette;
    if (this.tab === 0 && Object.hasOwn(gtools, tool)) p.groom = tool as keyof typeof gtools;
    if (this.tab === 1 && Object.hasOwn(ctools, tool)) p.dye = tool as keyof typeof ctools;
    if (p.dye === "Band" && p.bandA >= p.bandB) {
      p.bandA = 58;
      p.bandB = 78;
    }
    if (this.tab < 2) this.mode = 0;
  }
  setLight(i: number) {
    const [, az, alt, power, fill, rim, tint] = lights[i];
    Object.assign(this.model.scene, {
      az: i === 2 ? wrap(this.model.camera.yaw) - 180 : az,
      alt,
      power,
      fill,
      rim,
      tint,
      exposure: 0,
    });
    this.spin = false;
  }
  camera(yaw: number, tilt: number) {
    Object.assign(this.model.camera, { yaw, tilt, x: 0, y: 0, zoom: 1 });
  }
  zoom(factor: number, x = this.stage / 2, y = 640 * 0.49) {
    const c = this.model.camera;
    const z = clamp(c.zoom * factor, 0.01, 7),
      k = z / c.zoom;
    c.x = clamp((x - this.stage / 2 - (x - this.view.CX) * k) / this.stage, -3, 3);
    c.y = clamp((y - 640 * 0.49 - (y - 640 * 0.49 - c.y * 640) * k) / 640, -3, 3);
    c.zoom = z;
  }
  defer(it: Iterator<unknown>, message: string, done?: () => void) {
    this.job = { it, message, done };
    this.dirty = true;
  }
  close() {
    if (this.dialog?.input) Window.setInputMode("pointer");
    this.dialog = null;
    this.dirty = true;
  }
  modal(kind: DialogKind, fields: Partial<Dialog> = {}) {
    this.close();
    this.dialog = { kind, names: [], page: 0, value: "", ...fields };
    if (fields.input) Window.setInputMode("text");
  }
  replace(action: () => void) {
    this.close();
    if (this.saved !== JSON.stringify(this.model.save())) this.modal("Discard edits?", { action });
    else action();
  }
  presetLoad(i: number, recipe?: unknown, name?: string) {
    this.close();
    this.spin = false;
    const finish = () => {
      this.preset = i;
      this.customName = name;
      this.stop = 0;
      this.isolate = false;
      this.inspect = 100;
      this.scroll = 0;
      this.saved = JSON.stringify(this.model.save());
      this.say(this.name + " loaded");
    };
    if (recipe || i === 6)
      this.defer(this.model.loadSteps(recipe || moonrise), "Replaying strokes", finish);
    else {
      this.model.reset(i);
      finish();
    }
  }
  undo() {
    this.model.undoSteps().next();
    this.dirty = true;
  }
  redo() {
    this.model.redoSteps().next();
    this.dirty = true;
  }
  async files(kind: "Open" | "Save swatch" | "Export PNG") {
    this.modal(kind, { names: [], page: 0 });
    const active = this.dialog!;
    try {
      const ext = kind === "Export PNG" ? ".png" : ".json";
      const names = (await File.list("swatches")).filter((x) => x.endsWith(ext));
      if (this.dialog !== active) return;
      if (kind === "Open") {
        active.names = names;
        this.dirty = true;
        return;
      }
      const root = this.name.replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 28) || "Coat";
      let name = root;
      for (let i = 2; names.some((n) => n.toLowerCase() === (name + ext).toLowerCase()); i++)
        name = root + " " + i;
      this.modal(kind, { names, input: true, value: name, ext, select: true });
    } catch (e) {
      this.close();
      this.say(e instanceof Error ? e.message : e);
    }
  }
  async open(name: string) {
    this.close();
    this.busy = true;
    try {
      const recipe = parseRecipe(await File.read("swatches/" + name));
      this.replace(() => this.presetLoad(recipe.preset, recipe, name.slice(0, -5)));
    } catch (e) {
      this.say(e instanceof Error ? e.message : e);
    } finally {
      this.busy = false;
      this.dirty = true;
    }
  }
  async save() {
    const d = this.dialog;
    if (!d?.ext || !d.value.trim()) return;
    const name = d.value.trim(),
      filename = name + d.ext;
    if (d.names.some((n) => n.toLowerCase() === filename.toLowerCase()) && d.confirm !== filename) {
      d.confirm = filename;
      this.dirty = true;
      return;
    }
    this.close();
    try {
      if (d.ext === ".png") {
        this.settleAt = 0;
        this.preview = false;
        this.moving = false;
        this.motion = this.previewMix = 0;
        this.refresh();
        this.gpu.exportPng("swatches/" + filename);
        this.png = filename;
      } else {
        const data = JSON.stringify(this.model.save());
        await File.writeAtomic("swatches/" + filename, data);
        this.saved = data;
        this.customName = name;
        this.say("Saved " + filename);
      }
    } catch (e) {
      this.say(e instanceof Error ? e.message : e);
    }
  }
  toggleUI() {
    if (this.dialog || this.active) return;
    this.hiddenUI = !this.hiddenUI;
    this.resize(this.width, this.scale, this.fit);
  }
  keys(keys: Set<string>, text?: string) {
    const down = (k: string) => keys.has(k),
      edge = (k: string) => down(k) && !this.previous.has(k);
    const ctrl =
      down("ControlLeft") || down("ControlRight") || down("SuperLeft") || down("SuperRight");
    this.shift = down("ShiftLeft") || down("ShiftRight");
    this.alt = down("Space") || down("AltLeft") || down("AltRight");
    if (this.active) return;
    const d = this.dialog;
    if (d) {
      if (edge("Escape")) {
        this.close();
        return;
      }
      if (d.input) {
        const hex = d.kind === "Color";
        let value = d.value;
        if (ctrl && edge("KeyA")) d.select = true;
        if (edge("Backspace")) {
          value = d.select ? "" : value.slice(0, -1);
          d.select = false;
        }
        const typed = (text || "").replace(hex ? /[^\da-f]/gi : /[^A-Za-z0-9 _-]/g, "");
        if (typed) {
          value = (d.select ? "" : value) + typed;
          d.select = false;
        }
        if (value !== d.value) {
          d.value = value.slice(0, hex ? 6 : 32);
          this.dirty = true;
        }
        if (edge("Enter")) {
          if (hex) this.applyColor();
          else this.save();
        }
      }
      return;
    }
    if (!ctrl && edge("KeyH")) this.toggleUI();
    if (this.hiddenUI) return;
    if (ctrl && edge("KeyZ")) this.shift ? this.redo() : this.undo();
    if (ctrl && edge("KeyY")) this.redo();
    if (ctrl && edge("KeyS")) this.files("Save swatch");
    if (ctrl && edge("KeyO")) this.files("Open");
    if (edge("BracketLeft") || edge("BracketRight")) {
      const b = this.model.brush;
      b.size = clamp(b.size + (edge("BracketRight") ? 1 : -1), 1, 45);
      this.dirty = true;
    }
  }
  applyColor() {
    if (!this.dialog?.change || this.dialog.value.length !== 6) return;
    this.dialog.change("#" + this.dialog.value);
    this.close();
  }
  start(p: Pointer) {
    const { x, y } = p;
    const hit = this.hits
      .slice()
      .reverse()
      .find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h);
    if (hit && p.pressed) {
      if (hit.drag) this.active = { control: hit.run, visual: hit.visual };
      hit.run(x, y);
      return;
    }
    if (this.dialog) {
      this.close();
      return;
    }
    if (hit || y < 52 || y > 692 || x >= this.stage) return;
    const mode =
      p.middle || this.shift
        ? 2
        : this.hiddenUI || p.secondary || this.alt || (!this.editable && !this.mode)
          ? 1
          : this.mode;
    if (this.crowd && mode === 2) return;
    const { camera, scene, palette } = this.model;
    const a = { mode, x, y, camera: { ...camera }, az: scene.az, alt: scene.alt };
    if (mode === 3) this.spin = false;
    if (mode === 0) {
      const [u, v] = this.view.screen(x, y - 52);
      if (this.tool === "Sample") {
        const color = this.model.sample(u, v, this.projection);
        if (color) {
          palette.pigment = color;
          palette.dye = "Solid";
          this.say("Picked " + color);
        } else this.say("No active roots nearby");
        return;
      }
      this.model.beginStroke(this.tool, u, v, this.pressure, this.projection);
    }
    this.active = a;
  }
  drag(p: Pointer) {
    const a = this.active!;
    if (a.control) {
      a.control(p.x, p.y);
      return;
    }
    const dx = p.x - a.x,
      dy = p.y - a.y,
      { camera, scene } = this.model;
    if (a.mode === 1) {
      camera.yaw = wrap(a.camera.yaw - dx * 0.4);
      camera.tilt = clamp(a.camera.tilt + dy * 0.34, 5, 90);
    } else if (a.mode === 2) {
      camera.x = clamp(a.camera.x + dx / this.stage, -3, 3);
      camera.y = clamp(a.camera.y + dy / 640, -3, 3);
    } else if (a.mode === 3) {
      scene.az = wrap(a.az + dx * 0.7 + 180) - 180;
      scene.alt = clamp(a.alt - dy * 0.42, 2, 90);
    } else {
      this.pending = this.model.dragSteps(...this.view.screen(p.x, p.y - 52), this.pressure);
      if (this.pending.next().done) this.pending = null;
    }
  }
  end() {
    if (this.active?.mode === 0) this.model.endStroke();
    this.active = null;
    this.dirty = true;
  }
  update(dt: number, p: Pointer | null, keys: Set<string>, pressure = 1) {
    this.time += dt;
    if (this.notice && this.time >= this.until) {
      this.notice = "";
      this.dirty = true;
    }
    if (this.png) {
      try {
        if (Graphics.pngStatus() === "saved") {
          this.say("Saved " + this.png);
          this.png = null;
        }
      } catch (e) {
        this.png = null;
        this.say(e instanceof Error ? e.message : e);
      }
    }
    if (this.job) {
      const j = this.job;
      try {
        if (j.it.next().done) {
          this.job = null;
          j.done?.();
          this.dirty = true;
        }
      } catch (e) {
        this.job = null;
        this.say(e instanceof Error ? e.message : e);
      }
      return;
    }
    if (this.busy) return;
    this.pressure = this.model.brush.pressure ? clamp(pressure, 0.04, 1) : 1;
    this.keys(keys, p?.text);
    this.previous = keys;
    if (this.spin) {
      const s = this.model.scene;
      s.az = wrap(s.az + 180 + dt * 23) - 180;
      this.dirty = true;
    }
    const last = this.pointer;
    if (this.pending) {
      if (!this.pending.next().done) return;
      this.pending = null;
      this.dirty = true;
    }
    if (!p) {
      if (this.active) this.end();
      if (last.inside) this.dirty = true;
      this.pointer = outside;
      return;
    }
    this.pointer = p;
    const moved = p.x !== last.x || p.y !== last.y || p.inside !== last.inside;
    const start = p.pressed || (p.secondary && !last.secondary) || (p.middle && !last.middle);
    this.dirty ||= moved || !!start || !!p.scroll || !!p.released;
    if (p.scroll && !this.dialog && !this.active) {
      if (p.x >= this.stage) this.scroll = clamp(this.scroll - p.scroll * 32, 0, this.maxScroll);
      else if (!this.crowd && this.shift) {
        const b = this.model.brush;
        b.size = clamp(b.size + p.scroll, 1, 45);
      } else if (!this.crowd) {
        this.zoom(1.11 ** p.scroll, p.x, p.y - 52);
        this.interact();
      }
    }
    if (!this.active && start && p.inside) this.start(p);
    else if (this.active && moved) this.drag(p);
    if ((start || moved) && this.active && (!this.active.control || this.active.visual))
      this.interact();
    if (!this.pending && this.active && !(p.down || p.middle || p.secondary)) this.end();
  }
  interact() {
    this.settleAt = this.time + 0.16;
  }
  qualityTick() {
    const moving = !this.png && (this.spin || !!this.pending || this.time < this.settleAt);
    if (moving !== this.moving && (this.quality === 2 || this.aggressive)) this.dirty = true;
    this.moving = moving;
    const preview =
      this.adaptive &&
      !this.crowd &&
      !this.png &&
      !this.job &&
      (this.spin || !!this.pending || this.time < this.settleAt);
    // Fade interaction caps in both directions, including interrupted zooms.
    const dt = Math.max(0, this.time - this.previousTick);
    this.previousTick = this.time;
    const advance = (v: number, active: boolean) =>
      this.png ? 0 : clamp(v + (active ? dt / 0.09 : -dt / 0.16));
    const motion = advance(this.motion, moving);
    const reduced = advance(this.previewMix, preview);
    if ((this.quality === 2 && this.motion !== motion) || this.previewMix !== reduced)
      this.dirty = true;
    this.motion = motion;
    this.previewMix = reduced;
    if (preview !== this.preview) {
      this.preview = preview;
      this.dirty = true;
    }
  }
  refresh() {
    if (this.job && this.view) return;
    this.view = this.gpu.refresh({
      width: this.stage,
      screenWidth: this.width,
      fit: this.fit,
      height: 640,
      scale: this.scale,
      quality: this.quality,
      isolate: this.isolate,
      inspect: this.inspect,
      crowd: this.crowd,
      time: this.time * 2,
      preview: this.preview,
      motion: this.motion,
      previewMix: this.previewMix,
      editing: this.active?.mode === 0 || !!this.pending,
      maxCopies: this.maxCopies,
      aggressive: this.aggressive,
      viewport: [
        0,
        0.5 + (52 / 720 - 0.5) * this.fit,
        this.stage / this.width,
        (640 / 720) * this.fit,
      ],
    });
  }
}
