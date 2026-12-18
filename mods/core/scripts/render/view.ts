import type { Camera } from "../model/recipe.ts";
import { axes, rad } from "../math.ts";
import { count } from "../model/recipe.ts";
export const levels = [
  { name: "Draft", n: 32768, steps: 6, widthScale: 1.62 },
  { name: "Studio", n: 81920, steps: 9, widthScale: 1.14 },
  { name: "Fine", n: count, steps: 13, widthScale: 1 },
];

// W and H are logical dimensions. width and height are physical target pixels.
export function makeView(
  camera: Camera,
  clientWidth: number,
  clientHeight: number,
  { quality = 1, scale = 1, shared = false, isolate = false, inspect = 100 } = {},
) {
  const W = Math.max(2, clientWidth),
    H = Math.max(2, clientHeight),
    B = axes(camera.yaw, camera.tilt);
  const { n, steps, widthScale } = levels[quality];
  const d = Math.abs(B.r[0]) + Math.abs(B.r[2]),
    h = Math.abs(B.u[0]) + Math.abs(B.u[2]);
  const K =
    Math.min((W * 0.84) / d, (H - (H < 500 ? 102 : 148)) / (h + 0.25 * B.u[1])) * camera.zoom;
  const CX = W * 0.5 + camera.x * W,
    CY = H * 0.49 + K * 0.068 * B.u[1] + camera.y * H;
  // Keep the 4x color, depth and resolve textures inside the mod's 128 MiB
  // allocation alongside the 26.5 MiB coat, 9 MiB light map and UI buffers.
  const res = Math.min(
    shared ? 1 : scale * (quality === 2 ? 1.34 : 1),
    Math.sqrt(2450000 / (W * H)),
    4096 / Math.max(W, H),
  );
  const width = Math.max(2, Math.round(W * res)),
    height = Math.max(2, Math.round(H * res));
  function root(x: number, y: number): [number, number] {
    let a = (x - CX) / K,
      b = (CY - y) / (K * Math.sin(camera.tilt * rad));
    return [B.r[0] * a + B.r[2] * b, B.r[2] * a - B.r[0] * b];
  }
  function project(x: number, y: number, z: number) {
    return [CX + K * (x * B.r[0] + z * B.r[2]), CY - K * (x * B.u[0] + y * B.u[1] + z * B.u[2])];
  }

  return {
    W,
    H,
    B,
    K,
    CX,
    CY,
    width,
    height,
    n,
    steps,
    widthScale,
    isolate,
    inspect,
    root,
    project,
  };
}

export type View = ReturnType<typeof makeView>;
