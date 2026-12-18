import type { Swatch } from "../model/swatch.ts";
import type { TiledLayout } from "./layout.ts";
import { createCapture } from "./capture.ts";
import { bakeSurface } from "./bakeSurface.ts";
import { rgb } from "../math.ts";
import { allocateCoat, distantBatch } from "@mods/fur";
import { studio } from "./studio.ts";
import { makeView } from "./view.ts";

import { detail, amplification } from "./lod.ts";

export interface Options {
  screenWidth?: number;
  fit?: number;
  width: number;
  height: number;
  quality?: number;
  isolate?: boolean;
  inspect?: number;
  scale?: number;
  viewport?: number[];
  crowd?: number;
  time?: number;
  reference?: boolean;
  preview?: boolean;
  moving?: boolean;
  motion?: number;
  previewMix?: number;
  editing?: boolean;
  maxCopies?: number;
  aggressive?: boolean;
}

export function createRenderer(lab: Swatch, layout: TiledLayout) {
  const gpu = allocateCoat(layout.order.length);
  let batch: ReturnType<typeof distantBatch> | undefined;
  let surfaceKey = "";
  const poses = new Float32Array(400 * 16);
  function drawMesh(grid: number, time: number) {
    const m = lab.scene;
    const state = [
      lab.groomRevision,
      lab.dyeRevision,
      m.length,
      m.side,
      m.thickness,
      m.taper,
      m.variation,
      m.density,
      m.back,
    ].join();
    if (!batch || state !== surfaceKey) {
      const surface = bakeSurface(lab.fiber, lab.colors, m, rgb(m.back));
      if (!batch) batch = distantBatch(surface, 400);
      else batch.setSurface(surface);
      surfaceKey = state;
    }
    if (!grid) return batch.follow(scene!.coat, m, view.meshMix);
    const cell = 1 / grid;
    for (let i = 0; i < grid * grid; i++) {
      const k = i * 16,
        phase = time + i * 2.39996;
      const s = cell * (0.79 + 0.06 * Math.cos(phase));
      const a = 0.12 * Math.sin(phase);
      poses[k] = poses[k + 10] = s * Math.cos(a);
      poses[k + 2] = s * Math.sin(a);
      poses[k + 8] = -poses[k + 2];
      poses[k + 5] = s;
      poses[k + 12] = ((i % grid) + 0.5) * cell - 0.5;
      poses[k + 13] = cell * 0.15 * (1 + Math.sin(phase));
      poses[k + 14] = (Math.floor(i / grid) + 0.5 + 0.045 * Math.sin(phase)) * cell - 0.5;
      poses[k + 15] = 1;
    }
    batch.update(poses.subarray(0, grid * grid * 16), m);
  }
  let scene: ReturnType<typeof studio> | undefined;
  let capture: ReturnType<typeof createCapture> | undefined;
  let previousGroom = -1,
    previousDye = -1;
  let last: Options, view: ReturnType<typeof makeView>;
  function sync() {
    if (view.meshMix && !last.crowd) batch!.follow(scene!.coat, lab.scene, view.meshMix);
    if (view.far) return;
    if (scene && !last.crowd)
      gpu.update(
        scene.coat,
        lab.scene,
        {
          n: view.n,
          guides: view.guides,
          segments: view.segments,
          densityCopies: view.densityCopies,
          visibleGuides: view.visibleGuides,
          copies: view.copies,
          steps: view.steps,
          span: view.K * (last.scale ?? 1),
          widthScale: view.widthScale,
          solo: view.isolate ? lab.palette.coat : 0,
          tip: view.inspect * 0.01,
        },
        lab.groomRevision,
      );
  }
  function refresh(options: Options) {
    last = options;
    const {
      width,
      height,
      screenWidth = width,
      fit = 1,
      quality = 1,
      isolate = false,
      inspect = 100,
      scale = 1,
      crowd = 0,
      reference = false,
      preview = false,
    } = options;
    const tiles = crowd > 0;
    const meshGrid = !!scene && tiles && !!options.aggressive && !reference;
    const W = tiles && !meshGrid ? 256 : width,
      H = tiles && !meshGrid ? 256 : height;
    const camera = meshGrid
      ? { yaw: 0, tilt: 90, zoom: 1.18, x: 0, y: 0 }
      : tiles
        ? { ...lab.camera, zoom: 1.04, x: 0, y: 0 }
        : lab.camera;
    view = makeView(camera, W, H, { quality, inspect, isolate, scale, shared: tiles, screenWidth });
    const span = view.K * (scene ? scale : view.width / view.W);
    const mesh = !!scene && !!options.aggressive && !isolate && inspect === 100 && !options.editing;
    if (!reference && !tiles) {
      const m = lab.scene;
      const reduction = options.previewMix ?? +preview;
      Object.assign(view, detail(view, quality, span, mesh, m.length / (4 * m.side), reduction));
      if (quality === 2) {
        const motion = options.motion ?? Number(!!options.moving);
        view.densityCopies =
          1 + (amplification(span, options.maxCopies, motion) - 1) * (1 - reduction);
        view.copies = Math.ceil(view.densityCopies);
      }
    }
    if (tiles && !reference)
      Object.assign(view, {
        n: 24576,
        guides: 24576,
        steps: 3,
        segments: 3,
        widthScale: 1.94,
        far: meshGrid,
        meshMix: +meshGrid,
      });
    scene?.sync(view, screenWidth, fit, tiles, meshGrid);
    if (view.meshMix) drawMesh(crowd, options.time ?? 0);
    else batch?.visible(false);
    if (view.far) {
      capture?.hide();
      gpu.visible(false);
      view.instances = 0;
      view.visibleGuides = 0;
      return view;
    }
    const close = !tiles && !reference && view.K > Math.min(W, H);
    const ids = layout.drawOrder(
      view.n,
      camera.yaw,
      close ? view : undefined,
      lab,
      screenWidth,
      view.guides < view.n,
    );
    view.visibleGuides = layout.visible;
    view.instances = view.visibleGuides * view.copies;
    if (ids) gpu.ids.write(ids);
    if (lab.groomRevision !== previousGroom || lab.dyeRevision !== previousDye) {
      layout.flush(lab, gpu.roots, gpu.dye);
      previousGroom = lab.groomRevision;
      previousDye = lab.dyeRevision;
    }
    if (scene && !tiles) {
      capture?.hide();
      sync();
    } else {
      gpu.visible(false);
      capture ??= createCapture(lab, gpu);
      capture.draw(view, options);
    }
    return view;
  }
  return {
    attach() {
      scene = studio(lab);
    },
    refresh,
    sync,
    exportPng(path: string) {
      // Export the strand version even if the live viewport uses the mesh.
      const restore = view.meshMix ? last : undefined;
      if (restore) refresh({ ...restore, aggressive: false });
      capture ??= createCapture(lab, gpu);
      capture.draw(view, last, true);
      capture.exportPng(path);
      if (restore) refresh(restore);
    },
  };
}
export type Renderer = ReturnType<typeof createRenderer>;
