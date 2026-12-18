// Offscreen sheet for PNG files, tiled previews and reference benchmarks only.
import type { Swatch } from "../model/swatch.ts";
import { Graphics as G } from "@whatever-engine/api";
import { type allocateCoat, coatDraws, coatShadows, ribbonPipeline, shadowSize } from "@mods/fur";
import type { View } from "./view.ts";
import { mainUniforms } from "./frame.ts";
import type { Options } from "./renderer.ts";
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

export function createCapture(lab: Swatch, { roots, dye, ids }: ReturnType<typeof allocateCoat>) {
  const buffer = (size: number, data?: G.Data) => G.createBuffer({ size, data });
  const frame = buffer(14 * 16),
    stage = buffer(48);
  const mesh = sheet(),
    fabric = buffer(mesh.byteLength, mesh);
  const shader = "fur://shaders/coat.wgsl";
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
  const shadow = coatShadows(frame, roots, dye, ids);
  const coat = ribbonPipeline("strand", "shade", [
    "uniform",
    "storage",
    "storage",
    "depth",
    "texture",
    "storage",
  ]);
  const display = G.createPipeline({
    shader: "editor://shaders/present.wgsl",
    topology: "triangle-strip",
    depthCompare: "always",
    depthWrite: false,
    bindings: ["uniform", "texture", "sampler"],
  });
  const sampler = G.createSampler({ filter: "linear" });
  let color: G.RenderTarget, render: G.RenderPass, present: G.RenderPass;
  let shapeKey: string,
    materialKey: string,
    screenKey: string,
    instances = 0;

  let previousGroom = -1,
    previousDye = -1;
  function draw(
    view: View,
    {
      reference = false,
      preview = false,
      quality = 1,
      viewport = [0, 0, 1, 1],
      crowd = 0,
      time = 0,
    }: Options,
    capturing = false,
  ) {
    const tiles = crowd > 0;
    const { n, steps, visibleGuides, copies } = view;
    const shadowSteps = reference ? steps : Math.min(steps, preview ? 3 : quality === 2 ? 6 : 4);
    const u = mainUniforms(lab, view);
    const changed = lab.groomRevision !== previousGroom || lab.dyeRevision !== previousDye;

    previousGroom = lab.groomRevision;
    previousDye = lab.dyeRevision;
    const shape = [n, visibleGuides, copies, steps, shadowSteps, +tiles].join();
    const lighting = [
      view.guides,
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
      copies,
      view.densityCopies ** -0.32,
      view.guides,
      view.segments,
      view.densityCopies,
      n,
    ];
    const key = data.join();
    if (key !== materialKey) frame.write(new Float32Array(data));
    shadow.update(n, shadowSteps, lighting, u.shadow > 0);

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
      draws.push(
        ...coatDraws(
          coat,
          [frame, roots, dye, shadow.depth, shadow.opacity],
          ids,
          visibleGuides,
          steps,
          copies,
        ),
      );
      if (resized) render = G.createRenderPass({ color, draws, samples: 4, update: "manual" });
      else render.setDraws(draws);
    } else if (changed || key !== materialKey) render.invalidate();
    shapeKey = shape;
    materialKey = key;

    if (capturing) {
      render.invalidate();
      return view;
    }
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

    if (hidden) {
      present.setEnabled(true);
      hidden = false;
    }
  }
  let hidden = false;
  return {
    draw,
    hide() {
      if (present && !hidden) {
        present.setEnabled(false);
        hidden = true;
      }
    },
    exportPng(path: string) {
      G.exportPng(color, path);
    },
  };
}
