declare const Buffer: { from(data: string, encoding: "base64"): Uint8Array };
import { Graphics as G } from "@whatever-engine/api";
import font from "./font.json";
import { rgb } from "../math.ts";

export const ink = "#f3f5f6",
  mute = "#9caeb7",
  accent = "#ffb27b",
  mint = "#91daca",
  paper = "#192126",
  bar = "#131a1e",
  control = "#253036",
  edge = "#354248";
const colors = new Map<string, number[]>();
function linear(color: string) {
  if (!colors.has(color))
    colors.set(
      color,
      rgb(color).map((x) => ((x / 255 + 0.055) / 1.055) ** 2.4),
    );
  return colors.get(color)!;
}
const table: Record<string, number[]> = font.glyphs;
const glyph = (c: string, bold: boolean) =>
  table[(bold ? "680" : "480") + c] || font.glyphs["480?"];
export function measure(text: string, size = 13, bold = false) {
  let total = 0;
  for (const c of text) total += glyph(c, bold)[6];
  return (total * size) / font.em;
}

export function paint() {
  const capacity = 3072;
  const data = new Float32Array(20 * capacity);
  const buffer = G.createBuffer({ size: data.byteLength });
  const screen = G.createBuffer({ size: 16 });
  const atlas = G.createTexture({
    width: font.width,
    height: font.height,
    format: "r8unorm",
    data: Buffer.from(font.pixels, "base64"),
  });
  const sampler = G.createSampler({ filter: "linear" });
  const pipeline = G.createPipeline({
    shader: "core://shaders/ui.wgsl",
    blend: "alpha",
    depthWrite: false,
    topology: "triangle-strip",
    depthCompare: "always",
    bindings: ["uniform", "texture", "sampler"],
    buffers: [
      {
        stride: 80,
        stepMode: "instance",
        attributes: [0, 1, 2, 3, 4].map((location) => ({
          location,
          offset: location * 16,
          format: "float32x4",
        })),
      },
    ],
  });
  let pass: G.RenderPass,
    n: number,
    lastCount: number,
    bounds: number[],
    width: number,
    scale: number,
    lastFit: number;
  function start(w: number, dpr: number, fit: number) {
    if (width !== w || scale !== dpr || lastFit !== fit) {
      lastFit = fit;
      width = w;
      scale = dpr;
      screen.write(new Float32Array([w, fit, 1 / dpr, 2 * font.spread]));
    }
    n = 0;
    clip();
  }
  function clip(x = 0, y = 0, w = width, h = 720) {
    bounds = [x, y, x + w, y + h];
  }
  function item(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    kind: number,
    r: number,
    angle: number,
    stroke: number,
    alpha: number,
    uv?: number[],
  ) {
    if (
      w <= 0 ||
      h <= 0 ||
      (!angle && (y + h < bounds[1] || y > bounds[3] || x + w < bounds[0] || x > bounds[2]))
    )
      return;
    if (n >= capacity) throw Error("Too many UI glyphs");
    const i = n++ * 20;
    data[i] = x;
    data[i + 1] = y;
    data[i + 2] = w;
    data[i + 3] = h;
    if (uv) for (let j = 0; j < 4; j++) data[i + 4 + j] = uv[j];
    data.set(linear(color), i + 8);
    data[i + 11] = alpha;
    data[i + 12] = kind;
    data[i + 13] = r;
    data[i + 14] = angle;
    data[i + 15] = stroke;
    data.set(bounds, i + 16);
  }
  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    r = 0,
    stroke = 0,
    alpha = 1,
  ) {
    item(x, y, w, h, color, 0, Math.min(w / 2, h / 2, r), 0, stroke, alpha);
  }
  function line(x: number, y: number, x2: number, y2: number, c: string, t = 1.6) {
    const w = Math.hypot(x2 - x, y2 - y) + t;
    item((x + x2 - w) / 2, (y + y2 - t) / 2, w, t, c, 0, t / 2, Math.atan2(y2 - y, x2 - x), 0, 1);
  }
  function ring(x: number, y: number, r: number, ry: number, color: string, stroke = 0) {
    item(x - r, y - ry, r * 2, ry * 2, color, 2, 0, 0, stroke, 1);
  }
  function text(
    str: string,
    x: number,
    y: number,
    size = 13,
    color = ink,
    bold = false,
    align = 0,
  ) {
    str = String(str);
    const k = size / font.em;
    if (align) x -= measure(str, size, bold) * align;
    const baseline = Math.round((y + size * 0.36) * scale) / scale;
    for (const c of str) {
      const ch = glyph(c, bold);
      if (c !== " ")
        item(
          x + ch[4] * k,
          baseline + ch[5] * k,
          ch[2] * k,
          ch[3] * k,
          color,
          1,
          1 / k,
          0,
          0,
          1,
          ch,
        );
      x += ch[6] * k;
    }
  }
  function finish() {
    const count = Math.ceil(n / 128) * 128;
    data.fill(0, n * 20, count * 20);
    buffer.write(data.subarray(0, count * 20));
    if (lastCount !== count) {
      const draws = [
        {
          pipeline,
          bindings: [screen, atlas, sampler],
          buffers: [buffer],
          vertexCount: 4,
          instanceCount: count,
        },
      ];
      if (!pass) pass = G.createRenderPass({ draws });
      else pass.setDraws(draws);
      lastCount = count;
    }
  }
  return { start, clip, text, box, line, ring, finish };
}

export type Painter = ReturnType<typeof paint>;
