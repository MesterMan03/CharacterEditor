import { anatomyTabs, components, finishScroll } from "./components.ts";
import type { Editor } from "../editor/Editor.ts";
import { sculptTools, type SculptTool } from "../model/sculpt.ts";
import { ink, mute } from "./paint.ts";
import type { Widgets } from "./widgets.ts";

export function anatomy(a: Editor, w: Widgets) {
  anatomyTabs(a, w);
  if (a.section !== 2) return components(a, w);
  const x = a.panelX,
    right = a.panel - 22,
    width = right - x;
  const b = a.sculpt,
    s = a.model.surface.shape;
  w.bounds(151, 658);
  let y = 164 - a.scroll;
  w.gradient(x, y, width, 36, "#706885", "#706885", 0.35, 0.1, 5);
  w.text("Sculpt brush", x + 13, y + 18, 14, ink);
  w.text("Adaptive detail", right - 13, y + 18, 12, mute, false, 1);
  y += 47;
  const tools = Object.keys(sculptTools) as SculptTool[];
  y += w.grid(x, y, width, 30, tools, 3, tools.indexOf(b.tool), (i) => (b.tool = tools[i]), 5) + 4;
  y = w.wrap(sculptTools[b.tool], x + 3, y + 6, width - 8, 12) + 9;
  w.radius(x, y, width, b);
  y += 32;
  w.slider(x, y, width, "Strength", b.strength, 1, 100, (v) => (b.strength = v));
  y += 32;
  y = w.falloffControl(x, y, width, b);
  w.check(x, y, width / 2, "Mirror", b.mirror, (v) => (b.mirror = v));
  w.check(x + width / 2, y, width / 2, "Pressure", !!b.pressure, (v) => (b.pressure = v));
  y += 36;
  const edited =
    Object.keys(s.offsets).length ||
    Object.keys(s.levels ?? {}).length ||
    Object.values(s.headEdits ?? {}).some((e) => Object.keys(e.offsets).length);
  w.button(x, y, width, 30, "Clear sculpting", edited ? () => a.resetShape() : null);
  y = w.wrap(
    "Shift + scroll resizes the brush. Right drag to orbit.",
    x + 3,
    y + 49,
    width - 6,
    12,
  );
  finishScroll(a, w, y);
}
