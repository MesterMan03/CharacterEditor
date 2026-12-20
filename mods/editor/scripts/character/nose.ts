import type { Face } from "./catalog.ts";
import { clamp } from "../math.ts";
import { matte, tint, velvet, type Builder } from "./geometry.ts";

export function sculptedNose(g: Builder, f: Face, y: number, z: number, r: number) {
  const style = f.nose;
  if (style === 6) return;
  g.region("nose");
  if (style === 7) {
    g.pile(0);
    for (const s of [-1, 1])
      g.ellipsoid(
        [s * r * 0.712, y, z + 0.277 * r],
        [r * 0.218, r * 0.367, r * 0.404],
        "#271d29",
        matte,
        16,
        12,
        (x, v, d) => [x + 0.445 * s * v, v - 0.392 * d, d - 0.247 * s * x],
      );
    return;
  }
  const heart = style === 3,
    small = style === 1 || style === 4,
    broad = style === 5;
  const shade =
    style === 2 || heart ? "#e79698" : style === 4 ? "#643e40" : broad ? "#4d353d" : "#302333";
  const width = r * (small ? 0.698 : heart ? 0.827 : broad ? 1.12 : 1),
    height = width * (broad ? 0.617 : small ? 0.741 : 0.694),
    depth = width * (small ? 0.862 : 0.756);
  g.pile(0);
  const rise = (x: number, v: number) =>
    heart ? 0.291 * Math.exp(-32 * x * x) * clamp(v + 0.18) : 0;
  g.ellipsoid(
    [0, y, z],
    [width, height, depth],
    (t, x, d) => tint(shade, 0.641 + 0.34 * t + 0.12 * d - 0.079 * x * x),
    velvet,
    42,
    26,
    (x, v, d) => [
      x * (1 + (small ? 0.118 : broad ? 0.25 : 0.476) * v),
      v - 0.113 * (1 - v * v) + 0.143 * x * x - rise(x, v),
      d + 0.145 * v - 0.056 * Math.exp(-38 * x * x) * clamp(-v),
    ],
  );
  for (const s of [-1, 1]) {
    const x = width * 0.628 * s;
    g.ellipsoid(
      [x, y + 0.027 * height, z + depth * 0.773],
      [width * (broad ? 0.172 : 0.136), height * (small ? 0.099 : 0.143), depth * 0.049],
      tint(shade, 0.399),
      matte,
      16,
      8,
      (a, b, c) => [a, b + 0.49 * a * s, c - 0.994 * a * s],
    );
  }
  if (broad)
    g.ellipsoid(
      [0, y - height * 0.664, z - depth * 0.108],
      [width * 0.464, height * 0.727, depth * 0.663],
      tint(shade, 0.914),
      velvet,
      22,
      14,
    );
}
