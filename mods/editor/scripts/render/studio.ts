import { triangleGrid } from "../character/grid.ts";
import type { allocateCoat } from "@mods/fur";
import { packPile, type DetailMesh } from "../character/geometry.ts";
import { BuiltInComponents, Engine, Scene } from "@whatever-engine/api";
import type { Swatch } from "../model/swatch.ts";
import { axes, rad, rgb } from "../math.ts";
import { pointLight, studioRig } from "./frame.ts";
import type { View } from "./view.ts";
import {
  detailParts,
  undercoat,
  undercoatSteps,
  placedItems,
  pileGeometry,
} from "../character/appearance.ts";

type V3 = [number, number, number];
const color = (s: string) => rgb(s).map((v) => v / 255) as V3;
const linear = (s: string) => color(s).map((x) => x ** 2.2) as V3;

// Keep scene entities and their shadow/material state live during a drag.
// The host copies typed arrays synchronously, so the next tick can reuse them.
function meshStream(entity: ReturnType<typeof Scene.createEntity>) {
  let previousShader = "";
  let points = new Float32Array(0);
  let faces: number[] | undefined;
  let triangles = new Uint32Array(0);
  return ({ vertices, indices }: DetailMesh, detail?: number[]) => {
    const shader = detail ? "editor://shaders/sheet.wgsl" : "fur://shaders/character.wgsl";
    if (shader !== previousShader) {
      entity.setComponent(new BuiltInComponents.MeshRenderer({ shader, castShadows: !detail }));
      previousShader = shader;
    }
    if (indices !== faces) {
      faces = indices;
      triangles = new Uint32Array(indices);
    }
    if (points.length !== vertices.length * 8) points = new Float32Array(vertices.length * 8);
    for (let k = 0; k < vertices.length; k++) {
      const v = vertices[k],
        j = k * 8;
      for (let i = 0; i < 8; i++) points[j + i] = v[i];
      if (detail) points[j + 4] += 2 * detail[k];
    }
    entity.setMeshGeometry(points, triangles, true);
  };
}

export function studio(lab: Swatch, gpu: ReturnType<typeof allocateCoat>) {
  const scene = Scene.initialScene()!;
  const camera = scene.get("camera"),
    coat = scene.get("coat"),
    floor = scene.get("floor");
  const key = scene.get("key"),
    rim = scene.get("rim"),
    fill = scene.get("fill");
  Engine.setMainCamera(camera);
  let lastMode = -1;
  let source: Swatch["surface"] | undefined;
  let dyeRevision = -1;
  const detail = Scene.createEntity().setComponent(new BuiltInComponents.Transform());
  const paws = Scene.createEntity().setComponent(new BuiltInComponents.Transform());
  const uploadPaws = meshStream(paws);
  const extras = Scene.createEntity().setComponent(new BuiltInComponents.Transform());
  const uploadCoat = meshStream(coat),
    uploadParts = meshStream(detail),
    uploadItems = meshStream(extras);
  const lamp = Scene.createEntity()
    .setComponent(new BuiltInComponents.Transform())
    .setComponent(new BuiltInComponents.PointLight({ intensity: 0 }));
  lamp.setEnabled(false);
  const lights = [lamp, key, rim, fill];
  function softbox() {
    const box = Scene.createEntity()
      .setComponent(new BuiltInComponents.Transform())
      .setComponent(new BuiltInComponents.SpotLight({ innerDegrees: 38, outerDegrees: 46 }));
    box.setEnabled(false);
    lights.push(box);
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
  let lastPile: ReturnType<typeof packPile>;
  let preparedPile: { surface: Swatch["surface"]; pile: ReturnType<typeof packPile> } | undefined;
  function* prepareCharacter(batch: number) {
    const surface = lab.surface;
    if (!surface.body || source === surface) return;
    yield* undercoatSteps(lab, batch);
    yield;
    const parts = detailParts(lab);
    yield;
    const items = placedItems(lab);
    if (parts !== lastParts || items.fluffy || plushItems) {
      yield;
      preparedPile = { surface, pile: packPile(pileGeometry(lab)) };
    }
  }
  let lastParts: ReturnType<typeof detailParts> | undefined,
    plushItems = false;
  detail.setEnabled(false);
  paws.setEnabled(false);
  extras.setEnabled(false);
  let lastCamera = "",
    lastLights = "",
    lastColors = "",
    hidden = true;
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
    if (!crowd && (source !== lab.surface || hidden || lastMode !== display)) {
      const parts = body ? detailParts(lab) : undefined;
      const items = body ? placedItems(lab) : undefined;
      if (
        !display &&
        (lastMode !== display || parts !== lastParts || items?.fluffy || plushItems)
      ) {
        if (
          !lastMode &&
          lastPile &&
          parts &&
          !items?.fluffy &&
          !plushItems &&
          lastParts?.head === parts.head &&
          lastParts.paw.indices === parts.paw.indices
        ) {
          // Each paw is a rigid transform of its cached template. Neither
          // triangle areas nor the strand distribution can change here.
          const data = lastPile.data;
          let at = (lastPile.detailed ? 98304 : 49152) + parts.head.vertices.length * 8;
          for (const p of parts.paw.vertices) {
            data[at] = p[0];
            data[at + 1] = p[1];
            data[at + 2] = p[2];
            data[at + 4] = p[4];
            data[at + 5] = p[5];
            data[at + 6] = p[6];
            data[at + 7] = p[7];
            at += 8;
          }
        } else if (preparedPile?.surface === lab.surface) lastPile = preparedPile.pile;
        else lastPile = parts ? packPile(pileGeometry(lab)) : undefined;
        gpu.setPile(lastPile);
      }
      if ((parts?.head !== lastParts?.head || lastMode !== display) && parts?.head.indices.length)
        uploadParts(display === 2 ? triangleGrid(parts.head) : parts.head);
      if ((parts?.paw !== lastParts?.paw || lastMode !== display) && parts?.paw.indices.length)
        uploadPaws(display === 2 ? triangleGrid(parts.paw) : parts.paw);
      lastMode = display;
      if (items?.mesh.indices.length) uploadItems(items.mesh);
      preparedPile = undefined;
      lastParts = parts;
      plushItems = !!items?.fluffy;
      detail.setEnabled(!!parts?.head.indices.length);
      paws.setEnabled(!!parts?.paw.indices.length);
      extras.setEnabled(!!items?.mesh.indices.length);
    }
    if (
      !crowd &&
      (source?.vertices !== lab.surface.vertices || (body && dyeRevision !== lab.dyeRevision))
    ) {
      if (body) uploadCoat(undercoat(lab));
      else uploadCoat(lab.surface, lab.surface.detail);
      dyeRevision = lab.dyeRevision;
    }
    if (!crowd) source = lab.surface;
    if (crowd !== hidden) {
      coat.setEnabled(!crowd);
      floor.setEnabled(!crowd);
      if (crowd) {
        detail.setEnabled(false);
        paws.setEnabled(false);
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
  function show(visible: boolean) {
    if (visible) {
      Engine.setMainCamera(camera);
      for (const e of [key, rim, fill]) e.setEnabled(true);
      return;
    }
    for (const e of [floor, coat, detail, paws, extras, ...lights]) e.setEnabled(false);
    hidden = true;
    // Both the ordinary editor and a session draft can upload the shared
    // scene backing. Rebind the correct mesh when returning to this editor.
    source = undefined;
    lastMode = -1;
    lastLights = lastColors = lastCamera = "";
  }
  function destroy() {
    show(false);
    for (const e of [
      detail,
      paws,
      extras,
      ...lights.filter((e) => e !== key && e !== rim && e !== fill),
    ])
      e.destroy();
  }
  return { coat, sync, prepareCharacter, show, destroy };
}
