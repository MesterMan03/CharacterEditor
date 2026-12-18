import type { View } from "./view.ts";
import type { Swatch } from "../model/swatch.ts";
import { axes, rgb } from "../math.ts";

const palette = (s: string) => rgb(s).map((x) => x / 255);

export function mainUniforms({ scene, palette: { coat } }: Swatch, view: View) {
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
    center: [(CX - view.left) * dpr, height - CY * dpr],
    span: K * dpr,
    steps,
    solo: isolate ? coat : 0,
    tipLimit: 1,
    inspectMm: inspect,
    scaleLen: scene.lengthMm / 25000,
    density: scene.guides / 131072,
    taper: 1 - scene.tipUm / scene.diameterUm,
    width: scene.diameterUm * 1e-6 * widthScale,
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
