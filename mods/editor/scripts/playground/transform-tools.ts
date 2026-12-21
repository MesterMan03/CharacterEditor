import { rings, ringAt, paintRings, startTurn } from "./rotation-rings.ts";
import type { Toolbox, Cursor } from "./toolbox.ts";
import type { Object3D } from "./room.ts";
import {
  P,
  clamp,
  angles,
  pose,
  component,
  zero,
  up,
  unitQ,
  rayPlane,
  worldPoint,
  type Point3,
  type JointPose,
  type Rotation4,
} from "./space.ts";
import { near, type Guides } from "./guides.ts";
import { vector, axes } from "./widgets.ts";
import { type List, fmt, cyan } from "./ui.ts";
import { check } from "./rules.ts";

export function quantize(v: number, n: number) {
  return n > 0 ? Math.round(v / n) * n : v;
}
type Record3D = { o: Object3D; at: Point3; q: Rotation4 };
type Drag = {
  rows: Record3D[];
  x: number;
  y: number;
  initial: Point3;
  v: Point3;
  axis: number;
  origin: JointPose;
  normal: Point3;
  rotating: boolean;
  turn?: ReturnType<typeof startTurn>;
  degrees?: number;
  arcEnd?: Point3;
  moved?: boolean;
};
function unit(k: number) {
  return component(zero(), k, 1);
}
export class Transforms {
  snap = false;
  local = true;
  axis = 1;
  drag?: Drag;
  constructor(public b: Toolbox) {
    const cancel = () => (this.drag = undefined);
    for (const [id, name, icon, hint] of [
      ["move", "Move", "move", "Drag a body or axis · Shift moves vertically · Ctrl snaps"],
      [
        "rotate",
        "Rotate",
        "rotate",
        "Drag a ring to turn · Ctrl snaps · Drag the centre for the selected axis",
      ],
    ] as const)
      b.add({
        page: "Build",
        id,
        name,
        icon,
        hint,
        cancel,
        idle: cancel,
        mouse: (p) => this.input(p, id === "rotate"),
        guide: (g) => this.guide(g),
      });
  }
  private basis(o: Object3D) {
    return pose([...o.position], this.local ? [...o.rotation] : unitQ());
  }
  private size(t: JointPose) {
    const view = this.b.s.cameras.project(t.position);
    return view ? clamp(73 / view.span, 0.05, 95) : 0.6;
  }
  private axisAt(t: JointPose, x: number, y: number) {
    const camera = this.b.s.cameras,
      n = this.size(t),
      v = camera.project(t.position);
    if (!v || Math.hypot(v.x - x, v.y - y) < 8) return -1;
    let best = 10,
      axis = -1;
    for (let k = 0; k < 3; k++) {
      const end = camera.project(worldPoint(t, P.scale(unit(k), n)));
      if (!end) continue;
      const d = near({ x, y }, v, end);
      if (d < best) {
        best = d;
        axis = k;
      }
    }
    return axis;
  }
  private records() {
    return this.b.s
      .selectionGroup()
      .filter((o) => o.kind !== "actor" || !o.riding)
      .map((o) => ({ o, at: [...o.position] as Point3, q: [...o.rotation] as Rotation4 }));
  }
  private transform(
    rows: Record3D[],
    pivot: Point3,
    offset: Point3,
    rotation: Rotation4 = unitQ(),
  ) {
    const s = this.b.s;
    s.edit(this.b.tool === "rotate" ? "rotate selection" : "move selection", () => {
      for (const r of rows) {
        if (s.objects.get(r.o.id) !== r.o) continue;
        const to = P.plus(P.plus(pivot, offset), P.rotate(rotation, P.minus(r.at, pivot)));
        const q = angles(P.combine(rotation, r.q));
        check(
          to.every((n) => Math.abs(n) < 9999),
          "Outside construction area",
        );
        s.issue({ op: "move", id: r.o.id, at: to, angles: q });
      }
    });
  }
  private input(p: Cursor, rotating: boolean) {
    const b = this.b,
      s = b.s,
      { i, x, y, hit, ray } = p;
    if (!i.held && !i.pressed) {
      this.drag = undefined;
      return;
    }
    if (i.pressed) {
      const baseline = s.selection ? this.basis(s.selection) : undefined;
      const center = baseline && s.cameras.project(baseline.position);
      const handle =
        rotating && baseline && center && Math.hypot(center.x - x, center.y - y) >= 8
          ? ringAt(rings(s.cameras, baseline, this.size(baseline)), p)
          : undefined;
      let axis = rotating ? (handle?.axis ?? -1) : baseline ? this.axisAt(baseline, x, y) : -1;
      if (axis < 0) {
        if (!hit.object) {
          s.choose();
          return;
        }
        if (i.shift && !s.multi.has(hit.object.id) && s.selection) {
          s.choose(hit.object.id, true);
          return;
        }
        b.select(hit.object);
      }
      const o = s.selection;
      if (!o) return;
      check(o.kind !== "actor" || !o.riding, "Move the carrier or edit the mount offset");
      if (axis < 0 && rotating) axis = this.axis;
      else if (axis < 0 && i.shift) axis = 1;
      if (axis >= 0) this.axis = axis;
      const origin = this.basis(o);
      const v = axis >= 0 ? P.rotate(origin.rotation, unit(axis)) : up;
      const flat = axis < 0 && Math.abs(ray.direction[1]) > 0.07 && !i.option;
      const normal =
        axis < 0
          ? flat
            ? up
            : s.cameras.direction
          : P.unit(P.plus(ray.direction, v, -P.dot(ray.direction, v)), up);
      const initial = rayPlane(ray, origin.position, normal) ?? origin.position;
      this.drag = {
        origin,
        initial,
        axis,
        normal,
        v,
        x,
        y,
        rows: this.records(),
        rotating,
        turn: handle && startTurn(origin, this.size(origin), handle, s.cameras, ray),
      };
    }
    const d = this.drag;
    if (!d || (!d.moved && Math.hypot(x - d.x, y - d.y) < 3)) return;
    d.moved = true;
    const snap = this.snap !== i.ctrl,
      pref = s.prefs.values;
    if (rotating) {
      const degrees = quantize(
        d.turn ? d.turn.measure(ray, x - d.x, y - d.y) : (x - d.x + (d.y - y) * 0.25) * 0.63,
        snap ? pref.snapAngle : 0,
      );
      if (d.degrees === degrees) return;
      d.degrees = degrees;
      const t = P.euler(...P.scale(unit(d.axis), degrees));
      const q = P.combine(P.combine(d.origin.rotation, t), P.inverse(d.origin.rotation));
      if (d.turn) d.arcEnd = P.rotate(q, d.turn.start);
      this.transform(d.rows, d.origin.position, zero(), q);
    } else {
      const point = rayPlane(ray, d.origin.position, d.normal);
      if (!point) return;
      let v = P.minus(point, d.initial);
      if (d.axis >= 0) {
        const k = quantize(P.dot(v, d.v), snap ? pref.snap : 0);
        v = P.scale(d.v, k);
      } else if (snap) v = v.map((n) => quantize(n, pref.snap)) as Point3;
      this.transform(d.rows, d.origin.position, v);
    }
  }
  private guide(g: Guides) {
    const s = this.b.s,
      o = s.selection;
    if (!o) return;
    const tr = this.basis(o);
    const p = this.b.cursor;
    if (this.b.tool === "rotate") {
      const arcs = rings(s.cameras, tr, this.size(tr));
      const d = this.drag,
        center = g.at(tr.position);
      const h =
        !d && p && center && Math.hypot(p.x - center.x, p.y - center.y) >= 8
          ? ringAt(arcs, p)
          : undefined;
      paintRings(g, arcs, d?.axis ?? h?.axis ?? -1);
      const pivot = tr.position;
      if (d?.turn && d.arcEnd) {
        const end = P.plus(pivot, d.arcEnd, d.turn.radius);
        g.line(pivot, P.plus(pivot, d.turn.start, d.turn.radius), cyan, 1.6, 0.64);
        g.line(pivot, end, cyan, 2.4);
        g.dot(end, cyan, 4);
      }
      g.dot(pivot, cyan, 3);
    } else g.axis(tr, this.size(tr), this.drag?.axis ?? (p ? this.axisAt(tr, p.x, p.y) : -1));
    if (this.drag)
      g.label(
        tr.position,
        this.drag.rotating
          ? axes[this.drag.axis] + "  " + fmt(this.drag.degrees ?? 0, 1) + "°"
          : o.position.map((n) => fmt(n)).join("   ") + " m",
        cyan,
        this.drag.rotating ? -98 : 21,
      );
  }
  draw(l: List, o: Object3D) {
    if (o.kind === "actor" && o.riding) {
      l.note("Use Mounting to adjust this rider.");
      return;
    }
    const s = this.b.s,
      n = s.selectionGroup().length;
    l.header("Transform", n > 1 ? n + " objects" : "metres");
    if (this.b.tool === "rotate")
      l.options(axes, axes[this.axis], (k) => (this.axis = axes.indexOf(k)));
    l.row([
      ["World", () => (this.local = false), this.local ? "" : "on"],
      ["Local", () => (this.local = true), this.local ? "on" : ""],
      ["Snap", () => (this.snap = !this.snap), this.snap ? "on" : ""],
    ]);
    vector(
      l,
      this.b.dialogs,
      "Position",
      o.position,
      (v) => this.transform(this.records(), o.position, P.minus(v, o.position)),
      "m",
      0.009,
      -9999,
      9999,
    );
    vector(
      l,
      this.b.dialogs,
      "Rotation",
      angles(o.rotation),
      (v) =>
        this.transform(
          this.records(),
          o.position,
          zero(),
          P.combine(P.euler(...v), P.inverse(o.rotation)),
        ),
      "°",
      0.5,
      -360,
      360,
    );
    if (this.snap)
      l.note(
        "Snap " +
          fmt(s.prefs.values.snap) +
          " m   ·   " +
          s.prefs.values.snapAngle +
          "°   ·   Ctrl to bypass",
      );
  }
}
