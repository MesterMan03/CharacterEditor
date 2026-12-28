import type { Body, Side } from "./catalog.ts";
import type { Surface, Vertex, Vec } from "../model/sheet.ts";
import { positionAt } from "./surface.ts";
import { trianglePicker } from "../model/picking.ts";
import { unit } from "../model/sheet.ts";
import { clamp, smooth } from "../math.ts";
import { dyeField } from "./coat.ts";
import { faceRegion, type DetailMesh } from "./geometry.ts";

// Fit the cloth to the actual scalp, including head proportions and
// sculpt offsets. Project along the panel's outward axis so the backing
// keeps its footprint and triangle IDs even when all pile is shaved.
type Support = { vertices: Vertex[]; indices: number[] };
type Backing = Support & { source: number[] };
const shells = new WeakMap<Vertex[], Backing>();
function skull(surface: Surface): Backing {
  const old = shells.get(surface.vertices);
  if (old) return old;
  const { indices, vertices } = surface;
  const { cage, net, plan } = surface.body!;
  const neutral = cage.neutral ? plan.apply(cage, true) : null;
  const shell: Backing = { vertices: [], indices: [], source: [] };
  const taken = new Map<number, number>();
  for (let k = 0; k < indices.length; k += 3) {
    if (cage.faces[net.chart[k / 3]].part !== "head") continue;
    for (let i = 0; i < 3; i++) {
      const index = indices[k + i];
      let at = taken.get(index);
      if (at === undefined) {
        at = shell.vertices.length;
        shell.source.push(index);
        if (neutral) {
          const p = positionAt(neutral, plan.grids[net.owners[index]], net.positions[index]);
          const d = surface.shape.offsets[net.keys[index]];
          shell.vertices.push([
            p[0] + (d?.[0] ?? 0),
            p[1] + (d?.[1] ?? 0),
            p[2] + (d?.[2] ?? 0),
            0,
            0,
            0,
            0,
            0,
          ]);
        } else shell.vertices.push(vertices[index]);
        taken.set(index, at);
      }
      shell.indices.push(at);
    }
  }
  shells.set(vertices, shell);
  return shell;
}

export function padDefault(key: "fringe" | "cheeks", style: number) {
  if (key === "fringe") return style >= 5 && style <= 7 ? 1 : 55;
  if (style >= 8) return 55;
  return style === 5 ? 9 : style === 6 ? 17 : style === 7 ? 5 : 55;
}

// Use the editable neutral shell. Projecting on the posed head would double
// the head turn when the fitted assembly is parented to the neck later.
function foundationMesh(surface: Surface, mesh: DetailMesh) {
  const backing = skull(surface);
  const support: Support = { vertices: backing.vertices.slice(), indices: backing.indices.slice() };
  const ids = new Map<number, number>();
  for (let k = 0; k < mesh.indices.length; k += 3) {
    if (faceRegion.get(mesh.vertices[mesh.indices[k]]) !== "forehead") continue;
    for (let j = 0; j < 3; j++) {
      const i = mesh.indices[k + j];
      let q = ids.get(i);
      if (q === undefined) {
        q = support.vertices.length;
        support.vertices.push(mesh.vertices[i]);
        ids.set(i, q);
      }
      support.indices.push(q);
    }
  }
  return { backing, support };
}
export function foundation(surface: Surface, mesh: DetailMesh) {
  const { support } = foundationMesh(surface, mesh);
  const picker = trianglePicker(support, (x, y, z) => [x, y, z], 100000);
  const sample: number[] = [];
  return (x: number, y: number) => picker.hit(x, y, sample)?.[2];
}

export function fitBacking(surface: Surface, mesh: DetailMesh, b: Body, sewnCheek: boolean) {
  const f = b.face;
  const joins = new Map<Vertex, [Vec, number]>();
  const cheek = (side: Side) => (side === 1 ? f.left?.cheeks : f.right?.cheeks);
  function allowance(side: Side) {
    const value = cheek(side);
    if (sewnCheek && (value?.form ?? f.fit?.cheeks?.form ?? f.cheeks) === f.cheeks) return 55;
    return (
      value?.padding ??
      f.fit?.cheeks?.padding ??
      padDefault("cheeks", value?.form ?? f.fit?.cheeks?.form ?? f.cheeks)
    );
  }
  const limit = [
    allowance(-1),
    f.fit?.fringe?.padding ?? padDefault("fringe", f.fringe),
    allowance(1),
  ];
  if (limit.every((v) => v >= 55)) return;
  // The orbital panel also contributes to the forehead. Include just
  // that fabric, leaving eye sockets, ears, teeth and jaw independent.
  const { backing, support } = foundationMesh(surface, mesh);
  // In the last few millimetres of exposed unpainted fabric the two
  // patterns must meet. Sample the same foundation as the body skin,
  // preserving an explicit panel tint and all authored guide colors.
  const colors: number[] = [];
  const { net, cage } = surface.body!;
  const field = dyeField(b, cage);
  const sample: number[] = [];
  function color(i: number) {
    if (i >= backing.vertices.length) return support.vertices[i][3];
    if (colors[i] !== undefined) return colors[i];
    const k = backing.source[i],
      pos = net.positions[k];
    field(net.owners[k], (pos % 17) / 16, Math.floor(pos / 17) / 16, sample);
    return (colors[i] =
      (Math.round(sample[0] * 0.965) << 16) |
      (Math.round(sample[1] * 0.965) << 8) |
      Math.round(sample[2] * 0.965));
  }
  function feather(p: Vertex, hit: number[], t: number, indices: number[]) {
    const [, , , k, b, c] = hit,
      a = 1 - b - c;
    const start = color(indices[k]),
      middle = color(indices[k + 1]),
      end = color(indices[k + 2]);
    const mix = (s: number) =>
      Math.round(
        ((p[3] >> s) & 255) * (1 - t) +
          t * (a * ((start >> s) & 255) + b * ((middle >> s) & 255) + c * ((end >> s) & 255)),
      );
    p[3] = (mix(16) << 16) | (mix(8) << 8) | mix(0);
  }
  let moved = false;
  for (const side of [-1, 0, 1] as const) {
    const mm = limit[side + 1];
    const tint = side ? (cheek(side)?.color ?? f.fit?.cheeks?.color) : f.fit?.fringe?.color;
    if (mm >= 55) continue;
    const pts = mesh.vertices.filter(
      (p) => faceRegion.get(p) === (side ? "cheeks" : "fringe") && (!side || p[0] * side >= 0),
    );
    if (!pts.length) continue;
    const n: Vec = side ? [side * 0.768, -0.28, 0.576] : [0, 0.8, 0.6];
    const u: Vec = side ? [0.6, 0, -0.8 * side] : [1, 0, 0];
    const v: Vec = side ? [0.224 * side, 0.96, 0.168] : [0, 0.6, -0.8];
    const h = surface.body!.cage.head,
      cy = h.chin + h.height / 2;
    // Cast from the middle of the skull. Parallel rays can hit the far
    // side of a temple or miss its silhouette entirely, folding just one
    // row of a pad under the next. Work on one hemisphere at a time.
    const facing = (x: number, y: number, z: number) => x * n[0] + y * n[1] + z * n[2];
    const project = (x: number, y: number, z: number) => {
      y -= cy;
      z -= h.z;
      const r = Math.hypot(x, y, z);
      const k = 1 / Math.max(0.001, r + facing(x, y, z));
      return [k * (x * u[0] + y * u[1] + z * u[2]), k * (x * v[0] + y * v[1] + z * v[2]), r];
    };
    const front = support.vertices.map(([x, y, z]) => facing(x, y - cy, z - h.z) > 0);
    const indices: number[] = [];
    for (let i = 0; i < support.indices.length; i += 3) {
      const a = support.indices[i],
        c = support.indices[i + 1],
        d = support.indices[i + 2];
      if (front[a] && front[c] && front[d]) indices.push(a, c, d);
    }
    const picker = trianglePicker({ vertices: support.vertices, indices }, project, 100000);
    for (const p of pts) {
      const [a, c, d] = project(p[0], p[1], p[2]);
      const facingWeight = smooth(
        (facing(p[0], p[1] - cy, p[2] - h.z) / Math.max(d, 0.001) - 0.07) * 3.9,
      );
      if (!facingWeight) continue;
      const hit = picker.hit(a, c);
      if (!hit) continue;
      const over = d - hit[2];
      if (over <= 0) continue;
      // Keep a fraction of a millimetre for depth testing. At the back of
      // a cheek the cloth turns into the temple without a protruding tip.
      const z = ((p[2] - h.z) * 2) / h.depth;
      const y = ((p[1] - h.chin) * 2) / h.height - 1;
      const cheek = side ? 0.054 + 0.946 * smooth((z - 0.125) / 0.63) * smooth((y + 0.774) * 4) : 1;
      const relief = 0.00077 + 0.001 * mm * cheek;
      // A C1 join keeps the cloth tangent where it rolls under the
      // temple. The lower edge fades into the skull instead of casting
      // a sharp dark line where the padding ends.
      const exposed = relief * Math.tanh(over / relief) * (0.15 + 0.85 * smooth(over / 0.018));
      const shift = (over - exposed) * (1 - smooth((mm - 33) / 22)) * facingWeight;
      const retain = 1 - clamp(shift / d, 0, 0.39);
      p[0] *= retain;
      p[1] = cy + (p[1] - cy) * retain;
      p[2] = h.z + (p[2] - h.z) * retain;
      const blend = (1 - smooth((exposed - 0.0023) / 0.019)) * (1 - smooth((mm - 33) / 22));
      if (!tint && blend > 0)
        feather(p, hit, (1 - smooth((exposed - 0.0013) / 0.0048)) * blend, indices);
      if (blend > 0) {
        const outward = unit([(p[0] * 2) / h.width, 1.08 * (y + 0.047), z], [0, 0, 1]);
        joins.set(p, [outward, blend * 0.965]);
      }
      moved = true;
    }
  }
  if (!moved) return;
  return () => {
    for (const [p, [normal, t]] of joins) {
      if (p[5] * normal[0] + p[6] * normal[1] + p[7] * normal[2] < -0.48) continue;
      const q = unit(
        [
          p[5] * (1 - t) + normal[0] * t,
          p[6] * (1 - t) + normal[1] * t,
          p[7] * (1 - t) + normal[2] * t,
        ],
        normal,
      );
      for (let i = 0; i < 3; i++) p[5 + i] = q[i];
    }
  };
}
