import type { Thing } from "./prop.ts";
import type { Toolbox, Cursor } from "./toolbox.ts";
import type { Guides, Screen } from "./guides.ts";
import { near } from "./guides.ts";
import { type List, fmt, ink, bar, cyan } from "./ui.ts";
import { axes, axisColors, vector } from "./widgets.ts";
import { clamp, component, P, zero, up, duplicate, type Point3, type Rotation4 } from "./space.ts";
import { check, checkJoint } from "./rules.ts";
import type { Connection } from "./joints.ts";

type Item = { o: Thing; initial: Point3; at: Point3; rotation: Rotation4 };
type Picked = { rows: Item[]; links: Connection[] };
type Handle = Screen & { dx: number; dy: number; axis: number };
type Drag = Picked & { handle: Handle; start: Screen; factor: number; moved: boolean };
const axesFor = (p: Thing, k: number) => {
  const d = p.source;
  if (k < 0 || d.shape === "ball" || (d.boundsOnly && d.parts?.length)) return [0, 1, 2];
  return k !== 1 && ["ring", "cylinder", "capsule"].includes(d.shape) ? [0, 2] : [k];
};
const height = (q: Rotation4, size: Point3) => {
  const n = P.rotate(P.inverse(q), up);
  return size.reduce((v, s, k) => v + Math.abs(n[k]) * s * 0.5, 0);
};
const pivots = ["Base", "Centre", "Each"] as const;
export class ScaleTool {
  private drag?: Drag;
  private locked = false;
  private pivot: (typeof pivots)[number] = "Base";
  constructor(
    private b: Toolbox,
    readonly snap: { snap: boolean },
  ) {
    const cancel = () => {
      this.drag = undefined;
    };
    b.add({
      page: "Build",
      id: "scale",
      name: "Scale",
      icon: "scale",
      hint: "Drag the centre or prop to scale · Drag X, Y or Z to stretch · Ctrl snaps",
      cancel,
      idle: cancel,
      mouse: (p) => this.input(p),
      guide: (g) => this.guide(g),
    });
  }
  private pick(): Picked {
    const s = this.b.s;
    const rows: Item[] = s.selectionGroup().flatMap((o) =>
      o.kind === "prop"
        ? [
            {
              o,
              initial: [...o.size] as Point3,
              at: [...o.position] as Point3,
              rotation: [...o.rotation] as Rotation4,
            },
          ]
        : [],
    );
    const ids = new Set(rows.map((t) => t.o.id));
    const links = [...s.joints.all.values()]
      .filter((l) => ids.has(l.spec.a) && ids.has(l.spec.b))
      .map(({ id, spec, enabled }) => ({ id, spec: duplicate(spec), enabled }));
    return { rows, links };
  }
  private change(group: Picked, k: number, factor: number) {
    const s = this.b.s,
      members = group.rows;
    if (!members.length) return;
    const main = members.find((t) => t.o.id === s.selected) ?? members[0];
    const uniform = k < 0 || this.locked || axesFor(main.o, k).length === 3;
    let min = 0,
      max = Infinity;
    for (const t of members)
      for (const j of axesFor(t.o, uniform ? -1 : k)) {
        min = Math.max(min, 0.005 / t.initial[j]);
        max = Math.min(max, 100 / t.initial[j]);
      }
    const ratio = clamp(factor, min, max);
    const groupScale = uniform && members.length > 1 && this.pivot !== "Each";
    const pivot = [...main.at] as Point3;
    if (groupScale) {
      for (let j = 0; j < 3; j++)
        pivot[j] = members.reduce((sum, t) => sum + t.at[j], 0) / members.length;
      if (this.pivot === "Base")
        pivot[1] = Math.min(...members.map((t) => t.at[1] - height(t.rotation, t.initial)));
    }
    const changes = members.map(({ o, initial, at, rotation }) => {
      const size = [...initial] as Point3;
      for (const j of axesFor(o, uniform ? -1 : k)) size[j] = clamp(initial[j] * ratio, 0.005, 100);
      if (o.source.shape === "capsule") size[1] = Math.max(size[1], size[0]);
      const centre = groupScale ? P.plus(pivot, P.minus(at, pivot), ratio) : ([...at] as Point3);
      if (!groupScale && this.pivot === "Base")
        centre[1] += height(rotation, size) - height(rotation, initial);
      check(
        s.props.get(o.id) === o && centre.every((n) => Math.abs(n) < 10000),
        "Invalid scale target",
      );
      return { id: o.id, size, at: centre, op: "resize" as const };
    });
    const links = groupScale
      ? group.links.map(({ id, spec, enabled }) => {
          const next = duplicate(spec);
          if (spec.localA) next.localA = P.scale(spec.localA, ratio);
          if (spec.localB) next.localB = P.scale(spec.localB, ratio);
          if (spec.length !== undefined) next.length = spec.length * ratio;
          checkJoint(next);
          return { id, spec: next, enabled };
        })
      : [];
    s.edit("scale props", () => {
      for (let j = 0; j < changes.length; j += 64) s.issue(...changes.slice(j, j + 64));
      for (const link of links)
        if (s.joints.all.has(link.id)) s.joints.add(link.spec, link.id, link.enabled);
    });
    return ratio;
  }
  // Preserve the pivot's local directions. Stagger overlapping handles along
  // their own axis instead of rotating the controls away from the prop.
  private handles(o: Thing) {
    const c = this.b.s.cameras;
    const base = c.project(o.position);
    if (!base) return [];
    const result: Handle[] = [{ x: base.x, y: base.y, dx: 0.78, dy: -0.63, axis: -1 }];
    for (let k = 0; k < 3; k++) {
      const v = P.rotate(o.rotation, component(zero(), k, Math.min(0.2, 45 / base.span)));
      const end = c.project(P.plus(o.position, v));
      const x = (end?.x ?? base.x) - base.x,
        y = (end?.y ?? base.y) - base.y;
      const n = Math.hypot(x, y);
      // A perfectly end-on axis has no projected direction. The numeric
      // dimensions stay available even when a handle is occluded.
      if (n < 0.08) continue;
      const dx = x / n,
        dy = y / n;
      let length = 79;
      while (
        result.some((h) => Math.hypot(base.x + dx * length - h.x, base.y + dy * length - h.y) < 24)
      )
        length += 26;
      result.push({ x: base.x + dx * length, y: base.y + dy * length, dx, dy, axis: k });
    }
    return result;
  }
  private handle(o: Thing, p: Screen) {
    const [centre, ...rows] = this.handles(o);
    if (!centre) return;
    if (Math.hypot(p.x - centre.x, p.y - centre.y) <= 13) return centre;
    return (
      rows.find((h) => Math.hypot(p.x - h.x, p.y - h.y) < 14) ??
      rows.find((h) => near(p, centre, h) < 10)
    );
  }
  private input(p: Cursor) {
    const { i, x, y } = p,
      s = this.b.s;
    if (!i.held && !i.pressed) {
      this.drag = undefined;
      return;
    }
    if (i.pressed) {
      this.drag = undefined;
      const selected = s.selection;
      const found = selected?.kind === "prop" ? this.handle(selected, p) : undefined;
      if (!found) {
        const o = p.hit.object;
        if (!o) {
          if (!i.shift) s.choose();
          return;
        }
        if (o.kind !== "prop") return s.report("Choose a prop to scale");
        if (i.shift) {
          s.choose(o.id, true);
          return;
        }
        this.b.select(o);
      }
      const main = s.selection;
      if (main?.kind !== "prop") return;
      const handle = found ?? this.handles(main)[0];
      if (handle) this.drag = { ...this.pick(), start: { x, y }, handle, moved: false, factor: 1 };
    }
    const d = this.drag;
    if (!d) return;
    const delta = (x - d.start.x) * d.handle.dx + (y - d.start.y) * d.handle.dy;
    if (!d.moved && Math.abs(delta) < 3) return;
    d.moved = true;
    const raw = 2 ** (clamp(delta, -1600, 1600) / (i.shift ? 440 : 88));
    const f = this.snap.snap !== i.ctrl ? Math.max(0.1, Math.round(raw * 10) / 10) : raw;
    if (Math.abs(f - d.factor) < 1e-6) return;
    d.factor = this.change(d, d.handle.axis, f) ?? 1;
  }
  private guide(g: Guides) {
    const o = this.b.s.selection;
    if (o?.kind !== "prop") return;
    const [c, ...handles] = this.handles(o);
    if (!c || !g.visible(c, 0)) return;
    const cursor = this.b.cursor;
    const hot = this.drag?.handle.axis ?? (cursor ? this.handle(o, cursor)?.axis : undefined);
    const w = g.w;
    for (const h of handles) {
      if (!g.visible(h, 0)) continue;
      const color = axisColors[h.axis];
      w.line(c.x, c.y, h.x, h.y, bar, 5);
      w.line(c.x, c.y, h.x, h.y, color, h.axis === hot ? 3.8 : 2);
      const n = hot === h.axis ? 12 : 10;
      w.box(h.x - n - 1, h.y - n - 1, n * 2 + 2, n * 2 + 2, bar, 4);
      w.box(h.x - n, h.y - n, n * 2, n * 2, color, 3);
      w.text(axes[h.axis], h.x, h.y, 12, bar, true, 0.5);
    }
    w.box(c.x - 10, c.y - 10, 20, 20, bar, 5);
    w.box(c.x - 8, c.y - 8, 16, 16, hot === -1 ? cyan : ink, 4);
    w.box(c.x - 4, c.y - 4, 8, 8, bar, 2);
    if (this.drag?.moved)
      g.label(
        o.position,
        fmt(this.drag.factor, 2) + "×   ·   " + o.size.map((n) => fmt(n, 2)).join(" × ") + " m",
        cyan,
        116,
      );
  }
  draw(l: List, o: Thing) {
    const s = this.b.s,
      n = s.selectionGroup().filter((m) => m.kind === "prop").length;
    l.header("Scale", n > 1 ? n + " props" : "metres");
    const start = this.pick(),
      initial = [...o.size] as Point3;
    l.row([
      ["½×", () => this.change(start, -1, 0.5)],
      ["2×", () => this.change(start, -1, 2)],
      ["5×", () => this.change(start, -1, 5)],
    ]);
    vector(
      l,
      this.b.dialogs,
      "Dimensions",
      initial,
      (v) => {
        const k = v.findIndex((a, k) => a !== initial[k]);
        if (k < 0) return;
        this.change(start, k, v[k] / initial[k]);
      },
      "m",
      0.005,
      0.005,
      100,
      () => this.reset(),
    );
    l.options(pivots, this.pivot, (p) => (this.pivot = p));
    l.note(
      this.pivot === "Each"
        ? "Keep each prop in place."
        : this.pivot === "Base"
          ? "Keep the bottom in place. Uniform scaling also changes spacing."
          : "Scale around the selection centre.",
    );
    const radial = axesFor(o, 1).length === 3;
    if (radial) l.note("This shape keeps its proportions.");
    else l.toggle("Lock proportions", this.locked, (v) => (this.locked = v));
    l.toggle("Snap to 10% steps", this.snap.snap, (v) => (this.snap.snap = v));
    l.button("Restore original sizes", () => this.reset());
  }
  private reset() {
    const s = this.b.s;
    s.edit("restore sizes", () => {
      for (const { o } of this.pick().rows) {
        const at = [...o.position] as Point3;
        if (this.pivot === "Base")
          at[1] += height(o.rotation, o.source.size) - height(o.rotation, o.size);
        s.issue({ op: "resize", id: o.id, size: [...o.source.size], at });
      }
    });
  }
}
