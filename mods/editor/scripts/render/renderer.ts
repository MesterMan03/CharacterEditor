import { Graphics } from "@whatever-engine/api";
import type { Swatch } from "../model/swatch.ts";
import type { TiledLayout } from "./layout.ts";
import { createCapture } from "./capture.ts";
import { bakeSurface } from "./bakeSurface.ts";
import { rgb } from "../math.ts";
import { flat, packSheet, packedCapacity } from "../model/sheet.ts";
import { surfaceOrder, surfaceOrderSteps, populationCapacity } from "./population.ts";
import { allocateCoat, distantBatch, surfaceDetail } from "@mods/fur";
import { studio } from "./studio.ts";
import { makeView } from "./view.ts";

import { detail, amplification } from "./lod.ts";

export interface Options {
  screenWidth?: number;
  left?: number;
  display?: number;
  bandAt?: number;
  free?: boolean;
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

export function createRenderer(lab: Swatch, layout: TiledLayout, coverage = false) {
  // Four samples of color + depth and one resolved color use 36 bytes
  // per pixel. Leave room for the guide streams, maps and geometry.
  const capturePixels = Math.floor((Graphics.memoryUsage().limit - 73 * 1024 * 1024) / 36);
  const gpu = allocateCoat(layout.order.length, populationCapacity, 0, packedCapacity);
  let pendingArea = false;
  let packed: Float32Array | undefined;
  let anchorSource: Swatch["surface"] | undefined,
    anchorPreset = -1,
    population = 0;
  let prepared: { surface: Swatch["surface"]; ids: Uint32Array } | undefined;
  function* prepareCharacter(batch: number) {
    if (scene) yield* scene.prepareCharacter(batch);
    yield;
    const surface = lab.surface;
    if (
      flat(surface.shape) ||
      (anchorSource?.vertices === surface.vertices && anchorPreset === lab.preset)
    )
      return;
    const ids = yield* surfaceOrderSteps(surface, lab.fiber, layout.order, 2 * batch);
    prepared = { surface, ids };
  }
  let batch: ReturnType<typeof distantBatch> | undefined;
  let surfaceKey = "";
  const poses = new Float32Array(400 * 16);
  function drawMesh(grid: number, time: number) {
    const m = lab.scene;
    const state = [
      lab.groomRevision,
      lab.dyeRevision,
      m.lengthMm,
      m.diameterUm,
      m.tipUm,
      m.variation,
      m.guides,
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
    if (last.display) return;
    if (view.meshMix && !last.crowd) batch!.follow(scene!.coat, lab.scene, view.meshMix);
    if (view.far) return;
    if (!view.n) {
      gpu.visible(false);
      return;
    }
    if (scene && !last.crowd)
      gpu.update(
        scene.coat,
        lab.scene,
        {
          n: view.n,
          block: view.block,
          guides: view.guides,
          segments: view.segments,
          densityCopies: view.densityCopies,
          visibleGuides: view.visibleGuides,
          copies: view.copies,
          steps: view.steps,
          span: view.K * (last.scale ?? 1),
          widthScale: view.widthScale,
          solo: view.isolate ? lab.palette.coat : 0,
          inspectMm: view.inspect,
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
      inspect = 0,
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
    const deformed = !flat(lab.surface.shape);
    view = makeView(camera, W, H, {
      capturePixels,
      quality,
      inspect,
      isolate,
      scale,
      shared: tiles,
      screenWidth,
      left: tiles && !meshGrid ? 0 : options.left,
      free: !tiles && (options.free || deformed),
    });
    scene?.sync(view, screenWidth, fit, tiles, meshGrid, options.display, options.bandAt);
    if (options.display) {
      gpu.visible(false);
      capture?.hide();
      batch?.visible(false);
      view.instances = view.visibleGuides = 0;
      return view;
    }
    const span = view.K * (scene ? scale : view.width / view.W);
    const mesh =
      !deformed && !!scene && !!options.aggressive && !isolate && inspect === 0 && !options.editing;
    if (!reference && !tiles) {
      const m = lab.scene;
      const reduction = options.previewMix ?? +preview;
      Object.assign(view, detail(view, quality, span, mesh, m.lengthMm / 100, reduction));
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
    if (view.meshMix) drawMesh(crowd, options.time ?? 0);
    else batch?.visible(false);
    if (view.far) {
      capture?.hide();
      gpu.visible(false);
      view.instances = 0;
      view.visibleGuides = 0;
      return view;
    }
    const rebind = anchorSource?.vertices !== lab.surface.vertices || anchorPreset !== lab.preset;
    if (deformed) {
      // Material addresses are stable during a gesture. Follow the new
      // geometry every tick, and redistribute density once on release.
      if (rebind || pendingArea) {
        pendingArea = !!(
          lab.shaping &&
          population &&
          lab.surface.body &&
          anchorSource?.body &&
          anchorPreset === lab.preset
        );
        if (!pendingArea) {
          const ids =
            prepared?.surface === lab.surface
              ? prepared.ids
              : surfaceOrder(lab.surface, lab.fiber, layout.order);
          prepared = undefined;
          population = ids.length;
          if (population) gpu.ids.write(ids);
        }
      }
      Object.assign(view, surfaceDetail(population, layout.order.length, view));
      view.visibleGuides = view.n;
    } else {
      pendingArea = false;
      const close = !tiles && !reference && view.K > Math.min(W, H);
      const ids = layout.drawOrder(
        view.n,
        camera.yaw,
        close ? view : undefined,
        lab,
        screenWidth,
        view.guides < view.n,
        rebind,
      );
      view.visibleGuides = layout.visible;
      if (ids) gpu.ids.write(ids);
    }
    view.instances = view.visibleGuides * view.copies;
    if (lab.groomRevision !== previousGroom || lab.dyeRevision !== previousDye) {
      layout.flush(lab, gpu.roots, gpu.dye);
      previousGroom = lab.groomRevision;
      previousDye = lab.dyeRevision;
    }
    if (rebind || anchorSource?.axes !== lab.surface.axes) {
      const surface = lab.surface;
      if (deformed) {
        if (rebind || !packed) packed = packSheet(surface);
        else {
          // A length slider can rotate seam tangents without moving roots.
          // Reuse the directory, triangles and contact tree.
          for (let i = 0; i < surface.axes.length; i++) {
            const axis = surface.axes[i];
            if (axis !== anchorSource!.axes[i]) packed.set(axis, 12 + i * 12);
          }
        }
        gpu.setSurface(
          packed,
          surface.cols,
          surface.lines,
          surface.shape.closed,
          surface.reach,
          true,
        );
      } else {
        packed = undefined;
        gpu.setSurface();
      }
      anchorSource = surface;
      anchorPreset = lab.preset;
    }
    gpu.prepareSurface(lab.scene, lab.groomRevision);
    if (scene && !tiles) {
      capture?.hide();
      sync();
    } else {
      gpu.visible(false);
      capture ??= createCapture(lab, gpu, coverage);
      capture.draw(view, options);
    }
    return view;
  }
  return {
    attach() {
      scene = studio(lab, gpu);
    },
    destroy() {
      scene?.destroy();
      capture?.destroy();
      batch?.destroy();
      gpu.destroy();
    },
    show(visible: boolean) {
      if (!visible) {
        gpu.visible(false);
        batch?.visible(false);
        capture?.hide();
      }
      scene?.show(visible);
    },
    refresh,
    sync,
    prepareCharacter,
    exportPng(path: string) {
      // Export the strand version even if the live viewport uses the mesh.
      const restore = view.meshMix ? last : undefined;
      if (restore) refresh({ ...restore, aggressive: false });
      capture ??= createCapture(lab, gpu, coverage);
      capture.draw(view, last, true);
      capture.exportPng(path);
      if (restore) refresh(restore);
    },
  };
}
export type Renderer = ReturnType<typeof createRenderer>;
