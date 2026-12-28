import { Graphics as G, Profiler } from "@whatever-engine/api";
import { previewGeometry, type TryOn } from "../character/tryOn.ts";
import type { Swatch } from "../model/swatch.ts";
import { axes } from "../math.ts";

// Fixed softbox setup in the print shader’s uniform order. Keep the light
// consistent when comparing cuts, including on a dark coat.
const lights = [
  [...axes(-32, 47).v, 1.08], // sun
  [1, 0.96, 0.93, 0.6], // tint and rim
  [0, 0, 0, 0], // background and material mode
  [0.62, 1.03, 0, 0], // shadow and exposure
  [0, 0, 2, 0, 0, 0, 0, 1], // point lamp off
  [1, 1, 2, 5], // key position and range
  [-1, 2, -2, 5], // edge position and range
  [0.65, 2.1, 0, 0], // intensities
].flat();
const width = 192,
  height = 150;
export type Card = {
  x: number;
  y: number;
  width: number;
  height: number;
  option: TryOn;
  state: number;
};
type Work = ReturnType<typeof previewGeometry>;
type Photo = Work extends Generator<void, infer T> ? T : never;

// Passes can be deferred across multiple simulation ticks. Keep independent
// inputs for each visible card so the next upload cannot change an earlier
// camera or draw before the engine actually submits it.
export function previewRenderer() {
  const mesh = (shadow: boolean) =>
    G.createPipeline({
      shader: "fur://shaders/character.wgsl",
      vertex: shadow ? "printShadow" : "printSheet",
      fragment: shadow ? "depthOnly" : "printShade",
      bindings: shadow ? ["uniform"] : ["uniform", "depth"],
      cull: "none",
      depthCompare: "less-equal",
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
    });
  const caster = mesh(true),
    fabric = mesh(false);
  const hair = G.createPipeline({
    shader: "fur://shaders/character.wgsl",
    vertex: "printPile",
    fragment: "printShade",
    bindings: ["uniform", "depth", "storage"],
    cull: "none",
    depthCompare: "less-equal",
  });
  const sampler = G.createSampler({ filter: "linear" });
  const display = G.createPipeline({
    shader: "editor://shaders/previews.wgsl",
    bindings: ["uniform", "texture", "sampler"],
    topology: "triangle-strip",
    depthCompare: "always",
    depthWrite: false,
    cull: "none",
  });
  const panel = G.createBuffer({ size: 32 });
  const empty = G.createTexture({
    width: 1,
    height: 1,
    format: "rgba8unorm",
    data: new Uint8Array(4),
  });
  const screen = G.createRenderPass({ draws: [] });

  function tile() {
    const rect = G.createBuffer({ size: 32 });
    const frame = G.createBuffer({ size: 240 });
    const color = G.createRenderTarget({ width, height });
    const depth = G.createRenderTarget({ width: 384, height: 384, format: "depth32float" });
    const shadow = G.createRenderPass({ depth, draws: [], update: "manual" });
    const pass = G.createRenderPass({ color, samples: 4, draws: [], update: "manual" });
    let vertices: G.Buffer | undefined, triangles: G.Buffer | undefined, fur: G.Buffer | undefined;
    function draw(model: Swatch, { stream, indices, camera: c, pile, inspect }: Photo) {
      if (!indices.length) throw Error("Empty component preview");
      const span = width / c.width;
      const m = model.scene;
      frame.write(
        new Float32Array([
          ...c.r,
          span,
          ...c.u,
          0.64,
          ...c.v,
          0.53,
          width / 2 - c.x * span,
          height / 2 - c.y * span,
          width,
          height,
          ...lights,
          span,
          m.lengthMm / 25,
          m.guides / 131072,
          0,
          inspect,
          m.diameterUm / 3980,
          1 - m.tipUm / m.diameterUm,
          m.bundle * 0.01,
        ]),
      );
      if (
        !vertices ||
        !triangles ||
        stream.byteLength > vertices.size ||
        indices.byteLength > triangles.size
      ) {
        shadow.setDraws([]);
        pass.setDraws([]);
        vertices?.destroy();
        triangles?.destroy();
        vertices = G.createBuffer({ size: stream.byteLength });
        triangles = G.createBuffer({ size: indices.byteLength });
      }
      vertices.write(stream);
      triangles.write(indices);
      const geometry = {
        buffers: [vertices],
        indices: { buffer: triangles, count: indices.length, format: "uint32" as const },
      };
      shadow.setDraws([{ ...geometry, pipeline: caster, bindings: [frame] }]);
      const draws: G.Draw[] = [{ ...geometry, pipeline: fabric, bindings: [frame, depth] }];
      const memory = G.memoryUsage();
      if (
        pile &&
        ((fur && fur.size >= pile.data.byteLength) ||
          memory.bytes + pile.data.byteLength < memory.limit - 8 * 1024 * 1024)
      ) {
        if (!fur || pile.data.byteLength > fur.size) {
          pass.setDraws([]);
          fur?.destroy();
          fur = G.createBuffer({ size: pile.data.byteLength });
        }
        fur.write(pile.data);
        const n = Math.min(74000, Math.round(pile.area * span * span * 0.48));
        const curved = Math.round(n * pile.detailed);
        const bindings = [frame, depth, fur];
        if (n > curved)
          draws.push({ pipeline: hair, bindings, vertexCount: 3, instanceCount: n - curved });
        if (curved)
          draws.push({
            pipeline: hair,
            bindings,
            firstVertex: 3,
            vertexCount: 48,
            instanceCount: curved,
          });
      }
      pass.setDraws(draws);
    }
    return {
      rect,
      color,
      draw,
      key: "",
      work: undefined as Work | undefined,
      ready: false,
      failed: false,
      destroy() {
        pass.destroy();
        shadow.destroy();
        for (const res of [vertices, triangles, fur, frame, depth, color, rect]) res?.destroy();
      },
    };
  }
  const slots: ReturnType<typeof tile>[] = [];
  let cards: Card[] = [],
    layout = "",
    source: Swatch["surface"] | undefined,
    dye = -1,
    coat = "";
  let screenWidth = 0,
    fit = 1,
    panelWidth = 0;
  function show() {
    const draws: G.Draw[] = [
      { pipeline: display, vertexCount: 4, bindings: [panel, empty, sampler] },
    ];
    panel.write(new Float32Array([-1, fit, (2 * panelWidth) / screenWidth, -2 * fit, 0, 1, -1, 0]));
    for (const [i, c] of cards.entries()) {
      const slot = slots[i];
      const top = Math.max(0, (151 - c.y) / c.height),
        bottom = Math.min(1, (658 - c.y) / c.height);
      if (top >= bottom) continue;
      slot.rect.write(
        new Float32Array([
          (2 * c.x) / screenWidth - 1,
          ((360 - c.y) * fit) / 360,
          (2 * c.width) / screenWidth,
          (-c.height * fit) / 360,
          top,
          bottom,
          c.state,
          slot.ready ? 1 : slot.failed ? -1 : 0,
        ]),
      );
      draws.push({
        pipeline: display,
        vertexCount: 4,
        bindings: [slot.rect, slot.ready ? slot.color : empty, sampler],
      });
    }
    screen.setDraws(draws);
  }
  function page(model: Swatch, visible: Card[], w: number, scale: number, left: number) {
    const m = model.scene;
    const material = [m.lengthMm, m.diameterUm, m.guides, m.tipUm, m.bundle].join();
    const changed = model.surface !== source || dye !== model.dyeRevision || coat !== material;
    coat = material;
    const next = JSON.stringify([visible, w, scale, left]);
    if (!changed && layout === next) return;
    source = model.surface;
    dye = model.dyeRevision;
    screenWidth = w;
    fit = scale;
    panelWidth = left;
    layout = next;
    cards = visible;
    screen.setDraws([]);
    while (slots.length > cards.length) slots.pop()!.destroy();
    for (const [i, c] of cards.entries()) {
      const key = JSON.stringify(c.option);
      const slot = (slots[i] ??= tile());
      if (changed || slot.key !== key) {
        slot.ready = slot.failed = false;
        slot.work = undefined;
        slot.key = key;
      }
    }
    show();
    return changed;
  }
  function advance(model: Swatch) {
    if (source !== model.surface || dye !== model.dyeRevision) return;
    let index = -1;
    for (const [i, c] of cards.entries()) {
      if (slots[i].ready || slots[i].failed) continue;
      if (index < 0 || c.state === 1 || (c.state === 2 && !cards[index].state)) index = i;
    }
    if (index < 0) return;
    const slot = slots[index];
    try {
      const deadline = Profiler.now() + 7;
      const work = (slot.work ??= previewGeometry(model, cards[index].option));
      let step = work.next();
      while (!step.done && Profiler.now() < deadline) step = work.next();
      if (!step.done) return;
      slot.work = undefined;
      slot.draw(model, step.value);
      slot.ready = true;
      show();
    } catch (error) {
      slot.failed = true;
      slot.work = undefined;
      throw error;
    }
  }
  return {
    page,
    advance,
    ready: () => slots.filter((s) => s.ready).length,
    destroy() {
      screen.destroy();
      for (const t of slots) t.destroy();
      for (const res of [panel, empty, sampler, display, caster, fabric, hair]) res.destroy();
    },
  };
}
