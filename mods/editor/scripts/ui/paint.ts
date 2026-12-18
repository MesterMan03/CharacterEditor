import { Scene, BuiltInComponents as C, type Entity } from "@whatever-engine/api";
import { rgb } from "../math.ts";

export const ink = "#f3f5f6",
  mute = "#9caeb7",
  accent = "#ffb27b",
  mint = "#91daca",
  paper = "#192126",
  bar = "#131a1e",
  control = "#253036",
  edge = "#354248";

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
    _radius = 0,
    stroke = 0,
    alpha = 1,
  ) {
    draw(
      x,
      y,
      w,
      h,
      stroke
        ? { border: tint(c, alpha), borderWidth: stroke * fit }
        : { background: tint(c, alpha) },
    );
  }
  function ring(x: number, y: number, r: number, _ry: number, c: string, stroke = 0) {
    draw(x - r, y - r, 2 * r, 2 * r, {
      circle: true,
      ...(stroke ? { border: tint(c), borderWidth: stroke * fit } : { background: tint(c) }),
    });
  }
  function line(x: number, y: number, x2: number, y2: number, c: string, t = 1.6) {
    const dx = x2 - x,
      dy = y2 - y;
    if (!dx || !dy) {
      box(Math.min(x, x2) - t / 2, Math.min(y, y2) - t / 2, Math.abs(dx) + t, Math.abs(dy) + t, c);
      return;
    }
    const n = Math.ceil(Math.hypot(dx, dy) / Math.max(1, t));
    for (let i = 0; i <= n; i++) ring(x + (dx * i) / n, y + (dy * i) / n, t * 0.61, t * 0.61, c);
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
    draw(x - w * align, y - size * 0.61, w, size * 1.42, {
      text: str,
      fontSize: size * fit,
      color: tint(color),
      align: align === 1 ? "right" : align === 0.5 ? "center" : "left",
      letterSpacing: bold ? 0.15 * fit : 0,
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
  return { start, clip, text, box, line, ring, finish };
}
export type Painter = ReturnType<typeof paint>;
