import { levels, type View } from "./view.ts";

// Projected backing width in physical pixels. Preserve progressive prefixes as
// distance changes. Wider ribbons replace coverage below the one-pixel threshold.
const bands = [
  [160, 4096, 2, 4.1],
  [235, 12288, 3, 2.8],
  [320, 24576, 4, 1.94],
  [430, 40960, 4, 1.47],
  [560, 65536, 5, 1.24],
  [760, 98304, 6, 1.08],
  [Infinity, 131072, 9, 1],
];
export function detail(view: View, quality: number, previous = -1) {
  const pixels = (view.K * view.width) / view.W;
  let band = bands.findIndex(([limit]) => pixels < limit);
  if (previous >= 0 && Math.abs(previous - band) === 1) {
    const edge = bands[Math.min(previous, band)][0];
    if (Math.abs(pixels - edge) < edge * 0.045) band = previous;
  }
  const [, cap, steps, width] = bands[band],
    base = levels[quality];
  const n = Math.min(cap, base.n);
  // A close inspection retains the browser's full tessellation.
  const segments = pixels > 1080 ? base.steps : Math.min([4, 6, 9][quality], steps);
  return { band, n, steps: segments, widthScale: Math.max(base.widthScale, width) };
}
