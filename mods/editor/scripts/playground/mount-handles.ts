import type { Toolbox, Cursor } from "./toolbox.ts";
import type { MountDraft } from "./mount-draft.ts";
import {
  P,
  clamp,
  angles,
  component,
  zero,
  pose,
  worldPoint,
  rayPlane,
  type Point3,
  type JointPose,
  type Rotation4,
} from "./space.ts";
import { near, type Guides } from "./guides.ts";
import { rings, ringAt, paintRings, startTurn } from "./rotation-rings.ts";
import { quantize } from "./transform-tools.ts";
import { fitPoint } from "./rig-tools.ts";
import { cyan, fmt } from "./ui.ts";

type Base = { pivot: JointPose; parent: Rotation4; value: Point3; spin: Point3; scale: number };
type Drag = Base & {
  x: number;
  y: number;
  axis: number;
  dir: Point3;
  normal: Point3;
  at: Point3;
  turn?: ReturnType<typeof startTurn>;
  delta?: number;
};
const axis = (t: JointPose, i: number) => P.rotate(t.rotation, component(zero(), i, 1));
// A draft lives in the carrier's reference frame. Measure the drag in
// metres in the visible frame and convert once against its initial parent.
export function mountHandles(b: Toolbox, d: MountDraft, open: (lock: boolean) => void) {
  const s = b.s,
    camera = s.cameras;
  let drag: Drag | undefined;
  const cancel = () => {
    drag = undefined;
    d.endDrag();
  };
  function base(lock: boolean): Base | undefined {
    if (!d.host || !d.guest || d.stale || !d.preview) return;
    const c = d.rig("carrier"),
      r = d.rig("rider"),
      m = d.mount;
    if (lock) {
      const l = d.lock;
      if (!l) return;
      const parent = c.world[l.carrier.joint].rotation;
      const value = l.position ?? zero(),
        spin = l.rotation ?? d.bindRotation();
      const goal = P.plus(c.point(l.carrier), P.rotate(parent, value));
      return {
        pivot: pose(goal, P.combine(parent, P.euler(...spin))),
        parent,
        scale: 1,
        spin,
        value,
      };
    }
    const parent =
      m.carrierRoot && m.followRotation !== false
        ? c.world[m.carrierRoot.joint].rotation
        : c.root.rotation;
    const pivot = pose(
      fitPoint(r, m.riderRoot),
      P.combine(parent, P.euler(...(m.angles ?? zero()))),
    );
    return {
      pivot,
      parent,
      scale: m.relative ? c.model.height : 1,
      value: m.offset,
      spin: m.angles ?? zero(),
    };
  }
  function size(t: JointPose) {
    return clamp(80 / (camera.project(t.position)?.span ?? 180), 0.045, 25);
  }
  function pick(t: JointPose, p: Cursor) {
    const start = camera.project(t.position);
    if (!start || Math.hypot(start.x - p.x, start.y - p.y) < 9) return -1;
    let closest = 11,
      found = -1;
    for (let i = 0; i < 3; i++) {
      const tip = camera.project(worldPoint(t, component(zero(), i, size(t))));
      if (!tip) continue;
      const distance = near(p, start, tip);
      if (distance < closest) {
        found = i;
        closest = distance;
      }
    }
    return found;
  }
  function mouse(p: Cursor, lock: boolean, rotate: boolean) {
    const { i, x, y, ray } = p;
    if (!i.held && !i.pressed) {
      cancel();
      return;
    }
    if (i.pressed) {
      const start = base(lock);
      if (!start) return;
      const { pivot } = start;
      const h = rotate ? ringAt(rings(camera, pivot, size(pivot)), p) : undefined;
      if (rotate && !h) return;
      const k = h?.axis ?? pick(pivot, p);
      const dir = k < 0 ? camera.direction : axis(pivot, k);
      const normal =
        k < 0
          ? camera.direction
          : P.unit(P.plus(ray.direction, dir, -P.dot(ray.direction, dir)), camera.direction);
      const at = rayPlane(ray, pivot.position, normal) ?? pivot.position;
      drag = {
        ...start,
        x,
        y,
        dir,
        normal,
        axis: k,
        at,
        turn: h && startTurn(pivot, size(pivot), h, camera, ray),
      };
    }
    const a = drag;
    if (!a || (a.delta === undefined && Math.hypot(x - a.x, y - a.y) < 2)) return;
    const prefs = s.prefs.values;
    if (a.turn) {
      const change = quantize(a.turn.measure(ray, x - a.x, y - a.y), i.ctrl ? prefs.snapAngle : 0);
      if (a.delta === change) return;
      a.delta = change;
      const v = angles(
        P.combine(P.euler(...a.spin), P.euler(...component(zero(), a.axis, change))),
      );
      if (lock)
        d.setLock(
          "twist lock",
          {
            rotation: v,
            rotationAxes: d.lock.rotationAxes?.some(Boolean)
              ? d.lock.rotationAxes
              : [true, true, true],
          },
          true,
        );
      else d.change("turn rider", (m) => (m.angles = v), true);
      return;
    }
    const hit = rayPlane(ray, a.pivot.position, a.normal);
    if (!hit) return;
    let vector = P.minus(hit, a.at);
    if (a.axis >= 0) {
      const t = quantize(P.dot(vector, a.dir), i.ctrl ? prefs.snap : 0);
      if (t === a.delta) return;
      a.delta = t;
      vector = P.scale(a.dir, t);
    } else {
      if (i.shift) vector = P.scale(a.dir, -vector[1]);
      if (i.ctrl) vector = vector.map((v) => quantize(v, prefs.snap)) as Point3;
      a.delta = P.length(vector);
    }
    const bound = lock ? 5 : 8;
    const v = P.plus(a.value, P.rotate(P.inverse(a.parent), vector), 1 / a.scale).map((t) =>
      clamp(t, -bound, bound),
    ) as Point3;
    if (lock) d.setLock("move lock", { position: v }, true);
    else d.change("move rider", (m) => (m.offset = v), true);
  }
  function guide(g: Guides, p: Cursor | undefined, lock: boolean, rotate: boolean) {
    const t = base(lock)?.pivot;
    if (!t) return;
    const r = size(t);
    if (rotate) {
      const arcs = rings(camera, t, r);
      paintRings(g, arcs, drag?.axis ?? (p ? ringAt(arcs, p)?.axis : undefined) ?? -1);
      if (drag?.turn) {
        const end = P.rotate(
          P.combine(t.rotation, P.inverse(drag.pivot.rotation)),
          drag.turn.start,
        );
        g.line(t.position, P.plus(t.position, drag.turn.start, r), cyan, 1.5, 0.65);
        g.line(t.position, P.plus(t.position, end, r), cyan, 2.4);
      }
    } else g.axis(t, r, drag?.axis ?? (p ? pick(t, p) : -1));
    if (drag?.delta !== undefined)
      g.label(
        t.position,
        fmt(drag.delta * (rotate ? 1 : 100), 1) + (rotate ? "°" : " cm"),
        cyan,
        -40,
      );
  }
  for (const [id, title, lock, rotate] of [
    ["mount-drag", "Move rider", false, false],
    ["mount-turn", "Rotate rider", false, true],
    ["mount-offset", "Move contact", true, false],
    ["mount-angle", "Rotate contact", true, true],
  ] as const) {
    b.add({
      id,
      name: title,
      page: "Mount",
      icon: rotate ? "rotate" : "move",
      hint: rotate
        ? "Drag a coloured ring · Ctrl snaps to your angle step"
        : "Drag an arrow or the centre · Shift for depth · Ctrl snaps",
      arm: () => {
        open(lock);
        d.preview = true;
      },
      idle: cancel,
      cancel,
      mouse: (p) => mouse(p, lock, rotate),
      guide: (g, p) => guide(g, p, lock, rotate),
    });
  }
}
