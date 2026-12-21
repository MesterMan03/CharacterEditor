import { restoreBar } from "./fps-items.ts";
import { hotbars, restoreSlots } from "./hotbar.ts";
import { padButtons, recoverPad } from "./padmap.ts";
import { Engine, File } from "@whatever-engine/api";
import { bindings, recoverKeys, type Binding } from "./keymap.ts";
import { fields, type Content } from "./content.ts";
import { key } from "./rules.ts";
const path = "playground/settings.json";
export const limbMode = (mode: number) => ["Always", "During actions", "Hidden"][mode];
export class Preferences {
  values = {
    quality: 1,
    msaa: true,
    borderless: false,
    mirror: 640,
    shadows: true,
    grid: true,
    row: 0,
    stacked: false,
    menu: true,
    reduced: false,
    fps: false,
    flySpeed: 5,
    sensitivity: 0.17,
    invert: false,
    viewFov: 78,
    flyFov: 54,
    bob: 0.45,
    reticle: true,
    limbs: 0,
    hints: true,
    autoPause: true,
    snap: 0.25,
    snapAngle: 15,
    autosave: true,
    menuDelay: 12,
    instant: true,
    replayTime: 12,
    swapMouse: false,
    padLook: 150,
    padInvert: false,
    deadzone: 0.17,
  };
  padKeys = { ...padButtons };
  keys = { ...bindings };
  repairs: Binding[] = [];
  favorites: string[] = [];
  slots: string[] = [];
  belts: string[][] = [];
  private dirty = 0;
  private task: Promise<void> = Promise.resolve();
  constructor(public readonly mods: Content) {}
  async read() {
    let source: string;
    try {
      source = await File.read(path);
    } catch {
      return;
    }
    try {
      const data = JSON.parse(source);
      const kv = this.values;
      for (const [k, v] of Object.entries(kv)) {
        const n = data.values?.[k];
        if (typeof n === typeof v && (typeof n === "boolean" || Number.isFinite(n)))
          Object.assign(kv, { [k]: n });
      }
      for (const [k, lo, hi] of [
        ["quality", 0.25, 2],
        ["mirror", 128, 1024],
        ["flySpeed", 0.2, 100],
        ["sensitivity", 0.015, 0.75],
        ["viewFov", 45, 115],
        ["flyFov", 16, 110],
        ["bob", 0, 1],
        ["snap", 0.005, 3],
        ["snapAngle", 1, 90],
        ["menuDelay", 4, 90],
        ["replayTime", 4, 45],
        ["padLook", 30, 450],
        ["deadzone", 0.05, 0.48],
      ] as const)
        kv[k] = Math.max(lo, Math.min(hi, kv[k]));
      if (![0, 1, 2].includes(kv.limbs)) kv.limbs = 0;
      if (!Number.isInteger(kv.row) || !hotbars[kv.row]) kv.row = 0;
      this.padKeys = recoverPad(data.padKeys);
      const restored = recoverKeys(data.keys);
      Object.assign(this.keys, restored.keys);
      this.repairs = restored.repaired;
      if (this.repairs.length) this.changed();
      if (Array.isArray(data.favorites)) this.favorites = data.favorites.filter(key).slice(0, 200);
      this.slots = restoreSlots(data.slots);
      if (Array.isArray(data.belts)) this.belts = data.belts.slice(0, 4).map(restoreBar);
      for (const id of data.disabled ?? []) if (key(id)) this.mods.disabled.add(id);
      for (const [k, v] of Object.entries(data.packs ?? {})) {
        if (key(k) && v && typeof v === "object")
          this.mods.values[k] = { ...this.mods.values[k], ...v };
      }
      for (const [id, p] of this.mods.packs) {
        this.mods.values[id] = fields(p.settings, this.mods.values[id]);
        for (const t of [...(p.tools ?? []), ...(p.behaviors ?? [])]) {
          const ref = id + ":" + t.id;
          this.mods.values[ref] = fields(t.settings, this.mods.values[ref]);
        }
      }
      this.mods.refresh();
    } catch (e) {
      Engine.log("warn", "Playground preferences: " + String(e));
    }
  }
  changed() {
    this.dirty = 0.28;
  }
  tick(dt: number) {
    if (this.dirty > 0 && (this.dirty -= dt) <= 0) this.save();
  }
  save() {
    this.dirty = 0;
    const { values, keys, favorites, slots, mods } = this;
    const data = JSON.stringify({
      values,
      keys,
      padKeys: this.padKeys,
      favorites,
      slots,
      belts: this.belts,
      disabled: [...mods.disabled],
      packs: mods.values,
    });
    this.task = this.task
      .then(() => File.writeAtomic(path, data))
      .catch((e) => {
        Engine.log("warn", "Could not save preferences: " + String(e));
      });
    return this.task;
  }
}
