// Offscreen sheet for PNG files, tiled previews and reference benchmarks only.
import { indexCapacity, vertexCapacity } from "../model/sheet.ts";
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

export function createCapture(lab: Swatch, gpu: ReturnType<typeof allocateCoat>) {
  const { roots, dye, ids, anchors } = gpu;
  const buffer = (size: number, data?: G.Data) => G.createBuffer({ size, data });
  const frame = buffer(15 * 16),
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
  const photoFrame = buffer(112);
  const positions = buffer(vertexCapacity * 32);
  const indices = buffer(indexCapacity * 4);
  const object: G.Draw = {
    pipeline: G.createPipeline({
      shader: "editor://shaders/sheet.wgsl",
      vertex: "printSheet",
      fragment: "printShade",
      bindings: ["uniform"],
      depthCompare: "less-equal",
      cull: "none",
      buffers: [
        {
          stride: 32,
          attributes: [
            { location: 0, offset: 0, format: "float32x3" },
            { location: 1, offset: 12, format: "float32x2" },
            { location: 2, offset: 20, format: "float32x3" },
          ],
        },
      ],
    }),
    bindings: [photoFrame],
    buffers: [positions],
    indices: { buffer: indices, count: 0, format: "uint32" },
  };
  let photoSource: Swatch["surface"] | undefined;
  const shadow = coatShadows(frame, roots, anchors, dye, ids);
  const coat = ribbonPipeline("strand", "shade", [
    "uniform",
    "storage",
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
      display: mode = 0,
      crowd = 0,
      time = 0,
    }: Options,
    capturing = false,
  ) {
    const tiles = crowd > 0;
    const { n, steps, visibleGuides, copies } = view;
    const shadowSteps = Math.min(
      reference ? steps : Math.min(steps, preview ? 3 : quality === 2 ? 6 : 4),
      Math.floor((16 << 20) / (2 * Math.max(1, n))) - 1,
    );
    const u = mainUniforms(lab, view);
    const printed = !tiles && (capturing || !!gpu.sheet[0]);
    const shapeChanged = printed && photoSource !== lab.surface;
    const changed =
      lab.groomRevision !== previousGroom || lab.dyeRevision !== previousDye || shapeChanged;
    if (printed) {
      if (shapeChanged) {
        const { vertices, indices: triangles } = lab.surface;
        const stream = new Float32Array(vertices.length * 8);
        for (let i = 0; i < vertices.length; i++) {
          stream.set(vertices[i], i * 8);
          stream[8 * i + 4] += 2 * lab.surface.detail[i];
        }
        positions.write(stream);
        indices.write(new Uint32Array(triangles));
        object.indices = { buffer: indices, count: triangles.length, format: "uint32" };
        photoSource = lab.surface;
      }
      const depthScale = mode ? 1 / Math.max(1, lab.surface.reach + 0.22) : gpu.sheet[1];
      photoFrame.write(
        new Float32Array([
          ...u.right,
          u.span,
          ...u.up,
          depthScale,
          ...u.eye,
          u.fill,
          ...u.center,
          ...u.size,
          ...u.key,
          u.power,
          ...u.lightRGB,
          u.rim,
          ...(mode ? [0.45, 0.4, 0.65] : u.back.map((c) => c ** 2.2)),
          mode,
        ]),
      );
    }

    previousGroom = lab.groomRevision;
    previousDye = lab.dyeRevision;
    const shape = [n, visibleGuides, copies, steps, shadowSteps, +tiles, +printed, mode].join();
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
      u.inspectMm,
      lab.scene.az,
      lab.scene.alt,
      previousGroom,
      gpu.surfaceRevision,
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
      ...gpu.sheet,
      u.inspectMm * 0.001,
      view.block,
    ];
    const key = data.join();
    if (key !== materialKey) frame.write(new Float32Array(data));
    shadow.update(n, shadowSteps, lighting, !mode && n > 0 && u.shadow > 0);

    const resized = color?.width !== view.width || color?.height !== view.height;
    if (resized) {
      present?.setDraws([]);
      instances = 0;
      render?.destroy();
      color?.destroy();
      color = G.createRenderTarget({ width: view.width, height: view.height });
    }
    if (resized || shape !== shapeKey || shapeChanged) {
      const draws: G.Draw[] = tiles ? [base] : printed ? [object] : [floor, base];
      if (!mode)
        draws.push(
          ...coatDraws(
            coat,
            [frame, roots, anchors, dye, shadow.depth, shadow.opacity],
            ids,
            visibleGuides,
            steps,
            copies,
          ),
        );
      if (resized)
        render = G.createRenderPass({
          color,
          draws,
          samples: 4,
          update: "manual",
          clearColor: [0.17, 0.16, 0.21, 1],
        });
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
