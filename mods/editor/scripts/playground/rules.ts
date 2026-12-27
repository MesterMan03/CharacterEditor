import type {
  Plan,
  PropOptions,
  Attachment,
  Lock,
  Mount,
  Command,
  JointSettings,
  Wire,
} from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";

export function check(value: unknown, reason: string): asserts value {
  if (!value) throw Error(reason);
}
export const number = (x: unknown, min: number, max: number) =>
  typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
export const fallLimit = -60;
export function vector(p: unknown, bound = 10000): p is Point3 {
  return Array.isArray(p) && p.length === 3 && p.every((n) => number(n, -bound, bound));
}
export const localKey = (x: unknown): x is string =>
  typeof x === "string" && /^[a-z][a-z0-9_-]{0,47}$/.test(x);
export const key = (x: unknown): x is string =>
  typeof x === "string" && /^[A-Za-z0-9_-]{1,64}(:[A-Za-z0-9_-]{1,64})?$/.test(x);
export const named = (x: unknown): x is string =>
  typeof x === "string" && !!x.trim() && x.length <= 96;
export const qualified = (sender: string, id: string) =>
  id.includes(":") ? id : sender + ":" + id;
export const jointKey = (x: unknown): x is string =>
  typeof x === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}(\.\d{1,2})?$/.test(x);
// The GPU palette has 128 matrices. A full rig has 56 cage links and
// two links per digit, including asymmetrical paws and thumbs.
export const maxJoints = 128;
export const arm = (name: string) => /^(arm|forearm|hand|thumb|finger\d+)[LR](\.|$)/.test(name);
export const leg = (name: string) => /^(thigh|shin|foot|toe\d+)[LR](\.|$)/.test(name);
const optional = (a: unknown, min: number, max: number) => a === undefined || number(a, min, max);
const flag = (a: unknown) => a === undefined || typeof a === "boolean";
const mask = (a: unknown) =>
  a === undefined || (Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === "boolean"));
const axis = (p: unknown, bound = 10) => p === undefined || vector(p, bound);
export function checkAttachment(a: Attachment, carrier = false) {
  check(
    a && jointKey(a.joint) && optional(a.fraction, 0, 1) && axis(a.offset, 3),
    "Invalid attachment",
  );
  if (carrier) check(!leg(a.joint), "Carrier legs are reserved for walking");
}
export function checkPin(p: import("@mods/playground").IKPin) {
  checkAttachment(p.anchor);
  const q = p.rotation;
  check(
    vector(p.at, 1e5) &&
      number(p.weight, 0, 1) &&
      axis(p.pole, 1e5) &&
      mask(p.axes) &&
      (p.follow === undefined || key(p.follow)) &&
      (p.socket === undefined || (!!p.follow && jointKey(p.socket))) &&
      (q === undefined ||
        (Array.isArray(q) &&
          q.length === 4 &&
          q.every((n) => number(n, -1.01, 1.01)) &&
          Math.abs(Math.hypot(...q) - 1) < 0.01)),
    "Invalid pose pin",
  );
}
export function checkLock(l: Lock) {
  checkAttachment(l.carrier, true);
  checkAttachment(l.rider);
  for (const g of [l.carrierGrip, l.riderGrip])
    if (g)
      check(
        vector(g.along, 10) &&
          vector(g.palm, 10) &&
          Math.hypot(...g.along) > 0.001 &&
          Math.hypot(...g.palm) > 0.001 &&
          optional(g.curl, 0, 1),
        "Invalid hand grip",
      );
  check(
    mask(l.axes) &&
      mask(l.rotationAxes) &&
      axis(l.rotation, 360) &&
      axis(l.position, 5) &&
      axis(l.carrierPole) &&
      axis(l.riderPole),
    "Invalid lock axes",
  );
  check(
    optional(l.strength, 0, 1) &&
      optional(l.influence, 0, 1) &&
      optional(l.damping, 0, 1) &&
      optional(l.slack, 0, 4) &&
      optional(l.priority, 0, 100) &&
      optional(l.breakForce, 0, 100000),
    "Invalid lock settings",
  );
}
export function checkMount(m: Mount) {
  check(
    m &&
      vector(m.offset, 8) &&
      axis(m.angles, 360) &&
      Array.isArray(m.locks) &&
      m.locks.length <= 32 &&
      flag(m.relative) &&
      flag(m.free),
    "Invalid mount",
  );
  if (m.carrierRoot) checkAttachment(m.carrierRoot, true);
  if (m.riderRoot) checkAttachment(m.riderRoot);
  check(flag(m.followRotation), "Invalid pivot setting");
  for (const l of m.locks) checkLock(l);
  for (const pose of [m.riderPose, m.carrierPose, m.riderAim, m.carrierAim])
    if (pose)
      for (const [name, v] of Object.entries(pose)) {
        check(jointKey(name) && vector(v, 360), "Invalid mounting pose");
        if (pose === m.carrierAim || pose === m.riderAim)
          check(Math.hypot(...v) > 0.001, "Choose a limb direction");
        if (pose === m.carrierPose || pose === m.carrierAim)
          check(!leg(name), "Carrier legs are reserved for walking");
      }
}
export const connections = [
  "weld",
  "rope",
  "spring",
  "hinge",
  "slider",
  "ball",
  "winch",
  "motor",
  "nocollide",
] as const;
export const actions = [
  "activate",
  "ragdoll",
  "recover",
  "release",
  "jump",
  "dance",
  "blast",
  "launch",
  "camera",
] as const;
export function checkJoint(j: JointSettings) {
  check(
    j && key(j.a) && key(j.b) && j.a !== j.b && connections.includes(j.kind),
    "Choose two different objects",
  );
  check(
    axis(j.localA, 80) &&
      axis(j.localB, 80) &&
      axis(j.axis, 1) &&
      (!j.axis || Math.hypot(...j.axis) > 0.001) &&
      flag(j.contacts),
    "Invalid joint anchors",
  );
  check(
    optional(j.length, 0.001, 500) &&
      optional(j.stiffness, 0, 100000) &&
      optional(j.damping, 0, 10000) &&
      optional(j.speed, -100, 100) &&
      optional(j.force, 0, 100000) &&
      optional(j.breakForce, 0, 100000),
    "Invalid joint parameters",
  );
}
export function checkWire(w: Wire) {
  check(
    w &&
      key(w.source) &&
      key(w.target) &&
      actions.includes(w.action) &&
      optional(w.delay, 0, 600) &&
      optional(w.threshold, 0, 1000000) &&
      (w.event === undefined || ["press", "touch", "impact", "timer"].includes(w.event)),
    "Invalid connection",
  );
}

export function checkPropOptions(a: PropOptions) {
  check(
    a &&
      typeof a === "object" &&
      !Array.isArray(a) &&
      (a.size === undefined || (vector(a.size, 100) && a.size.every((n) => n >= 0.005))) &&
      (a.color === undefined ||
        (typeof a.color === "string" && /^#[a-fA-F0-9]{6}$/.test(a.color))) &&
      optional(a.bounce, 0, 3) &&
      optional(a.friction, 0, 20) &&
      optional(a.mass, 0.01, 10000) &&
      optional(a.shine, 0, 1) &&
      optional(a.gravity, -50, 50) &&
      optional(a.power, -2000, 2000) &&
      optional(a.radius, 0.02, 500) &&
      flag(a.fixed) &&
      flag(a.on) &&
      (a.collision === undefined || ["auto", "hull", "primitive"].includes(a.collision)) &&
      flag(a.collide),
    "Invalid prop settings",
  );
}
export function checkPlan(p: Plan) {
  check(
    p &&
      Array.isArray(p.parts) &&
      p.parts.length &&
      p.parts.length <= 128 &&
      [p.joints, p.signals, p.fields].every(
        (v) => v === undefined || (Array.isArray(v) && v.length <= 256),
      ),
    "Invalid plan size",
  );
  const ids = new Set<string>();
  for (const part of p.parts) {
    check(
      part &&
        localKey(part.id) &&
        !ids.has(part.id) &&
        key(part.prop) &&
        vector(part.at, 500) &&
        axis(part.angles, 3600) &&
        (part.name === undefined || named(part.name)) &&
        (part.behavior === undefined || key(part.behavior)),
      "Invalid or duplicate part in plan",
    );
    if (part.options !== undefined) checkPropOptions(part.options);
    ids.add(part.id);
  }
  for (const j of p.joints ?? []) {
    checkJoint(j);
    check(ids.has(j.a) && ids.has(j.b) && flag(j.enabled), "Unknown part in plan joint");
  }
  for (const w of p.signals ?? []) {
    checkWire(w);
    check(
      ids.has(w.source) &&
        ids.has(w.target) &&
        optional(w.interval, 0.01, 3600) &&
        optional(w.cooldown, 0, 3600) &&
        flag(w.enabled) &&
        (w.gate === undefined || ["every", "once", "alternate", "powered", "off"].includes(w.gate)),
      "Invalid plan signal",
    );
  }
  for (const f of p.fields ?? []) {
    check(
      f &&
        ids.has(f.attach) &&
        axis(f.axis, 1e4) &&
        number(f.strength, -1000, 1000) &&
        number(f.radius, 0.01, 500) &&
        flag(f.enabled) &&
        flag(f.falloff) &&
        ["lift", "wind", "float", "vortex", "attract", "repel"].includes(f.mode),
      "Invalid plan field",
    );
  }
}

// These checks also apply when the sender is a local mod. Caller/controller
// identity comes from the transport, never from a command's JSON fields.
export function checkCommand(c: Command) {
  check(c && typeof c === "object", "Expected a command");
  if ("id" in c) check(key(c.id), "Invalid scene ID");
  switch (c.op) {
    case "limb":
      check(
        key(c.id) &&
          jointKey(c.joint) &&
          number(c.seconds, 0, 60) &&
          axis(c.at, 10000) &&
          axis(c.vector, 100),
        "Invalid limb effect",
      );
      break;
    case "equip":
    case "fire":
    case "reload":
      check(c.shooter === undefined || key(c.shooter), "Invalid shooter");
      if (c.op === "equip") check(c.weapon === undefined || key(c.weapon), "Invalid weapon");
      if (c.op === "fire")
        check(
          vector(c.origin) &&
            vector(c.direction, 1.001) &&
            Math.abs(Math.hypot(...c.direction) - 1) < 0.001 &&
            flag(c.aim),
          "Invalid aim",
        );
      break;
    case "build":
      check(
        vector(c.at) && optional(c.yaw, -36000, 36000) && (c.tag === undefined || key(c.tag)),
        "Invalid plan placement",
      );
      if (typeof c.plan === "string") check(key(c.plan), "Invalid plan ID");
      else checkPlan(c.plan);
      break;
    case "spawn":
      if (c.options !== undefined) checkPropOptions(c.options);
      check(c.behavior === undefined || key(c.behavior), "Invalid behavior");
      check(
        key(c.prop) &&
          vector(c.at) &&
          axis(c.angles, 3600) &&
          axis(c.velocity, 150) &&
          flag(c.fixed),
        "Invalid prop",
      );
      break;
    case "paint":
      check(
        key(c.id) && typeof c.color === "string" && /^#[a-fA-F0-9]{6}$/.test(c.color),
        "Invalid prop paint",
      );
      break;
    case "resize":
      check(
        key(c.id) && vector(c.size, 100) && c.size.every((n) => n >= 0.005) && axis(c.at, 10000),
        "Invalid prop dimensions",
      );
      break;
    case "move":
      check(vector(c.at) && axis(c.angles, 3600), "Invalid transform");
      break;
    case "freeze":
      check(typeof c.enabled === "boolean", "Invalid freeze command");
      break;
    case "impulse":
      check(
        vector(c.vector, 50000) && axis(c.at, 10000) && (!c.joint || jointKey(c.joint)),
        "Invalid impulse",
      );
      break;
    case "pose":
      check(
        key(c.id) &&
          c.rotations &&
          typeof c.rotations === "object" &&
          !Array.isArray(c.rotations) &&
          Object.keys(c.rotations).length <= maxJoints &&
          optional(c.weight, 0, 1),
        "Invalid pose",
      );
      for (const [k, v] of Object.entries(c.rotations))
        check(jointKey(k) && vector(v, 3600), "Invalid joint angles");
      break;
    case "pin":
      check(
        key(c.id) &&
          (c.index === undefined || (Number.isInteger(c.index) && number(c.index, 0, 127))) &&
          (c.pin !== undefined || c.index !== undefined),
        "Invalid pin operation",
      );
      if (c.pin !== undefined) checkPin(c.pin);
      break;
    case "animate":
      check(
        key(c.clip) &&
          optional(c.speed, -10, 10) &&
          flag(c.loop) &&
          flag(c.layer) &&
          flag(c.playing) &&
          optional(c.time, 0, 3600) &&
          optional(c.weight, 0, 1) &&
          optional(c.fade, 0, 8) &&
          (c.region === undefined ||
            ["all", "upper", "arms", "legs", "tail", "head", "left", "right"].includes(c.region)),
        "Invalid animation",
      );
      break;
    case "direct":
      check(
        ["look", "follow", "walk", "stop"].includes(c.mode) &&
          (!c.target || key(c.target)) &&
          axis(c.at, 10000),
        "Invalid behavior",
      );
      break;
    case "mount":
      check(key(c.carrier) && key(c.rider) && c.carrier !== c.rider, "Choose a different rider");
      if (c.replace !== undefined)
        check(
          c.replace &&
            key(c.replace.pair) &&
            Number.isSafeInteger(c.replace.revision) &&
            c.replace.revision >= 0,
          "Invalid mount revision",
        );
      if (typeof c.preset === "string") check(key(c.preset), "Invalid mount preset");
      else checkMount(c.preset);
      break;
    case "unmount":
      check(c.pair === undefined || key(c.pair), "Invalid mount ID");
      break;
    case "link":
      checkJoint(c.joint);
      break;
    case "wire":
      checkWire(c.wire);
      break;
    case "blast":
      check(
        vector(c.at) && number(c.power, -1000, 1000) && number(c.radius, 0.01, 100),
        "Invalid blast",
      );
      break;
    case "clock":
      check(number(c.speed, 0, 3), "Invalid time scale");
      break;
    case "gravity":
      check(vector(c.vector, 100), "Invalid gravity");
      break;
    case "say":
      check(typeof c.text === "string" && c.text.length <= 240, "Invalid message");
      break;
    case "camera":
      check(
        vector(c.at) &&
          number(c.yaw, -36000, 36000) &&
          number(c.pitch, -90, 90) &&
          optional(c.fov, 12, 135),
        "Invalid camera",
      );
      break;
    case "count":
      check(localKey(c.key) && number(c.by, -1e9, 1e9), "Invalid counter change");
      break;
    case "set":
      check(localKey(c.key) && JSON.stringify(c.value).length <= 16384, "Invalid mod data");
      break;
    case "clone":
    case "remove":
    case "recover":
    case "activate":
    case "ragdoll":
      break;
    default:
      throw Error("Unknown playground command");
  }
  if (
    [
      "clone",
      "remove",
      "recover",
      "unmount",
      "activate",
      "ragdoll",
      "move",
      "freeze",
      "impulse",
      "animate",
      "direct",
    ].includes(c.op)
  )
    check("id" in c && key(c.id), "Missing scene ID");
}
