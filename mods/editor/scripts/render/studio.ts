import type { allocateCoat } from "@mods/fur";
import { packPile } from "../character/geometry.ts";
import { BuiltInComponents, Engine, Scene } from "@whatever-engine/api";
import type { Swatch } from "../model/swatch.ts";
import { axes, rad, rgb } from "../math.ts";
import { pointLight, studioRig } from "./frame.ts";
import type { View } from "./view.ts";
import { details, undercoat, placedItems, pileGeometry } from "../character/appearance.ts";

type V3 = [number, number, number];
const color = (s: string) => rgb(s).map((v) => v / 255) as V3;
const linear = (s: string) => color(s).map((x) => x ** 2.2) as V3;

export function studio(lab: Swatch, gpu: ReturnType<typeof allocateCoat>) {
  const scene = Scene.initialScene()!;
  const camera = scene.get("camera"),
    coat = scene.get("coat"),
    floor = scene.get("floor");
  const key = scene.get("key"),
    rim = scene.get("rim"),
    fill = scene.get("fill");
  Engine.setMainCamera(camera);
  let source: Swatch["surface"] | undefined;
  let dyeRevision = -1;
  const detail = Scene.createEntity().setComponent(new BuiltInComponents.Transform());
  const extras = Scene.createEntity().setComponent(new BuiltInComponents.Transform());
  const lamp = Scene.createEntity()
    .setComponent(new BuiltInComponents.Transform())
    .setComponent(new BuiltInComponents.PointLight({ intensity: 0 }));
  lamp.setEnabled(false);
  function softbox() {
    const box = Scene.createEntity()
      .setComponent(new BuiltInComponents.Transform())
      .setComponent(new BuiltInComponents.SpotLight({ innerDegrees: 38, outerDegrees: 46 }));
    box.setEnabled(false);
    return (
      info: ReturnType<typeof studioRig>["main"],
      tint: V3,
      enabled: boolean,
      cast: boolean,
    ) => {
      box.setEnabled(enabled && info.intensity > 0);
      if (!enabled || !info.intensity) return;
      box.editComponent("core:transform", (t) => {
        t.position = info.position;
        t.rotation = info.rotation;
      });
      box.editComponent("core:spot_light", (l) => {
        l.intensity = info.intensity;
        l.range = info.range;
        l.color = tint;
        l.shadows = cast;
      });
    };
  }
  const mainBox = softbox(),
    edgeBox = softbox();
  let lastParts: ReturnType<typeof details> | undefined,
    plushItems = false;
  detail.setEnabled(false);
  extras.setEnabled(false);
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
    const body = lab.surface.shape.body;
    if (!crowd && (source !== lab.surface || hidden)) {
      const parts = body ? details(lab) : undefined;
      const items = body ? placedItems(lab) : undefined;
      if (parts !== lastParts || items?.fluffy || plushItems)
        gpu.setPile(parts ? packPile(pileGeometry(lab)) : undefined);
      if (parts !== lastParts && parts?.indices.length) {
        detail.setComponent(
          new BuiltInComponents.MeshRenderer({
            shader: "fur://shaders/character.wgsl",
            castShadows: true,
            geometry: { ...parts, doubleSided: true },
          }),
        );
      }
      if (items?.mesh.indices.length) {
        extras.setComponent(
          new BuiltInComponents.MeshRenderer({
            shader: "fur://shaders/character.wgsl",
            castShadows: true,
            geometry: { ...items.mesh, doubleSided: true },
          }),
        );
      }
      lastParts = parts;
      plushItems = !!items?.fluffy;
      detail.setEnabled(!!parts?.indices.length);
      extras.setEnabled(!!items?.mesh.indices.length);
    }
    if (
      !crowd &&
      (source?.vertices !== lab.surface.vertices || (body && dyeRevision !== lab.dyeRevision))
    ) {
      const { vertices, indices } = body ? undercoat(lab) : lab.surface;
      coat.setComponent(
        new BuiltInComponents.MeshRenderer({
          castShadows: !!body,
          shader: body ? "fur://shaders/character.wgsl" : "editor://shaders/sheet.wgsl",
          geometry: {
            vertices: body
              ? vertices
              : vertices.map((v, k) => {
                  const copy = v.slice() as typeof v;
                  copy[4] += 2 * lab.surface.detail[k];
                  return copy;
                }),
            indices,
            doubleSided: true,
          },
        }),
      );
      dyeRevision = lab.dyeRevision;
    }
    if (!crowd) source = lab.surface;
    if (crowd !== hidden) {
      coat.setEnabled(!crowd);
      floor.setEnabled(!crowd);
      if (crowd) {
        detail.setEnabled(false);
        extras.setEnabled(false);
      }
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
    const radius = body ? Math.max(1.24, Math.ceil((lab.surface.reach + 0.18) * 10) / 10) : 0;
    const local = pointLight(lab);
    const lights = [
      s.az,
      s.alt,
      s.tint,
      s.power,
      s.rim,
      s.fill,
      body ? 0 : c.yaw,
      radius,
      s.shadow,
      ...local.position,
      local.intensity,
      s.lampTint,
    ].join();
    if (lights !== lastLights) {
      const rig = studioRig(lab);
      mainBox(rig.main, color(s.tint), !!body, s.shadow > 0);
      edgeBox(rig.rim, [1, 0.89, 0.78], !!body, s.shadow > 0);
      key.editComponent("core:directional_light", (l) => {
        l.shadows = !!body && s.shadow > 0;
        l.shadowRadius = radius || 10;
        l.direction = axes(s.az, s.alt).v as V3;
        l.color = color(s.tint);
        l.intensity = (s.power / 100) * rig.key;
      });
      fill.getComponent("core:ambient_light")!.intensity = s.fill / 100;
      rim.editComponent("core:directional_light", (l) => {
        l.direction = (body ? axes(155, 40) : axes(c.yaw + 180, 26)).v as V3;
        l.color = body ? [1, 0.89, 0.78] : [0.74, 0.86, 1];
        l.intensity = body ? 0 : s.rim / 100;
      });
      lamp.setEnabled(local.intensity > 0);
      if (local.intensity > 0) {
        lamp.editComponent("core:transform", (t) => {
          t.position = local.position;
        });
        lamp.editComponent("core:point_light", (l) => {
          l.color = local.color;
          l.range = local.range;
          l.intensity = local.intensity;
        });
      }
      lastLights = lights;
    }
    const colorKey = s.back + s.bg + display + "/" + bandAt + !!body;
    if (lastColors !== colorKey) {
      camera.getComponent("core:camera")!.postParams = [
        ...linear(display ? "#b2a8d1" : s.back),
        display,
        ...linear(s.bg === "#343c44" ? "#494658" : s.bg),
        body ? -999 : bandAt,
      ];
      lastColors = colorKey;
    }
  }
  return { coat, sync };
}
