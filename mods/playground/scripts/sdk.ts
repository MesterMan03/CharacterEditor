import {
  Engine,
  Message,
  Mods,
  type AnimationClip,
  type Point3,
  type Rotation4,
  type JsonValue,
} from "@whatever-engine/api";

// Public Playground protocol. The SDK runs in the importing VM. Publish plain
// definitions and keep code (including closures and custom state) in the mod.
// All lengths are metres, angles degrees, local forward +Z, time seconds.
export type Id = string;
export type Named = { id: string; name: string; description?: string };
export type Primitive = "box" | "ball" | "cylinder" | "ramp" | "capsule" | "ring";
export type Part = {
  shape: Primitive;
  size: Point3;
  color: string;
  position?: Point3;
  angles?: Point3;
  /** Omit the bounding primitive from rendering for multipart designs. */
  boundsOnly?: boolean;
};
export type ModelCollision = "auto" | "hull" | "primitive";
export type PropModel = {
  /** Self-contained GLB, glTF, OBJ or mesh JSON in this provider's VFS. */
  mesh: string;
  /** Optional named glTF scene. */
  scene?: string;
  /** Optional simpler collision model in the same model coordinates. */
  collider?: string;
  /** Auto uses triangles when fixed and a convex hull when moving. */
  collision?: ModelCollision;
};
/** Optional presentation in a player's first-person inventory. The preferred
 * slot is a suggestion for new players. A saved loadout always takes priority. */
export type ItemStyle = {
  slot?: number;
  icon?: string;
  color?: string;
  /** A short label under the icon. The inventory shows the full name. */
  label?: string;
  /** For click tools, an optional description of the alternate action. */
  secondary?: string;
};
export type InventoryItem = Named & { item?: ItemStyle | false };
export type Prop = InventoryItem &
  Part & {
    category?: string;
    model?: PropModel;
    parts?: Part[];
    mass?: number;
    bounce?: number;
    friction?: number;
    fixed?: boolean;
    device?:
      | "mirror"
      | "lamp"
      | "thruster"
      | "pad"
      | "plate"
      | "fan"
      | "magnet"
      | "conveyor"
      | "motor"
      | "balloon";
    power?: number;
  };
/** A model is fitted to the supplied dimensions. Color multiplies the imported
 * materials, and shape is used if a collision mesh is unavailable. */
export function modelProp(
  prop: Omit<Prop, "shape" | "color" | "model" | "parts" | "boundsOnly"> &
    Pick<Partial<Prop>, "shape" | "color"> &
    PropModel,
): Prop {
  const { mesh, scene, collider, collision, ...settings } = prop;
  return {
    shape: "box",
    color: "#ffffff",
    category: "Models",
    ...settings,
    model: { mesh, scene, collider, collision },
  };
}
/** Per-instance overrides. A plan uses the same dimensions, physics and finish
 * settings as the Build inspector. */
export type PropOptions = {
  fixed?: boolean;
  on?: boolean;
  size?: Point3;
  mass?: number;
  friction?: number;
  bounce?: number;
  power?: number;
  radius?: number;
  color?: string;
  shine?: number;
  gravity?: number;
  collide?: boolean;
  collision?: ModelCollision;
};
export type Placement = { prop: Id; at: Point3; angles?: Point3; fixed?: boolean };
/** Host-resolved hitscan. The local origin of parts is the hand grip. +Z
 * points out of the muzzle. Each trigger discharge counts at most once
 * per limb, including a fan of pellets and reflected rays. */
/** A single swept projectile. The host resolves direct hits and the radial
 * impulse. Speed, kick and power are measured in m/s, radius in metres. */
export type Projectile = {
  speed: number;
  radius: number;
  /** Peak change in speed at the centre, negative for an implosion. */
  power: number;
  /** Opposite the aim direction. Applied immediately, even in mid-air. */
  kick: number;
  /** Share of the radial impulse applied to the shooter. Defaults to 1. */
  self?: number;
  /** Optional visual in metres, nose at the origin and pointing along +Z. */
  parts?: Part[];
};
export type Weapon = InventoryItem & {
  color: string;
  parts: Part[];
  /** Camera-relative grip in metres (+Z forward, -X screen right). Palm
   * rotates the off hand from a vertical grip toward an underhand cradle.
   * Reload is the off hand destination in the weapon's local frame. */
  grip?: { rest: Point3; aim?: Point3; roll?: number; palm?: number; reload?: Point3 };
  muzzle: Point3;
  interval: number;
  magazine: number;
  reload: number;
  impulse: number;
  /** Number of hits on an individual limb to make it go limp. */
  hits: number;
  seconds: number;
  /** Head and torso hits fill one knockdown meter. Defaults are one
   * fewer head hit, the same torso count and the limb duration. */
  headHits?: number;
  torsoHits?: number;
  knockdownSeconds?: number;
  automatic?: boolean;
  /** Overrides hitscan. Use one pellet and zero bounces with this mode. */
  projectile?: Projectile;
  pellets?: number;
  spread?: number;
  bounces?: number;
  range?: number;
  recoil?: number;
  zoom?: number;
  /** Directional force is signed. A negative value pulls props inward. */
  lift?: number;
  support?: Point3;
};
export type Stage = Named & {
  ground: string;
  tile: string;
  sky: string;
  horizon: string;
  sun?: Point3;
  brightness?: number;
  size?: number;
  objects?: Placement[];
};
export type Clip = Named &
  Omit<AnimationClip, "sample"> & {
    mask?: string[];
    /** Interpret joint keys as rest-space deltas so they adapt to any fitted body. */
    relative?: boolean;
  };
export type BodyRegion = "all" | "upper" | "arms" | "legs" | "tail" | "head" | "left" | "right";
// An attachment is relative to the named fitted joint. Fraction selects a
// position along one link, offset is expressed in its local rest axes.
export type Attachment = { joint: string; fraction?: number; offset?: Point3 };
/** Target is in world space unless follow names an object. In that case
 * at is local to the object or socket. Pole and rotation are world-space. */
export type IKPin = {
  anchor: Attachment;
  at: Point3;
  rotation?: Rotation4;
  axes?: [boolean, boolean, boolean];
  pole?: Point3;
  weight: number;
  follow?: Id;
  socket?: string;
};
/** Orient the fitted hand in its owner's root frame while reaching a contact. */
export type HandGrip = { along: Point3; palm: Point3; curl?: number };
export type Lock = {
  carrier: Attachment;
  rider: Attachment;
  axes?: [boolean, boolean, boolean];
  rotation?: Point3;
  rotationAxes?: [boolean, boolean, boolean];
  position?: Point3;
  strength?: number;
  influence?: number;
  damping?: number;
  slack?: number;
  breakForce?: number;
  priority?: number;
  carrierGrip?: HandGrip;
  riderGrip?: HandGrip;
  carrierPole?: Point3;
  riderPole?: Point3;
};
export type Mount = {
  offset: Point3;
  angles?: Point3;
  locks: Lock[];
  /** Optional custom pivots. The default joins the fitted root frames. */
  carrierRoot?: Attachment;
  riderRoot?: Attachment;
  /** Inherit the carrier pivot's rotation, including its animated twist. */
  followRotation?: boolean;
  // Relative to fitted height of the carrier if set. Free pairs walk independently.
  relative?: boolean;
  free?: boolean;
  /** Root-space directions, applied before contact IK. Explicit joint rotations take priority. */
  carrierAim?: Record<string, Point3>;
  riderAim?: Record<string, Point3>;
  carrierPose?: Record<string, Point3>;
  riderPose?: Record<string, Point3>;
};
export type MountPreset = Named & Mount;
export type Scenario = Named & {
  stage?: Id;
  action: "dance" | "turn" | "fall" | "wave" | "jump" | "orbit" | "kick" | "parade" | "float";
  animation?: Id;
  duration?: number;
  props?: Placement[];
};
export type Field =
  | { key: string; name: string; min: number; max: number; step?: number; value: number }
  | { key: string; name: string; value: boolean }
  | { key: string; name: string; options: string[]; value: string };
export type Settings = Record<string, string | number | boolean>;
export type Tool = InventoryItem & {
  category?: string;
  hint?: string;
  settings?: Field[];
  target?: "any" | "actor" | "prop" | "surface" | "self";
  // A persistent tool can request drag events while the button is down.
  continuous?: boolean;
  /** Opt a single-click tool into network play. The host must also allow
   * guest building. Hits, angle and settings are resolved on the host. */
  guest?: boolean;
};
export type ConstraintKind =
  "weld" | "rope" | "spring" | "hinge" | "slider" | "ball" | "winch" | "motor" | "nocollide";
export type JointSettings = {
  kind: ConstraintKind;
  a: Id;
  b: Id;
  localA?: Point3;
  localB?: Point3;
  length?: number;
  stiffness?: number;
  damping?: number;
  speed?: number;
  force?: number;
  breakForce?: number;
  axis?: Point3;
  contacts?: boolean;
};
export type Motion =
  | "idle"
  | "wave"
  | "dance"
  | "walk"
  | "run"
  | "crouch"
  | "sit"
  | "jump"
  | "punch"
  | "kick"
  | "float"
  | "bow"
  | "cheer"
  | "fall"
  | "point"
  | "rest";
export type SignalAction =
  "activate" | "ragdoll" | "recover" | "release" | "jump" | "dance" | "blast" | "launch" | "camera";
export type Wire = {
  source: Id;
  target: Id;
  action: SignalAction;
  delay?: number;
  threshold?: number;
  event?: "press" | "touch" | "impact" | "timer";
};
export type CircuitGate = "every" | "once" | "alternate" | "powered" | "off";
export type ForceField = {
  attach: Id;
  mode: "lift" | "wind" | "vortex" | "float" | "attract" | "repel";
  radius: number;
  strength: number;
  axis?: Point3;
  enabled?: boolean;
  falloff?: boolean;
};
/** Part IDs are unique inside the plan. Links, signals and fields can
 * only address these parts. Each stamp assigns fresh session IDs. */
export type Plan = {
  parts: Array<{
    id: Id;
    prop: Id;
    at: Point3;
    name?: string;
    angles?: Point3;
    behavior?: Id;
    options?: PropOptions;
  }>;
  joints?: Array<JointSettings & { enabled?: boolean }>;
  signals?: Array<
    Wire & { gate?: CircuitGate; interval?: number; cooldown?: number; enabled?: boolean }
  >;
  fields?: ForceField[];
};
export type Blueprint = InventoryItem & Plan;
// These are intentions sent to the session owner. IDs are stable scene IDs,
// never engine entity handles or player-supplied array positions.
export type Command =
  | { op: "equip"; shooter?: Id; weapon?: Id }
  | { op: "reload"; shooter?: Id }
  | { op: "fire"; shooter?: Id; origin: Point3; direction: Point3; aim?: boolean }
  | { op: "limb"; id: Id; joint: string; seconds: number; vector?: Point3; at?: Point3 }
  | {
      op: "spawn";
      prop: Id;
      at: Point3;
      angles?: Point3;
      fixed?: boolean;
      velocity?: Point3;
      options?: PropOptions;
      behavior?: Id;
    }
  | { op: "build"; plan: Id | Plan; at: Point3; yaw?: number; tag?: Id }
  | { op: "clone" | "remove" | "recover" | "activate" | "ragdoll"; id: Id }
  | { op: "unmount"; id: Id; pair?: Id }
  | { op: "freeze"; id: Id; enabled: boolean }
  /** Absolute prop dimensions in metres. Optional centre lets a tool preserve the base. */
  | { op: "resize"; id: Id; size: Point3; at?: Point3 }
  | { op: "move"; id: Id; at: Point3; angles?: Point3 }
  | { op: "paint"; id: Id; color: string }
  | { op: "impulse"; id: Id; vector: Point3; at?: Point3; joint?: string }
  | {
      op: "animate";
      id: Id;
      clip: Id;
      speed?: number;
      loop?: boolean;
      layer?: boolean;
      weight?: number;
      region?: BodyRegion;
      fade?: number;
      time?: number;
      playing?: boolean;
    }
  | { op: "pose"; id: Id; rotations: Record<string, Point3>; weight?: number }
  /** Omit index to append a pin. Omit pin to remove the indexed pin. */
  | { op: "pin"; id: Id; index?: number; pin?: IKPin }
  | { op: "direct"; id: Id; mode: "look" | "follow" | "walk" | "stop"; target?: Id; at?: Point3 }
  | {
      op: "mount";
      carrier: Id;
      rider: Id;
      preset: Id | Mount;
      /** Edits compare both the pair ID and the revision that was previewed. */
      replace?: { pair: Id; revision: number };
    }
  | { op: "link"; joint: JointSettings }
  | { op: "wire"; wire: Wire }
  | { op: "blast"; at: Point3; power: number; radius: number }
  | { op: "gravity"; vector: Point3 }
  | { op: "clock"; speed: number }
  | { op: "say"; text: string }
  | { op: "camera"; at: Point3; yaw: number; pitch: number; fov?: number }
  | { op: "count"; key: string; by: number }
  | { op: "set"; key: string; value: JsonValue };
export type Subject = {
  id: Id;
  name: string;
  kind: "actor" | "prop";
  at: Point3;
  rotation: Rotation4;
  owner: Id;
  velocity: Point3;
  mass: number;
  fixed: boolean;
  powered?: boolean;
  size?: Point3;
  behavior?: Id;
  revision?: number;
  type: Id;
  state: string;
  disabled?: { limb: string; remaining: number }[];
  stagger?: { zone: "Head" | "Torso" | "Legs"; damage: number; remaining: number };
  weapon?: Id;
  controller?: Id;
  pins?: number;
};
export type View = {
  session: Id;
  tick: number;
  seconds: number;
  player: Id;
  objects: Subject[];
  mounts?: { id: Id; carrier: Id; rider: Id; revision: number; preset: Id; broken: number[] }[];
  possessed?: Id;
  selected?: Id;
};
export type InputHit = {
  /** First-person item context, absent on freecam tool events. */
  slot?: number;
  secondary?: boolean;
  /** Acting character for a first-person tool, assigned by the host. */
  actor?: Id;
  at: Point3;
  normal: Point3;
  direction: Point3;
  id?: Id;
  joint?: string;
  anchor?: Attachment;
};
export type Event =
  | { kind: "built"; plan?: Id; tag?: Id; provider?: Id; parts: Record<string, Id> }
  | { kind: "marker"; id: Id; clip: string; layer: boolean; name: string; time: number }
  | { kind: "shot"; weapon: Id; shooter?: Id; origin: Point3; direction: Point3; hits: InputHit[] }
  | { kind: "detonate"; weapon: Id; shooter?: Id; at: Point3; radius: number; hit?: InputHit }
  | { kind: "reload"; weapon: Id; shooter?: Id }
  | { kind: "limb"; id: Id; limb: string; remaining: number }
  | { kind: "knockdown"; id: Id; zone: "Head" | "Torso" | "Legs"; remaining: number }
  | { kind: "appearance"; id: Id; revision: number }
  | { kind: "use" | "drag" | "release"; tool: Id; settings: Settings; hit: InputHit }
  | { kind: "think"; behavior: Id; settings: Settings; id: Id }
  | { kind: "spawn" | "remove" | "recover" | "ragdoll" | "activate" | "unmount"; id: Id }
  | { kind: "mount"; carrier: Id; rider: Id; pair?: Id; revision?: number }
  | { kind: "impact"; a: Id; b: Id; force: number }
  | { kind: "start" | "stop" | "tick" }
  | { kind: "camera"; name: string };
export type Behavior = Named & {
  /** Restrict script attachment to valid objects. Omit for all. */
  target?: "actor" | "prop" | "dynamic";
  interval?: number;
  settings?: Field[];
};
/** A small readout of one of this mod's scene state keys. Missing, null
 * and non-scalar values are hidden. A number and max also draw a progress bar. */
export type Readout = Named & { key: string; color?: string; max?: number; unit?: string };
export type Pack = {
  readouts?: Readout[];
  tools?: Tool[];
  weapons?: Weapon[];
  props?: Prop[];
  blueprints?: Blueprint[];
  stages?: Stage[];
  animations?: Clip[];
  mounts?: MountPreset[];
  scenarios?: Scenario[];
  behaviors?: Behavior[];
  settings?: Field[];
  events?: Event["kind"][];
  /** Deliver ticks only while this mod has a non-null scene value for the key.
   * Useful for games that sleep until a player starts a round. */
  tickWhile?: string;
};
export type Context = {
  event: Event;
  view: View;
  settings: Settings;
  state: Record<string, JsonValue>;
  // One dispatch is one event response and one undo group for construction.
  dispatch: (...commands: Command[]) => void;
};
/** Cosmetic weapon event on both the simulation host and visiting clients.
 * Only the weapon's own provider receives a cue. No commands are returned. */
export type WeaponCue = { kind: "shot" | "reload" | "detonate"; weapon: Id; shooter?: Id };
type CueListener = (cue: WeaponCue, settings: Settings) => void;
const cueListeners = new Set<CueListener>();
export function onWeaponCue(fn: CueListener) {
  cueListeners.add(fn);
  return () => cueListeners.delete(fn);
}
type Listener = (context: Context) => void;
const protocol = "playground:1";
const host = "editor";
const subscribers = new Set<string>();
const listeners = new Set<Listener>();
let local: Pack = {};
function notify(id: string, kind: string, data: unknown) {
  Message.notify(id, { topic: protocol, kind, data: JSON.stringify(data) });
}
function publish(id: string) {
  notify(id, "pack", local);
}
function envelope(message: JsonValue) {
  if (
    !message ||
    typeof message !== "object" ||
    Array.isArray(message) ||
    message.topic !== protocol ||
    typeof message.data !== "string"
  )
    return;
  return { kind: message.kind, data: message.data };
}
// Top-level subscriptions capture early requests even if the publisher
// registers later during init. Forward only events addressed by the host.
Message.onNotification(({ message, sourceModId }) => {
  if (sourceModId !== host) return;
  const m = envelope(message);
  if (!m) return;
  if (m.kind === "subscribe") {
    subscribers.add(host);
    publish(host);
    return;
  }
  if (m.kind === "unsubscribe") {
    subscribers.delete(host);
    return;
  }
  if (!subscribers.has(host)) return;
  if (m.kind === "cue") {
    const { cue, settings } = JSON.parse(m.data) as { cue: WeaponCue; settings: Settings };
    for (const fn of cueListeners) {
      try {
        fn(cue, settings);
      } catch (e) {
        Engine.log("warn", "Playground weapon cue failed: " + String(e));
      }
    }
    return;
  }
  if (m.kind !== "event") return;
  const context = JSON.parse(m.data) as Omit<Context, "dispatch">;
  const { session, tick } = context.view;
  // Simulation-driven prop animation must not push an undo entry on every
  // update. Construction and user-initiated changes still have normal history.
  const simulation = context.event.kind === "tick" || context.event.kind === "think";
  const dispatch = (...commands: Command[]) =>
    notify(host, "commands", { session, tick, commands, simulation });
  for (const fn of listeners) {
    try {
      fn({ ...context, dispatch });
    } catch (e) {
      Engine.log("warn", "Playground extension failed: " + String(e));
    }
  }
});
/** Replace this provider's entire pack. Local IDs are qualified by the receiver. */
export function registerPack(pack: Pack) {
  local = JSON.parse(JSON.stringify(pack));
  for (const id of subscribers) publish(id);
}
export function onPlayground(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function registerTool(tool: Tool, use: Listener) {
  const next = (local.tools ?? []).filter((t) => t.id !== tool.id);
  registerPack({ ...local, tools: [...next, tool] });
  return onPlayground((ctx) => {
    const e = ctx.event;
    if ((e.kind === "use" || e.kind === "drag" || e.kind === "release") && e.tool === tool.id)
      use(ctx);
  });
}
/** Add a click item to the inventory and the freecam tool palette. The
 * provider must opt in to remote use with guest: true. */
export function registerItem(
  item: Omit<Tool, "continuous" | "item"> & { item?: ItemStyle },
  use: Listener,
) {
  return registerTool({ ...item, continuous: false }, use);
}
/** Register a behavior with its own handler without replacing existing tools. */
export function registerBehavior(behavior: Behavior, think: Listener) {
  const next = (local.behaviors ?? []).filter((t) => t.id !== behavior.id);
  registerPack({ ...local, behaviors: [...next, behavior] });
  return onPlayground((ctx) => {
    const e = ctx.event;
    if (e.kind === "think" && e.behavior === behavior.id) think(ctx);
  });
}
/** Startable, scene-backed games. A tool owns only its stamped parts, even
 * after a save, an undo or a host character edit. All clocks are simulation
 * seconds. Only the host runs the game and sends the visible readouts. */
export type Round = {
  parts: Record<string, string>;
  started: number;
  until: number;
  origin: Point3;
  scores: Record<string, number>;
  names: Record<string, string>;
  data: Record<string, JsonValue>;
};
export type RoundContext = Context & {
  round: Round;
  actors: Subject[];
  left: number;
  object: (key: string) => Subject | undefined;
  send: (...commands: Command[]) => void;
  label: (actor: Subject) => string;
  points: (actor: Subject, amount?: number) => void;
  hint: (text: string) => void;
  finish: () => void;
};
export function registerActivity(activity: {
  provider: string;
  tool: Tool;
  plan: Plan;
  color: string;
  duration: number;
  /** Optional event subscriptions in addition to the game clock. */
  events?: Event["kind"][];
  play: (context: RoundContext) => void;
}) {
  const { provider, tool, plan, duration, color } = activity;
  const tag = provider + ":" + tool.id;
  // Each activity is a separate mod and can be disabled or replaced independently.
  registerPack({
    ...local,
    events: [...new Set<Event["kind"]>(["built", "tick", ...(activity.events ?? [])])],
    tickWhile: "active",
    readouts: [
      ...(local.readouts ?? []),
      { id: "timer", key: "clock", name: tool.name, color, unit: " s", max: duration },
      { id: "rule", key: "action", name: "Now", color },
      { id: "standings", key: "table", name: "Score", color: "#ffdc88" },
    ],
  });
  const set = (key: string, value: JsonValue): Command => ({ op: "set", key, value });
  const get = (ctx: Context) => ctx.state.round as Round | undefined;
  const clean = (ctx: Context, round: Round): Command[] =>
    Object.entries(round.parts).flatMap(([key, id]) => {
      const ref = plan.parts.find((p) => p.id === key)?.prop;
      return ref &&
        ctx.view.objects.some(
          (o) =>
            o.kind === "prop" &&
            o.id === id &&
            o.type === (ref.includes(":") ? ref : provider + ":" + ref),
        )
        ? [{ op: "remove" as const, id }]
        : [];
    });
  const stop = (ctx: Context, r: Round) => [
    ...clean(ctx, r),
    set("round", null),
    set("active", null),
    set("clock", null),
  ];
  registerItem(
    {
      ...tool,
      guest: false,
      category: tool.category ?? "Games",
      item: { color, ...(tool.item || {}), secondary: "End round" },
    },
    (ctx) => {
      if (ctx.event.kind !== "use") return;
      const r = get(ctx);
      if (r) {
        ctx.dispatch(...stop(ctx, r), set("action", null), set("table", null), {
          op: "say",
          text: tool.name + " ended",
        });
      } else if (!ctx.event.hit.secondary) {
        ctx.dispatch(
          set("drop", ctx.event.hit.at),
          { op: "build", plan, at: ctx.event.hit.at, tag },
          set("action", "Get ready!"),
          set("table", null),
        );
      } else ctx.dispatch(set("active", null), set("action", null), set("table", null));
    },
  );
  return onPlayground((ctx) => {
    const { event: e, view: v, state } = ctx;
    let r = get(ctx);
    if (e.kind === "built") {
      if (e.provider !== provider || e.tag !== tag || !Array.isArray(state.drop)) return;
      r = {
        parts: e.parts,
        origin: state.drop as Point3,
        started: v.seconds,
        until: v.seconds + duration,
        scores: {},
        names: {},
        data: {},
      };
    }
    // Retire finished scoreboards, then unsubscribe from the game clock.
    // The deadline follows pause, slow motion and saved scene time.
    if (!r && e.kind === "tick" && typeof state.active === "number" && v.seconds >= state.active) {
      ctx.dispatch(set("active", null), set("action", null), set("table", null));
      return;
    }
    if (!r || e.kind === "use" || e.kind === "drag" || e.kind === "release") return;
    const round = r;
    const queue: Command[] = [];
    const left = Math.max(0, round.until - v.seconds);
    const object = (key: string) =>
      v.objects.find((o) => o.id === round.parts[key] && o.kind === "prop");
    const people = v.objects.filter((o) => o.kind === "actor");
    const drivers = people.filter((o) => o.controller || o.id === v.possessed);
    const actors = drivers.length ? drivers : people.slice(0, 1);
    const label = (a: Subject) => {
      const name = a.name.trim().slice(0, 10) || "Player";
      return people.some((o) => o !== a && o.name === a.name)
        ? name + " " + (people.indexOf(a) + 1)
        : name;
    };
    let ended = !left || plan.parts.some((p) => !object(p.id));
    const before = JSON.stringify(round);
    if (!ended)
      activity.play({
        ...ctx,
        round,
        actors,
        left,
        object,
        label,
        send: (...cs) => queue.push(...cs),
        points: (a, amount = 1) => {
          round.names[a.id] = label(a);
          round.scores[a.id] = (round.scores[a.id] ?? 0) + amount;
        },
        hint: (text) => {
          if (text !== state.action) queue.push(set("action", text));
        },
        finish: () => {
          ended = true;
        },
      });
    const leaders = Object.keys(round.scores).sort((a, b) => round.scores[b] - round.scores[a]);
    const table =
      leaders
        .slice(0, 4)
        .map((id) => round.names[id] + " " + round.scores[id])
        .join("   ·   ") || "No points yet";
    if (table !== state.table) queue.push(set("table", table));
    if (ended) {
      const first = leaders[0];
      const tied = leaders.length > 1 && round.scores[first] === round.scores[leaders[1]];
      queue.push(
        ...stop(ctx, round),
        set("active", v.seconds + 7),
        set("action", !first ? "Round over" : tied ? "Draw!" : round.names[first] + " wins!"),
      );
    } else {
      if (e.kind === "built") queue.push(set("active", true));
      if (state.clock !== Math.ceil(left)) queue.push(set("clock", Math.ceil(left)));
      if (e.kind === "built" || JSON.stringify(round) !== before) queue.push(set("round", round));
    }
    if (queue.length) ctx.dispatch(...queue);
  });
}
export type Response = { session: Id; tick: number; commands: Command[]; simulation?: boolean };
/** Host entry. Each VM receives only the data the host sends to that VM. */
export function playgroundHost(
  receive: (provider: string, pack: Pack) => void,
  commands: (provider: string, response: Response) => void,
) {
  const providers = Mods.all()
    .filter(
      (m) =>
        Object.hasOwn(m.dependencies, "playground") &&
        m.id !== host &&
        (m.script?.client || m.script?.entry),
    )
    .map((m) => m.id);
  const close = Message.onNotification(({ message, sourceModId: id }) => {
    if (!providers.includes(id)) return;
    try {
      const m = envelope(message);
      if (!m) return;
      if (m.kind === "pack") receive(id, JSON.parse(m.data));
      if (m.kind === "commands") commands(id, JSON.parse(m.data));
    } catch (e) {
      Engine.log("warn", "Playground ignored " + id + " message: " + String(e));
    }
  });
  for (const id of providers) notify(id, "subscribe", null);
  return {
    providers,
    cue(id: string, cue: WeaponCue, settings: Settings) {
      if (providers.includes(id)) notify(id, "cue", { cue, settings });
    },
    send(id: string, context: Omit<Context, "dispatch">) {
      if (providers.includes(id)) notify(id, "event", context);
    },
    close() {
      close();
      for (const id of providers) notify(id, "unsubscribe", null);
    },
  };
}
