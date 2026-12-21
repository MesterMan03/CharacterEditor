import type {
  Behavior,
  Readout,
  Blueprint,
  Clip,
  Field,
  MountPreset,
  Named,
  Pack,
  Part,
  Placement,
  Prop,
  Scenario,
  Settings,
  Stage,
  Tool,
  Weapon,
} from "@mods/playground";
import {
  check,
  checkMount,
  checkPlan,
  jointKey,
  key,
  localKey,
  named,
  number,
  qualified,
  vector,
} from "./rules.ts";

export type Entry<T> = T & { provider: string; ref: string };
export type Entries = {
  props: Prop;
  readouts: Readout;
  blueprints: Blueprint;
  stages: Stage;
  animations: Clip;
  mounts: MountPreset;
  scenarios: Scenario;
  tools: Tool;
  weapons: Weapon;
  behaviors: Behavior;
};
export type Shelf = { [K in keyof Entries]: Map<string, Entry<Entries[K]>> };
const shelf = (): Shelf => ({
  props: new Map(),
  readouts: new Map(),
  blueprints: new Map(),
  stages: new Map(),
  animations: new Map(),
  mounts: new Map(),
  scenarios: new Map(),
  tools: new Map(),
  weapons: new Map(),
  behaviors: new Map(),
});
const color = (s: unknown) => typeof s === "string" && /^#[a-fA-F0-9]{6}$/.test(s);
export function fields(list: Field[] = [], current: Settings = {}) {
  const values: Settings = {};
  check(Array.isArray(list) && list.length <= 32, "Too many control fields");
  for (const s of list) {
    check(localKey(s.key) && named(s.name) && !Object.hasOwn(values, s.key), "Invalid control");
    const v = current[s.key];
    if ("options" in s) {
      check(
        Array.isArray(s.options) &&
          s.options.length <= 32 &&
          s.options.every(named) &&
          s.options.includes(s.value),
        "Invalid choices",
      );
      values[s.key] = typeof v === "string" && s.options.includes(v) ? v : s.value;
    } else if ("min" in s) {
      check(
        number(s.min, -1e6, 1e6) &&
          number(s.max, s.min, 1e6) &&
          number(s.value, s.min, s.max) &&
          (s.step === undefined || number(s.step, 0.0001, 1e6)),
        "Invalid slider",
      );
      values[s.key] = typeof v === "number" && number(v, s.min, s.max) ? v : s.value;
    } else {
      check(typeof s.value === "boolean", "Invalid switch");
      values[s.key] = typeof v === "boolean" ? v : s.value;
    }
  }
  return values;
}
function part(p: Part) {
  check(
    p &&
      ["box", "ball", "ring", "capsule", "cylinder", "ramp"].includes(p.shape) &&
      color(p.color) &&
      vector(p.size, 100) &&
      p.size.every((n) => n >= 0.003) &&
      (!p.angles || vector(p.angles, 3600)) &&
      (!p.position || vector(p.position, 100)),
    "Invalid shape",
  );
}
function modelPath(provider: string, raw: string) {
  check(typeof raw === "string" && raw.length <= 384, "Missing model path");
  const prefix = provider + "://";
  const path = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
  check(
    !/[:\\\x00-\x1f]/.test(path) &&
      /\.(glb|gltf|obj|json)$/i.test(path) &&
      path.split("/").every((x) => x && x !== ".." && x !== "."),
    "Models must be assets of their provider",
  );
  return prefix + path;
}
function placements(provider: string, objects?: Placement[]) {
  if (!objects) return;
  check(Array.isArray(objects) && objects.length <= 256, "Invalid layout");
  for (const p of objects) {
    check(
      key(p.prop) && vector(p.at) && (!p.angles || vector(p.angles, 3600)),
      "Invalid prop placement",
    );
    p.prop = qualified(provider, p.prop);
  }
}
export function checkClip(c: Clip) {
  check(number(c.duration, 0.01, 3600), "Invalid clip duration");
  check(
    (c.loop === undefined || typeof c.loop === "boolean") &&
      (c.relative === undefined || typeof c.relative === "boolean"),
    "Invalid clip options",
  );
  check(
    !c.markers || (Array.isArray(c.markers) && c.markers.length <= 1024),
    "Invalid clip markers",
  );
  if (c.mask) check(Array.isArray(c.mask) && c.mask.every(jointKey), "Invalid clip mask");
  for (const [joint, keys] of Object.entries(c.tracks ?? {})) {
    check(
      jointKey(joint) && Array.isArray(keys) && keys.length && keys.length <= 10000,
      "Invalid track",
    );
    let last = -1;
    for (const k of keys) {
      check(
        k.time > last &&
          number(k.time, 0, c.duration) &&
          (!k.position || vector(k.position, 20)) &&
          (!k.rotation ||
            (Array.isArray(k.rotation) &&
              k.rotation.length === 4 &&
              k.rotation.every((n: number) => number(n, -1.01, 1.01)) &&
              Math.abs(Math.hypot(...k.rotation) - 1) < 0.01)) &&
          (!k.scale || (vector(k.scale, 10) && k.scale.every((n: number) => n > 0))),
        "Invalid keyframe in " + c.id + " at " + k.time + " (" + joint + ")",
      );
      last = k.time;
    }
  }
  let t = -1;
  for (const m of c.markers ?? []) {
    check(named(m.name) && number(m.time, 0, c.duration) && m.time >= t, "Invalid clip marker");
    t = m.time;
  }
}
// Reject the whole publication before replacing a previous working pack.
// A provider can only replace content in its own namespace.
function validate(provider: string, p: Pack) {
  check(
    key(provider) && !provider.includes(":") && p && typeof p === "object" && !Array.isArray(p),
    "Malformed pack",
  );
  fields(p.settings);
  if (p.tickWhile !== undefined) check(localKey(p.tickWhile), "Invalid tick key");
  if (p.events) check(Array.isArray(p.events) && p.events.every(named), "Malformed subscriptions");
  for (const section of Object.keys(shelf()) as (keyof Shelf)[]) {
    const entries = p[section] ?? [];
    check(Array.isArray(entries) && entries.length <= 1024, "Invalid " + section);
    const used = new Set<string>();
    for (const item of entries) {
      check(
        item &&
          localKey(item.id) &&
          named(item.name) &&
          (item.description === undefined ||
            (typeof item.description === "string" && item.description.length <= 512)) &&
          !used.has(item.id),
        "Invalid or duplicate " + section + " ID",
      );
      if ("item" in item && item.item !== false && item.item !== undefined) {
        const d = item.item;
        check(
          d &&
            typeof d === "object" &&
            !Array.isArray(d) &&
            (d.slot === undefined || (Number.isInteger(d.slot) && number(d.slot, 1, 9))) &&
            (d.color === undefined || color(d.color)) &&
            (d.icon === undefined || localKey(d.icon)) &&
            (d.label === undefined || (named(d.label) && d.label.length <= 20)) &&
            (d.secondary === undefined || named(d.secondary)),
          "Invalid inventory item in " + section,
        );
      }
      used.add(item.id);
    }
  }
  check((p.readouts?.length ?? 0) <= 8, "Too many readouts");
  for (const d of p.readouts ?? [])
    check(
      localKey(d.key) &&
        (d.color === undefined || color(d.color)) &&
        (d.max === undefined || number(d.max, 0.001, 1e12)) &&
        (d.unit === undefined || (typeof d.unit === "string" && d.unit.length < 12)),
      "Invalid readout",
    );
  for (const plan of p.blueprints ?? []) checkPlan(plan);
  for (const t of p.tools ?? []) {
    fields(t.settings);
    check(
      (!t.category || named(t.category)) &&
        (t.guest === undefined || typeof t.guest === "boolean") &&
        (t.continuous === undefined || typeof t.continuous === "boolean") &&
        !(t.guest && t.continuous) &&
        (!t.hint || (typeof t.hint === "string" && t.hint.length < 200)) &&
        (!t.target || ["any", "actor", "prop", "surface", "self"].includes(t.target)),
      "Malformed tool",
    );
  }
  for (const w of p.weapons ?? []) {
    check(
      color(w.color) &&
        vector(w.muzzle, 4) &&
        (!w.support || vector(w.support, 4)) &&
        Array.isArray(w.parts) &&
        w.parts.length > 0 &&
        w.parts.length <= 64 &&
        w.parts.some((part) => !part.boundsOnly),
      "Invalid weapon geometry",
    );
    for (const a of w.parts) {
      part(a);
      check(
        vector(a.size, 4) && (!a.position || vector(a.position, 4)),
        "Weapon part out of bounds",
      );
    }
    check(
      number(w.interval, 0.045, 12) &&
        number(w.reload, 0.05, 30) &&
        Number.isInteger(w.magazine) &&
        number(w.magazine, 1, 999) &&
        Number.isInteger(w.hits) &&
        number(w.hits, 1, 50) &&
        [w.torsoHits, w.headHits].every(
          (n) => n === undefined || (Number.isInteger(n) && number(n, 1, 50)),
        ) &&
        (w.knockdownSeconds === undefined || number(w.knockdownSeconds, 0.1, 60)) &&
        number(w.seconds, 0.1, 60) &&
        number(w.impulse, -160, 160) &&
        number(w.lift ?? 0, -120, 120) &&
        (w.automatic === undefined || typeof w.automatic === "boolean") &&
        Number.isInteger(w.pellets ?? 1) &&
        number(w.pellets ?? 1, 1, 24) &&
        Number.isInteger(w.bounces ?? 0) &&
        number(w.bounces ?? 0, 0, 5) &&
        number(w.range ?? 100, 1, 480) &&
        number(w.recoil ?? 1, 0, 16) &&
        number(w.spread ?? 0, 0, 45) &&
        number(w.zoom ?? 1, 1, 8),
      "Invalid weapon settings",
    );
    const hold = w.grip;
    if (hold !== undefined)
      check(
        hold &&
          vector(hold.rest, 1.5) &&
          (!hold.aim || vector(hold.aim, 1.5)) &&
          (!hold.reload || vector(hold.reload, 2)) &&
          number(hold.roll ?? 0, -120, 120) &&
          number(hold.palm ?? 0, -180, 180),
        "Invalid grip",
      );
    const flight = w.projectile;
    if (flight !== undefined) {
      check(
        flight &&
          (w.pellets ?? 1) === 1 &&
          (w.bounces ?? 0) === 0 &&
          number(flight.speed, 2, 200) &&
          number(flight.radius, 0.1, 25) &&
          number(flight.power, -72, 72) &&
          number(flight.kick, 0, 40) &&
          number(flight.self ?? 1, 0, 2),
        "Invalid projectile settings",
      );
      if (flight.parts !== undefined) {
        check(
          Array.isArray(flight.parts) &&
            flight.parts.length > 0 &&
            flight.parts.length <= 24 &&
            flight.parts.some((p) => !p.boundsOnly),
          "Invalid projectile model",
        );
        for (const p of flight.parts) {
          part(p);
          check(
            vector(p.size, 2) && (!p.position || vector(p.position, 2)),
            "Projectile part out of bounds",
          );
        }
      }
    }
  }
  for (const t of p.behaviors ?? []) {
    fields(t.settings);
    check(
      t.target === undefined || ["actor", "prop", "dynamic"].includes(t.target),
      "Invalid behavior target",
    );
    check(t.interval === undefined || number(t.interval, 0.05, 60), "Invalid interval");
  }
  for (const m of p.mounts ?? []) checkMount(m);
  for (const c of p.animations ?? []) checkClip(c);
  for (const o of p.props ?? []) {
    part(o);
    if (o.model !== undefined) {
      const m = o.model;
      check(
        m && typeof m === "object" && !Array.isArray(m) && !o.boundsOnly && !o.parts?.length,
        "Use one model instead of primitive parts",
      );
      m.mesh = modelPath(provider, m.mesh);
      if (m.collider !== undefined) m.collider = modelPath(provider, m.collider);
      check(
        m.scene === undefined || (named(m.scene) && /\.gl(tf|b)$/i.test(m.mesh)),
        "Named scenes require glTF",
      );
      check(
        m.collision === undefined || ["auto", "hull", "primitive"].includes(m.collision),
        "Invalid model collision mode",
      );
    }
    check(
      o.size.every((n) => n >= 0.02) &&
        (!o.category || named(o.category)) &&
        (!o.parts || (Array.isArray(o.parts) && o.parts.length <= 128)),
      "Invalid prop",
    );
    for (const a of o.parts ?? []) part(a);
    check(
      (o.mass === undefined || number(o.mass, 0.01, 10000)) &&
        (o.friction === undefined || number(o.friction, 0, 20)) &&
        (o.bounce === undefined || number(o.bounce, 0, 2)) &&
        (o.power === undefined || number(o.power, -500, 500)),
      "Invalid material",
    );
  }
  for (const e of p.stages ?? []) {
    check(
      color(e.ground) &&
        color(e.sky) &&
        color(e.horizon) &&
        color(e.tile) &&
        (!e.sun || (vector(e.sun, 2) && Math.hypot(...e.sun) > 0.01)) &&
        (e.size === undefined || number(e.size, 4, 500)) &&
        (e.brightness === undefined || number(e.brightness, 0, 6)),
      "Invalid stage",
    );
    placements(provider, e.objects);
  }
  for (const s of p.scenarios ?? []) {
    check(
      ["dance", "turn", "fall", "wave", "jump", "orbit", "kick", "parade", "float"].includes(
        s.action,
      ) &&
        (s.duration === undefined || number(s.duration, 1, 120)),
      "Invalid menu scene",
    );
    if (s.stage) s.stage = qualified(provider, s.stage);
    if (s.animation) s.animation = qualified(provider, s.animation);
    placements(provider, s.props);
  }
}

export class Content {
  readonly packs = new Map<string, Pack>();
  readonly disabled = new Set<string>();
  readonly values: Record<string, Settings> = {};
  shelf = shelf();
  revision = 0;
  publish(provider: string, pack: Pack) {
    const p: Pack = JSON.parse(JSON.stringify(pack));
    validate(provider, p);
    this.packs.set(provider, p);
    this.values[provider] = fields(p.settings, this.values[provider]);
    for (const t of [...(p.tools ?? []), ...(p.behaviors ?? [])]) {
      const k = qualified(provider, t.id);
      this.values[k] = fields(t.settings, this.values[k]);
    }
    this.refresh();
  }
  enable(id: string, enabled: boolean) {
    if (enabled) this.disabled.delete(id);
    else this.disabled.add(id);
    this.refresh();
  }
  refresh() {
    this.shelf = shelf();
    for (const [provider, p] of this.packs) {
      if (this.disabled.has(provider)) continue;
      for (const section of Object.keys(this.shelf) as (keyof Shelf)[]) {
        const map: Map<string, Entry<Named>> = this.shelf[section];
        for (const t of p[section] ?? []) {
          const ref = qualified(provider, t.id);
          map.set(ref, { ...t, ref, provider });
        }
      }
    }
    this.revision++;
  }
}
