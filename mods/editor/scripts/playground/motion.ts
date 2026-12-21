import { arm, leg } from "./rules.ts";
import { AnimationController, type AnimationClip, type AnimationPose } from "@whatever-engine/api";
import type { Motion, Clip, BodyRegion } from "@mods/playground";
import { P, clamp, ease, forward, worldPoint, type Point3, type JointPose } from "./space.ts";
import { Fitted, rotateBy, mixPose, type Rotations, type Pin } from "./skeleton.ts";
import type { Content } from "./content.ts";

const pi = Math.PI;
const tau = Math.PI * 2;
const { sin, cos } = Math;
const length: Record<Motion, number> = {
  idle: 4,
  rest: 4,
  walk: 1.04,
  run: 0.68,
  crouch: 3,
  sit: 3,
  jump: 1.16,
  fall: 1.2,
  wave: 2.1,
  dance: 2.12,
  punch: 0.56,
  kick: 0.83,
  point: 1.8,
  bow: 2,
  cheer: 1.66,
  float: 4.8,
};
export const motions = Object.keys(length) as Motion[];
export const title = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);
export type Region = BodyRegion;
export const regions: Region[] = ["all", "upper", "arms", "legs", "tail", "head", "left", "right"];
export function inMask(joint: string, region: Region) {
  if (region === "all") return true;
  if (region === "right") return /R(\.|$)/.test(joint);
  if (region === "left") return /L(\.|$)/.test(joint);
  if (region === "tail") return joint.startsWith("tail");
  if (region === "head") return /^(neck|head)/.test(joint);
  if (region === "upper") return arm(joint) || /^(chest|neck|head|waist)/.test(joint);
  if (region === "legs") return leg(joint);
  return arm(joint);
}
export function track(id = "idle", region: Region = "all") {
  return { id, speed: 1, loop: true, time: 0, weight: 1, region, playing: true };
}
export type Track = ReturnType<typeof track>;
export function movement() {
  return {
    active: false,
    grounded: true,
    boost: false,
    duck: 0,
    stride: 0,
    lean: 0,
    drive: 0,
    x: 0,
    z: 0,
    pitch: 0,
    jump: 0,
    turn: 0,
    elapsed: 0,
    land: 0,
  };
}
export type Movement = ReturnType<typeof movement>;
export type Action = {
  kind: "punch" | "kick";
  side: "L" | "R";
  age: number;
  hit: boolean;
  pitch: number;
};
export const duration = (m: string, content: Content) =>
  content.shelf.animations.get(m)?.duration ?? length[m as Motion] ?? 1;
const ramp = (k: number) => {
  const a = clamp(k, 0, 1);
  return a * a * (3 - 2 * a);
};
const envelope = (f: number, start = 0.16, end = 0.81) =>
  ramp(f / start) * ramp((1 - f) / (1 - end));
function shift(pose: AnimationPose, x: number, y: number, z: number) {
  const t = pose.hips;
  t.position = P.plus(t.position, [x, y, z]);
}
function swing(pose: AnimationPose, k: string, x = 0, y = 0, z = 0) {
  const j = pose[k];
  if (j) j.rotation = P.combine(P.euler(x, y, z), j.rotation);
}
function idle(fit: Fitted, p: AnimationPose, time: number) {
  for (const [id, q] of Object.entries(fit.restArm)) p[id].rotation = q;
  const pulse = sin((time * tau) / 4),
    sway = sin((time * tau) / 6.1);
  shift(p, 0.008 * sway, 0.004 * pulse, 0);
  swing(p, "waist", 0.86 * pulse, 1.9 * sway, 1.3 * sway);
  swing(p, "chest", -1.7 * pulse, 0, -1.7 * sway);
  swing(p, "neck", 1.3 * pulse, 3.8 * sin(time * 1.14), 1.6 * sway);
  for (const s of ["L", "R"]) {
    swing(p, "arm" + s, -1.8 * pulse, 0, (s === "L" ? 1 : -1) * pulse * 1.2);
  }
}
function walk(p: AnimationPose, phase: number, power: number, run: number, x = 0, z = 1) {
  const stride = cos(phase) * power;
  const spring = 0.024 + run * 0.036;
  shift(p, sin(phase) * 0.024 * power, (Math.abs(sin(phase)) - 0.68) * spring * power, 0);
  swing(p, "waist", (5 + run * 10) * power, -stride * 7 * z, -x * power * 5);
  swing(p, "chest", 0, -stride * 6 * z, sin(phase) * 2 * power);
  swing(p, "neck", -(3 + run * 7) * power, stride * 9 * z);
  for (const s of ["L", "R"]) {
    const sign = s === "L" ? 1 : -1,
      reach = sign * stride,
      flight = Math.max(0, -sign * sin(phase)) * power;
    const knee = flight * (29 + run * 41) + power * (5 + run * 4);
    swing(
      p,
      "thigh" + s,
      -reach * (24 + run * 12) * z - knee * 0.47,
      0,
      reach * 24 * x + sign * run * power * 2,
    );
    swing(p, "shin" + s, knee, 0, 0);
    swing(p, "foot" + s, -knee * 0.42 + reach * 14 * z);
    swing(
      p,
      "arm" + s,
      reach * (21 + run * 16) * z + run * power * 9,
      0,
      -reach * 14 * x + sign * power * 3,
    );
    swing(p, "forearm" + s, -power * (12 + run * 39 + reach * 8));
  }
}
function crouch(p: AnimationPose, u: number) {
  shift(p, 0, -u * 0.216, -0.056 * u);
  swing(p, "waist", 24 * u);
  swing(p, "neck", -14 * u);
  for (const s of ["L", "R"]) {
    swing(p, "thigh" + s, -50 * u, 0, (s === "L" ? 7 : -7) * u);
    swing(p, "shin" + s, 94 * u);
    swing(p, "foot" + s, -44 * u);
    swing(p, "arm" + s, -28 * u);
  }
}
function jump(p: AnimationPose, u: number, lift: number) {
  swing(p, "thighL", u * (-24 - 23 * lift), 0, 3 * u);
  swing(p, "thighR", u * (-6 - 10 * lift), 0, -5 * u);
  swing(p, "shinL", 42 * u);
  swing(p, "shinR", 57 * u);
  swing(p, "armL", -18 * u, 0, 52 * u);
  swing(p, "armR", 32 * u, 0, -39 * u);
  swing(p, "chest", -7 * u);
}
function sample(fit: Fitted, p: AnimationPose, m: Motion, t: number) {
  if (m === "rest") return;
  idle(fit, p, t);
  const f = t / length[m],
    a = f * tau,
    u = envelope(f);
  switch (m) {
    case "walk":
    case "run":
      walk(p, a, 1, m === "run" ? 1 : 0);
      break;
    case "crouch":
      crouch(p, 0.94 + sin(a) * 0.06);
      break;
    case "sit":
      shift(p, 0, -0.415, -0.036);
      for (const s of ["L", "R"]) {
        swing(p, "thigh" + s, -88);
        swing(p, "shin" + s, 88);
        swing(p, "forearm" + s, -44);
      }
      break;
    case "fall":
    case "jump":
      if (m === "jump") shift(p, 0, 0.51 * Math.sin(f * pi), 0);
      jump(p, u, sin(a));
      break;
    case "wave":
      swing(p, "armL", -11 * u, 0, (95 + 8 * cos(3 * a)) * u);
      swing(p, "forearmL", -7 * u, 0, (51 + 21 * sin(a * 3)) * u);
      swing(p, "handL", 0, -13 * u, 17 * sin(a * 3.1) * u);
      swing(p, "waist", 0, -7 * u, 5 * u);
      swing(p, "neck", -3 * u, 0, -9 * u);
      break;
    case "dance":
      shift(p, 0.092 * sin(2 * a), 0.031 * cos(4 * a), 0.02 * cos(2 * a));
      swing(p, "waist", 5, -13 * sin(2 * a), 11 * sin(2 * a));
      swing(p, "neck", 6 * cos(a * 4), 18 * sin(2 * a), -12 * sin(a * 2));
      for (const s of ["L", "R"]) {
        const k = s === "L" ? 1 : -1,
          bounce = Math.max(0, k * sin(2 * a));
        swing(p, "arm" + s, -43 + 32 * sin(2 * a) * k, 24 * k, (56 + 43 * k * cos(2 * a)) * k);
        swing(p, "forearm" + s, -30, 0, k * 27);
        swing(p, "thigh" + s, -9 - 16 * bounce, 0, k * 3 + 9 * sin(2 * a));
        swing(p, "shin" + s, 18 + 28 * bounce);
      }
      break;
    case "bow":
      swing(p, "waist", 42 * u);
      swing(p, "chest", 12 * u);
      swing(p, "neck", 17 * u);
      swing(p, "armR", -59 * u, 0, 25 * u);
      swing(p, "armL", -59 * u, 0, -25 * u);
      shift(p, 0, 0, -0.06 * u);
      break;
    case "cheer":
      shift(p, 0, Math.abs(sin(2 * a)) * 0.08, 0);
      swing(p, "armL", -7, 0, 103 + 24 * sin(2 * a));
      swing(p, "armR", -7, 0, -103 - 24 * sin(2 * a));
      swing(p, "forearmL", -5, 0, 20);
      swing(p, "forearmR", -5, 0, -20);
      swing(p, "neck", -13);
      break;
    case "point":
      swing(p, "armR", -87 * u, 12 * u, 7 * u);
      swing(p, "neck", 0, -12 * u);
      break;
    case "float":
      shift(p, 0, 0.55 + 0.23 * cos(a), 0);
      swing(p, "hips", -13, 0, 7 * sin(a));
      swing(p, "armL", 0, 0, 48 + 12 * cos(a));
      swing(p, "armR", 0, 0, -51 - 11 * sin(a));
      swing(p, "thighR", -31 + 9 * sin(a));
      swing(p, "shinR", 51);
      swing(p, "shinL", 20);
      break;
  }
}
function attack(fit: Fitted, a: Action, locked: Rotations) {
  const f = clamp(a.age / length[a.kind], 0, 1),
    k = a.side === "L" ? 1 : -1;
  const pulse = envelope(f, 0.17, 0.72),
    extension = ramp((f - 0.18) / 0.21) * ramp((0.77 - f) / 0.31);
  const { root, world, local: p } = fit;
  const signPitch = Math.sin((a.pitch * pi) / 180);
  if (a.kind === "punch") {
    fit.digits.play(fit, "hand" + a.side, "Fist", pulse, locked);
    swing(p, "chest", 5 * extension, -k * (extension * 22 - 5 * pulse), 0);
    swing(p, "waist", 3 * extension, -k * 9 * extension, 0);
    swing(p, "arm" + (a.side === "L" ? "R" : "L"), -21 * pulse);
    fit.refresh("waist");
    const shoulder = world["arm" + a.side].position,
      eye = fit.eye();
    const d = P.rotate(root.rotation, [
      k * (0.19 - extension * 0.12),
      -0.15 + signPitch * (0.3 + extension * 0.37),
      0.14 + extension * 0.52,
    ]);
    const goal = P.plus(P.lerp(shoulder, eye, 0.58), d);
    fit.reach(
      { joint: "hand" + a.side, fraction: 0.4 },
      goal,
      worldPoint(root, [k * 0.33, -0.27, -0.28]),
      pulse,
      false,
    );
  } else {
    fit.digits.play(fit, "foot" + a.side, "Lift", pulse * 0.77, locked);
    swing(p, "waist", -14 * extension, 0, k * 9 * extension);
    swing(p, "armL", -36 * pulse, 0, 32 * pulse);
    swing(p, "armR", 10 * pulse, 0, -25 * pulse);
    swing(
      p,
      "thigh" + a.side,
      -68 * pulse - 39 * extension - 12 * signPitch * pulse,
      k * 6 * pulse,
      k * 4 * pulse,
    );
    swing(p, "shin" + a.side, 89 * (pulse - extension));
    swing(p, "foot" + a.side, 5 * pulse);
    shift(p, -k * 0.071 * pulse, 0, extension * 0.053);
    fit.refresh("hips");
  }
}

export type TrackState = ReturnType<typeof performanceState>;
export function performanceState() {
  return {
    base: track(),
    overlay: undefined as Track | undefined,
    tail: 0.48,
    pose: {} as Rotations,
    poseWeight: 1,
    pins: [] as Pin[],
    hold: undefined as AnimationPose | undefined,
  };
}
export class Performer {
  state = performanceState();
  locomotion = movement();
  action?: Action;
  custom = new Map<string, Clip>();
  lastMarker = "";
  readonly markers: { name: string; clip: string; layer: boolean; time: number }[] = [];
  lastSide: "L" | "R" = "L";
  private players = new Map<Track, { clip: Clip; player: AnimationController }>();
  private from?: { pose: AnimationPose; age: number; fade: number };
  private lastPose?: AnimationPose;
  constructor(
    readonly fit: Fitted,
    readonly content: Content,
  ) {}
  clip(id: string) {
    return this.custom.get(id) ?? this.content.shelf.animations.get(id);
  }
  duration(id: string) {
    return this.clip(id)?.duration ?? duration(id, this.content);
  }
  play(id: string, speed = 1, loop?: boolean, layer = false, fade = 0.19) {
    const clip = this.clip(id);
    if (!motions.includes(id as Motion) && !clip) throw Error("Missing clip " + id);
    const t = track(id, layer ? "upper" : "all");
    t.speed = speed;
    if (speed < 0) t.time = this.duration(id);
    this.lastMarker = "";
    t.loop = loop ?? clip?.loop ?? true;
    this.fade(fade);
    if (layer) this.state.overlay = t;
    else {
      this.state.hold = undefined;
      this.state.base = t;
    }
    this.players.clear();
    return t;
  }
  fade(seconds: number) {
    if (seconds <= 0) {
      this.from = undefined;
      return;
    }
    if (this.lastPose) this.from = { pose: this.lastPose, age: 0, fade: seconds };
  }
  strike(kind: Action["kind"], pitch = 0) {
    if (this.action && this.action.age < length[this.action.kind] * 0.78) return;
    const side = this.lastSide === "L" ? "R" : "L";
    this.lastSide = side;
    this.action = { kind, age: 0, hit: false, side, pitch };
  }
  limb() {
    const a = this.action;
    if (!a) return "";
    return (a.kind === "punch" ? "arm" : "leg") + a.side;
  }
  private sample(t: Track, dt: number) {
    const model = this.fit.rig.skeleton;
    const clip = this.clip(t.id),
      d = this.duration(t.id),
      prev = t.time;
    const delta = t.playing ? t.speed * dt : 0;
    t.time += delta;
    if (t.loop) {
      if (delta !== 0) t.time = ((t.time % d) + d) % d;
    } else {
      if ((delta > 0 && t.time >= d) || (delta < 0 && t.time <= 0)) t.playing = false;
      t.time = clamp(t.time, 0, d);
    }
    if (clip) {
      let cached = this.players.get(t);
      if (!cached || cached.clip !== clip) {
        const tracks = Object.fromEntries(
          Object.entries(clip.tracks ?? {})
            .filter(([id]) => !!model.rest[id])
            .map(([id, keys]) => {
              if (!clip.relative) return [id, keys];
              const rest = model.rest[id];
              return [
                id,
                keys.map((k) => ({
                  ...k,
                  position: k.position ? P.plus(rest.position, k.position) : undefined,
                  rotation: k.rotation ? P.combine(rest.rotation, k.rotation) : undefined,
                })),
              ];
            }),
        );
        const definition: AnimationClip = { ...clip, loop: false, tracks };
        const player = new AnimationController(model, { clip: definition }).play("clip");
        cached = { clip, player };
        this.players.set(t, cached);
      }
      if (clip.markers?.length && delta && this.markers.length < 64) {
        const events = clip.markers;
        const loops = t.loop ? Math.min(64, Math.floor(Math.abs(delta) / d) + 1) : 0;
        // A seek is silent. Emit crossed markers in time order, even while
        // rewinding or when a frame spans the loop boundary.
        for (let n = 0; n <= loops && this.markers.length < 64; n++) {
          for (let index = 0; index < events.length && this.markers.length < 64; index++) {
            const ev = events[delta > 0 ? index : events.length - 1 - index];
            const crossed = delta > 0 ? ev.time + n * d : ev.time - n * d;
            if (
              delta > 0
                ? crossed > prev && crossed <= prev + delta
                : crossed < prev && crossed >= prev + delta
            ) {
              this.lastMarker = ev.name;
              this.markers.push({
                name: ev.name,
                time: ev.time,
                clip: t.id,
                layer: t === this.state.overlay,
              });
            }
          }
        }
      }
      return cached.player.seek(t.time).update(0);
    }
    const p = model.pose();
    sample(this.fit, p, motions.includes(t.id as Motion) ? (t.id as Motion) : "idle", t.time);
    return p;
  }
  private mix(p: AnimationPose, source: AnimationPose, t: Track) {
    const clip = this.clip(t.id);
    for (const id of this.fit.list) {
      if (
        inMask(id, t.region) &&
        (!clip?.mask || clip.mask.includes(id)) &&
        (!clip || Object.hasOwn(clip.tracks ?? {}, id))
      )
        p[id] = t.weight === 1 ? source[id] : P.mix(p[id], source[id], t.weight);
    }
  }
  animate(dt: number, root: JointPose, target?: Point3) {
    const f = this.fit,
      s = this.state,
      m = this.locomotion,
      base = s.base,
      model = f.rig.skeleton;
    m.elapsed += dt;
    let p = model.pose();
    if (s.hold && !m.active) p = model.pose(s.hold);
    else if (m.active) {
      idle(f, p, m.elapsed);
      walk(p, m.stride, m.drive, m.boost ? 1 : 0, m.x, m.z);
      jump(p, m.jump, 1);
      crouch(p, clamp(m.duck + m.land, 0, 1));
      swing(p, "neck", -m.pitch * 0.61, clamp(m.turn, -15, 15));
      swing(p, "chest", -m.pitch * 0.18, m.turn * 0.12, m.lean);
    } else {
      if (this.clip(base.id)) idle(f, p, base.time);
      this.mix(p, this.sample(base, dt), base);
    }
    if (!s.hold && s.tail > 0) {
      const t = m.active ? m.elapsed : base.time;
      let i = 0;
      for (const name of f.list)
        if (name.startsWith("tail")) {
          rotateBy(p, name, [
            1.4 * cos(t * 4 - i * 0.38),
            s.tail *
              (14 + m.drive * 6) *
              sin(t * (4 + m.drive) - i * 0.45) *
              (0.89 / (1 + i * 0.36)),
            0,
          ]);
          i++;
        }
    }
    if (s.overlay) this.mix(p, this.sample(s.overlay, dt), s.overlay);
    if (this.from) {
      const b = this.from,
        w = ramp((b.age += dt) / b.fade);
      if (w === 1) this.from = undefined;
      else for (const id of f.list) p[id] = P.mix(b.pose[id], p[id], w);
    }
    this.lastPose = model.pose(p);
    mixPose(p, s.pose, s.poseWeight);
    f.begin(p, root);
    if (m.active && m.drive > 0.02 && !s.overlay) {
      const step = sin(m.stride);
      for (const side of ["L", "R"]) {
        const lift = Math.max(0, side === "L" ? -step : step) * m.drive;
        f.digits.play(f, "foot" + side, "Lift", lift * 0.72, s.pose);
      }
    }
    if (target) f.aim("neck", forward, target, 0.94, 68);
    if (this.action) {
      const a = this.action;
      a.age += dt;
      if (a.age >= length[a.kind]) this.action = undefined;
      else attack(f, a, s.pose);
    } else if (!m.active && !s.hold && (base.id === "kick" || base.id === "punch")) {
      attack(f, { kind: base.id, age: base.time, pitch: 0, hit: false, side: "R" }, s.pose);
    }
  }
  pins(get: (id: string, bone?: string) => JointPose | undefined, walking = false) {
    const pins = this.state.pins;
    if (!pins.length) return;
    for (let i = 0; i < 3; i++)
      for (const p of pins) {
        if (walking && leg(p.anchor.joint)) continue;
        const follow = p.follow && get(p.follow, p.socket);
        this.fit.pin(p, follow ? worldPoint(follow, p.at) : p.at);
      }
  }
  move(dt: number, local: Point3, speed: number, boost: boolean, duck: boolean, grounded: boolean) {
    const m = this.locomotion,
      k = ease(16, dt);
    m.drive += (clamp(speed / 2.1, 0, 1) - m.drive) * k;
    if (speed > 0.05) {
      m.x += (local[0] - m.x) * k;
      m.z += (local[2] - m.z) * k;
    }
    m.stride = (m.stride + speed * dt * (boost ? 2.16 : 3.29)) % tau;
    m.duck += (+duck - m.duck) * k;
    m.jump += (+!grounded - m.jump) * k;
    m.boost = boost;
    if (!m.grounded && grounded) m.land = 0.41;
    m.land *= Math.exp(-dt * 10);
    m.grounded = grounded;
  }
}
