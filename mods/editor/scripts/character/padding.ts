import { clamp, mix, smooth } from "../math.ts";
import type { Vec } from "../model/sheet.ts";
import { combine, tint, plush, type Builder } from "./geometry.ts";
import type { Body, Face } from "./catalog.ts";

// Soft union of the foam blanks for a suit head. Only the front panel is
// remeshed. The editable skull and its brush coordinates are unchanged.
export const panel = (x: number, y: number) =>
  1.01 - 0.246 * x * x - 0.32 * x ** 4 - 0.112 * y - 0.334 * y * y - 0.34 * x * x * y * y;
function blend(a: number, b: number, r: number) {
  const d = Math.max(0, r - Math.abs(a - b));
  return Math.min(a, b) - (d * d * 0.25) / r;
}
function egg(x: number, y: number, z: number, w: number, h: number, d: number) {
  x /= w;
  y /= h;
  z /= d;
  return (Math.sqrt(x * x + y * y + z * z) - 1) * Math.min(w, h, d);
}

export function snout(f: Face) {
  const small = f.muzzle === 5;
  const end = small ? 1.417 : 1.576;
  const nose = small ? -0.298 : -0.354;
  const gap = [0.004, 0.153, 0.002, 0, 0.124, 0.107][f.mouth];
  const bottom = small ? -0.608 : -0.708;
  const w = small ? 0.31 : 0.282;
  return { small, end, nose, gap, bottom, w };
}
export function browDepth(x: number, y: number, doll: boolean) {
  const a = (x - 0.408) / (doll ? 0.477 : 0.451),
    b = (y - 0.353 - 0.092 * (x - 0.403)) / (doll ? 0.408 : 0.441);
  return Math.max(0.008, (doll ? 0.17 : 0.213) * Math.sqrt(Math.max(0, 1 - a * a - b * b)) - 0.057);
}

function padding(f: Face) {
  const { small } = snout(f);
  const ruff = f.cheeks === 3,
    round = f.cheeks === 4;
  const doll = f.eyes === 5,
    orbital = doll || f.eyes === 4;
  return (x: number, y: number, z: number) => {
    x = Math.abs(x);
    // A central cap sinks under the editable head around its perimeter.
    let d = egg(x, y + 0.01, z - 0.444, 0.846, 0.849, 0.56);
    if (x < 0.94 && z > 0.47 && y > -0.29 && orbital) {
      const dz = z - panel(x, y);
      const hood = egg(
        x - 0.408,
        y - 0.353 - 0.092 * (x - 0.403),
        dz + 0.057,
        doll ? 0.477 : 0.451,
        doll ? 0.408 : 0.441,
        doll ? 0.17 : 0.213,
      );
      d = blend(d, hood, 0.107);
      const eye = egg(
        x - (doll ? 0.485 : 0.43),
        y - (doll ? 0.092 : 0.139),
        dz - 0.104,
        doll ? 0.319 : 0.312,
        doll ? 0.34 : 0.291,
        0.289,
      );
      d = -blend(-d, eye, 0.039);
    }
    if (x > 0.119 && z < 1.288) {
      if (ruff) {
        const wing = egg(
          x - 0.723,
          y + 0.286 - 0.127 * (x - 0.723),
          z - 0.097 + 0.275 * (x - 0.703),
          0.438,
          0.364,
          0.589,
        );
        const arch = egg(
          x - 0.664,
          y + 0.224 - 0.081 * (x - 0.679),
          z - 0.688 + 0.312 * (x - 0.661),
          0.38,
          0.142,
          0.235,
        );
        const jowl = egg(
          x - 0.682,
          y + 0.508 - 0.242 * (x - 0.652),
          z - 0.477 + 0.317 * (x - 0.633),
          0.427,
          0.166,
          0.386,
        );
        d = blend(d, blend(wing, blend(arch, jowl, 0.093), 0.1), 0.126);
      }
      if (round) {
        // The widest part sits below the temple. A second shallow plane
        // carries the crease up towards the lens without puffing the muzzle.
        const temple = egg(
          x - 0.648,
          y + 0.159 - 0.226 * (x - 0.744),
          z - 0.091 + 0.081 * (x - 0.72),
          0.508,
          0.501,
          0.618,
        );
        const front = egg(
          x - 0.62,
          y + 0.258 - 0.121 * (x - 0.61),
          z - 0.519 + 0.261 * (x - 0.58),
          0.409,
          0.363,
          0.387,
        );
        const jowl = egg(
          x - 0.543,
          y + 0.448 - 0.28 * (x - 0.56),
          z - 0.236 + 0.22 * (x - 0.72),
          0.416,
          0.348,
          0.499,
        );
        d = blend(d, blend(temple, blend(front, jowl, 0.157), 0.195), 0.18);
        if (orbital && z > 0.409 && y > -0.326) {
          const eye = egg(x - 0.477, y - 0.113, z - panel(x, y) - 0.118, 0.312, 0.319, 0.261);
          d = -blend(-d, eye, 0.062);
        }
      }
    }
    if (x < 0.845 && y < 0.41 && z > 0.153) {
      const base = egg(x, y + 0.598, z - 0.474, small ? 0.636 : 0.532, small ? 0.383 : 0.353, 0.51);
      const bridge = egg(x, y + 0.016, z - 0.746, small ? 0.267 : 0.181, 0.396, 0.357);
      d = blend(d, blend(base, bridge, 0.094), 0.109);
    }
    return d;
  };
}

type Shell = { points: Vec[]; triangles: number[] };
const cache = new Map<string, Shell>();
// Surface nets. Each crossed cell produces one vertex at the mean edge
// crossing. The dual quad uses that same vertex in every adjacent cell.
function extract(f: Face) {
  const key = [f.eyes, f.cheeks, f.mouth, f.muzzle].join();
  const cached = cache.get(key);
  if (cached) return cached;
  const field = padding(f);
  const h = 0.041,
    W = 71,
    H = 49,
    D = 52,
    S = W * H;
  const baseX = -h * (W - 1) * 0.5,
    baseY = -1.015,
    baseZ = -0.682;
  const data = new Float32Array(W * H * D);
  const ids = new Int32Array(data.length);
  for (let k = 0; k < D; k++)
    for (let j = 0; j < H; j++)
      for (let i = 0; i <= W >> 1; i++) {
        const n = j * W + k * S;
        data[n + i] = data[n + W - 1 - i] =
          !j || !i || !k || j === H - 1 || k === D - 1
            ? 0.005
            : field(baseX + i * h, baseY + j * h, baseZ + k * h);
      }
  const points: Vec[] = [],
    triangles: number[] = [];
  const steps = [1, W, S];
  const cube = [0, 1, W, W + 1, S, S + 1, S + W, S + W + 1];
  for (let k = 0; k < D - 1; k++)
    for (let j = 0; j < H - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        const n = i + j * W + k * S;
        const inside = data[n] < 0;
        let a = 0;
        for (let q = 1; q < 8; q++) a += Number(data[n + cube[q]] < 0 !== inside);
        if (!a) continue;
        let x = 0,
          y = 0,
          z = 0,
          total = 0;
        for (let q = 0; q < 7; q++) {
          const p = n + cube[q],
            va = data[p];
          for (let r = 0; r < 3; r++) {
            if (q & (1 << r)) continue;
            const vb = data[p + steps[r]];
            if (va < 0 === vb < 0) continue;
            const u = va / (va - vb);
            x += r === 0 ? u : q & 1;
            y += r === 1 ? u : (q >> 1) & 1;
            z += r === 2 ? u : q >> 2;
            total++;
          }
        }
        ids[n] = points.length;
        points.push([
          baseX + h * (i + x / total),
          baseY + h * (j + y / total),
          baseZ + h * (k + z / total),
        ]);
        for (let r = 0; r < 3; r++) {
          if (data[n + steps[r]] < 0 === inside) continue;
          const b = steps[(r + 1) % 3],
            c = steps[(r + 2) % 3];
          const v = ids[n],
            w = ids[n - b - c],
            left = ids[n - b],
            right = ids[n - c];
          if (inside) triangles.push(v, left, w, w, right, v);
          else triangles.push(v, right, w, w, left, v);
        }
      }
  const net = { points, triangles };
  if (cache.size >= 5) cache.delete(cache.keys().next().value!);
  cache.set(key, net);
  return net;
}
export function foam(g: Builder, b: Body) {
  const f = b.face;
  const { small, end } = snout(f);
  const { points, triangles } = extract(f);
  const [coat, bib] = b.colors;
  const indices: number[] = [];
  for (const [x, y, z] of points) {
    const ax = Math.abs(x);
    const depth = smooth((z - 1) / (end - 1)),
      edge = smooth((ax - 0.33) * 1.65);
    const rim = (ax - (small ? 0.485 : 0.43)) / (small ? 0.263 : 0.278);
    const height = (y - (small ? 0.092 : 0.139)) / (small ? 0.269 : 0.233);
    const eye = Math.sqrt(rim * rim + height * height);
    const under = smooth((z - 1.19) * 3.6);
    const cut = -0.311 - 0.106 * Math.cos(5.622 * ax) + 0.037 * Math.cos(11.29 * ax);
    const white = small ? 0 : smooth((cut - y) * 23 + 0.5);
    const cheek = clamp((ax - 0.58) * 1.61);
    const occlusion =
      1 -
      0.375 * Math.max(0, 1 - Math.abs(eye - 0.918) * 2.69) * clamp(z * 2) -
      0.112 * clamp((-y - 0.51) * 3);
    // A darker sewn panel around the lens and under the brow rolls into
    // the guard hairs at the temple. Keep the seam off the white muzzle.
    const mask = smooth((1.62 - eye) * 2.5) * smooth((z - 0.604) * 4);
    const color = tint(
      combine(combine(coat, b.colors[3], mask * (small ? 0.13 : 0.38)), bib, white),
      occlusion *
        (1 - 0.19 * cheek * clamp(y + 0.59)) *
        (1 - 0.12 * Math.exp(-x * x * 189) * depth),
    );
    const length =
      mix(small ? 10 : 5, small ? 26 : 18, edge) *
      (1 - 0.42 * under) *
      (0.48 + 0.52 * smooth((eye - 1) * 3));
    g.pile(length, [
      Math.sign(x) * (0.352 + 1.07 * edge),
      -0.39 + edge * 0.381,
      -0.76 + 0.66 * depth,
    ]);
    g.region(
      y > 0.02 || (eye < 1.12 && z < 1.2)
        ? "forehead"
        : z < 1.05 && ax > 0.52
          ? "cheeks"
          : "muzzle",
    );
    indices.push(g.vertex(x, y, z, color, plush));
  }
  for (let i = 0; i < triangles.length; i += 3)
    g.face(indices[triangles[i]], indices[triangles[i + 1]], indices[triangles[i + 2]]);
}
