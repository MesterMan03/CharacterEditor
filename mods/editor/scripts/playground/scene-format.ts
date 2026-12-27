import { validStagger } from "./stagger.ts";
import { maxJoints } from "./rules.ts";
import type { AnimationPose } from "@whatever-engine/api";
import { validate } from "../model/recipe.ts";
import { type Content, checkClip } from "./content.ts";
import type { SceneFile, ActorState, Placement, PropState } from "./scene.ts";
import type { Track } from "./motion.ts";
import type { Lens } from "./camera.ts";
import type { JointPose } from "./space.ts";
import {
  check,
  checkPin,
  checkJoint,
  checkMount,
  checkWire,
  jointKey,
  key,
  number,
  named,
  vector,
} from "./rules.ts";

export const maxSceneSize = 24 * 1024 * 1024;
const flag = (x: unknown) => typeof x === "boolean";
const count = (v: unknown, n: number, min = 0) =>
  Array.isArray(v) && v.length >= min && v.length <= n;
const color = (s: unknown) => typeof s === "string" && /^#[a-fA-F0-9]{6}$/.test(s);
const time = (x: unknown) => number(x, -1e10, 1e10);
const rotation = (q: unknown) =>
  Array.isArray(q) &&
  q.length === 4 &&
  q.every((x) => number(x, -1.01, 1.01)) &&
  Math.abs(Math.hypot(...q) - 1) < 0.01;
const transform = (t: JointPose) =>
  t &&
  vector(t.position, 1e5) &&
  rotation(t.rotation) &&
  vector(t.scale, 16) &&
  t.scale.every((n) => n > 0);
const validName = (s: unknown) => typeof s === "string" && s.length > 0 && s.length <= 160;
function pose(p: AnimationPose) {
  check(p && Object.keys(p).length <= maxJoints && p.hips, "Invalid pose");
  for (const [k, v] of Object.entries(p)) check(jointKey(k) && transform(v), "Invalid joint " + k);
}
export function validateLens(d: Lens) {
  check(
    d &&
      vector(d.at, 1e5) &&
      number(d.fov, 8, 145) &&
      time(d.yaw) &&
      number(d.pitch, -90, 90) &&
      time(d.roll),
    "Invalid camera",
  );
}
function track(t: Track) {
  check(
    t &&
      key(t.id) &&
      time(t.time) &&
      number(t.speed, -10, 10) &&
      number(t.weight, 0, 1) &&
      flag(t.loop) &&
      flag(t.playing) &&
      ["all", "upper", "arms", "legs", "tail", "head", "left", "right"].includes(t.region),
    "Invalid animation state",
  );
}
function placement(p: Placement) {
  check(
    p &&
      key(p.id) &&
      validName(p.name) &&
      transform(p.root) &&
      vector(p.velocity, 1e5) &&
      flag(p.visible) &&
      time(p.nextThink) &&
      (!p.behavior || key(p.behavior)),
    "Invalid placement",
  );
}
function actor(a: ActorState, n: number) {
  placement(a);
  check(
    Number.isInteger(a.costume) &&
      number(a.costume, 0, n - 1) &&
      number(a.mass, 0.01, 1e4) &&
      number(a.quality, 0.05, 4) &&
      time(a.yaw) &&
      Number.isSafeInteger(a.revision) &&
      a.revision >= 0 &&
      flag(a.frozen) &&
      flag(a.crouched),
    "Invalid character settings",
  );
  const m = a.motion;
  track(m.base);
  if (m.overlay) track(m.overlay);
  if (m.hold) pose(m.hold);
  if (a.local) pose(a.local);
  if (a.doll) {
    check(a.local && count(a.doll, 64, 1), "Invalid ragdoll");
    for (const v of a.doll)
      check(
        jointKey(v.joint) && vector(v.velocity, 1e5) && vector(v.angular, 1e5),
        "Invalid ragdoll velocity",
      );
  }
  check(
    number(m.tail, 0, 5) &&
      number(m.poseWeight, 0, 1) &&
      count(m.pins, 128) &&
      count(a.clips, 200) &&
      count(a.limbs, 5),
    "Invalid performance",
  );
  for (const p of m.pins) checkPin(p);
  for (const [name, v] of Object.entries(m.pose))
    check(jointKey(name) && vector(v, 3600), "Invalid pose angles");
  for (const clip of a.clips) {
    check(key(clip.id) && named(clip.name), "Invalid custom animation");
    checkClip(clip);
  }
  if (a.stagger !== undefined)
    check(validStagger(a.stagger) && !!a.stagger.remaining === !!a.doll, "Invalid knockdown");
  for (const state of a.limbs)
    check(
      number(state.damage, 0, 1) && number(state.remaining, 0, 60) && time(state.delay),
      "Invalid limb effect",
    );
  const g = a.goal;
  if (g)
    check(
      ["look", "follow", "walk", "patrol"].includes(g.mode) &&
        (!g.at || vector(g.at)) &&
        (!g.target || key(g.target)) &&
        (!g.points || (count(g.points, 1024) && g.points.every((v) => vector(v)))) &&
        (g.step === undefined || Number.isSafeInteger(g.step)) &&
        (g.distance === undefined || number(g.distance, 0, 1e4)),
      "Invalid route",
    );
  const movement = a.movement;
  for (const k of ["active", "grounded", "boost"] as const)
    check(flag(movement[k]), "Invalid movement");
  for (const k of [
    "duck",
    "stride",
    "lean",
    "drive",
    "x",
    "z",
    "pitch",
    "jump",
    "turn",
    "elapsed",
    "land",
  ] as const)
    check(time(movement[k]), "Invalid drive");
}
export function validateProp(p: PropState) {
  placement(p);
  const a = p.options;
  check(
    key(p.type) &&
      a &&
      vector(p.angular, 1e5) &&
      time(p.cooldown) &&
      vector(a.size, 100) &&
      a.size.every((n) => n >= 0.005) &&
      (!a.color || color(a.color)) &&
      number(a.bounce, 0, 3) &&
      number(a.friction, 0, 20) &&
      number(a.mass, 0.01, 10000) &&
      number(a.shine, 0, 1) &&
      number(a.gravity, -50, 50) &&
      number(a.power, -2000, 2000) &&
      number(a.radius, 0.02, 500) &&
      flag(a.fixed) &&
      flag(a.on) &&
      (a.collision === undefined || ["auto", "hull", "primitive"].includes(a.collision)) &&
      flag(a.collide),
    "Invalid prop settings",
  );
}
function values(input: object, scale: Record<string, [number, number] | "switch">) {
  check(input && !Array.isArray(input) && typeof input === "object", "Invalid settings");
  const pairs = new Map(Object.entries(input));
  check(pairs.size === Object.keys(scale).length, "Unknown or missing settings");
  for (const [k, b] of Object.entries(scale)) {
    const v = pairs.get(k);
    check(b === "switch" ? flag(v) : number(v, ...b), "Invalid setting " + k);
  }
}
export function validateSignal(
  w: SceneFile["scene"]["signals"][number],
  object: (key: string) => boolean,
) {
  checkWire(w);
  check(
    object(w.source) &&
      object(w.target) &&
      flag(w.enabled) &&
      time(w.interval) &&
      number(w.cooldown, 0, 1e6) &&
      number(w.count, 0, 1e10) &&
      ["every", "once", "alternate", "powered", "off"].includes(w.gate) &&
      (w.next === undefined || time(w.next)) &&
      (w.last === undefined || time(w.last)),
    "Invalid wire",
  );
}
export function validateField(
  f: SceneFile["scene"]["fields"][number],
  object: (key: string) => boolean,
) {
  check(
    vector(f.at) &&
      vector(f.axis, 1e4) &&
      flag(f.enabled) &&
      flag(f.falloff) &&
      number(f.strength, -1000, 1000) &&
      number(f.radius, 0.01, 500) &&
      (!f.attach || object(f.attach)) &&
      ["lift", "wind", "float", "vortex", "attract", "repel"].includes(f.mode),
    "Invalid force field",
  );
}
export function validateLighting(light: SceneFile["scene"]["lighting"]) {
  check(
    color(light.tint) &&
      number(light.strength, 0, 10) &&
      number(light.ambient, 0, 10) &&
      number(light.rim, 0, 10) &&
      number(light.warmth, 0, 1) &&
      number(light.angle, -360, 360) &&
      number(light.elevation, -90, 90) &&
      flag(light.sky),
    "Invalid lighting",
  );
}
export function readScene(text: string, mod: Content) {
  check(text && text.length <= maxSceneSize, "Empty or oversized scene");
  const data = JSON.parse(text) as SceneFile;
  check(
    data && data.format === "whatever-playground" && data.version === 1 && validName(data.name),
    "Unsupported scene file",
  );
  const d = data.scene;
  check(
    d &&
      d.cameras &&
      count(data.costumes, 27, 1) &&
      count(d.actors, 27, 1) &&
      count(d.props, 1024) &&
      count(d.mounts, 26) &&
      count(d.joints, 2048) &&
      count(d.signals, 4096) &&
      count(d.pulses, 4096) &&
      count(d.fields, 512) &&
      count(d.weapons, 28) &&
      count(d.cameras.shots, 2048) &&
      count(d.multi, 1100),
    "Invalid scene size",
  );
  check(
    key(d.stage) &&
      number(d.seconds, 0, 1e10) &&
      number(d.speed, 0.001, 3) &&
      flag(d.paused) &&
      vector(d.gravity, 100),
    "Invalid world",
  );
  check(
    d.stage === "studio" || mod.shelf.stages.has(d.stage),
    "Enable the pack for stage " + d.stage,
  );
  validateLighting(d.lighting);
  // Earlier scenes predate the separate damage switch.
  if (d.effects && !("damage" in d.effects)) Object.assign(d.effects, { damage: true });
  values(d.effects, {
    intensity: [0, 10],
    duration: [0.01, 10],
    endless: "switch",
    affectActors: "switch",
    damage: "switch",
  });
  values(d.tuning, {
    walk: [0, 50],
    run: [0, 100],
    jump: [0, 100],
    air: [0, 10],
    power: [0, 300],
    kick: [0, 300],
    reach: [0.05, 30],
    carry: [0.1, 50],
    knockdown: "switch",
    hitFriends: "switch",
    assist: "switch",
  });
  const ids = new Set<string>(),
    actors = new Set<string>(),
    props = new Set<string>(),
    wires = new Set<string>(),
    shots = new Set<string>();
  const declare = (id: string) => {
    check(key(id) && !ids.has(id), "Invalid or duplicate ID " + id);
    ids.add(id);
  };
  for (const a of d.actors) {
    declare(a.id);
    actor(a, data.costumes.length);
    actors.add(a.id);
  }
  for (const p of d.props) {
    declare(p.id);
    // Older saves could contain props that fell indefinitely. Keep their IDs
    // until rebuild restores the connections, then Session.post removes both.
    const at = p.root?.position;
    if (
      p.options?.fixed === false &&
      vector(at, Number.MAX_VALUE) &&
      at.some((x) => Math.abs(x) > 1e5)
    )
      p.root.position = at.map((x) => Math.max(-1e5, Math.min(1e5, x))) as typeof at;
    validateProp(p);
    check(mod.shelf.props.has(p.type), "Missing prop " + p.type + ". Enable its pack first.");
    props.add(p.id);
  }
  const object = (id: string) => actors.has(id) || props.has(id);
  for (const actor of d.actors)
    for (const p of actor.motion.pins) {
      if (p.follow) check(p.follow !== actor.id && object(p.follow), "Missing pin target");
      if (p.socket) check(actors.has(p.follow!), "Invalid pin socket");
    }
  const riders = new Map<string, string>();
  for (const m of d.mounts) {
    declare(m.id);
    checkMount(m.mount);
    check(
      m.revision === undefined || (Number.isSafeInteger(m.revision) && m.revision >= 0),
      "Invalid mount revision",
    );
    check(
      m.broken === undefined ||
        (count(m.broken, 32) &&
          m.broken.every((k) => Number.isSafeInteger(k) && k >= 0 && k < m.mount.locks.length)),
      "Invalid broken locks",
    );
    check(
      actors.has(m.carrier) && actors.has(m.rider) && !riders.has(m.rider) && key(m.preset),
      "Invalid mount participants",
    );
    for (let id: string | undefined = m.carrier; id; id = riders.get(id))
      check(id !== m.rider, "Circular mount");
    riders.set(m.rider, m.carrier);
  }
  for (const j of d.joints) {
    declare(j.id);
    checkJoint(j.spec);
    check(props.has(j.spec.a) && props.has(j.spec.b) && flag(j.enabled), "Invalid connection");
  }
  for (const w of d.signals) {
    declare(w.id);
    validateSignal(w, object);
    wires.add(w.id);
  }
  for (const p of d.pulses) check(wires.has(p.id) && time(p.when), "Invalid delayed signal");
  for (const f of d.fields) {
    declare(f.id);
    validateField(f, object);
  }
  const c = d.cameras;
  validateLens(c.free);
  for (const shot of c.shots) {
    declare(shot.id);
    shots.add(shot.id);
    validateLens(shot);
    check(
      validName(shot.name) &&
        (!shot.track || object(shot.track)) &&
        (!shot.attached || object(shot.attached)) &&
        (!shot.bone || jointKey(shot.bone)) &&
        (!shot.socket || jointKey(shot.socket)) &&
        (!shot.offset || vector(shot.offset, 1e5)) &&
        (!shot.relative || vector(shot.relative, 1e5)) &&
        number(shot.duration, 0.01, 3600) &&
        (shot.ease === undefined || number(shot.ease, 0, 100)) &&
        ["smooth", "linear", "cut"].includes(shot.blend),
      "Invalid shot",
    );
  }
  check(!c.current || shots.has(c.current), "Missing current shot");
  if (c.path)
    check(
      time(c.path.time) && flag(c.path.loop) && Number.isSafeInteger(c.path.start),
      "Invalid camera path",
    );
  const f = c.follow;
  if (f)
    check(
      object(f.id) &&
        time(f.angle) &&
        number(f.pitch, -90, 90) &&
        number(f.distance, 0.001, 1e4) &&
        number(f.ease, 0, 100) &&
        (!f.bone || jointKey(f.bone)),
      "Invalid orbit camera",
    );
  for (const g of d.weapons)
    check(
      (g.shooter === "" || actors.has(g.shooter)) &&
        key(g.ref) &&
        number(g.rounds, 0, 999) &&
        number(g.loading, 0, 60) &&
        number(g.cooldown, 0, 60) &&
        number(g.shots, 0, 1e12),
      "Invalid weapon",
    );
  check(d.mods && typeof d.mods === "object" && !Array.isArray(d.mods), "Invalid mod state");
  for (const [id, store] of Object.entries(d.mods)) {
    check(
      key(id) &&
        store &&
        typeof store === "object" &&
        !Array.isArray(store) &&
        Object.keys(store).length <= 128,
      "Invalid pack state",
    );
    for (const [k, value] of Object.entries(store))
      check(key(k) && JSON.stringify(value).length <= 16384, "Invalid pack data");
  }
  check(new Set(d.actors.map((x) => x.costume)).size === data.costumes.length, "Unused costume");
  for (const raw of data.costumes) {
    const file = validate(raw);
    check(file.format === "whatever-character" && file.sheet?.body, "Missing character recipe");
  }
  return data;
}
