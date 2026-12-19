import type { CoatTexture } from "@mods/fur";
import { texel } from "./library.ts";
import { rad } from "../math.ts";

type Point = [number, number];
type Path = Point[];
const paths = new WeakMap<CoatTexture, Path[]>();
// Trace the 50% contour. Connect mid-edge crossings instead of drawing
// individual pixel boxes. Cache the unit paths for both thumbnails and cursor.
export function outlines(t: CoatTexture): Path[] {
  const cached = paths.get(t);
  if (cached) return cached;
  const height = Math.min(100, t.rows.length),
    width = Math.min(100, t.rows[0].length);
  const cols = 2 * width + 3;
  const id = (x: number, y: number) => x + 1 + cols * (y + 1);
  const inside = (x: number, y: number) =>
    x >= 0 &&
    x < width &&
    y >= 0 &&
    y < height &&
    texel(t, (x + 0.5) / width, (y + 0.5) / height) >= 8;
  const edges = new Map<number, number[]>();
  const connect = (a: number, b: number) => {
    if (!edges.has(a)) edges.set(a, []);
    if (!edges.has(b)) edges.set(b, []);
    edges.get(a)!.push(b);
    edges.get(b)!.push(a);
  };
  for (let j = -1; j < height; j++)
    for (let i = -1; i < width; i++) {
      const flags = [inside(i, j), inside(i + 1, j), inside(i + 1, j + 1), inside(i, j + 1)];
      const x = 2 * i + 1,
        y = 2 * j + 1;
      const cross = [id(x + 1, y), id(x + 2, y + 1), id(x + 1, y + 2), id(x, y + 1)].filter(
        (_, k) => flags[k] !== flags[(k + 1) % 4],
      );
      if (cross.length >= 2) connect(cross[0], cross[1]);
      if (cross.length === 4) connect(cross[2], cross[3]);
    }
  const lines: Path[] = [];
  for (const start of edges.keys()) {
    let k = start;
    const line: Path = [];
    while (edges.has(k)) {
      line.push([((k % cols) - 1) / (2 * width), (Math.floor(k / cols) - 1) / (2 * height)]);
      const prev = k;
      k = edges.get(prev)!.find((v) => edges.has(v) && v !== prev) ?? start;
      edges.delete(prev);
    }
    if (line.length < 3) continue;
    const skip = Math.ceil(line.length / 125);
    lines.push([...line.filter((_, i) => !(i % skip)), line[0]]);
  }
  const result = lines.sort((a, b) => b.length - a.length).slice(0, 32);
  paths.set(t, result);
  return result;
}
export function stampMask(t: CoatTexture, angle: number) {
  const c = Math.cos(angle * rad),
    s = Math.sin(angle * rad);
  return (x: number, y: number) => {
    const u = (1 + x * c + y * s) * 0.5,
      v = (1 + x * s - y * c) * 0.5;
    if (Math.min(u, v) < 0 || Math.max(u, v) > 1) return 0;
    return texel(t, u, v) / 15;
  };
}
export function stampContour(t: CoatTexture, angle: number, sx: number, sy: number) {
  const c = Math.cos(angle * rad) / Math.SQRT2,
    s = Math.sin(angle * rad) / Math.SQRT2;
  return outlines(t).map((path) =>
    path.map(
      ([u, v]): Point => [
        0.5 + sx * ((u - 0.5) * c + (v - 0.5) * s),
        0.5 + sy * ((v - 0.5) * c - (u - 0.5) * s),
      ],
    ),
  );
}
