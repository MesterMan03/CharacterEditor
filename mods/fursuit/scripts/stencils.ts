import type { CoatTexture } from "@mods/fur";

// Reusable marks in brush space. Sample the outline at four sub-pixel
// positions, then use the normal stamp texture for both preview and paint.
type Field = (x: number, y: number) => boolean;
function mask(id: string, name: string, inside: Field): CoatTexture {
  const size = 48;
  const rows = Array.from({ length: size }, (_, j) => {
    let row = "";
    for (let i = 0; i < size; i++) {
      let m = 0;
      for (const dy of [0.25, 0.75])
        for (const dx of [0.25, 0.75]) {
          if (inside(((i + dx) * 2) / size - 1, ((j + dy) * 2) / size - 1)) m++;
        }
      row += "048bf"[m];
    }
    return row;
  });
  return { id, name, kind: "mask", rows };
}
function spots(...items: [number, number, number][]): Field {
  return (x, y) => items.some(([u, v, r]) => (x - u) ** 2 + (y - v) ** 2 < r * r);
}
const dots = spots(
  [-0.54, 0.03, 0.165],
  [-0.188, -0.263, 0.113],
  [0.114, 0.161, 0.132],
  [0.451, -0.124, 0.191],
  [0.69, 0.325, 0.075],
  [-0.326, 0.372, 0.088],
);
export const stencils: CoatTexture[] = [
  mask("freckles", "Freckles", dots),
  mask("rosette", "Rosette", (x, y) => {
    const a = Math.atan2(y, x),
      r = Math.hypot(x, y * 1.14) + 0.065 * Math.cos(5 * a + 0.057) + 0.041 * Math.sin(3 * a);
    return (
      (r < 0.831 && r > 0.452 + 0.118 * Math.sin(3 * a) && Math.cos(3 * a - 0.233) > -0.901) ||
      Math.hypot(x + 0.08, y - 0.124) < 0.143
    );
  }),
  mask("whorl", "Swirl", (x, y) => {
    const r = Math.hypot(x, y);
    if (r > 0.925) return false;
    const a = Math.atan2(y, x);
    return Math.cos(a + 10 * r) > 0.67 - 0.19 * r || r < 0.167;
  }),
  mask(
    "streak",
    "Taper",
    (x, y) =>
      Math.abs(y - 0.23 * x * x + 0.16) <
      0.224 * Math.pow(Math.max(0, 1.01 - x * x), 0.81) * (0.94 - 0.93 * x),
  ),
  mask("rakes", "Stripes", (x, y) => {
    const u = x - 0.21 * Math.sin(2.3 * y);
    for (const i of [-1, 0, 1]) {
      const t = 1 - (y + 0.139 * i) ** 2 * (i ? 1.84 : 1.088);
      if (t > 0 && Math.abs(u - 0.43 * i) < 0.126 * Math.pow(t, 0.607) * (1 - 0.55 * y))
        return true;
    }
    return false;
  }),
  mask(
    "blaze",
    "Blaze",
    (x, y) => Math.abs(x) < (0.117 + 0.42 * Math.exp(-10 * (y + 0.348) ** 2)) * (1 - y ** 4),
  ),
  mask("diamond", "Diamond", (x, y) => Math.abs(x) + 0.65 * Math.abs(y) < 0.612),
  mask(
    "swoop",
    "Chevron",
    (x, y) => Math.abs(y - 0.357 + 0.852 * Math.abs(x) ** 1.39) < 0.249 * (1 - x * x),
  ),
  mask("ring", "Halo", (x, y) => Math.abs(x * x + y * y - 0.571) < 0.222),
  mask("tear", "Drop", (x, y) => Math.hypot(x * (1.71 - 0.85 * y), y) < 0.924),
];
