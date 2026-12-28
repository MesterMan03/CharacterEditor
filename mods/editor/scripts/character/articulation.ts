import { rad, smooth } from "../math.ts";
import type { Profile } from "./catalog.ts";
import type { Vec } from "../model/sheet.ts";

// A relaxed glove hangs thumb-forward, with its palm toward the thigh.
// Fan and hoof trims have their own cutting direction, as do the older
// side-on fitted mittens. Turn is an offset from each last's neutral pose.
export function palmTurn(hand: Pick<Profile, "paw" | "turn">) {
  const shape = hand.paw?.kind;
  const glove = shape === "round" || shape === "tapered" || shape === "web";
  return (glove ? 68 : 0) + (hand.turn ?? 0);
}

// A thick sleeve cannot reach full inward sweep, adduction and flexion
// simultaneously. Ease into the combined stops. Keep the glove and its
// fingers in the same frame and leave the authored slider values intact.
export function elbowPose({
  turn = 0,
  pitch = 0,
  angle = 0,
}: Pick<Profile, "turn" | "pitch" | "angle">) {
  function stop(x: number, limit: number) {
    const start = limit - 15;
    return x < start ? x : start + 15 * Math.tanh((x - start) / 15);
  }
  const close = smooth((20 - angle) / 53);
  const inward = turn < 0;
  const bend = inward ? smooth((pitch - 1) / 46) : smooth((6 - pitch) / 34);
  const limit = inward
    ? 110 - bend * (53 + 22 * close) - smooth((pitch - 64) / 38) * 9
    : 110 - 31 * close - bend * (31 + 13 * close);
  const flex = 124 - close * 36 - 16 * smooth((-turn - 1) / 38) * smooth((33 - angle) / 48);
  return { turn: Math.sign(turn) * stop(Math.abs(turn), limit), pitch: stop(pitch, flex) };
}

// Local yaw first, then pitch about the transverse axis. Positive flexion
// takes a hanging arm forward. Use the same basis on the cage and the last.
export function articulation(yaw: number, pitch: number) {
  const a = Math.sin(yaw * rad),
    b = Math.cos(yaw * rad);
  const c = Math.sin(pitch * rad),
    d = Math.cos(pitch * rad);
  function vector(x: number, y: number, z: number): Vec {
    const w = z * b - x * a;
    return [x * b + z * a, y * d + w * c, w * d - y * c];
  }
  function position(v: Vec, center: Vec): Vec {
    const q = vector(v[0] - center[0], v[1] - center[1], v[2] - center[2]);
    for (let i = 0; i < 3; i++) q[i] += center[i];
    return q;
  }
  return { vector, position };
}
export type Orientation = Pick<ReturnType<typeof articulation>, "vector">;

// The hand and every finger use the same local order as the last wrist
// ring. Aimed elbows can swing a paw in front of the body independently.
export function handRotation(
  side: number,
  turn: number,
  bend: number,
  aim: number,
  shoulder: number,
): Orientation {
  if (!aim) return articulation(turn * side, bend + shoulder);
  const local = articulation(turn * side, bend),
    elbow = articulation(aim * side, shoulder);
  return { vector: (x, y, z) => elbow.vector(...local.vector(x, y, z)) };
}
export function rotateNap(code: number, frame: Orientation) {
  if (code > -2097152) return code;
  const m = -code - 2097152;
  const x = (m & 255) / 127.5 - 1,
    y = ((m >>> 8) & 255) / 127.5 - 1,
    z = 1 - Math.abs(x) - Math.abs(y);
  const [a, b, c] = frame.vector(
    x + Math.sign(x) * Math.min(z, 0),
    y + Math.sign(y) * Math.min(z, 0),
    z,
  );
  const scale = 1 / (Math.abs(a) + Math.abs(b) + Math.abs(c) || 1);
  const quant = (a: number, b: number) =>
    Math.round(
      127.5 + 127.5 * (c >= 0 ? a * scale : Math.sign(a || 1) * (1 - Math.abs(b) * scale)),
    );
  return -(2097152 + (m & ~65535) + 256 * quant(b, a) + quant(a, b));
}

// The local origin stays under the skull. One rigid basis drives the cage,
// face panels, edit buffers, on-screen bones and things pinned to the head.
export function neckJoint(
  h: { chin: number; height: number; z: number },
  p: Pick<Profile, "turn" | "pitch" | "angle">,
) {
  const { turn = 0, pitch = 0, angle = 0 } = p;
  if (!turn && !pitch && !angle) return;
  const pivot: Vec = [0, h.chin + 0.27 * h.height, h.z];
  const yaw = articulation(turn, 0);
  const c = Math.cos(angle * rad),
    s = Math.sin(angle * rad),
    tilt = articulation(0, pitch);
  function vector(x: number, y: number, z: number) {
    return yaw.vector(...tilt.vector(c * x - s * y, s * x + c * y, z));
  }
  const u = vector(1, 0, 0),
    v = vector(0, 1, 0),
    w = vector(0, 0, 1);
  function undo(x: number, y: number, z: number): Vec {
    return [
      x * u[0] + y * u[1] + z * u[2],
      x * v[0] + y * v[1] + z * v[2],
      x * w[0] + y * w[1] + z * w[2],
    ];
  }
  function apply(f: typeof vector, p: number[]): Vec {
    const d = f(p[0], p[1] - pivot[1], p[2] - pivot[2]);
    d[1] += pivot[1];
    d[2] += pivot[2];
    return d;
  }
  const world = (p: number[]) => apply(vector, p);
  const local = (p: number[]) => apply(undo, p);
  function reflect(p: number[]) {
    const q = local(p);
    q[0] *= -1;
    return world(q);
  }
  return { vector, undo, world, local, reflect };
}
export type NeckJoint = NonNullable<ReturnType<typeof neckJoint>>;
