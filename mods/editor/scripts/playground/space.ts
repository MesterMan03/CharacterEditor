import {
  PoseMath as P,
  type JointPose,
  type Point3,
  type Rotation4,
  type Entity,
} from "@whatever-engine/api";
import { clamp, rad, rgb } from "../math.ts";
export { clamp, rad, P, type Point3, type Rotation4, type JointPose };
export const up: Point3 = [0, 1, 0],
  right: Point3 = [1, 0, 0],
  forward: Point3 = [0, 0, 1],
  back: Point3 = [0, 0, -1];
export const zero = (): Point3 => [0, 0, 0];
export const uniform = (s = 1): Point3 => [s, s, s];
export const unitQ = (): Rotation4 => [0, 0, 0, 1];
export const pose = (position = zero(), rotation = unitQ(), scale = uniform()): JointPose => ({
  position,
  rotation,
  scale,
});
export const turn = (yaw: number) => P.euler(0, yaw, 0);
export const yawOf = (v: Point3) => Math.atan2(v[0], v[2]) / rad;
export const deltaAngle = (a: number, b: number) => ((((b - a) % 360) + 540) % 360) - 180;
export const limit = (v: Point3, max: number) => {
  const l = P.length(v);
  return l > max ? P.scale(v, max / l) : v;
};
export const ease = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);
export const packed = (hex: string) => parseInt(hex.slice(1), 16);
export const linear = (hex: string) => rgb(hex).map((v) => (v / 255) ** 2.2) as Point3;
export const distance = (a: Point3, b: Point3) => P.length(P.minus(a, b));
export const component = (v: Point3, k: number, n: number): Point3 => [
  k ? v[0] : n,
  k === 1 ? n : v[1],
  k === 2 ? n : v[2],
];
export const divided = (a: Point3, b: Point3): Point3 => [a[0] / b[0], a[1] / b[1], a[2] / b[2]];
export const worldPoint = (t: JointPose, v: Point3) =>
  P.plus(t.position, P.rotate(t.rotation, P.multiply(t.scale, v)));
export const localPoint = (t: JointPose, v: Point3) =>
  divided(P.rotate(P.inverse(t.rotation), P.minus(v, t.position)), t.scale);
export function relative(a: JointPose, b: JointPose): JointPose {
  return pose(
    localPoint(a, b.position),
    P.combine(P.inverse(a.rotation), b.rotation),
    divided(b.scale, a.scale),
  );
}
export function angles(q: Rotation4): Point3 {
  const [x, y, z, w] = q;
  const sy = 2 * (w * y - z * x);
  if (Math.abs(sy) > 0.9999999) return [(2 * Math.atan2(x, w)) / rad, Math.sign(sy) * 90, 0];
  return [
    Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)) / rad,
    Math.asin(sy) / rad,
    Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) / rad,
  ];
}
export function place(e: Entity, t: JointPose) {
  e.editComponent("core:transform", (d) => {
    d.position = t.position;
    d.rotation = t.rotation;
    d.scale = t.scale;
  });
}
export type Ray = { origin: Point3; direction: Point3 };
export function rayPlane(ray: Ray, point: Point3, normal: Point3) {
  const k = P.dot(ray.direction, normal);
  if (Math.abs(k) < 1e-6) return;
  const t = P.dot(P.minus(point, ray.origin), normal) / k;
  if (t > 0 && t < 3000) return P.plus(ray.origin, ray.direction, t);
}
export function nearSegment(ray: Ray, a: Point3, b: Point3) {
  const ab = P.minus(b, a),
    ao = P.minus(ray.origin, a),
    u = P.dot(ray.direction, ab);
  const fraction = clamp(
    (P.dot(ao, ab) - P.dot(ao, ray.direction) * u) / Math.max(1e-9, P.dot(ab, ab) - u * u),
    0,
    1,
  );
  const center = P.plus(a, ab, fraction),
    t = P.dot(P.minus(center, ray.origin), ray.direction);
  const hit = P.plus(ray.origin, ray.direction, t);
  return { fraction, center, t, distance: distance(hit, center), hit };
}
export function duplicate<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}
