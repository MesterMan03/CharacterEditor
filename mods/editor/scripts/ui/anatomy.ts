import { anatomyTabs, components } from "./components.ts";
import type { Editor } from "../editor/Editor.ts";
import { sculptTools, type SculptTool } from "../model/sculpt.ts";
import { shapeLimits, type Dimension } from "../model/sheet.ts";
import { clamp } from "../math.ts";
import { accent, ink, mute, measure } from "./paint.ts";
import type { Widgets } from "./widgets.ts";
import { icon } from "./icons.ts";

export function anatomy(a: Editor, w: Widgets) {
  const { text, box, ring, button, hit, gradient, wrap } = w;
  const x = a.panelX,
    right = a.panel - 22,
    width = right - x;
  const s = a.model.surface.shape;
  if (a.body) {
    anatomyTabs(a, w);
    if (a.section !== 2) return components(a, w);
  }
  let tx = x;
  if (!a.body) {
    for (const [i, label] of ["Shape", "Profile", "Sculpt"].entries()) {
      const size = measure(label, 14.5),
        on = i === a.section;
      const hot = hit(tx - 6, 103, size + 15, 42, () => a.setSection(i));
      text(label, tx, 124, 14.5, on || hot ? ink : mute, on);
      if (on) {
        box(tx - 6, 139, size + 13, 10, accent, 5, 0, 0.07);
        box(tx - 2, 142, size + 6, 5, accent, 3, 0, 0.28);
        box(tx, 143, size + 2, 2.5, accent, 2);
      }
      tx += size + 28;
    }
    box(x, 145, width, 1, ink, 0, 0, 0.14);
  }
  let y = 164;
  function heading(title: string, note: string) {
    gradient(x, y, width, 36, "#706885", "#706885", 0.35, 0.1, 5);
    text(title, x + 13, y + 18, 14, ink);
    text(note, right - 13, y + 18, 12, mute, false, 1);
    y += 47;
  }
  function slider(
    label: string,
    value: number,
    lo: number,
    hi: number,
    unit: string,
    change?: (v: number) => void,
    step = 1,
  ) {
    const start = x + 12,
      len = width - 84,
      f = clamp((value - lo) / (hi - lo));
    const hot =
      change &&
      hit(
        start - 8,
        y - 1,
        len + 16,
        43,
        (mx) => change(Math.round((lo + clamp((mx - start) / len) * (hi - lo)) / step) * step),
        true,
        true,
      );
    const c = !change ? "#817c8c" : hot ? ink : accent;
    text(label, start, y + 9, 13.2, change ? ink : mute);
    text(
      Math.round(value / step) * step + unit,
      right - 8,
      y + 23,
      13.3,
      change ? ink : mute,
      false,
      1,
    );
    box(start, y + 26, len, 3, "#777181", 2, 0, 0.56);
    gradient(start, y + 26, len * f, 3, "#9b78e4", c, change ? 0.88 : 0.25, 1, 1.5);
    if (change) ring(start + len * f, y + 27.5, hot ? 12 : 9, 10, accent, 0, hot ? 0.18 : 0.07);
    ring(start + len * f, y + 27.5, hot ? 6.8 : 6, 6, c);
    y += 46;
  }
  function dimension(key: Dimension, label: string, unit = " cm") {
    const [min, max] = shapeLimits[key];
    const joined = key === "bend" && s.closed;
    slider(
      label,
      joined ? 360 : s[key],
      min,
      joined ? 360 : max,
      unit,
      joined ? undefined : (v) => a.editShape({ [key]: v }),
    );
  }
  function divider(label: string) {
    y += 5;
    box(x, y, width, 1, ink, 0, 0, 0.14);
    text(label, x + 2, y + 25, 14, ink, true);
    y += 46;
  }
  if (a.section === 2) {
    const b = a.sculpt;
    heading("Sculpt brush", "Adaptive detail");
    const tools = Object.keys(sculptTools) as SculptTool[];
    y +=
      w.grid(x, y, width, 30, tools, 3, tools.indexOf(b.tool), (i) => (b.tool = tools[i]), 5) + 4;
    y = wrap(sculptTools[b.tool], x + 3, y + 6, width - 8, 12) + 9;
    slider("Radius", b.size, 0.5, 45, " cm", (v) => (b.size = v), 0.5);
    slider("Strength", b.strength, 1, 100, "%", (v) => (b.strength = v));
    slider("Hardness", b.hard ?? 25, 0, 100, "%", (v) => (b.hard = v));
    w.check(x + 7, y, width / 2 - 7, "Mirror", b.mirror, (v) => (b.mirror = v));
    w.check(x + width / 2, y, width / 2, "Pressure", !!b.pressure, (v) => (b.pressure = v));
    y += 36;
    button(
      x,
      y,
      width,
      30,
      "Clear sculpting",
      Object.keys(s.offsets).length || Object.keys(s.levels ?? {}).length
        ? () => a.editShape({ offsets: {}, levels: {} })
        : null,
    );
    wrap("Shift + scroll resizes the brush. Right drag to orbit.", x + 3, y + 49, width - 6, 12);
  } else if (a.section === 1) {
    const b = a.band,
      bands = s.bands ?? [],
      selected = !!bands[a.bandIndex];
    heading("Cross section", selected ? a.bandIndex + 1 + " of " + bands.length : "New section");
    const bw = (width - 15) / 4;
    button(
      x,
      y,
      bw,
      29,
      "Prev",
      bands.length
        ? () =>
            (a.bandIndex = selected
              ? (a.bandIndex + bands.length - 1) % bands.length
              : bands.length - 1)
        : null,
    );
    button(
      x + bw + 5,
      y,
      bw,
      29,
      "Next",
      bands.length ? () => (a.bandIndex = (a.bandIndex + 1) % bands.length) : null,
    );
    button(x + 2 * (bw + 5), y, bw, 29, "New", () => a.newBand());
    button(x + 3 * (bw + 5), y, bw, 29, "Remove", selected ? () => a.removeBand() : null, "", 11.5);
    y += 43;
    slider("Along length", b.at * s.length, 0, s.length, " cm", (v) =>
      a.editBand({ at: v / s.length }),
    );
    slider("Falloff radius", b.radius, Math.ceil(s.length / 20), s.length, " cm", (v) =>
      a.editBand({ radius: v }),
    );
    slider(
      s.closed ? "Girth change" : "Width change",
      b.width,
      -Math.min(120, s.width - 2),
      120,
      " cm",
      (v) => a.editBand({ width: v }),
    );
    slider(s.closed ? "Depth change" : "Bow", b.depth, -80, 80, " cm", (v) =>
      a.editBand({ depth: v }),
    );
    slider("Shift sideways", b.x, -100, 100, " cm", (v) => a.editBand({ x: v }));
    slider("Shift up / down", b.y, -100, 100, " cm", (v) => a.editBand({ y: v }));
    wrap(
      "Click the mesh to place a section, then drag to shift it. Add more sections to blend forms.",
      x + 3,
      y + 9,
      width - 7,
      12.5,
    );
  } else {
    heading("Dimensions", s.closed ? "Closed loop" : s.bend ? "Open curve" : "Open surface");
    dimension("width", s.closed ? "Base circumference" : "Base width");
    dimension("length", "Length");
    dimension("bend", "Wrap angle", "\u00b0");
    divider("Edge connection");
    const join = () => {
      a.editShape({ closed: !s.closed });
      a.say(s.closed ? "Seam reopened" : "Edges joined. Both ends stay open.");
    };
    const hot = hit(x, y, width, 39, join);
    gradient(
      x,
      y,
      width,
      39,
      hot ? "#9175bd" : "#74589d",
      hot ? "#685484" : "#524262",
      0.86,
      0.7,
      8,
    );
    box(x, y, width, 39, hot ? ink : accent, 8, 1, hot ? 0.78 : 0.46);
    icon(w, s.closed ? "break" : "loop", x + 22, y + 19.5, 21, ink, 1.75);
    text(s.closed ? "Reopen seam" : "Connect edges", x + 43, y + 19, 14, ink, true);
    text(s.closed ? "Open" : "Close loop", right - 14, y + 19, 12, accent, false, 1);
    y += 54;
    y =
      wrap(
        s.closed
          ? "The seam is welded. The two ends stay open."
          : a.display === 2
            ? "Join the purple edges to make a hollow form."
            : "Grid shows the two edges that will join.",
        x + 3,
        y,
        width - 8,
        12.5,
      ) + 6;
    if (!s.closed) {
      const bw = (width - 12) / 3;
      for (const [i, value] of [0, 180, 300].entries()) {
        button(
          x + i * (bw + 6),
          y,
          bw,
          30,
          ["Flat", "Half turn", "Almost shut"][i],
          () => a.editShape({ bend: value }),
          s.bend === value ? "on" : "",
          12,
        );
      }
      y += 40;
    }
    slider("Sideways curve", s.sweep ?? 0, -100, 100, " cm", (v) => a.editShape({ sweep: v }));
    slider("Vertical arch", s.arch ?? 0, -100, 100, " cm", (v) => a.editShape({ arch: v }));
    button(x, y, width, 31, "Shape a cross section", () => a.setSection(1), "on");
  }
  a.maxScroll = 0;
}
