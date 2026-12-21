import { Graphics as G, type Entity } from "@whatever-engine/api";
import { equip, propEntity } from "./shapes.ts";
import type { Gun } from "./weapons.ts";
import { P, clamp, linear, forward, place, pose, type Point3 } from "./space.ts";
import type { Session } from "./session.ts";

const spokes: Point3[] = Array.from({ length: 19 }, (_, i) => {
  const h = i / 9 - 1,
    r = Math.sqrt(1 - h * h);
  return [Math.sin(i * 2.3999) * r, h, Math.cos(i * 2.3999) * r];
});
export class Effects {
  private data = new Float32Array(12 * 1024);
  private buffer = G.createBuffer({ size: this.data.byteLength });
  private pipeline = G.createPipeline({
    shader: "editor://shaders/sparks.wgsl",
    bindings: ["storage"],
    topology: "triangle-strip",
    blend: "alpha",
    depthWrite: false,
    cull: "none",
  });
  private pass = G.createRenderPass({ draws: [], visibility: "both" });
  private bodies: { entity: Entity; source: Gun }[] = [];
  private count = 0;
  private drawBody(index: number, w: Gun, tip: Point3, axis: Point3) {
    let body = this.bodies[index];
    if (body?.source !== w) {
      const entity = body?.entity ?? propEntity();
      const parts = w.projectile?.parts;
      equip(entity, {
        id: w.id,
        name: w.name,
        color: w.color,
        shape: "ball",
        size: [0.18, 0.18, 0.18],
        parts,
        boundsOnly: !!parts,
      });
      body = this.bodies[index] = { entity, source: w };
    }
    place(body.entity, pose(tip, P.between(forward, axis)));
    body.entity.setEnabled(true);
  }
  private hideFrom(start: number) {
    for (let i = start; i < this.bodies.length; i++) this.bodies[i].entity.setEnabled(false);
  }
  private n = 0;
  line(a: Point3, b: Point3, color: Point3, r = 0.018, alpha = 1, tip = r) {
    if (this.n >= 1024 || alpha <= 0) return;
    const i = 12 * this.n++;
    this.data.set([...a, r, ...b, tip, ...color, alpha], i);
  }
  render(
    s: Session,
    effects?: { tracers: Session["weapons"]["tracers"]; flashes: Session["flashes"] },
  ) {
    const reduced = s.prefs.values.reduced;
    let count = 0;
    for (const t of effects?.tracers ?? s.weapons.traces()) {
      if (t.projectile && count < 32) {
        const w = s.mod.shelf.weapons.get(t.projectile);
        const d = P.unit(P.minus(t.at, t.from), forward);
        if (w?.projectile) this.drawBody(count++, w, t.at, d);
        const jet = P.plus(t.at, d, -0.34);
        this.line(jet, P.plus(jet, d, reduced ? -0.26 : -1.22), linear(t.color), 0.17, 0.77, 0.03);
        this.line(jet, P.plus(jet, d, -0.43), [1, 0.92, 0.67], 0.095, reduced ? 0.36 : 1, 0.016);
        if (!reduced)
          this.line(P.plus(jet, d, -0.9), P.plus(jet, d, -3.3), linear(t.color), 0.077, 0.66, 0.01);
        // An axial trail has no width when seen straight from the back.
        const side = P.unit(P.cross(d, Math.abs(d[1]) < 0.92 ? [0, 1, 0] : forward));
        const core = P.plus(jet, d, -0.13);
        this.line(P.plus(core, side, -0.1), P.plus(core, side, 0.1), [1, 0.69, 0.18], 0.13, 0.88);
        continue;
      }
      const remaining = clamp(1 - t.age / 0.205, 0, 1);
      const color = linear(t.color);
      this.line(
        t.from,
        t.at,
        color,
        t.radius * 1.25,
        remaining * (reduced ? 0.5 : 1),
        t.radius * 2.1,
      );
    }
    this.hideFrom(count);
    for (const f of effects?.flashes ?? s.flashes) {
      const large = f.radius > 0.28;
      const t = clamp(f.age / (large ? 0.49 : 0.31), 0, 1);
      if (t >= 1) continue;
      const col = linear(f.color);
      const size = large ? Math.min(f.radius, 7) : f.radius;
      if (f.shock && !reduced) {
        // Two layers of embers curl up around an expanding pressure wave.
        const radius = size * (1 - (1 - t) ** 3);
        const fire = Math.max(0, 1 - t * 1.72);
        if (fire > 0)
          for (let j = 0; j < spokes.length; j++) {
            const d = spokes[j];
            const origin = P.plus(f.at, [0, 1, 0], t * size * 0.56);
            const edge = radius * (0.39 + 0.07 * (j % 4));
            this.line(
              P.plus(origin, d, -0.11),
              P.plus(origin, d, edge),
              j % 2 ? [1, 0.17, 0.026] : col,
              0.38 * size * fire,
              0.64 * fire,
              0.127 * size * fire,
            );
            this.line(
              P.plus(origin, d, edge),
              P.plus(origin, d, edge * 1.19),
              col,
              0.059,
              fire,
              0.018,
            );
          }
        const at = P.plus(f.at, [0, 1, 0], 0.09 + 0.12 * t);
        let last = P.plus(at, [1, 0, 0], radius);
        for (let j = 1; j <= 32; j++) {
          const a = (j * Math.PI) / 16,
            next = P.plus(at, [Math.cos(a), 0, Math.sin(a)], radius);
          this.line(last, next, col, 0.14 * (1 - t), 0.89 * (1 - t));
          last = next;
        }
      }
      const n = reduced ? 4 : large ? 19 : 11;
      for (let i = 0; i < n; ++i) {
        const d = spokes[(7 * i + 2) % 19],
          end = size * (0.18 + t * 1.46 - 0.61 * t * t) * (0.78 + (i % 5) * 0.084);
        const r = Math.min(0.09, 0.013 + 0.055 * size) * (1 - t);
        this.line(P.plus(f.at, d, end * t * 0.83), P.plus(f.at, d, end), col, r, 1 - t, r * 0.39);
      }
    }
    this.flush();
  }
  flush() {
    if (this.n) this.buffer.write(this.data.subarray(0, this.n * 12));
    if (this.count !== this.n) {
      this.count = this.n;
      this.pass.setDraws(
        this.n
          ? [
              {
                pipeline: this.pipeline,
                bindings: [this.buffer],
                vertexCount: 4,
                instanceCount: this.n,
              },
            ]
          : [],
      );
    }
    this.n = 0;
  }
  hide() {
    this.hideFrom(0);
    this.n = 0;
    this.flush();
  }
  destroy() {
    for (const body of this.bodies) body.entity.destroy();
    this.bodies.length = 0;
    this.pass.destroy();
    this.pipeline.destroy();
    this.buffer.destroy();
  }
}
