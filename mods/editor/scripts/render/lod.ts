import { coatLod } from "@mods/fur";
import { levels, type View } from "./view.ts";

// World LOD uses the actual viewport scale, independent of the PNG supersampling cap.
export function detail(
  view: View,
  quality: number,
  pixels: number,
  mesh = false,
  lengthRatio = 1,
  preview = 0,
) {
  const base = levels[quality];
  const lod = coatLod(pixels, mesh, 1 - Math.abs(view.B.v[1]), lengthRatio);
  const limit = (full: number, reduced: number) => full + (reduced - full) * preview;
  const guides = Math.min(lod.guides, limit(base.n, [16384, 32768, 49152][quality]));
  const segments = Math.min(lod.segments, limit(base.steps, [3, 4, 5][quality]));
  return {
    ...lod,
    guides,
    segments,
    n: Math.ceil(guides / 4096) * 4096,
    steps: Math.ceil(segments),
    widthScale: Math.max(lod.widthScale, limit(base.widthScale, [2.35, 1.66, 1.36][quality])),
  };
}

export { amplification } from "@mods/fur";
