import type { AnimationKey } from "@whatever-engine/api";
import type { Clip } from "@mods/playground";
import { P, clamp } from "./space.ts";
import { checkPose, type SavedPose } from "./pose-data.ts";
import { check, number, named } from "./rules.ts";
import { checkClip } from "./content.ts";

export const easings = ["Linear", "Smooth", "Hold"] as const;
export type Easing = (typeof easings)[number];
type Frame = { time: number; pose: SavedPose; ease: Easing };
export type Sheet = {
  duration: number;
  frames: Frame[];
  markers: { time: number; name: string }[];
  loop: boolean;
};
export const sheet = (): Sheet => ({ duration: 2, frames: [], markers: [], loop: true });
export function checkSheet(v: Sheet) {
  check(
    v &&
      number(v.duration, 0.1, 120) &&
      typeof v.loop === "boolean" &&
      Array.isArray(v.frames) &&
      v.frames.length <= 160 &&
      Array.isArray(v.markers) &&
      v.markers.length <= 128,
    "Invalid keyframe sheet",
  );
  let time = -1;
  for (const f of v.frames) {
    check(
      f && number(f.time, 0, v.duration) && f.time - time >= 0.0009 && easings.includes(f.ease),
      "Invalid keyframe",
    );
    checkPose(f.pose);
    time = f.time;
  }
  time = -1;
  for (const m of v.markers) {
    check(m && named(m.name) && number(m.time, 0, v.duration) && m.time >= time, "Invalid marker");
    time = m.time;
  }
}
export function insert(v: Sheet, at: number, pose: SavedPose, ease: Easing) {
  const time = clamp(Math.round(at * 1000) / 1000, 0, v.duration);
  const old = v.frames.findIndex((k) => Math.abs(k.time - time) < 0.0009);
  const frame = { time, pose, ease };
  if (old >= 0) v.frames.splice(old, 1, frame);
  else {
    check(v.frames.length < 160, "This sheet has 160 poses");
    v.frames.push(frame);
    v.frames.sort((a, b) => a.time - b.time);
  }
  return frame;
}
// Authoring data stays sparse and independent of the source skeleton. Bake
// a few intermediate samples only on spans that need non-linear timing.
export function bakeSheet(v: Sheet, id: string, name: string): Clip {
  checkSheet(v);
  check(v.frames.length, "Add a pose first");
  const frames = [...v.frames];
  if (v.loop && frames[0].time === 0 && frames.at(-1)!.time < v.duration - 0.001)
    frames.push({ ...frames[0], time: v.duration });
  const tracks: Record<string, AnimationKey[]> = {};
  for (let n = 0; n < frames.length; n++) {
    const a = frames[n],
      b = frames[n + 1],
      span = b ? b.time - a.time : 0;
    const points =
      !b || a.ease === "Linear"
        ? [0]
        : a.ease === "Hold"
          ? [0, 1 - Math.min(0.001 / span, 0.12)]
          : [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];
    for (const t of points) {
      const blend = a.ease === "Hold" ? 0 : t * t * (3 - 2 * t);
      const time = a.time + t * span;
      for (const [k, q] of Object.entries(a.pose.rotations)) {
        const end = b?.pose.rotations[k];
        const key: AnimationKey = { time, rotation: blend && end ? P.slerp(q, end, blend) : q };
        if (k === "hips")
          key.position = blend ? P.lerp(a.pose.hips, b.pose.hips, blend) : a.pose.hips;
        (tracks[k] ??= []).push(key);
      }
    }
  }
  const clip: Clip = {
    id,
    name,
    duration: v.duration,
    loop: v.loop,
    relative: true,
    tracks,
    markers: v.markers.map((m) => ({ ...m })),
  };
  checkClip(clip);
  return clip;
}
