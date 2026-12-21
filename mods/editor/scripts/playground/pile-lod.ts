// Short, groomed fibers form the outline of ears, faces, paws and some
// entire heads. Keep their stable seed prefix even at low crowd settings.
// Spend sub-pixel coverage gradually instead of dropping a complete layer.
export function pileLod(span: number, quality: number, area: number, limit: number) {
  if (!(span > 10 && quality > 0 && area > 0)) return 0;
  const t = Math.min(1, (span - 10) / 66);
  const visibility = t * t * (3 - 2 * t);
  const outline = 4096 * visibility * Math.min(1, Math.sqrt(area)) * Math.min(1, quality + 0.2);
  const projected = area * (quality * span) ** 2 * 0.43;
  const wanted = Math.max(outline, projected * visibility);
  const block = wanted < 512 ? 32 : wanted < 4096 ? 128 : wanted < 16384 ? 512 : 2048;
  return Math.min(limit, Math.round(wanted / block) * block);
}
