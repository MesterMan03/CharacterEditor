import {
  BuiltInComponents as C,
  Engine,
  Physics,
  Scene,
  type Entity,
  type MeshInfo,
} from "@whatever-engine/api";
import type { ModelCollision, Prop } from "@mods/playground";
import { P, pose, linear, type Point3 } from "./space.ts";
import type { Material } from "./shapes.ts";

type Model = { info?: MeshInfo; solid?: MeshInfo; warning?: string };
const cache = new Map<string, Model>();
// Cache by file and selected scene rather than by instance. The game never
// accepts geometry or a path from another player's snapshot.
function inspect(d: Prop): Model {
  const m = d.model!;
  const key = JSON.stringify([m.mesh, m.scene, m.collider]);
  const cached = cache.get(key);
  if (cached) return cached;
  const result: Model = {};
  try {
    result.info = Scene.inspectMesh(m.mesh, { scene: m.scene, collision: !m.collider });
    result.solid = m.collider ? Scene.inspectMesh(m.collider, { collision: true }) : result.info;
  } catch (e) {
    result.warning = result.info ? "Missing collision model" : "Cannot load model";
    Engine.log("warn", d.name + " · " + result.warning + " · " + String(e));
  }
  if (cache.size >= 64) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}
function fit(info: MeshInfo, size: Point3) {
  const extent = P.minus(info.max, info.min);
  const center = P.plus(info.min, extent, 0.5);
  const scale = extent.map((v, i) => (v > 1e-8 ? size[i] / v : 1)) as Point3;
  return { center, scale };
}
function strategy(solid: MeshInfo | undefined, fixed: boolean, mode: ModelCollision) {
  if (mode === "primitive") return "primitive";
  if (fixed && mode === "auto" && solid?.geometry) return "mesh";
  return solid?.hull ? "hull" : "primitive";
}
export function modelLabel(
  d: Prop,
  fixed: boolean,
  mode: ModelCollision = d.model?.collision ?? "auto",
) {
  const { info, solid, warning } = inspect(d);
  const label = d.shape + " collider";
  if (!info || warning) return warning + " · " + label;
  const kind = strategy(solid, fixed, mode);
  const choice =
    kind === "mesh"
      ? "Triangle collider"
      : kind === "hull"
        ? "Convex hull"
        : mode === "primitive"
          ? label
          : label + (solid?.geometry ? " · no simple solid hull" : " · collision detail limit");
  return info.triangleCount + " triangles · " + choice;
}
export function modelCollision(d: Prop, size: Point3, fixed: boolean, mode: ModelCollision) {
  const { info, solid } = inspect(d);
  if (!info || !solid) return;
  const kind = strategy(solid, fixed, mode);
  const { center, scale } = fit(info, size);
  const point = (p: Point3) => P.multiply(P.minus(p, center), scale);
  if (kind === "mesh" && solid.geometry)
    return Physics.Shape.triMesh(solid.geometry.vertices.map(point), solid.geometry.indices);
  if (kind === "hull" && solid.hull) return Physics.Shape.convexHull(solid.hull.map(point));
}
export function equipModel(entity: Entity, d: Prop, m: Material) {
  const { info } = inspect(d);
  if (!info) return;
  const { scale, center } = fit(info, m.size ?? d.size);
  const local = pose(P.scale(P.multiply(center, scale), -1), undefined, scale);
  const color = linear(m.color ?? d.color);
  entity.setComponent(new C.Transform(local)).setComponent(
    new C.MeshRenderer({
      mesh: d.model!.mesh,
      scene: d.model!.scene,
      shader: "editor://shaders/model.wgsl",
      instanceData: [...color, m.ghost ? -1 : m.on ? 2 : (m.shine ?? 0)],
      visibility: m.ghost ? "main" : "both",
      castShadows: !m.ghost,
    }),
  );
  return local;
}
