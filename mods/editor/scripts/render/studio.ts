import { BuiltInComponents, Engine, Scene } from "@whatever-engine/api";
import type { Swatch } from "../model/swatch.ts";
import { axes, rad, rgb } from "../math.ts";
import type { View } from "./view.ts";

type V3 = [number, number, number];
const color = (s: string) => rgb(s).map((v) => v / 255) as V3;
const linear = (s: string) => color(s).map((x) => x ** 2.2) as V3;

export function studio(lab: Swatch) {
  const scene = Scene.initialScene()!;
  const camera = scene.get("camera"),
    coat = scene.get("coat"),
    floor = scene.get("floor");
  const key = scene.get("key"),
    rim = scene.get("rim"),
    fill = scene.get("fill");
  Engine.setMainCamera(camera);
  let source: Swatch["surface"] | undefined;
  let lastCamera = "",
    lastLights = "",
    lastColors = "",
    hidden = false;
  function sync(
    v: View,
    width: number,
    fit: number,
    crowd: boolean,
    meshGrid = false,
    display = 0,
    bandAt = -1,
  ) {
    if (!crowd && source !== lab.surface) {
      const { vertices, indices } = lab.surface;
      coat.setComponent(
        new BuiltInComponents.MeshRenderer({
          shader: "editor://shaders/sheet.wgsl",
          geometry: {
            vertices: vertices.map((v, k) => {
              const copy = v.slice() as typeof v;
              copy[4] += 2 * lab.surface.detail[k];
              return copy;
            }),
            indices,
            doubleSided: true,
          },
        }),
      );
      source = lab.surface;
    }
    if (crowd !== hidden) {
      coat.setEnabled(!crowd);
      floor.setEnabled(!crowd);
      hidden = crowd;
    }
    if (crowd && !meshGrid) return;
    const s = lab.scene;
    const c = meshGrid ? { yaw: 0, tilt: 90 } : lab.camera;
    const cameraKey = [width, fit, v.K, v.CX, v.CY, c.yaw, c.tilt].join();
    if (cameraKey !== lastCamera) {
      const a = (c.yaw * rad) / 2,
        b = (-c.tilt * rad) / 2;
      const rotation: [number, number, number, number] = [
        Math.cos(a) * Math.sin(b),
        Math.sin(a) * Math.cos(b),
        -Math.sin(a) * Math.sin(b),
        Math.cos(a) * Math.cos(b),
      ];
      const position = v.eye as V3;
      camera.editComponent("core:transform", (t) => {
        t.position = position;
        t.rotation = rotation;
      });
      const lens = camera.getComponent("core:camera")!;
      lens.znear = v.distance / 80;
      lens.fovyDegrees = (2 * Math.atan(360 / (fit * v.K * v.distance))) / rad;
      lastCamera = cameraKey;
    }
    const lights = [s.az, s.alt, s.tint, s.power, s.rim, s.fill, c.yaw].join();
    if (lights !== lastLights) {
      key.editComponent("core:directional_light", (l) => {
        l.direction = axes(s.az, s.alt).v.map((x) => -x) as V3;
        l.color = color(s.tint);
        l.intensity = s.power / 100;
      });
      fill.getComponent("core:ambient_light")!.intensity = s.fill / 100;
      rim.editComponent("core:directional_light", (l) => {
        l.direction = axes(c.yaw + 180, 26).v.map((x) => -x) as V3;
        l.intensity = s.rim / 100;
      });
      lastLights = lights;
    }
    const colorKey = s.back + s.bg + display + "/" + bandAt;
    if (lastColors !== colorKey) {
      camera.getComponent("core:camera")!.postParams = [
        ...linear(display ? "#b2a8d1" : s.back),
        display,
        ...linear(s.bg === "#343c44" ? "#494658" : s.bg),
        bandAt,
      ];
      lastColors = colorKey;
    }
  }
  return { coat, sync };
}
