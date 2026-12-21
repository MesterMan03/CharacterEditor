import { equipModel, modelCollision } from "./models.ts";
import type { Part, Prop } from "@mods/playground";
import { BuiltInComponents as C, Scene, type Entity, Physics } from "@whatever-engine/api";
import { P, clamp, packed, pose, worldPoint, unitQ, zero, type Point3 } from "./space.ts";

const tau = 2 * Math.PI;
export type Material = {
  color?: string;
  shine?: number;
  ghost?: boolean;
  on?: boolean;
  size?: Point3;
};
export type Mesh = { vertices: Float32Array; indices: Uint32Array };
function slope(v: Point3): Point3[] {
  const [x, y, z] = P.scale(v, 0.5);
  return [
    [-x, -y, -z],
    [x, -y, -z],
    [x, -y, z],
    [-x, -y, z],
    [-x, y, -z],
    [x, y, -z],
  ];
}
export function geometry(d: Prop, options: Material = {}): Mesh {
  const points: number[] = [],
    triangles: number[] = [];
  const ratio = options.size
    ? (d.size.map((n, k) => options.size![k] / n) as Point3)
    : ([1, 1, 1] as Point3);
  function part(m: Part, main: boolean) {
    if (m.boundsOnly) return;
    const q = m.angles ? P.euler(...m.angles) : unitQ(),
      tr = pose(m.position ?? zero(), q);
    const color = packed(((main || d.boundsOnly) && options.color) || m.color);
    const style = options.ghost
      ? -1
      : d.device === "lamp" && options.on
        ? 2
        : (options.shine ?? 0.1);
    const vertex = (p: Point3, n: Point3) => {
      const v = P.multiply(worldPoint(tr, p), ratio);
      const u = P.rotate(q, n);
      const normal = P.unit([u[0] / ratio[0], u[1] / ratio[1], u[2] / ratio[2]]);
      const i = points.length / 8;
      points.push(...v, color, style, ...normal);
      return i;
    };
    const face = (normal: Point3, ...corners: Point3[]) => {
      const a = corners.map((v) => vertex(v, normal));
      for (let j = 2; j < a.length; j++) triangles.push(a[0], a[j - 1], a[j]);
    };
    const r = P.scale(m.size, 0.5);
    if (m.shape === "box") {
      const bevel = Math.min(0.018, Math.min(...r) * 0.18);
      const inner = P.minus(r, [bevel, bevel, bevel]);
      // Four samples along each side leave a flat middle and a short
      // rounded highlight along the exposed edges of every block.
      for (let k = 0; k < 3; k++)
        for (const sign of [-1, 1]) {
          const a = (k + 1) % 3,
            b = (k + 2) % 3;
          const start = points.length / 8;
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++) {
              const base = zero(),
                n = zero();
              base[k] = inner[k] * sign;
              base[a] = inner[a] * (i < 2 ? -1 : 1);
              base[b] = inner[b] * (j < 2 ? -1 : 1);
              n[k] = sign;
              n[a] = i === 0 ? -1 : i === 3 ? 1 : 0;
              n[b] = j === 0 ? -1 : j === 3 ? 1 : 0;
              const norm = P.unit(n);
              vertex(P.plus(base, norm, bevel), norm);
              if (i && j) {
                const v = start + i * 4 + j;
                triangles.push(v - 5, v - 1, v, v, v - 4, v - 5);
              }
            }
        }
    } else if (m.shape === "ramp") {
      const [a, b, c, e, f, g] = slope(m.size);
      face([0, -1, 0], a, b, c, e);
      face([0, 0, -1], a, b, g, f);
      face([-1, 0, 0], a, e, f);
      face([1, 0, 0], b, c, g);
      face(P.unit([0, r[2], r[1]]), e, c, g, f);
    } else {
      const ring = m.shape === "ring",
        sides = ring ? 36 : 24;
      const half = m.shape === "capsule" ? Math.min(r[1], r[0], r[2]) : r[1];
      const tube = Math.min(r[1], 0.45 * Math.min(r[0], r[2]));
      const profile: [number, number, number, number, number][] = [];
      if (m.shape === "cylinder") {
        const b = Math.min(0.014, 0.22 * Math.min(...r));
        for (const s of [-1, 1]) {
          const rows: [number, number, number, number, number][] = [
            [0, 0, r[1] * s, 0, s],
            [r[0] - b, r[2] - b, r[1] * s, 0, s],
            [r[0], r[2], (r[1] - b) * s, 1, 0],
          ];
          profile.push(...(s === -1 ? rows : rows.reverse()));
        }
      } else
        for (let j = 0; j <= 16; j++) {
          const a = ring ? (j * tau) / 16 : (j / 16 - 0.5) * Math.PI;
          const u = Math.cos(a),
            v = Math.sin(a);
          profile.push(
            ring
              ? [r[0] - tube + tube * u, r[2] - tube + tube * u, r[1] * v, u, v]
              : [r[0] * u, r[2] * u, half * v + (j < 8 ? -1 : 1) * (r[1] - half), u, v],
          );
          if (j === 7 && m.shape === "capsule") profile.push([r[0], r[2], -(r[1] - half), 1, 0]);
        }
      const start = points.length / 8;
      for (const [j, [rx, rz, y, n, h]] of profile.entries())
        for (let i = 0; i < sides; i++) {
          const u = Math.cos((i * tau) / sides),
            v = Math.sin((i * tau) / sides);
          vertex([u * rx, y, v * rz], P.unit([n * u, h, n * v]));
          if (j) {
            const a = start + j * sides + i,
              b = start + j * sides + ((i + 1) % sides);
            triangles.push(a - sides, a, b, b, b - sides, a - sides);
          }
        }
    }
  }
  part(d, true);
  for (const p of d.parts ?? []) part(p, false);
  if (!triangles.length) throw Error("Empty prop " + d.name);
  return { vertices: new Float32Array(points), indices: new Uint32Array(triangles) };
}

function collider(shape: Part["shape"], size: Point3): Physics.ShapeData {
  const [x, h, z] = size,
    r = Math.min(x, z) * 0.5;
  switch (shape) {
    case "box":
      return Physics.Shape.box({ size });
    case "ball":
      return Physics.Shape.sphere(Math.min(r, h * 0.5));
    case "cylinder":
      return Physics.Shape.cylinder({ radius: r, height: h });
    case "capsule":
      return Physics.Shape.capsule({ radius: Math.min(r, h * 0.5), height: h });
    case "ramp":
      return Physics.Shape.convexHull(slope(size));
    case "ring": {
      const tube = Math.min(h * 0.5, r * 0.45),
        radius = r - tube;
      return {
        type: "compound",
        parts: Array.from({ length: 14 }, (_, i) => {
          const theta = (i * tau) / 14;
          return {
            position: [radius * Math.cos(theta), 0, radius * Math.sin(theta)],
            rotation: P.euler(0, (-i * 360) / 14, 0),
            shape: Physics.Shape.box({ size: [tube * 2, h, ((radius + 0.65 * tube) * tau) / 14] }),
          };
        }),
      };
    }
  }
}
export function collision(
  d: Prop,
  size: Point3,
  fixed = false,
  mode = d.model?.collision ?? "auto",
): Physics.ShapeData {
  if (d.model) return modelCollision(d, size, fixed, mode) ?? collider(d.shape, size);
  if (!d.boundsOnly || !d.parts?.length) return collider(d.shape, size);
  const ratio = d.size.map((n, k) => size[k] / n) as Point3;
  return {
    type: "compound",
    parts: d.parts
      .filter((p) => !p.boundsOnly)
      .map((p) => ({
        position: P.multiply(p.position ?? zero(), ratio),
        rotation: P.euler(...(p.angles ?? zero())),
        shape: collider(p.shape === "ring" ? "cylinder" : p.shape, P.multiply(p.size, ratio)),
      })),
  };
}
const cache = new WeakMap<Prop, Mesh>();
export function equip(entity: Entity, d: Prop, m: Material = {}) {
  if (d.model) {
    const local = equipModel(entity, d, m);
    if (local) return local;
  }
  const basic =
    !m.ghost &&
    !m.color &&
    !m.shine &&
    !m.on &&
    (!m.size || m.size.every((x, i) => d.size[i] === x));
  const mesh = (basic && cache.get(d)) || geometry(d, m);
  if (basic) cache.set(d, mesh);
  entity.setMeshGeometry(mesh.vertices, mesh.indices, true);
  return pose();
}
export function propEntity(ghost = false) {
  return Scene.createEntity()
    .setComponent(new C.Transform())
    .setComponent(
      new C.MeshRenderer({
        shader: "editor://shaders/prop.wgsl",
        visibility: ghost ? "main" : "both",
        castShadows: !ghost,
      }),
    );
}
let serial = 0;
export function mirror(size: Point3, pixels: number) {
  const [w, h, d] = size;
  const name = "glass" + ++serial;
  const scale = pixels / Math.max(w, h);
  const resolution = (span: number) => clamp(Math.round(span * scale), 32, 1536);
  const eye = Scene.createEntity()
    .setComponent(new C.Transform())
    .setComponent(
      new C.Camera({
        target: { name, size: [resolution(w), resolution(h)], mirror: [w, h] },
        znear: 0.016,
        zfar: 1200,
      }),
    );
  const glass = Scene.createEntity()
    .setComponent(new C.Transform())
    .setComponent(
      new C.MeshRenderer({
        shader: "editor://shaders/mirror.wgsl",
        cameraFeed: name,
        castShadows: false,
        visibility: "main",
      }),
    )
    .setMeshGeometry(
      new Float32Array([
        -w / 2,
        -h / 2,
        0,
        0,
        1,
        0,
        0,
        1,
        w / 2,
        -h / 2,
        0,
        1,
        1,
        0,
        0,
        1,
        w / 2,
        h / 2,
        0,
        1,
        0,
        0,
        0,
        1,
        -w / 2,
        h / 2,
        0,
        0,
        0,
        0,
        0,
        1,
      ]),
      new Uint32Array([0, 1, 2, 0, 2, 3]),
      true,
    );
  const offset: Point3 = [0, 0, d * 0.5 + 0.0025];
  return {
    glass,
    eye,
    pixels,
    offset,
    destroy() {
      glass.destroy();
      eye.destroy();
    },
  };
}
