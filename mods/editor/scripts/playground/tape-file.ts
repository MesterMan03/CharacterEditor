import { maxJoints } from "./rules.ts";
import type { Data, Moment, Channel, Cue } from "./tape.ts";
import { blank, width, maxBytes } from "./tape.ts";
import { check, number, key, named, vector, jointKey } from "./rules.ts";
import { validateLens } from "./scene-format.ts";
type Stored = Omit<Moment, "rows" | "bytes"> & { rows: [string, number[] | null][] };
export type Reel = { fps: number; channels: Channel[]; cues: Cue[]; frames: Stored[] };
const precision = 100000;
const array = (a: unknown, n: number) => Array.isArray(a) && a.length <= n;
const color = (c: string) => typeof c === "string" && /^#[a-fA-F0-9]{6}$/.test(c);
const unit = (q: ArrayLike<number>, n = 0) =>
  Math.abs(Math.hypot(q[n], q[n + 1], q[n + 2], q[n + 3]) - 1) < 0.001;
const validTime = (n: unknown) => number(n, 0, 1e9);
// Files contain no project paths, native handles or code. A null sample
// repeats exactly the previous frame of the same visible object.
export function storeTake(v: Data): Reel {
  const frames: Stored[] = [];
  const previous = new Map<string, number[]>();
  let last: Moment | undefined;
  for (const f of v.frames) {
    const rows: Stored["rows"] = [];
    for (const [id, a] of f.rows) {
      const old = previous.get(id);
      const encoded = new Array<number>(a.length);
      let same = !!old && !!last?.rows.has(id);
      for (let j = 0; j < a.length; j++) {
        const n = Math.round(a[j] * precision);
        encoded[j] = n;
        if (same && n !== old![j]) same = false;
      }
      if (!same) previous.set(id, encoded);
      rows.push([id, same ? null : encoded]);
    }
    frames.push({
      time: f.time,
      view: f.view,
      limb: f.limb,
      player: f.player,
      gear: f.gear,
      tracers: f.tracers,
      flashes: f.flashes,
      rows,
    });
    last = f;
  }
  return { fps: v.fps, channels: [...v.channels.values()], cues: v.cues, frames };
}
export function readTake(v: Reel, single = false) {
  check(
    v &&
      Number.isInteger(v.fps) &&
      number(v.fps, 1, 60) &&
      array(v.frames, 7202) &&
      (single ? v.frames.length === 1 : v.frames.length > 1) &&
      array(v.channels, 1536) &&
      array(v.cues, 1024),
    "Invalid take",
  );
  const result = blank(v.fps);
  for (const ch of v.channels) {
    check(
      ch &&
        key(ch.id) &&
        typeof ch.name === "string" &&
        ch.name.trim().length > 0 &&
        ch.name.length <= 160 &&
        !result.channels.has(ch.id),
      "Invalid track",
    );
    if (ch.bones !== undefined)
      check(
        array(ch.bones, maxJoints) &&
          ch.bones.every(jointKey) &&
          ch.bones.includes("hips") &&
          new Set(ch.bones).size === ch.bones.length &&
          number(ch.ground, -10, 10),
        "Invalid skeleton",
      );
    result.channels.set(ch.id, ch);
  }
  for (const raw of v.frames) {
    const prev = result.frames.at(-1);
    check(
      raw &&
        validTime(raw.time) &&
        (!prev || raw.time > prev.time) &&
        array(raw.rows, v.channels.length) &&
        array(raw.gear, 64) &&
        array(raw.flashes, 48) &&
        array(raw.tracers, 192),
      "Invalid sample",
    );
    check(
      (!raw.player || result.channels.get(raw.player)?.bones) &&
        (!raw.limb || ["armL", "armR", "legL", "legR", "arms"].includes(raw.limb)),
      "Invalid view target",
    );
    validateLens(raw.view);
    for (const g of raw.gear)
      check(
        g &&
          result.channels.get(g.id)?.bones &&
          key(g.ref) &&
          typeof g.scope === "boolean" &&
          g.at &&
          vector(g.at.position, 1e5) &&
          Array.isArray(g.at.rotation) &&
          g.at.rotation.length === 4 &&
          g.at.rotation.every((x) => number(x, -1.001, 1.001)) &&
          unit(g.at.rotation) &&
          vector(g.at.scale, 16),
        "Invalid prop transform",
      );
    for (const t of raw.tracers)
      check(
        t &&
          color(t.color) &&
          vector(t.from, 1e5) &&
          vector(t.at, 1e5) &&
          number(t.age, 0, 2) &&
          number(t.radius, 0, 1) &&
          (t.projectile === undefined || key(t.projectile)),
        "Invalid trail",
      );
    for (const f of raw.flashes)
      check(
        f &&
          color(f.color) &&
          vector(f.at, 1e5) &&
          number(f.age, 0, 2) &&
          number(f.radius, 0, 1e4) &&
          (f.shock === undefined || typeof f.shock === "boolean"),
        "Invalid effect",
      );
    const rows = new Map<string, Float32Array>();
    let bytes = 256 + 256 * (raw.gear.length + raw.tracers.length + raw.flashes.length);
    for (const [id, data] of raw.rows) {
      const ch = result.channels.get(id);
      check(ch && !rows.has(id), "Unknown or repeated track");
      let row: Float32Array;
      if (data === null) {
        const prior = prev?.rows.get(id);
        check(prior, "Missing sample");
        row = prior;
      } else {
        check(
          Array.isArray(data) &&
            data.length === width(ch) &&
            data.every((n) => Number.isSafeInteger(n) && Math.abs(n) <= 1e5 * precision),
          "Malformed transform",
        );
        row = Float32Array.from(data, (n) => n / precision);
        check(Number.isInteger(row[0]) && number(row[0], 0, 3) && unit(row, 4), "Invalid rotation");
        for (let j = 11; j < row.length; j += 4) check(unit(row, j), "Invalid joint rotation");
      }
      bytes += row.byteLength + 80;
      rows.set(id, row);
      check(result.bytes + bytes <= maxBytes, "Take exceeds playback budget");
    }
    result.bytes += bytes;
    result.frames.push({ ...raw, bytes, rows });
  }
  const first = result.frames[0].time,
    end = result.frames.at(-1)!.time;
  check(end - first <= 121, "Take is too long");
  for (const cue of v.cues) {
    check(
      cue &&
        named(cue.name) &&
        number(cue.time, first, end) &&
        cue.time >= (result.cues.at(-1)?.time ?? first),
      "Invalid cue",
    );
    result.cues.push(cue);
  }
  return result;
}
