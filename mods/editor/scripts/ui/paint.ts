import { Scene, BuiltInComponents as C, type Entity } from "@whatever-engine/api";
import { rgb } from "../math.ts";

export const ink = "#f9f8fe",
  mute = "#c1becd",
  accent = "#d8c4ff",
  mint = "#cfc0ff",
  paper = "#25232f",
  bar = "#181721",
  control = "#373542",
  edge = "#565263";

type RGBA = [number, number, number, number];
const colors = new Map<string, RGBA>();
function tint(value: string, alpha = 1): RGBA {
  const cached = colors.get(value);
  if (cached) return alpha === 1 ? cached : [cached[0], cached[1], cached[2], alpha];
  const [r, g, b] = rgb(value).map((c) =>
    c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4,
  );
  // Picker drags can generate arbitrarily many colors.
  if (colors.size < 256) colors.set(value, [r, g, b, 1]);
  return [r, g, b, alpha];
}
// Approximate advances for wrapping only. ScreenPanel handles shaping and alignment.
export function measure(text: string, size = 13, bold = false) {
  let units = 0;
  for (const c of text) units += /[ilI .,!:|]/.test(c) ? 0.29 : /[MW@%]/.test(c) ? 0.91 : 0.56;
  return units * size * (bold ? 1.035 : 1);
}

type Slot = { entity: Entity; key: string };
export function paint() {
  // Separate stable panel groups keep moving the cursor from rebuilding the inspector.
  const layers: { container: Slot; pool: Slot[]; used: number }[] = [];
  let layer: (typeof layers)[number],
    index = 0;
  let width = 0,
    fit = 1,
    top = 0,
    bottom = 720;
  let root: Entity;
  function start(w: number, _dpr: number, ratio: number) {
    if (!root) root = Scene.addScreenPanel({ size: [w * ratio, 720], padding: 0 });
    if (w !== width || fit !== ratio) root.getComponent(C.ScreenPanel)!.size = [w * ratio, 720];
    width = w;
    fit = ratio;
    index = 0;
    clip();
  }
  function clip(_x = 0, y = 0, _w = width, h = 720) {
    top = y;
    bottom = y + h;
    const options: C.ScreenPanelOptions = {
      offset: [0, 360 + (y - 360) * fit],
      size: [width * fit, h * fit],
      order: index,
      padding: 0,
    };
    const key = JSON.stringify(options);
    if (!layers[index]) {
      const entity = Scene.addScreenPanel(options).setParent(root);
      layers.push({ container: { entity, key }, pool: [], used: 0 });
    }
    layer = layers[index++];
    layer.used = 0;
    if (layer.container.key !== key) {
      layer.container.entity.setComponent(new C.ScreenPanel(options));
      layer.container.key = key;
    }
  }
  function draw(x: number, y: number, w: number, h: number, props: C.ScreenPanelOptions) {
    if (w <= 0 || h <= 0 || y + h <= top || y >= bottom || x >= width || x + w <= 0) return;
    const { pool, used } = layer;
    const options: C.ScreenPanelOptions = {
      ...props,
      offset: [x * fit, (y - top) * fit],
      size: [w * fit, h * fit],
      padding: 0,
      order: used,
    };
    const key = JSON.stringify(options);
    const slot = pool[used];
    if (!slot)
      pool.push({ entity: Scene.addScreenPanel(options).setParent(layer.container.entity), key });
    else if (slot.key !== key) {
      if (!slot.key) slot.entity.setEnabled(true);
      slot.entity.setComponent(new C.ScreenPanel(options));
      slot.key = key;
    }
    layer.used++;
  }
  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    c: string,
    radius = 0,
    stroke = 0,
    alpha = 1,
  ) {
    draw(
      x,
      y,
      w,
      h,
      stroke
        ? { cornerRadius: radius * fit, border: tint(c, alpha), borderWidth: stroke * fit }
        : { cornerRadius: radius * fit, background: tint(c, alpha) },
    );
  }
  function gradient(
    x: number,
    y: number,
    w: number,
    h: number,
    left: string,
    right: string,
    alpha = 1,
    end = 1,
    radius = 0,
  ) {
    draw(x, y, w, h, {
      cornerRadius: radius * fit,
      background: tint(left, alpha),
      backgroundEnd: tint(right, end),
    });
  }
  function polygons(
    x: number,
    y: number,
    w: number,
    h: number,
    paths: [number, number][][],
    c: string,
    alpha = 1,
  ) {
    draw(x, y, w, h, { paths, fillPaths: true, color: tint(c, alpha) });
  }
  function paths(
    x: number,
    y: number,
    w: number,
    h: number,
    lines: [number, number][][],
    c: string,
    t = 1.55,
    alpha = 1,
  ) {
    draw(x, y, w, h, { paths: lines, strokeWidth: t * fit, color: tint(c, alpha) });
  }
  function ring(x: number, y: number, r: number, _ry: number, c: string, stroke = 0, alpha = 1) {
    draw(x - r, y - r, 2 * r, 2 * r, {
      circle: true,
      ...(stroke
        ? { border: tint(c, alpha), borderWidth: stroke * fit }
        : { background: tint(c, alpha) }),
    });
  }
  function line(x: number, y: number, x2: number, y2: number, c: string, t = 1.6, alpha = 1) {
    const dx = x2 - x,
      dy = y2 - y;
    if (!dx || !dy) {
      box(
        Math.min(x, x2) - t / 2,
        Math.min(y, y2) - t / 2,
        Math.abs(dx) + t,
        Math.abs(dy) + t,
        c,
        0,
        0,
        alpha,
      );
      return;
    }
    const px = Math.min(x, x2) - t,
      py = Math.min(y, y2) - t;
    const w = Math.abs(dx) + 2 * t,
      h = Math.abs(dy) + 2 * t;
    paths(
      px,
      py,
      w,
      h,
      [
        [
          [(x - px) / w, (y - py) / h],
          [(x2 - px) / w, (y2 - py) / h],
        ],
      ],
      c,
      t,
      alpha,
    );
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
    const w = Math.ceil(measure(str, size, bold) * 1.28 + 8);
    draw(x - w * align, y - size * 0.625, w, size * 1.48, {
      text: str,
      font: bold ? "editor://fonts/Inter-Bold.ttf" : "editor://fonts/Inter-Regular.ttf",
      fontSize: size * fit,
      color: tint(color),
      align: align === 1 ? "right" : align === 0.5 ? "center" : "left",
      letterSpacing: size >= 20 ? -0.48 * fit : 0,
    });
  }
  function finish() {
    // A collapsed UI no longer visits the inspector and dialog layers.
    for (let i = index; i < layers.length; i++) layers[i].used = 0;
    for (const { pool, used } of layers)
      for (let i = used; i < pool.length && pool[i].key; i++) {
        pool[i].entity.setEnabled(false);
        pool[i].key = "";
      }
  }
  return { start, clip, text, box, line, ring, gradient, paths, polygons, finish };
}
export type Painter = ReturnType<typeof paint>;
