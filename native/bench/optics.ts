// Fixed camera and lighting for comparing the exported material across changes.
import { Engine, Graphics, Window } from "@whatever-engine/api";
import { createSwatch } from "../../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../../mods/editor/scripts/render/layout.ts";
import { createRenderer } from "../../mods/editor/scripts/render/renderer.ts";

const layout = tiledLayout();
const lab = createSwatch(0, layout);
const gpu = createRenderer(lab, layout);
const cases = [
  ["fox", 0, 43, 2.2, -48, 42, 1],
  ["rim", 0, 12, 1.35, 200, 16, 2],
  ["silver", 1, 33, 2.5, 110, 30, 2],
  ["arctic", 2, 40, 2.5, 30, 40, 1],
  ["close", 0, 46, 6, -48, 42, 2],
  ["guides", 0, 46, 6, -48, 42, 2],
  ["sparse", 0, 19, 2.5, 145, 23, 1],
] as const;
let tick = 0,
  index = 0,
  waiting = false;
Engine.on("tick", () => {
  if (++tick === 900) Window.close();
  if (tick < 5) return;
  if (waiting) {
    if (Graphics.pngStatus() !== "saved") return;
    waiting = false;
    if (++index === cases.length) return Window.close();
  }
  if (index >= cases.length) return;
  const [name, preset, tilt, zoom, az, alt, quality] = cases[index];
  lab.reset(preset);
  Object.assign(lab.camera, { yaw: 23, tilt, zoom, x: 0, y: 0 });
  Object.assign(lab.scene, { az, alt, density: name === "sparse" ? 14 : 95 });
  gpu.refresh({ width: 1100, height: 760, quality, maxCopies: name === "guides" ? 1 : 16 });
  gpu.exportPng(name + ".png");
  waiting = true;
});
