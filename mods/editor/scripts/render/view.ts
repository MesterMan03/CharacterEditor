import type { Camera } from "../model/recipe.ts";
import { dot, type Surface } from "../model/sheet.ts";
import { axes } from "../math.ts";
import { count } from "../model/recipe.ts";
export const levels = [
  { name: "Draft", n: 32768, steps: 6, widthScale: 1.62 },
  { name: "Studio", n: 98304, steps: 8, widthScale: 1.07 },
  { name: "Fine", n: count, steps: 13, widthScale: 1 },
];

const sheetScale = (width: number, height: number) => Math.min(width * 0.68, height * 0.76);

// Allow for perspective and the off-centre view caused by the left inspector.
// The closest possible camera is 8 units away. At greater distances the
// perspective correction shrinks, so this bound still fits the whole sheet.
export function fitSheet(
  surface: Surface,
  camera: Camera,
  width: number,
  left: number,
  padding = 0,
  details: number[][][] = [],
) {
  const { r, u, v } = axes(camera.yaw, camera.tilt);
  const scale = sheetScale(width, 640);
  let k = scale * 4;
  const head = surface.body?.cage.head;
  for (const vertices of [surface.vertices, ...details])
    for (const p of vertices) {
      const depth = (Math.abs(dot(p, v)) + padding) / 8;
      const x = width * 0.405 * (1 - depth) - left * 0.5 * depth;
      const y = 234 * (1 - depth) - 5.6 * depth;
      k = Math.min(
        k,
        x / Math.max(0.001, Math.abs(dot(p, r)) + padding),
        y / Math.max(0.001, Math.abs(dot(p, u)) + padding),
      );
    }
  if (head && !details.length) {
    const { height, width: w, chin, z } = head;
    const ears = surface.shape.body!.face.ears;
    const extra = ears === 3 || ears === 6 ? 1.93 : 1.37;
    for (const side of [-1, 1]) {
      for (const p of [
        [side * w * 0.68, chin + extra * height, z],
        [side * w * 0.64, chin + height * 0.54, z + head.depth],
      ]) {
        const depth = (Math.abs(dot(p, v)) + padding) / 8;
        k = Math.min(
          k,
          (width * 0.425 * (1 - depth) - left * 0.5 * depth) /
            Math.max(0.001, Math.abs(dot(p, r)) + padding),
          (246 * (1 - depth) - 5.6 * depth) / Math.max(0.001, Math.abs(dot(p, u)) + padding),
        );
      }
    }
  }
  return Math.max(0.01, k / scale);
}

// W and H are logical dimensions. width and height are physical target pixels.
export function makeView(
  camera: Camera,
  clientWidth: number,
  clientHeight: number,
  {
    quality = 1,
    scale = 1,
    shared = false,
    isolate = false,
    inspect = 0,
    screenWidth = clientWidth,
    capturePixels = 4096 * 4096,
    left = 0,
    free = false,
  } = {},
) {
  const W = Math.max(2, clientWidth),
    H = Math.max(2, clientHeight),
    B = axes(camera.yaw, camera.tilt);
  const { n, steps, widthScale } = levels[quality];
  const d = Math.abs(B.r[0]) + Math.abs(B.r[2]),
    h = Math.abs(B.u[0]) + Math.abs(B.u[2]);
  const K =
    (free
      ? sheetScale(W, H)
      : Math.min((W * 0.84) / d, (H - (H < 500 ? 102 : 148)) / (h + 0.25 * B.u[1]))) * camera.zoom;
  const CX = left + W * 0.5 + camera.x * W,
    CY = H * 0.49 + (free ? 0 : K * 0.068 * B.u[1]) + camera.y * H;
  // This limit applies only to the offscreen color/depth and resolve textures.
  const res = Math.min(
    shared ? 1 : scale * (quality === 2 ? 1.34 : 1),
    Math.sqrt(capturePixels / (W * H)),
    4096 / Math.max(W, H),
  );
  const width = Math.max(2, Math.round(W * res)),
    height = Math.max(2, Math.round(H * res));
  // Match the native perspective camera, including the inspector offset.
  // Pull the camera back at long range. A near-180 degree lens makes
  // inspector and pan offsets dominate the apparent grazing angle.
  const distance = Math.min(400, Math.max(8, 1200 / K));
  const midX = screenWidth / 2,
    midY = 360 - 52;
  const eye = B.v.map(
    (a, i) => distance * a + ((midX - CX) / K) * B.r[i] + ((CY - midY) / K) * B.u[i],
  );
  function root(x: number, y: number, height = 0): [number, number] {
    const dx = (x - midX) / K,
      dy = (midY - y) / K;
    const ray = B.v.map((a, i) => dx * B.r[i] + dy * B.u[i] - distance * a);
    const t = (height - eye[1]) / Math.min(-1e-6, ray[1]);
    return [eye[0] + ray[0] * t, eye[2] + ray[2] * t];
  }
  function project(x: number, y: number, z: number) {
    const p = [x - eye[0], y - eye[1], z - eye[2]];
    const dot = (a: number[]) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];
    const scale = (-K * distance) / dot(B.v);
    return [midX + scale * dot(B.r), midY - scale * dot(B.u)];
  }

  return {
    eye,
    distance,
    screen(x: number, y: number): [number, number] {
      return [(x - CX) / K, (CY - y) / K];
    },
    projection(lengthScale: number, density: number) {
      const tip = 1;
      return {
        yaw: camera.yaw,
        tilt: camera.tilt,
        ox: (midX - CX) / K,
        oy: (CY - midY) / K,
        distance,
        tip,
        ...(inspect ? { inspectMm: inspect } : {}),
        lengthScale,
        density,
        height: Math.min(inspect ? inspect * 0.001 : 0.3, 20 * lengthScale) * tip * (1 - B.v[1]),
      };
    },
    W,
    H,
    left,
    B,
    K,
    CX,
    CY,
    width,
    height,
    n,
    instances: n,
    block: 4096,
    visibleGuides: n,
    copies: 1,
    far: false,
    meshMix: 0,
    guides: n,
    segments: steps,
    densityCopies: 1,
    steps,
    widthScale,
    isolate,
    inspect,
    root,
    project,
  };
}

export type View = ReturnType<typeof makeView>;
