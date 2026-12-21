import type { Session, Flash } from "./session.ts";
import type { Object3D } from "./room.ts";
import type { Tracer } from "./weapons.ts";
import type { SavedPose } from "./pose-data.ts";
import type { Clip } from "@mods/playground";
import { P, clamp, pose, unitQ, type Rotation4, type Point3, type JointPose } from "./space.ts";
import { type Lens, blend } from "./camera.ts";
import { check } from "./rules.ts";
import { checkClip } from "./content.ts";

export type Channel = { id: string; name: string; bones?: string[]; ground?: number };
export type Gear = { id: string; ref: string; at: JointPose; scope: boolean };
export type Moment = {
  time: number;
  view: Lens;
  player?: string;
  limb?: string;
  rows: Map<string, Float32Array>;
  gear: Gear[];
  tracers: Tracer[];
  flashes: Flash[];
  bytes: number;
};
export type Span = { a: Moment; b: Moment; mix: number; view: Lens };
export type Cue = { time: number; name: string };
export type Data = {
  frames: Moment[];
  channels: Map<string, Channel>;
  cues: Cue[];
  fps: number;
  bytes: number;
};
export function blank(fps: number): Data {
  return { frames: [], channels: new Map(), cues: [], fps, bytes: 0 };
}
export const maxBytes = 12 * 1024 * 1024;
export const duration = (v: Data) =>
  v.frames.length ? v.frames.at(-1)!.time - v.frames[0].time : 0;
const point = (v: Float32Array, n: number): Point3 => [v[n], v[n + 1], v[n + 2]];
const rot = (v: Float32Array, n: number): Rotation4 => [v[n], v[n + 1], v[n + 2], v[n + 3]];
export function width(channel: Channel) {
  return channel.bones ? 11 + channel.bones.length * 4 : 8;
}
// Floats are packed per actor, without JS objects for each joint. The first
// eight values belong to the world root. The rest are fitted rest deltas.
function sample(o: Object3D, channel: Channel) {
  const v = new Float32Array(width(channel)),
    root = o.root;
  v[0] = +o.visible + (o.kind === "prop" && o.on ? 2 : 0);
  v.set(root.position, 1);
  v.set(root.rotation, 4);
  if (o.kind === "actor") {
    const f = o.fit,
      rest = f.rig.skeleton.rest;
    v.set(P.minus(f.local.hips.position, rest.hips.position), 8);
    let i = 11;
    for (const name of channel.bones!) {
      const q = f.local[name]?.rotation;
      v.set(q && rest[name] ? P.combine(P.inverse(rest[name].rotation), q) : unitQ(), i);
      i += 4;
    }
  }
  return v;
}
export function capture(v: Data, s: Session, time: number, own: boolean) {
  const player = own ? s.player : undefined;
  const view = s.cameras.active;
  const f: Moment = {
    time,
    view: { ...view, at: [...view.at] },
    player: player?.id,
    limb: player?.motion.limb() || player?.heldLimb,
    rows: new Map(),
    gear: [],
    tracers: s.weapons.traces().map((t) => ({ ...t })),
    flashes: s.flashes.map((t) => ({ ...t })),
    bytes: 0,
  };
  for (const o of s.objects.values()) {
    let ch = v.channels.get(o.id);
    if (!ch) {
      if (v.channels.size >= 1536) continue;
      ch = {
        id: o.id,
        name: o.name,
        bones: o.kind === "actor" ? [...o.fit.list] : undefined,
        ground: o.kind === "actor" ? o.shape.ground : undefined,
      };
      v.channels.set(o.id, ch);
    }
    if ((o.kind === "actor") !== !!ch.bones) continue;
    const data = sample(o, ch);
    f.rows.set(o.id, data);
    f.bytes += data.byteLength + 80;
    const g = o.kind === "actor" && s.weapons.get(o.id);
    if (g && g.display) f.gear.push({ id: o.id, ref: g.ref, at: g.display, scope: !!g.scoped });
  }
  f.bytes += 256 + (f.gear.length + f.tracers.length + f.flashes.length) * 256;
  v.frames.push(f);
  v.bytes += f.bytes;
}
export function trim(v: Data, limit: number, budget = maxBytes) {
  while (v.frames.length > 1 && (duration(v) > limit || v.bytes > budget))
    v.bytes -= v.frames.shift()!.bytes;
  if (v.frames.length) while (v.cues.length && v.cues[0].time < v.frames[0].time) v.cues.shift();
}
export function span(v: Data, seconds: number): Span {
  const frames = v.frames;
  check(frames.length, "Record a take first");
  const time = clamp(seconds, 0, duration(v)) + frames[0].time;
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].time <= time) lo = mid;
    else hi = mid - 1;
  }
  const a = frames[lo],
    b = frames[lo + 1] ?? a,
    mix = a === b ? 0 : clamp((time - a.time) / (b.time - a.time), 0, 1);
  return {
    a,
    b,
    mix,
    view:
      a.player === b.player && P.length(P.minus(a.view.at, b.view.at)) < 3
        ? blend(a.view, b.view, mix)
        : a.view,
  };
}
export function rootAt(ch: Channel, f: Moment) {
  const row = f.rows.get(ch.id);
  return row ? pose(point(row, 1), rot(row, 4)) : undefined;
}
export function sampleAt(ch: Channel, f: Span) {
  const a = f.a.rows.get(ch.id);
  if (!a) return;
  const b = f.b.rows.get(ch.id) ?? a,
    t = f.mix;
  const flags = a[0];
  const root = pose(P.lerp(point(a, 1), point(b, 1), t), P.slerp(rot(a, 4), rot(b, 4), t));
  let local: SavedPose | undefined;
  if (ch.bones) {
    local = { rotations: {}, hips: P.lerp(point(a, 8), point(b, 8), t) };
    let j = 11;
    for (const n of ch.bones) {
      local.rotations[n] = P.slerp(rot(a, j), rot(b, j), t);
      j += 4;
    }
  }
  return { root, visible: !!(flags & 1), on: !!(flags & 2), local };
}
// Extract in-place animation only. World travel is kept in the take so the
// resulting clip can be played under a controller, mount or navigation goal.
export function performanceClip(
  data: Data,
  channel: Channel,
  from: number,
  to: number,
  id: string,
  name: string,
): Clip {
  check(channel.bones && to > from + 0.02, "Choose a longer section with a character");
  const d = to - from,
    n = Math.max(1, Math.min(240, Math.ceil(d * data.fps)));
  const tracks: Record<string, { time: number; rotation: Rotation4; position?: Point3 }[]> = {};
  let count = 0;
  for (let j = 0; j <= n; j++) {
    const time = j === n ? d : (j * d) / n;
    const local = sampleAt(channel, span(data, from + time))?.local;
    if (!local) continue;
    count++;
    for (const [k, q] of Object.entries(local.rotations)) {
      const key = { time, rotation: q, position: k === "hips" ? local.hips : undefined };
      const track = (tracks[k] ??= []);
      if (track.length >= 2) {
        const a = track.at(-2)!,
          b = track.at(-1)!;
        if (
          q.every(
            (x, k) =>
              Math.abs(a.rotation[k] - x) < 0.00001 && Math.abs(b.rotation[k] - x) < 0.00001,
          ) &&
          !key.position
        )
          track.pop();
      }
      track.push(key);
    }
  }
  check(count >= 2, "That character was absent in this section");
  const markers = data.cues
    .map((c) => ({ name: c.name, time: c.time - data.frames[0].time - from }))
    .filter((c) => c.time >= 0 && c.time <= d);
  const clip: Clip = { name, id, tracks, duration: d, markers, loop: true, relative: true };
  checkClip(clip);
  return clip;
}
