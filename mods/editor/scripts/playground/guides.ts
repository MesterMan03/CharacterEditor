import { type UI, ink, bar, accent, short, measure, cyan } from "./ui.ts";
import type { Cameras } from "./camera.ts";
import type { Object3D } from "./room.ts";
import { P, clamp, type Point3, type JointPose, worldPoint } from "./space.ts";
import { axisColors } from "./widgets.ts";

export type Screen = { x: number; y: number };
export function near(p: Screen, a: Screen, b: Screen) {
  const u = b.x - a.x,
    v = b.y - a.y,
    x = p.x - a.x,
    y = p.y - a.y;
  const t = clamp((x * u + y * v) / Math.max(0.0001, u * u + v * v), 0, 1);
  return Math.hypot(x - u * t, y - v * t);
}
export class Guides {
  constructor(
    public readonly ui: UI,
    public readonly camera: Cameras,
    public readonly sidebar = 0,
  ) {}
  get w() {
    return this.ui.w;
  }
  at(v: Point3) {
    return this.camera.project(v);
  }
  visible(v: Screen, extra = 24) {
    return (
      v.x >= this.sidebar - extra &&
      v.y >= 45 - extra &&
      v.x <= this.ui.width + extra &&
      v.y < 668 + extra
    );
  }
  line(a: Point3, b: Point3, c = accent, t = 1.6, opacity = 0.9) {
    const x = this.at(a),
      y = this.at(b);
    if (!x || !y) return;
    const dx = y.x - x.x,
      dy = y.y - x.y;
    // Clip before passing lines to ScreenPanel, including links inside
    // tall towers where a nearby point can project thousands of pixels away.
    let lo = 0,
      hi = 1;
    for (const [d, z] of [
      [dx, x.x - this.sidebar],
      [-dx, this.ui.width - x.x],
      [dy, x.y - 46],
      [-dy, 670 - x.y],
    ]) {
      if (Math.abs(d) < 1e-5) {
        if (z < 0) return;
        continue;
      }
      if (d > 0) lo = Math.max(lo, -z / d);
      else hi = Math.min(hi, -z / d);
    }
    if (lo >= hi) return;
    this.w.line(x.x + dx * lo, x.y + dy * lo, x.x + dx * hi, x.y + dy * hi, c, t, opacity);
  }
  dot(a: Point3, c = cyan, r = 4, outline = false) {
    const v = this.at(a);
    if (!v || !this.visible(v)) return;
    this.w.ring(v.x, v.y, r + 1.6, r + 1.6, bar, outline ? 3.5 : 0, 0.74);
    this.w.ring(v.x, v.y, r, r, c, outline ? 1.8 : 0);
  }
  label(a: Point3, text: string, c = ink, y = -24) {
    const v = this.at(a);
    if (!v || !this.visible(v, 0)) return;
    const label = short(
        text,
        Math.min(350, Math.max(64, this.ui.width - this.sidebar - 34)),
        11.5,
        true,
      ),
      size = measure(label, 11.5, true) + 20;
    const x = clamp(v.x - size * 0.5, this.sidebar + 3, this.ui.width - size - 4),
      top = clamp(v.y + y - 12, 49, 641);
    this.w.box(x, top, size, 24, bar, 6, 0, 0.91);
    this.w.text(label, x + size * 0.5, top + 11.5, 11.5, c, true, 0.5);
    if (label !== text) this.ui.help(x, top, size, 24, text);
  }
  box(t: JointPose, size: Point3, color = accent, opacity = 0.75) {
    const points = Array.from({ length: 8 }, (_, j) =>
      worldPoint(t, size.map((s, k) => s * (j & (1 << k) ? 0.5 : -0.5)) as Point3),
    );
    for (let k = 0; k < 3; k++)
      for (let n = 0; n < 8; n++)
        if (!(n & (1 << k))) this.line(points[n], points[n | (1 << k)], color, 1.3, opacity);
  }
  circle(a: Point3, r: number, c = cyan, plane = 1, opacity = 0.72) {
    if (!this.camera.visible(a, r)) return;
    const point = (n: number) => {
      const u = (n * Math.PI) / 16,
        p = [...a] as Point3;
      p[(plane + 1) % 3] += Math.cos(u) * r;
      p[(plane + 2) % 3] += Math.sin(u) * r;
      return p;
    };
    let last = point(0);
    for (let j = 1; j <= 32; j++) {
      const v = point(j);
      this.line(last, v, c, 1.5, opacity);
      last = v;
    }
  }
  axis(t: JointPose, n: number, active = -1) {
    for (let k = 0; k < 3; k++) {
      const v = [0, 0, 0] as Point3;
      v[k] = n;
      const end = worldPoint(t, v),
        c = axisColors[k];
      this.line(t.position, end, bar, 5, 0.78);
      this.line(t.position, end, c, k === active ? 3.6 : 2.4);
      this.dot(end, c, k === active ? 6 : 4.5);
    }
    this.dot(t.position, ink, 5);
  }
  bracket(o: Object3D, primary = true) {
    const p = this.at(o.position);
    if (!p || !this.visible(p, 100)) return;
    const c = primary ? accent : cyan;
    const w = this.w;
    if (o.kind === "prop") {
      this.box(o.root, o.size, c, primary ? 0.78 : 0.51);
      return;
    }
    const top = this.at(P.plus(o.position, [0, o.shape.height * 0.55, 0])),
      bottom = this.at(P.plus(o.position, [0, -o.shape.ground, 0]));
    if (!top || !bottom) return;
    const h = clamp(Math.abs(bottom.y - top.y) * 0.5 + 10, 16, 294),
      span = clamp(o.shape.radius * p.span * 1.6 + 10, 16, 170);
    const x = p.x,
      y = (top.y + bottom.y) * 0.5;
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        const ax = x + u * span,
          ay = y + v * h;
        w.line(ax, ay, ax - u * 11, ay, c, 1.7, 0.76);
        w.line(ax, ay, ax, ay - v * 11, c, 1.7, 0.76);
      }
  }
}
