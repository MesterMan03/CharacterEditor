import { clamp, smooth } from "../math.ts";

// Integer centi-centimetres keep both directions of the wheel reversible.
// The low end gets almost half of the slider for close work.
const radii: number[] = [];
for (let n = 10; n <= 1500; n += n < 200 ? 5 : n < 500 ? 10 : n < 1000 ? 25 : 50)
  radii.push(n / 100);
export const radiusSteps = radii.length - 1;
export const radiusAt = (step: number) => radii[clamp(Math.round(step), 0, radiusSteps)];
export function radiusStep(size: number) {
  let nearest = 0;
  for (let i = 1; i < radii.length; i++)
    if (Math.abs(size - radii[i]) < Math.abs(size - radii[nearest])) nearest = i;
  return nearest;
}
export function radiusLabel(size: number) {
  return Number(size.toFixed(2)) + " cm";
}

// Full-strength disk plus a smooth fade to zero at the outer edge.
export const falloff = (distance: number, core: number) =>
  distance >= 1 ? 0 : smooth((1 - distance) / Math.max(0.001, 1 - core * 0.01));

export function isContinuous(tool: string) {
  return tool === "Cut" || tool === "Grow" || tool === "Thin" || tool === "Thicken";
}
export const trimRate = 18; // millimetres per second at full strength
export const coverageRate = 0.6; // coverage per second
