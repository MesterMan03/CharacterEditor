import type { View } from "./view.ts";
import type { Swatch } from "../model/swatch.ts";
import { axes, rgb, rad } from "../math.ts";

const palette = (s: string) => rgb(s).map((x) => x / 255);

// Point light controls use the same turntable origin for the world and print.
export function pointLight({ scene: s, surface }: Swatch) {
  const h = surface.body?.cage.head;
  const position = axes(s.lampAz, s.lampAlt).v.map((x) => x * s.lampDistance * 0.01);
  if (h) position[1] += h.chin + h.height * 0.35;
  return {
    position: position as [number, number, number],
    color: palette(s.lampTint) as [number, number, number],
    intensity: h ? s.lamp * 0.0194 : 0,
    range: 4.74,
  };
}
// A body spans several metres. Local studio lamps let the face catch the
// key while the same colour of fleece falls into shade toward the feet.
export function studioRig({ scene: s, surface }: Swatch) {
  const h = surface.body?.cage.head;
  const focus = h ? h.chin + h.height * 0.35 : 0;
  function spot(az: number, alt: number, dist: number, range: number, power: number) {
    const position = axes(az, alt).v.map((x) => x * dist) as [number, number, number];
    position[1] += focus;
    const a = az * rad * 0.5,
      b = -alt * rad * 0.5;
    const rotation: [number, number, number, number] = [
      Math.cos(a) * Math.sin(b),
      Math.sin(a) * Math.cos(b),
      -Math.sin(a) * Math.sin(b),
      Math.cos(a) * Math.cos(b),
    ];
    return { position, rotation, range, intensity: power / (1 - dist / range) ** 2 };
  }
  return {
    key: h ? 0.14 : 1,
    main: spot(s.az, s.alt, 3.53, 5.76, s.power * 0.0086),
    rim: spot(155, 40, 2.16, 4.03, s.rim * 0.0188),
  };
}
export function mainUniforms(lab: Swatch, view: View) {
  const {
    scene,
    palette: { coat },
  } = lab;
  const lamp = pointLight(lab),
    rig = studioRig(lab);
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
    point: [...lamp.position, lamp.intensity, ...lamp.color, lab.surface.body ? lamp.range : 0],
    spots: lab.surface.body
      ? [
          ...rig.main.position,
          rig.main.range,
          ...rig.rim.position,
          rig.rim.range,
          rig.main.intensity,
          rig.rim.intensity,
          scene.bundle * 0.01,
          0,
        ]
      : [...Array(10).fill(0), scene.bundle * 0.01, 0],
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
    power: scene.power * 0.01 * rig.key,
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
