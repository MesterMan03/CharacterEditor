import type { Swatch } from "../model/swatch.ts";
import type { TiledLayout } from "./layout.ts";
import { Graphics as G } from "@whatever-engine/api";
import { makeView } from "./view.ts";
import { mainUniforms, shadowSize } from "./frame.ts";
import { detail } from "./lod.ts";

interface Options {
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
}

function sheet() {
  const vertices: number[] = [];
  function quad(a: number[], b: number[], c: number[], d: number[]) {
    vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const corners = [
    [-0.5, 0, -0.5],
    [0.5, 0, -0.5],
    [0.5, 0, 0.5],
    [-0.5, 0, 0.5],
  ];
  const lower = corners.map(([x, , z]) => [x, -0.012, z]);
  quad(corners[0], corners[1], corners[2], corners[3]);
  for (let i = 0; i < 4; ++i) {
    const next = (i + 1) % 4;
    quad(corners[i], corners[next], lower[next], lower[i]);
  }
  quad(lower[0], lower[1], lower[2], lower[3]);
  quad([-18, -0.014, -18], [18, -0.014, -18], [18, -0.014, 18], [-18, -0.014, 18]);
  return new Float32Array(vertices);
}

export function createRenderer(lab: Swatch, layout: TiledLayout) {
  const buffer = (size: number, data?: G.Data) => G.createBuffer({ size, data });
  const roots = buffer(lab.fiber.byteLength),
    dye = buffer(lab.colors.byteLength);
  const ids = buffer(layout.order.byteLength),
    frame = buffer(13 * 16),
    stage = buffer(48);
  const mesh = sheet(),
    fabric = buffer(mesh.byteLength, mesh);
  const shader = "core://shaders/coat.wgsl";
  const meshDraw = (fragment: string, firstVertex: number, vertexCount: number) => ({
    pipeline: G.createPipeline({
      shader,
      vertex: "sheet",
      fragment,
      bindings: ["uniform"],
      depthCompare: "less-equal",
      buffers: [{ stride: 12, attributes: [{ location: 0, offset: 0, format: "float32x3" }] }],
    }),
    vertexCount,
    firstVertex,
    bindings: [frame],
    buffers: [fabric],
  });
  const floor = meshDraw("floorShade", 36, 6),
    base = meshDraw("backing", 0, 36);
  const strands = (vertex: string, fragment: string, bindings: G.BindingType[]) =>
    G.createPipeline({
      shader,
      vertex,
      fragment,
      bindings,
      topology: "triangle-strip",
      depthCompare: "less-equal",
      buffers: [
        {
          stride: 4,
          stepMode: "instance",
          attributes: [{ location: 0, offset: 0, format: "uint32" }],
        },
      ],
    });
  const light = strands("shadow", "depthOnly", ["uniform", "storage"]);
  const coat = strands("strand", "shade", ["uniform", "storage", "storage", "depth"]);
  const display = G.createPipeline({
    shader: "core://shaders/present.wgsl",
    topology: "triangle-strip",
    depthCompare: "always",
    depthWrite: false,
    bindings: ["uniform", "texture", "sampler"],
  });
  const sampler = G.createSampler({ filter: "linear" });
  const depth = G.createRenderTarget({
    width: shadowSize,
    height: shadowSize,
    format: "depth32float",
  });
  const shadow = G.createRenderPass({ depth, update: "manual", draws: [] });
  let color: G.RenderTarget, render: G.RenderPass, present: G.RenderPass;
  let previousGroom = -1,
    previousDye = -1;
  let shapeKey: string,
    lightKey: string,
    materialKey: string,
    screenKey: string,
    instances = 0,
    lastBand = -1;
  function refresh({
    width,
    height,
    quality = 1,
    isolate = false,
    inspect = 100,
    scale = 1,
    viewport = [0, 0, 1, 1],
    crowd = 0,
    time = 0,
    reference = false,
    preview = false,
  }: Options) {
    const tiles = crowd > 0,
      W = tiles ? 256 : width,
      H = tiles ? 256 : height;
    const camera = tiles ? { ...lab.camera, zoom: 1.04, x: 0, y: 0 } : lab.camera;
    const view = makeView(camera, W, H, { quality, inspect, isolate, scale, shared: tiles });
    if (!reference) {
      const choice = detail(view, quality, lastBand);
      lastBand = choice.band;
      Object.assign(view, choice);
      if (tiles) Object.assign(view, { n: 24576, steps: 3, widthScale: 1.94 });
      else if (preview) {
        const cap = [16384, 32768, 49152][quality];
        view.n = Math.min(cap, view.n);
        view.steps = Math.min([3, 4, 5][quality], view.steps);
        view.widthScale = Math.max([2.35, 1.66, 1.36][quality], view.widthScale);
      }
    }
    const { n, steps } = view;
    const shadowSteps = reference ? steps : Math.min(steps, preview ? 3 : quality === 2 ? 6 : 4);
    const u = mainUniforms(lab, view);
    const changed = lab.groomRevision !== previousGroom || lab.dyeRevision !== previousDye;
    if (changed) {
      layout.flush(lab, roots, dye, ids);
      previousGroom = lab.groomRevision;
      previousDye = lab.dyeRevision;
    }
    const shape = [n, steps, shadowSteps, +tiles].join();
    const lighting = [
      n,
      shadowSteps,
      u.scaleLen,
      u.width,
      u.density,
      u.taper,
      u.solo,
      u.tipLimit,
      lab.scene.az,
      lab.scene.alt,
      previousGroom,
    ].join();
    const data = [
      ...u.right,
      u.span,
      ...u.up,
      steps,
      ...u.eye,
      u.solo,
      ...u.lr,
      u.tipLimit,
      ...u.lu,
      u.scaleLen,
      ...u.key,
      u.density,
      ...u.lightRGB,
      u.taper,
      ...u.bg,
      u.width,
      ...u.back,
      u.exposure,
      ...u.size,
      ...u.center,
      u.power,
      u.fill,
      u.rim,
      u.shadow,
      u.shine,
      u.rough,
      u.trans,
      u.variation,
      shadowSize / 2,
      shadowSteps,
      +tiles,
      0,
    ];
    const key = data.join();
    if (key !== materialKey) frame.write(new Float32Array(data));
    if (shape !== shapeKey) {
      shadow.setDraws([
        {
          pipeline: light,
          bindings: [frame, roots],
          buffers: [ids],
          vertexCount: (shadowSteps + 1) * 2,
          instanceCount: n,
        },
      ]);
    } else if (lightKey !== lighting) shadow.invalidate();

    const resized = color?.width !== view.width || color?.height !== view.height;
    if (resized) {
      present?.setDraws([]);
      instances = 0;
      render?.destroy();
      color?.destroy();
      color = G.createRenderTarget({ width: view.width, height: view.height });
    }
    if (resized || shape !== shapeKey) {
      const draws: G.Draw[] = tiles ? [base] : [floor, base];
      draws.push({
        pipeline: coat,
        bindings: [frame, roots, dye, depth],
        buffers: [ids],
        vertexCount: (steps + 1) * 2,
        instanceCount: n,
      });
      if (resized) render = G.createRenderPass({ color, draws, samples: 4, update: "manual" });
      else render.setDraws(draws);
    } else if (changed || key !== materialKey) render.invalidate();
    shapeKey = shape;
    lightKey = lighting;
    materialKey = key;

    const count = tiles ? crowd * crowd : 1;
    const state = [...viewport, crowd, crowd, tiles ? time : 0, 1, ...u.bg, 1];
    const nextScreenKey = state.join();
    if (nextScreenKey !== screenKey) {
      screenKey = nextScreenKey;
      stage.write(new Float32Array(state));
    }
    if (!present || count !== instances) {
      const draws = [
        {
          pipeline: display,
          bindings: [stage, color, sampler],
          vertexCount: 4,
          instanceCount: count,
        },
      ];
      if (!present) present = G.createRenderPass({ draws });
      else present.setDraws(draws);
      instances = count;
    }
    return view;
  }
  return {
    refresh,
    exportPng(path: string) {
      G.exportPng(color, path);
    },
  };
}

export type Renderer = ReturnType<typeof createRenderer>;
