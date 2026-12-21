import type { Stagger } from "./stagger.ts";
import { Physics, type AnimationPose, type JsonValue } from "@whatever-engine/api";
import type { Clip, Prop, Stage } from "@mods/playground";
import type { Recipe } from "../model/recipe.ts";
import type { Director, Actor } from "./actor.ts";
import type { Asset } from "./closet.ts";
import type { Entry } from "./content.ts";
import type { Options } from "./prop.ts";
import type { Session } from "./session.ts";
import type { Movement, TrackState } from "./motion.ts";
import type { Lighting } from "./stage.ts";
import type { Shot, Lens, Cameras } from "./camera.ts";
import type { Relay, Pulse, Field } from "./logic.ts";
import type { Connection } from "./joints.ts";
import type { Constraint } from "./mount.ts";
import type { LimbState } from "./limbs.ts";
import type { Loadout } from "./weapons.ts";
import type { Tuning } from "./play.ts";
import { angles, duplicate, type Point3, type JointPose } from "./space.ts";
import { check } from "./rules.ts";
import { fallback } from "./room.ts";

export type Placement = {
  id: string;
  name: string;
  visible: boolean;
  root: JointPose;
  velocity: Point3;
  behavior?: string;
  nextThink: number;
};
export type BodyVelocity = { joint: string; velocity: Point3; angular: Point3 };
export type ActorState = Placement & {
  costume: number;
  mass: number;
  quality: number;
  yaw: number;
  revision: number;
  goal?: Director;
  frozen: boolean;
  crouched: boolean;
  motion: TrackState;
  movement: Movement;
  clips: Clip[];
  local?: AnimationPose;
  doll?: BodyVelocity[];
  limbs: LimbState[];
  stagger?: Stagger;
};
export type PropState = Placement & {
  type: string;
  options: Options;
  angular: Point3;
  cooldown: number;
};
export type CameraState = {
  free: Lens;
  shots: Shot[];
  current: string;
  follow?: Cameras["follow"];
  path?: Cameras["path"];
};
export type SceneState = {
  stage: string;
  lighting: Lighting;
  seconds: number;
  speed: number;
  paused: boolean;
  gravity: Point3;
  actors: ActorState[];
  props: PropState[];
  mounts: Constraint[];
  joints: Connection[];
  signals: (Relay & { last?: number; next?: number })[];
  pulses: Pulse[];
  fields: Field[];
  weapons: Loadout[];
  effects: {
    intensity: number;
    duration: number;
    endless: boolean;
    affectActors: boolean;
    damage: boolean;
  };
  cameras: CameraState;
  selected: string;
  multi: string[];
  tuning: Tuning;
  mods: Record<string, Record<string, JsonValue>>;
};
export type SceneFile = {
  format: "whatever-playground";
  version: 1;
  name: string;
  costumes: Recipe[];
  scene: SceneState;
};
// History pins shared immutable GPU assets and validated prop definitions.
// Disk files contain recipes + mod IDs. They never contain engine handles,
// VM state, player authority, draft tickets or generated vertex buffers.
export type Snapshot = {
  assets: Asset[];
  definitions: Map<string, Entry<Prop>>;
  stage: Entry<Stage>;
  scene: SceneState;
};
function velocities(a: Actor) {
  if (!a.doll) return;
  return [...a.doll.bodies].map(([joint, e]) => {
    const b = Physics.body(e).state();
    return { joint, velocity: b.linearVelocity, angular: b.angularVelocity };
  });
}
export function cameraState(c: Cameras): CameraState {
  return { free: c.free, shots: c.shots, current: c.current, follow: c.follow, path: c.path };
}
export function snapshot(s: Session): Snapshot {
  const assets: Asset[] = [],
    defs = new Map<string, Entry<Prop>>();
  const actors: ActorState[] = [];
  for (const a of s.actors.values()) {
    const m = a.motion;
    let costume = assets.indexOf(a.asset);
    if (costume < 0) costume = assets.push(a.asset) - 1;
    actors.push({
      id: a.id,
      name: a.name,
      visible: a.visible,
      root: a.root,
      velocity: a.velocity,
      behavior: a.behavior,
      nextThink: a.nextThink,
      costume,
      goal: a.goal,
      mass: a.mass,
      quality: a.quality,
      yaw: a.yaw,
      revision: s.authority.claims.get(a.id)?.revision ?? 0,
      frozen: a.frozen,
      crouched: a.crouched,
      motion: m.state,
      movement: m.locomotion,
      clips: [...m.custom.values()],
      local: a.doll || a.frozen || a.limbs.states.size ? a.fit.local : undefined,
      doll: velocities(a),
      limbs: a.limbs.save(),
      stagger: a.stagger,
    });
  }
  const props: PropState[] = [];
  for (const p of s.props.values()) {
    defs.set(p.type, p.source);
    props.push({
      id: p.id,
      name: p.name,
      visible: p.visible,
      behavior: p.behavior,
      nextThink: p.nextThink,
      root: p.root,
      type: p.type,
      options: p.options(),
      velocity: p.velocity,
      angular: p.angular,
      cooldown: p.cooldown,
    });
  }
  const { intensity, duration, endless, affectActors, damage } = s.weapons;
  const scene: SceneState = {
    stage: s.stage.ref,
    lighting: s.env.lighting,
    seconds: s.seconds,
    speed: s.speed,
    paused: s.paused,
    gravity: s.gravity,
    actors,
    props,
    mounts: s.mounts.export(),
    joints: s.joints.export(),
    signals: [...s.circuit.wires.values()],
    pulses: s.circuit.queue,
    fields: [...s.fields.values()],
    cameras: cameraState(s.cameras),
    selected: s.selected,
    multi: [...s.multi],
    weapons: s.weapons.save(),
    effects: { intensity, duration, endless, affectActors, damage },
    tuning: s.tuning,
    mods: s.state,
  };
  return { assets, definitions: defs, stage: s.stage, scene: duplicate(scene) };
}
export function packScene(s: Session, name = s.title): SceneFile {
  check(s.actors.size, "Add a character before saving");
  const { scene, assets } = snapshot(s);
  return {
    format: "whatever-playground",
    version: 1,
    name,
    costumes: assets.map((a) => a.costume.recipe),
    scene,
  };
}
// The baker freezes appearance data for the lifetime of an asset. Reuse its
// normalized JSON for large costumes, including hand-painted textures.
export function serializeScene(s: Session, name = s.title): string {
  check(s.actors.size, "Add a character before saving");
  const { scene, assets } = snapshot(s);
  const header = JSON.stringify({ format: "whatever-playground", version: 1, name });
  return (
    header.slice(0, -1) +
    ',"costumes":[' +
    assets.map((a) => a.recipeText).join(",") +
    '],"scene":' +
    JSON.stringify(scene) +
    "}"
  );
}
export function restoreCamera(c: Cameras, state: CameraState) {
  c.use();
  c.free = state.free;
  c.shots = state.shots;
  c.use(state.current);
  c.follow = state.follow;
  c.path = state.path;
}
function restoreActor(s: Session, d: ActorState, asset: Asset) {
  const a = s.actor(asset, d.root.position, d.id);
  const c = s.authority.claims.get(d.id)!;
  c.revision = d.revision;
  a.name = d.name;
  a.quality = d.quality;
  a.goal = d.goal;
  a.visible = d.visible;
  a.behavior = d.behavior;
  a.nextThink = d.nextThink;
  if (a.mass !== d.mass) a.setMass(d.mass);
  a.place(d.root.position, angles(d.root.rotation));
  a.yaw = d.yaw;
  a.root = d.root;
  a.velocity = d.velocity;
  a.motion.state = d.motion;
  a.motion.locomotion = d.movement;
  a.motion.custom = new Map(d.clips.map((c) => [c.id, c]));
  for (const clip of d.clips) s.authority.reserve(clip.id);
  for (const p of d.motion.pins)
    check(a.fit.bones.has(p.anchor.joint), "Missing pinned joint " + p.anchor.joint);
  for (const t of [d.motion.hold, d.local])
    if (t)
      for (const k of a.fit.list) {
        // Older scenes predate the optional finger and toe links.
        if (!t[k] && a.fit.bones.get(k)?.digit) t[k] = duplicate(a.fit.rig.skeleton.rest[k]);
        check(t[k], "Missing joint " + k);
      }
  if (d.local) a.fit.begin(d.local, d.root);
  else a.animate(0);
  if (d.doll) {
    a.limp();
    for (const body of d.doll) {
      const e = a.doll!.bodies.get(body.joint);
      check(e, "Missing ragdoll joint");
      Physics.body(e).setLinearVelocity(body.velocity).setAngularVelocity(body.angular);
    }
  } else {
    a.setCrouch(d.crouched);
    a.limbs.restore(d.limbs);
    Physics.body(a.capsule).setLinearVelocity(d.velocity);
  }
  if (d.stagger) a.stagger = { ...d.stagger };
  if (d.frozen) a.freeze(true);
  return a;
}
export function stageDefinition(s: Session, ref: string) {
  const stage = ref === fallback.ref ? fallback : s.mod.shelf.stages.get(ref);
  check(stage, "Enable the pack for stage " + ref);
  return stage;
}
// A generator also allows large disk loads to yield between expensive mesh
// uploads. Undo uses an already validated in-memory snapshot synchronously.
export function* rebuild(s: Session, source: Snapshot, preserveView = false) {
  const d = duplicate(source.scene),
    c = s.cameras;
  const now = cameraState(c);
  const was = s.staging;
  s.staging = true;
  try {
    s.clear();
    s.setStage(source.stage, false);
    s.env.lighting = d.lighting;
    s.env.refresh();
    s.seconds = d.seconds;
    s.speed = d.speed;
    s.paused = d.paused;
    s.gravity = d.gravity;
    s.state = d.mods;
    Object.assign(s.tuning, d.tuning);
    Object.assign(s.weapons, d.effects);
    for (const item of d.actors) {
      restoreActor(s, item, source.assets[item.costume]);
      yield;
    }
    for (const item of d.props) {
      const p = s.spawn(
        item.type,
        item.root.position,
        angles(item.root.rotation),
        item.options,
        item.id,
        undefined,
        source.definitions.get(item.type),
      );
      p.behavior = item.behavior;
      p.nextThink = item.nextThink;
      p.cooldown = item.cooldown;
      p.name = item.name;
      p.visible = item.visible;
      p.root = item.root;
      p.velocity = item.velocity;
      p.angular = item.angular;
      Physics.body(p.body).teleport(p.position, { rotation: p.rotation });
      if (!p.frozen)
        Physics.body(p.body).setLinearVelocity(p.velocity).setAngularVelocity(p.angular);
      if (!p.visible || !s.onscreen) p.show(false);
      yield;
    }
    for (const link of d.mounts) {
      const both = s.mounts.connect(link, false);
      s.authority.reserve(both.id);
    }
    for (const { spec, id, enabled } of d.joints) {
      s.joints.add(spec, id, enabled);
      s.authority.reserve(id);
      yield;
    }
    for (const w of d.signals) {
      s.circuit.connect(w, w);
      s.authority.reserve(w.id);
    }
    s.circuit.queue = d.pulses;
    for (const f of d.fields) {
      s.fields.set(f.id, f);
      s.authority.reserve(f.id);
    }
    for (const g of d.weapons) {
      if (!s.mod.shelf.weapons.has(g.ref)) continue;
      const slot = s.weapons.equip(g.shooter, g.ref);
      if (slot)
        Object.assign(slot, {
          rounds: g.rounds,
          cooldown: g.cooldown,
          loading: g.loading,
          shots: g.shots,
        });
    }
    restoreCamera(c, d.cameras);
    for (const v of c.shots) s.authority.reserve(v.id);
    if (preserveView) {
      c.free = now.free;
      if (!now.current || c.shots.some((k) => k.id === now.current)) c.use(now.current);
      if (now.follow && s.actors.has(now.follow.id)) c.follow = now.follow;
    }
    s.choose(d.selected);
    for (const id of d.multi) if (s.objects.has(id)) s.multi.add(id);
    s.post(0);
    s.joints.update(0);
    s.clock(0);
  } finally {
    s.staging = was;
  }
}
export function restore(s: Session, snap: Snapshot, preserveView = false) {
  for (const _ of rebuild(s, snap, preserveView)) {
    /* warm assets */
  }
}
