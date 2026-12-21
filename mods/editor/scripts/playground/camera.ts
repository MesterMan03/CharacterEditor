import { BuiltInComponents as C, Engine, Scene } from "@whatever-engine/api";
import {
  P,
  zero,
  turn,
  back,
  worldPoint,
  localPoint,
  ease,
  clamp,
  rad,
  deltaAngle,
  type JointPose,
  type Point3,
  type Ray,
} from "./space.ts";
import type { Controls } from "./input.ts";
import type { Preferences } from "./preferences.ts";

export type Lens = { at: Point3; yaw: number; pitch: number; fov: number; roll: number };
export type Shot = Lens & {
  id: string;
  name: string;
  track?: string;
  bone?: string;
  offset?: Point3;
  attached?: string;
  socket?: string;
  relative?: Point3;
  duration: number;
  blend: "cut" | "smooth" | "linear";
  ease?: number;
};
export type Target = (id: string, bone?: string) => JointPose | undefined;
export const lens = (
  at: Point3 = [0, 1.44, 3.8],
  yaw = 0,
  pitch = -6,
  fov = 46,
  roll = 0,
): Lens => ({ at, yaw, pitch, fov, roll });
export const rotateView = (l: Lens) => P.combine(turn(l.yaw), P.euler(l.pitch, 0, l.roll));
export function look(l: Lens, to: Point3, t = 1) {
  const d = P.unit(P.minus(to, l.at), back);
  l.yaw += deltaAngle(l.yaw, Math.atan2(-d[0], -d[2]) / rad) * t;
  l.pitch += (Math.asin(clamp(d[1], -1, 1)) / rad - l.pitch) * t;
}
export function blend(a: Lens, b: Lens, k: number): Lens {
  return lens(
    P.lerp(a.at, b.at, k),
    a.yaw + deltaAngle(a.yaw, b.yaw) * k,
    a.pitch + (b.pitch - a.pitch) * k,
    a.fov + (b.fov - a.fov) * k,
    a.roll + deltaAngle(a.roll, b.roll) * k,
  );
}
export class Cameras {
  readonly eye = Scene.createEntity().setComponent(new C.Transform()).setInterpolation(false);
  free = lens();
  active: Lens = this.free;
  shots: Shot[] = [];
  current = "";
  path?: { time: number; loop: boolean; start: number };
  follow?: {
    id: string;
    bone?: string;
    distance: number;
    angle: number;
    pitch: number;
    ease: number;
  };
  transition?: { from: Lens; age: number; duration: number };
  private last = "";
  private previous: Lens = { ...this.free };
  width = 1280;
  fit = 1;
  scale = 1;
  constructor(public prefs: Preferences) {
    this.free.fov = prefs.values.flyFov;
    this.eye.setComponent(
      new C.Camera({
        znear: 0.024,
        zfar: 1200,
        fovyDegrees: this.active.fov,
        msaa: prefs.values.msaa ? 4 : 1,
      }),
    );
  }
  get shot() {
    return this.shots.find((s) => s.id === this.current);
  }
  get view() {
    return this.shot?.name ?? (this.follow ? "Orbit" : "Freecam");
  }
  get direction() {
    return P.rotate(rotateView(this.active), back);
  }
  get focal() {
    return 360 / this.fit / Math.tan(this.active.fov * rad * 0.5);
  }
  get center() {
    return this.width * 0.5;
  }
  show(visible: boolean) {
    this.eye.setEnabled(visible);
    if (visible) {
      this.last = "";
      Engine.setMainCamera(this.eye);
    }
  }
  resize(i: Controls) {
    this.width = i.width;
    this.fit = i.fit;
    this.scale = i.scale;
  }
  focus(target: Point3, radius = 1, sidebar = 0) {
    this.use();
    const d = Math.max(0.5, (radius * 1.35) / Math.tan(this.free.fov * rad * 0.5));
    const q = rotateView(this.free);
    this.free.at = P.plus(target, P.rotate(q, [(-(sidebar * 0.5) * d) / this.focal, 0, d]));
    this.active = this.free;
  }
  add(id: string, from = this.active, name = "Camera " + (this.shots.length + 1)) {
    const shot: Shot = {
      ...lens(from.at.slice() as Point3, from.yaw, from.pitch, from.fov, from.roll),
      name,
      id,
      duration: 3,
      blend: "smooth" as const,
    };
    this.shots.push(shot);
    return shot;
  }
  remove(id: string) {
    this.shots = this.shots.filter((s) => s.id !== id);
    if (this.current === id || this.path) this.use();
  }
  use(id = "", seconds = 0) {
    this.follow = undefined;
    this.path = undefined;
    this.current = this.shots.some((s) => s.id === id) ? id : "";
    this.transition =
      seconds > 0 ? { from: { ...this.active }, age: 0, duration: seconds } : undefined;
    if (!this.current && !this.transition) this.active = this.free;
  }
  cycle(dir = 1) {
    const i = this.shots.findIndex((s) => s.id === this.current),
      n = this.shots.length + 1;
    this.use(this.shots[((i + 1 + dir + n) % n) - 1]?.id);
  }
  detach() {
    const a = this.active;
    this.free = lens([...a.at], a.yaw, a.pitch, a.fov, a.roll);
    this.use();
  }
  followShot(id: string, bone?: string) {
    this.use();
    this.follow = { id, bone, distance: 3.3, angle: this.active.yaw, pitch: -11, ease: 12 };
  }
  flight(i: Controls, lookOnly = false, l = this.free) {
    const p = this.prefs.values;
    if (i.right || i.captured) {
      l.yaw -= i.dx * p.sensitivity;
      l.pitch = clamp(l.pitch - i.dy * p.sensitivity * (p.invert ? -1 : 1), -89.8, 89.8);
    }
    const q = rotateView(l);
    const v: Point3 = [+i.down("right") - +i.down("left"), 0, +i.down("back") - +i.down("forward")];
    const d = P.rotate(q, v);
    if (!lookOnly) d[1] += +i.down("up") - +i.down("down");
    const speed = p.flySpeed * (i.down("sprint") ? 3.4 : i.down("precise") ? 0.22 : 1);
    if (P.length(d) > 0) l.at = P.plus(l.at, P.unit(d), speed * i.dt);
    if (i.p.middle) {
      l.at = P.plus(l.at, P.rotate(q, [-i.dx, i.dy, 0]), speed / 750);
    }
  }
  scroll(n: number, zoom: boolean) {
    if (this.follow) this.follow.distance = clamp(this.follow.distance * 0.88 ** n, 0.12, 100);
    else if (zoom || this.shot)
      (this.shot ?? this.free).fov = clamp((this.shot ?? this.free).fov - n * 3, 8, 118);
    else
      this.free.at = P.plus(this.free.at, this.direction, this.prefs.values.flySpeed * 0.105 * n);
  }
  ray(x = this.center, y = 360): Ray {
    const v: Point3 = [(x - this.center) / this.focal, (360 - y) / this.focal, -1];
    return { origin: this.active.at, direction: P.rotate(rotateView(this.active), P.unit(v)) };
  }
  project(p: Point3) {
    const v = P.rotate(P.inverse(rotateView(this.active)), P.minus(p, this.active.at));
    if (v[2] >= -0.022) return;
    const k = -this.focal / v[2];
    return { x: this.center + v[0] * k, y: 360 - v[1] * k, span: k, depth: -v[2] };
  }
  visible(p: Point3, r: number) {
    const v = P.rotate(P.inverse(rotateView(this.active)), P.minus(p, this.active.at));
    const z = -v[2];
    if (z + r < 0.015 || z > 1200 + r) return false;
    return (
      Math.abs(v[0]) < r + ((z + r) * this.center) / this.focal &&
      Math.abs(v[1]) < r + ((z + r) * 360) / this.fit / this.focal
    );
  }
  resolve(s: Shot, t: Target) {
    const l = lens(s.at, s.yaw, s.pitch, s.fov, s.roll);
    const mount = s.attached && t(s.attached, s.socket);
    if (mount) l.at = worldPoint(mount, s.relative ?? zero());
    const subject = s.track && t(s.track, s.bone);
    if (subject) look(l, worldPoint(subject, s.offset ?? zero()));
    return l;
  }
  attach(s: Shot, t: Target, id?: string, bone?: string) {
    const a = id && t(id, bone);
    const at = this.resolve(s, t).at;
    if (a) s.relative = localPoint(a, at);
    else {
      s.at = [...at];
      s.relative = undefined;
    }
    s.attached = id;
    s.socket = bone;
  }
  update(dt: number, t: Target, override?: Lens) {
    let target: Lens = this.free;
    const follow = this.follow,
      shot = this.shot;
    if (override) target = override;
    else if (follow) {
      const base = t(follow.id, follow.bone);
      if (!base) this.detach();
      else {
        const fresh = lens(base.position, follow.angle, follow.pitch, this.free.fov);
        fresh.at = P.plus(fresh.at, P.rotate(rotateView(fresh), back), -follow.distance);
        target = blend(this.previous, fresh, ease(follow.ease, dt));
      }
    } else if (shot) {
      target = this.resolve(shot, t);
      if (this.path) {
        const path = this.path;
        path.time += dt;
        const i = this.shots.indexOf(shot),
          next = this.shots[i + 1] ?? (path.loop ? this.shots[0] : undefined);
        if (next) {
          const k = clamp(path.time / Math.max(0.05, shot.duration), 0, 1);
          target = blend(
            target,
            this.resolve(next, t),
            shot.blend === "cut" ? 0 : shot.blend === "smooth" ? k * k * (3 - 2 * k) : k,
          );
          if (k >= 1) {
            path.time = 0;
            this.current = next.id;
          }
        } else this.path = undefined;
      } else if (shot.ease && this.last) target = blend(this.previous, target, ease(shot.ease, dt));
    }
    if (this.transition && !override) {
      const s = this.transition,
        k = clamp((s.age += dt) / s.duration, 0, 1);
      target = blend(s.from, target, k * k * (3 - 2 * k));
      if (k === 1) this.transition = undefined;
    }
    this.active = target;
    this.previous = { ...target };
    const { at, yaw, pitch, roll, fov } = target;
    const aa = this.prefs.values.msaa ? 4 : 1;
    const state = [...at, yaw, pitch, roll, fov, aa].join();
    if (state === this.last) return;
    this.eye.editComponent(C.Transform, (e) => {
      e.position = at;
      e.rotation = rotateView(target);
    });
    if (!this.last || this.last.split(",").slice(-2).join() !== [fov, aa].join()) {
      this.eye.editComponent(C.Camera, (c) => {
        c.fovyDegrees = fov;
        c.msaa = aa;
      });
    }
    this.last = state;
  }
  destroy() {
    this.eye.destroy();
  }
}
