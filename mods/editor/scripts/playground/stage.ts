import { BuiltInComponents as C, Scene, Graphics as G } from "@whatever-engine/api";
import type { Stage } from "@mods/playground";
import { P, packed, linear, type Point3 } from "./space.ts";
import type { Preferences } from "./preferences.ts";
export const studio: Stage = {
  id: "empty",
  name: "Studio",
  ground: "#777489",
  tile: "#9997ad",
  sky: "#333144",
  horizon: "#8a869c",
};
export const defaultLighting = () => ({
  strength: 1,
  angle: 318,
  elevation: 46,
  warmth: 0.25,
  ambient: 0.57,
  rim: 0.6,
  tint: "#fff4ed",
  sky: true,
});
export type Lighting = ReturnType<typeof defaultLighting>;

function build(d: Stage, grid: boolean, sky: boolean) {
  const vertices: number[] = [],
    triangles: number[] = [];
  function quad(a: Point3, b: Point3, c: Point3, e: Point3, x: number, y: number, n: number) {
    const first = vertices.length / 8;
    for (const p of [a, b, c, e]) vertices.push(...p, x, y, n === 0 ? 1 : 0, n, 0);
    triangles.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const m = d.size ?? 64;
  quad(
    [-m, 0, -m],
    [-m, 0, m],
    [m, 0, m],
    [m, 0, -m],
    packed(d.ground),
    packed(d.tile),
    grid ? 1 : 0,
  );
  if (sky) {
    const r = 480,
      s = packed(d.sky),
      h = packed(d.horizon);
    for (let i = 0; i < 3; i++)
      for (const k of [-1, 1]) {
        const corner = (a: number, b: number) => {
          const p: Point3 = [0, 0, 0];
          p[i] = k * r;
          p[(i + 1) % 3] = a * r;
          p[(i + 2) % 3] = b * r;
          return p;
        };
        quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), s, h, -1);
      }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(triangles) };
}
export function darkenEditor() {
  const scene = Scene.initialScene()!;
  for (const name of ["key", "fill", "rim", "coat", "floor"]) scene.get(name).setEnabled(false);
}
export class Environment {
  private key = Scene.createEntity().setComponent(new C.DirectionalLight());
  private rim = Scene.createEntity().setComponent(new C.DirectionalLight());
  private fill = Scene.createEntity().setComponent(new C.AmbientLight());
  private floor = Scene.createEntity()
    .setComponent(new C.Transform())
    .setComponent(
      new C.MeshRenderer({
        shader: "editor://shaders/stage.wgsl",
        castShadows: false,
      }),
    );
  lighting = defaultLighting();
  private surface = "";
  private last = "";
  visible = true;
  definition: Stage = studio;
  constructor(
    readonly preferences: Preferences,
    readonly preview = false,
  ) {
    this.refresh();
  }
  show(visible: boolean) {
    if (visible === this.visible) return;
    for (const e of [this.key, this.rim, this.fill, this.floor]) e.setEnabled(visible);
    this.visible = visible;
  }
  refresh() {
    const d = this.definition,
      p = this.lighting;
    const grid = this.preferences.values.grid && !this.preview;
    const key = [d.ground, d.tile, d.sky, d.horizon, d.size, p.sky, grid].join();
    if (key !== this.surface) {
      const mesh = build(d, grid, p.sky);
      this.floor.setMeshGeometry(mesh.vertices, mesh.indices, true);
      this.surface = key;
    }
    const l = JSON.stringify([d.sun, d.brightness, p]);
    if (this.last === l) return;
    const hue = linear(p.tint),
      az = (p.angle * Math.PI) / 180,
      e = (p.elevation * Math.PI) / 180;
    const vector = d.sun ?? [Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)];
    const power = p.strength * (d.brightness ?? 1);
    this.key.editComponent(C.DirectionalLight, (s) => {
      s.direction = P.unit(vector);
      s.intensity = power * 1.1;
      s.color = P.lerp([1, 1, 1], hue, p.warmth);
      s.shadows = false;
    });
    this.rim.editComponent(C.DirectionalLight, (s) => {
      s.direction = P.unit([0.4, 0.46, -0.84]);
      s.intensity = power * p.rim;
      s.color = [0.8, 0.85, 1];
    });
    this.fill.editComponent(C.AmbientLight, (s) => {
      s.intensity = p.ambient;
      s.color = [0.91, 0.92, 1];
    });
    this.last = l;
  }
  destroy() {
    for (const e of [this.floor, this.key, this.rim, this.fill]) e.destroy();
  }
}

// Contact records are cheap even for a tower of hundreds of props. The room
// collects only visible contacts and uploads them together, in one draw.
export class Contact {
  readonly data = new Float32Array(8);
  showing = false;
  show(on: boolean) {
    this.showing = on;
  }
  under(at: Point3, span: number, depth: number, yaw: number, clearance = 0, floor = 0) {
    const fall = Math.min(1, Math.max(0, 1 - clearance * 0.56));
    this.showing = fall > 0.04;
    if (!this.showing) return;
    const a = (yaw * Math.PI) / 180;
    const size = 1.53 + 0.46 * (1 - fall);
    this.data.set([
      at[0],
      at[2],
      span * size,
      depth * size,
      Math.cos(a),
      Math.sin(a),
      floor + 0.002,
      0.52 * fall * fall,
    ]);
  }
}
export class Shadows {
  private points = new Float32Array(8 * 1088);
  private buffer = G.createBuffer({ size: this.points.byteLength });
  private pipeline = G.createPipeline({
    shader: "editor://shaders/contact.wgsl",
    bindings: ["storage"],
    topology: "triangle-strip",
    blend: "alpha",
    depthWrite: false,
    cull: "none",
  });
  private pass = G.createRenderPass({ draws: [], visibility: "both" });
  private count = 0;
  render(objects?: Iterable<{ contact: Contact }>) {
    let count = 0,
      changed = false;
    if (objects)
      for (const { contact } of objects) {
        if (!contact.showing) continue;
        const i = count++ * 8,
          d = contact.data;
        if (!changed)
          for (let j = 0; j < 8; j++)
            if (this.points[i + j] !== d[j]) {
              changed = true;
              break;
            }
        if (changed) this.points.set(d, i);
      }
    if (count && changed) this.buffer.write(this.points.subarray(0, count * 8));
    if (count !== this.count) {
      this.count = count;
      this.pass.setDraws(
        count
          ? [
              {
                pipeline: this.pipeline,
                bindings: [this.buffer],
                vertexCount: 4,
                instanceCount: count,
              },
            ]
          : [],
      );
    }
  }
  destroy() {
    this.pass.destroy();
    this.pipeline.destroy();
    this.buffer.destroy();
  }
}
