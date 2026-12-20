// Shared workbench for reproducible edits. Use the same input paths for
// brush strokes, sculpting, fitting and pins as the interactive editor.
import { installCollections } from "./library.ts";
import {
  validateBody,
  type Accessory,
  type Body,
} from "../mods/editor/scripts/character/catalog.ts";
import { mountPicker, newAccessory, mount } from "../mods/editor/scripts/character/accessories.ts";
import { detailParts } from "../mods/editor/scripts/character/appearance.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import type { Tool, Palette } from "../mods/editor/scripts/model/recipe.ts";
import { startSculpt, type SculptTool } from "../mods/editor/scripts/model/sculpt.ts";
import { makeView } from "../mods/editor/scripts/render/view.ts";

installCollections();
const family = "fursuit:fursuit";
const model = createSwatch(5, tiledLayout());
const current = () => model.surface.shape.body!;
const head = () => model.surface.body!.cage.head;
function view(yaw = 0, tilt = 0) {
  return makeView({ yaw, tilt, x: 0, y: 0, zoom: 1 }, 1280, 640, { free: true });
}
function change(data: Partial<Body>) {
  const body = { ...current(), ...data };
  validateBody(body);
  model.shape({ body });
  model.finishShape();
}
function pose(patch: Partial<Record<keyof Body["parts"], Partial<Body["parts"]["armL"]>>>) {
  const parts = { ...current().parts };
  for (const key of Object.keys(patch) as (keyof Body["parts"])[])
    parts[key] = { ...parts[key], ...patch[key] };
  change({ parts });
}
function pin(name: string, x: number, y: number, settings: Partial<Accessory>, yaw = 0, tilt = 0) {
  const v = view(yaw, tilt),
    parts = detailParts(model);
  const target = mountPicker(model.surface, parts, v)(x, y);
  if (!target.anchor) throw Error("No supporting surface at " + [name, x, y].join(" "));
  const item = { ...newAccessory("fursuit:" + name, target.anchor), ...settings };
  change({ attachments: [...current().attachments, item] });
  const q = mount(model.surface, detailParts(model), item);
  if (process.env.STUDY_INFO)
    console.log(
      name,
      target.part?.part,
      target.feature,
      q.o.map((k) => k.toFixed(3)).join(","),
      q
        .frame(0, 0, 1)
        .map((k, i) => ((k - q.o[i]) / (item.size * 0.01)).toFixed(2))
        .join(","),
    );
}

type Dab = {
  tool: Tool;
  x: number;
  y: number;
  size: number;
  strength: number;
  hard?: number;
  yaw?: number;
  time?: number;
  to?: [number, number];
  mirror?: boolean;
  palette?: Partial<Palette>;
};
const drain = (it: Generator) => {
  while (!it.next().done) {}
};
function stroke(d: Dab) {
  const before = { ...model.brush },
    prev = { ...model.palette },
    s = model.strokeCount;
  Object.assign(model.brush, {
    size: d.size,
    hard: d.hard ?? 10,
    strength: d.strength,
    mirrorX: d.mirror ?? true,
  });
  Object.assign(model.palette, d.palette);
  const projection = {
    ...view(d.yaw).projection(model.scene.lengthMm / 25000, 1),
    sheet: model.surface.shape,
    areaDensity: true,
  };
  model.beginStroke(d.tool, d.x, d.y, 1, projection);
  const n = Math.max(d.to ? 1 : 0, Math.ceil((d.time ?? 0) * 10));
  for (let i = 1; i <= n; i++) {
    const [x, y] = d.to ?? [d.x, d.y];
    drain(
      model.dragSteps(
        d.x + ((x - d.x) * i) / n,
        d.y + ((y - d.y) * i) / n,
        1,
        d.time ? d.time / n : 1 / 60,
      ),
    );
  }
  model.endStroke();
  if (d.palette)
    for (const k of Object.keys(d.palette) as (keyof Palette)[])
      if (!(k in prev)) delete model.palette[k];
  Object.assign(model.brush, before);
  Object.assign(model.palette, prev);
  if (process.env.STUDY_INFO)
    console.log(
      d.tool,
      d.x,
      d.y,
      d.size,
      model.strokeCount > s ? "hit" : "miss",
      Object.keys(model.surface.shape.headEdits ?? {}),
    );
}
function sculpt(
  tool: SculptTool,
  x: number,
  y: number,
  r: number,
  strength: number,
  dx = 0,
  dy = 0,
  yaw = 0,
) {
  const v = view(yaw),
    a = v.CX + x * v.K,
    b = v.CY - y * v.K;
  const dab = startSculpt(
    model.surface,
    v,
    { tool, size: r, strength, mirror: true, hard: 16 },
    a,
    b,
  );
  if (!dab) throw Error("Sculpt missed the character at " + [x, y].join(", "));
  const patch = dab(a + dx * v.K, b - dy * v.K);
  model.shape(patch);
  model.finishShape();
}
function cheek(length: number, shade: string, alpha: number) {
  const h = head(),
    x = h.width * 0.349,
    y = h.chin + h.height * 0.407;
  stroke({
    tool: "Solid",
    x,
    y,
    size: 5.75,
    strength: alpha,
    palette: { pigment: shade, faceMask: "cheeks" },
  });
  stroke({
    tool: "Grow",
    x: x + 0.003,
    y: y - 0.016,
    size: 6.25,
    strength: 76,
    palette: { growLimit: length, faceMask: "cheeks" },
    time: 0.66,
  });
  stroke({
    tool: "Comb",
    x,
    y: y - 0.013,
    to: [x + 0.032, y - 0.036],
    size: 5.75,
    strength: 68,
    palette: { faceMask: "cheeks" },
  });
}

export { family, model, current, head, view, pose, pin, stroke, sculpt, cheek, change, drain };
