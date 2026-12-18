// A 64x64 base plus three box-filtered levels. Two RGBA8 words per texel.
// RGB and normalized pile height, then the groom normal and its coverage.
export const surfaceWords = (4096 + 1024 + 256 + 64) * 2;

interface Material {
  guides: number;
  lengthMm: number;
  diameterUm: number;
  tipUm: number;
  variation: number;
}

export function bakeSurface(
  roots: Float32Array,
  colors: Uint8Array,
  m: Material,
  backing: readonly number[] = [74, 56, 48],
) {
  if (roots.length % 20 || colors.length !== (roots.length / 20) * 128)
    throw Error("Invalid fur streams");
  const accum = new Float32Array(4096 * 7);
  // A deterministic weighted sample keeps some fine pattern contrast that
  // would otherwise disappear when averaging dozens of hairs in each texel.
  const sample = new Uint32Array(4096);
  let seed = 17137;
  const scale = m.lengthMm / 25000;
  // Sample the part of the coat visible from above. Taller shafts have more
  // influence. Deposit in the direction of the groom so parts stay visible.
  for (let k = 0, d = 0; k < roots.length; k += 20, d += 128) {
    if (roots[k + 14] > roots[k + 13] * (m.guides / (roots.length / 20))) continue;
    const dx = roots[k + 4],
      dz = roots[k + 5];
    const len = roots[k + 2] * scale;
    const height = len / Math.sqrt(1 + dx * dx + dz * dz);
    const weight = height * roots[k + 15] * (1 - 0.32 * (1 - m.tipUm / m.diameterUm));
    const shade = Math.max(0.04, 1 + 1.9 * roots[k + 12] * m.variation * 0.01);
    for (let j = 0; j < 3; j++) {
      const t = 0.46 + 0.23 * j;
      const bend = t * (0.69 + 0.31 * t) * height;
      const lock = t * t * roots[k + 8] * Math.min(1, len * 9);
      const x = Math.floor(64 * (0.5 + roots[k] + dx * bend + roots[k + 9] * lock));
      const z = Math.floor(64 * (0.5 + roots[k + 1] + dz * bend + roots[k + 10] * lock));
      if (x < 0 || x >= 64 || z < 0 || z >= 64) continue;
      const i = 7 * (z * 64 + x),
        c = d + 4 * (14 + 7 * j);
      const w = weight * (0.65 + 0.35 * j);
      accum[i] += w;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      if (seed * accum[i] < w * 4294967296) sample[z * 64 + x] = c;
      accum[i + 1] += colors[c] * shade * w;
      accum[i + 2] += colors[c + 1] * shade * w;
      accum[i + 3] += colors[c + 2] * shade * w;
      accum[i + 4] += height * w;
      accum[i + 5] += dx * w;
      accum[i + 6] += dz * w;
    }
  }
  const out = new Uint8ClampedArray(surfaceWords * 4);
  for (let i = 0, p = 0; i < accum.length; i += 7, p += 8) {
    const w = accum[i],
      inv = 1 / Math.max(w, 1e-8);
    const coverage = 1 - Math.exp((-w * 0.016 * m.diameterUm) / 10.6);
    for (let c = 0; c < 3; c++) {
      const mean = accum[i + c + 1] * inv;
      const detail = colors[sample[p >> 3] + c] ?? 0;
      out[p + c] = backing[c] * (1 - coverage) + (0.65 * mean + 0.35 * detail) * coverage;
    }
    out[p + 3] = 255 * Math.sqrt(accum[i + 4] * inv * coverage);
    const x = -0.38 * accum[i + 5] * inv * coverage,
      z = -0.38 * accum[i + 6] * inv * coverage;
    const n = 127.5 / Math.sqrt(1 + x * x + z * z);
    out[p + 4] = 127.5 + x * n;
    out[p + 5] = 127.5 + n;
    out[p + 6] = 127.5 + z * n;
    out[p + 7] = 255 * coverage;
  }
  for (let size = 64, start = 0; size > 8; size /= 2) {
    let dest = start + size * size * 8;
    for (let y = 0; y < size; y += 2)
      for (let x = 0; x < size; x += 2) {
        const src = start + (y * size + x) * 8;
        for (let i = src; i < src + 8; i++)
          out[dest++] = (out[i] + out[i + 8] + out[i + size * 8] + out[i + size * 8 + 8]) * 0.25;
      }
    start += size * size * 8;
  }
  return new Uint32Array(out.buffer);
}
