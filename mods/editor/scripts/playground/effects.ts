import { Graphics as G } from "@whatever-engine/api";
import { P, clamp, linear, type Point3 } from "./space.ts";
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
  private count = 0;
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
    for (const t of effects?.tracers ?? s.weapons.tracers) {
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
    for (const f of effects?.flashes ?? s.flashes) {
      const large = f.radius > 0.28;
      const t = clamp(f.age / (large ? 0.49 : 0.31), 0, 1);
      if (t >= 1) continue;
      const col = linear(f.color);
      const size = large ? Math.min(f.radius, 7) : f.radius;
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
    this.n = 0;
    this.flush();
  }
  destroy() {
    this.pass.destroy();
    this.pipeline.destroy();
    this.buffer.destroy();
  }
}
