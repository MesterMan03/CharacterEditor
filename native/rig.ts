import { fitRig } from "../mods/editor/scripts/character/bind.ts";
import type { Swatch } from "../mods/editor/scripts/model/swatch.ts";
import type { DetailMesh } from "../mods/editor/scripts/character/geometry.ts";
import type { CharacterRig } from "../mods/fur/scripts/sdk.ts";

const bytes = (v: ArrayBufferView) =>
  Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64");
export function bindRig(
  lab: Swatch,
  mesh: DetailMesh,
  anchors: Float32Array,
  pile?: { data: Float32Array; detailed: number },
): CharacterRig {
  const { links, weights, pileVertices } = fitRig(lab, mesh);
  const points = new Float32Array(mesh.vertices.length * 8);
  for (let i = 0; i < mesh.vertices.length; i++) points.set(mesh.vertices[i], i * 8);
  return {
    version: 1,
    links,
    points: bytes(points),
    indices: bytes(new Uint32Array(mesh.indices)),
    weights: bytes(weights),
    anchors: bytes(anchors),
    pile: pile ? bytes(pile.data) : undefined,
    pileStart: pile?.detailed ? 98304 : 49152,
    pileVertices,
  };
}
