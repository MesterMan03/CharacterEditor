import { axes, rgb } from "./math.mjs";

export const shadowSize = 1536;
const palette = (s) => rgb(s).map((x) => x / 255);

export function mainUniforms({ scene, palette: { coat } }, view) {
  const { W, B, K, CX, CY, width, height, steps, widthScale, isolate, inspect } = view;
  const light = axes(scene.az, scene.alt),
    dpr = width / W;
  const u = {
    right: B.r,
    up: B.u,
    eye: B.v,
    lr: light.r,
    lu: light.u,
    key: light.v,
    lightRGB: palette(scene.tint),
    size: [width, height],
    center: [CX * dpr, height - CY * dpr],
    span: K * dpr,
    steps,
    solo: isolate ? coat : 0,
    tipLimit: inspect * 0.01,
    scaleLen: scene.length / (1000 * scene.side),
    density: scene.density * 0.01,
    taper: scene.taper * 0.01,
    width: 0.00106 * scene.thickness * 0.01 * (25 / scene.side) ** 0.44 * widthScale,
    pigmentTex: 0,
    depthMap: 1,
    power: scene.power * 0.01,
    fill: scene.fill * 0.01,
    rim: scene.rim * 0.01,
    exposure: 2 ** (scene.exposure / 100),
    shine: scene.sheen * 0.01,
    rough: scene.rough * 0.01,
    trans: scene.trans * 0.01,
    shadow: scene.shadow * 0.01,
    variation: scene.variation * 0.01,
    back: palette(scene.back),
    bg: palette(scene.bg),
  };
  return u;
}

export function depthUniforms(u) {
  const D = shadowSize;
  return {
    ...u,
    right: u.lr,
    up: u.lu,
    eye: u.key,
    size: [D, D],
    center: [D / 2, D / 2],
    span: D / 2,
  };
}
