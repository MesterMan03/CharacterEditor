// Rebuild the two original GLB samples with bun native/model-assets.ts.
// Each surface has a material, and the intentionally off-centre node tests
// that collision generation, placement and the renderer share a model space.
import { join } from "node:path";
type V = [number, number, number];
const colors = ["#242341", "#53cecf", "#f5eede", "#ffbe4f", "#f55e7b", "#846be1"];
const surfaces = colors.map(() => [] as number[]);
function face(m: number, a: V, b: V, c: V, d?: V) {
  surfaces[m].push(...a, ...b, ...c);
  if (d) surfaces[m].push(...a, ...c, ...d);
}
async function glb(name: string) {
  const materials: object[] = [],
    primitives: object[] = [],
    bufferViews: object[] = [],
    accessors: object[] = [];
  const parts: Uint8Array[] = [];
  let length = 0;
  for (const [i, coords] of surfaces.entries()) {
    if (!coords.length) continue;
    const min = [Infinity, Infinity, Infinity],
      max = min.map((x) => -x);
    coords.forEach((v, j) => {
      min[j % 3] = Math.min(v, min[j % 3]);
      max[j % 3] = Math.max(v, max[j % 3]);
    });
    const bytes = new Uint8Array(new Float32Array(coords).buffer);
    const ix = primitives.length;
    const baseColorFactor = [0, 1, 2].map((n) =>
      Math.pow(parseInt(colors[i].slice(n * 2 + 1, n * 2 + 3), 16) / 255, 2.2),
    );
    materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: [...baseColorFactor, 1],
        metallicFactor: 0,
        roughnessFactor: 0.42,
      },
    });
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target: 34962 });
    accessors.push({
      bufferView: ix,
      componentType: 5126,
      count: coords.length / 3,
      type: "VEC3",
      min,
      max,
    });
    primitives.push({ attributes: { POSITION: ix }, material: ix });
    parts.push(bytes);
    length += bytes.length;
    coords.length = 0;
  }
  const doc = {
    asset: { version: "2.0", generator: "Character Editor / Model Box" },
    scene: 0,
    scenes: [{ name, nodes: [0] }],
    nodes: [{ name, mesh: 0, translation: [2.5, 0.25, -1] }],
    meshes: [{ primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  };
  const json = JSON.stringify(doc);
  const bytes = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4, " "));
  const size = 28 + bytes.length + length;
  const header = new Uint32Array([0x46546c67, 2, size, bytes.length, 0x4e4f534a]);
  const bin = new Uint32Array([length, 0x004e4942]);
  const file = join(import.meta.dir, "../mods/modelbox/assets/models/" + name + ".glb");
  await Bun.write(file, new Blob([header, bytes, bin, ...parts]));
  console.log(name, size + " bytes", length / 36 + " triangles");
}

const pi = Math.PI;
const profile = [
  [-0.21, 0.24],
  [-0.16, 0.31],
  [-0.105, 0.31],
  [0.105, 0.31],
  [0.16, 0.31],
  [0.21, 0.24],
  [0.21, -0.24],
  [0.16, -0.31],
  [0.105, -0.31],
  [-0.105, -0.31],
  [-0.16, -0.31],
  [-0.21, -0.24],
];
const path: [number, number][] = [];
for (let j = 0; j < 6; j++) path.push([pi, (1.5 * j) / 6]);
for (let j = 0; j <= 32; j++) path.push([pi * (1 - j / 32), 1.5]);
for (let j = 5; j >= 0; j--) path.push([0, (1.5 * j) / 6]);
function gate(i: number, k: number): V {
  const [a, y] = path[i],
    [r, z] = profile[(k + profile.length) % profile.length];
  return [(1.71 + r) * Math.cos(a), y + (1.71 + r) * Math.sin(a), z];
}
for (let i = 0; i < path.length - 1; i++) {
  for (let k = 0; k < profile.length; k++) {
    const stripe = i < 2 || i > 41 ? 0 : (i + 2) % 11 < 2 ? 3 : i % 2 ? 1 : 2;
    const m = [1, 0, stripe, 0, 1, 0, 1, 0, stripe, 0, 1, 0][k];
    face(m, gate(i, k), gate(i + 1, k), gate(i + 1, k + 1), gate(i, k + 1));
  }
}
for (const [i, step] of [
  [0, 1],
  [path.length - 1, -1],
]) {
  const p = gate(i, 0),
    q = gate(i, 6);
  const center: V = [(p[0] + q[0]) / 2, 0, 0];
  for (let k = 0; k < profile.length; k++) face(0, center, gate(i, k), gate(i, k + step));
}
await glb("Circuit");

const spin = [
  [0, 0, 0],
  [0.045, 0.014, 0],
  [0.08, 0.06, 3],
  [0.08, 0.13, 0],
  [0.32, 0.22, 5],
  [0.47, 0.33, 4],
  [0.5, 0.36, 0],
  [0.5, 0.395, 2],
  [0.49, 0.42, 0],
  [0.445, 0.455, 3],
  [0.41, 0.462, 0],
  [0.31, 0.478, 4],
  [0.2, 0.51, 5],
  [0.15, 0.545, 0],
  [0.09, 0.55, 3],
  [0.08, 0.585, 0],
  [0.08, 0.74, 2],
  [0.104, 0.755, 0],
  [0.104, 0.798, 3],
  [0.08, 0.815, 3],
  [0, 0.815, 0],
];
function top(i: number, k: number): V {
  const a = (pi * (i % 32)) / 16,
    [r, y] = spin[k];
  return [r * Math.cos(a), y, -r * Math.sin(a)];
}
for (let i = 0; i < 32; i++)
  for (let k = 0; k < spin.length - 1; k++) {
    const m = (k === 5 || k === 11 || k === 12) && i % 4 < 2 ? 2 : spin[k][2];
    const a = top(i, k),
      b = top(i + 1, k),
      c = top(i + 1, k + 1),
      d = top(i, k + 1);
    if (!k) face(m, b, c, d);
    else if (k === spin.length - 2) face(m, a, b, c);
    else face(m, a, b, c, d);
  }
await glb("Orbit");
