import { isContinuous, trimRate, coverageRate } from "../model/brush.ts";
import { colorPages } from "./colors.ts";
import { finishScroll } from "./components.ts";
import { regions, textures } from "../character/catalog.ts";
import { short } from "./bodyPicker.ts";
import type { Widgets } from "./widgets.ts";
import type { Editor } from "../editor/Editor.ts";
import { gtools, ctools, layerNames, ramp1, limits } from "../model/recipe.ts";
import { makeRamp } from "../model/presets.ts";
import { hex, clamp, rad } from "../math.ts";
import { ink, mute, mint, accent, control, edge, bar } from "./paint.ts";
import { tools, lights } from "../editor/Editor.ts";

export const swatches = [
  "#241e26",
  "#51342e",
  "#a13e16",
  "#e77e2c",
  "#f9b851",
  "#fcebd4",
  "#fafafa",
  "#77858e",
  "#3da78b",
  "#c0548b",
];

export function inspector(a: Editor, w: Widgets) {
  const { text, box, ring, line, button, check, slider, grid, color, wrap, bounds, hit } = w;
  const { brush: b, palette: p, scene: s, camera } = a.model;
  const x = a.panelX,
    width = a.panel - x - 22,
    right = x + width,
    tab = a.tab;
  const top = tab === 1 ? 156 : 111;
  let y = top + 17 - a.scroll;
  box(x, 109, width, 1, ink, 0, 0, 0.13);
  if (tab === 1 && colorPages(a, w)) return;
  bounds(top, 658);
  function heading(title: string, subtitle = "") {
    if (y > top + 17 - a.scroll) y += 12;
    w.gradient(x, y, width, 31, "#79718d", "#625c73", 0.31, 0.1, 5);
    text(title, x + 11, y + 15, 13.3, ink);
    if (subtitle) text(subtitle, right - 11, y + 15, 11.5, mute, false, 1);
    y += 39;
  }
  function hint(str: string) {
    y = wrap(str, x, y + 9, width, 11.7, mute) + 2;
  }
  function range<K extends PropertyKey>(
    obj: Record<K, number>,
    key: K,
    title: string,
    min: number,
    max: number,
    unit = "%",
    visual = false,
    after?: (v: number) => void,
  ) {
    slider(
      x,
      y,
      width,
      title,
      obj[key],
      min,
      max,
      (n) => {
        obj[key] = n;
        after?.(n);
      },
      unit,
      visual,
      key === "exposure" ? (obj[key] / 100).toFixed(2) + " EV" : null,
    );
    y += 29;
  }
  function scene(key: keyof typeof limits, label: string, unit?: string) {
    range(s, key, label, ...limits[key], unit, true, () => {
      if (key === "az" || key === "alt") a.spin = false;
    });
  }
  function picker<K extends PropertyKey>(obj: Record<K, string>, key: K, label: string) {
    color(x, y, width, label, obj[key], (v) => (obj[key] = v));
    y += 33;
  }
  function ramp() {
    heading("Dye profile", "Root to tip");
    const stops = p.ramp,
      lut = makeRamp(stops);
    for (let i = 0; i < 32; i++)
      box(x + (i * width) / 32, y, width / 32 + 0.6, 15, hex(lut.subarray(i * 4, i * 4 + 3)));
    a.stop = clamp(a.stop, 0, stops.length - 1);
    stops.forEach(([pos, c], i) => {
      const left = x + (pos * width) / 100;
      ring(left, y + 17, 6.5, 6.5, i === a.stop ? accent : ink);
      ring(left, y + 17, 4.7, 4.7, c);
    });
    const ly = y;
    hit(x - 5, ly, width + 10, 29, (mx) => {
      let nearest = Infinity;
      stops.forEach(([pos], i) => {
        const d = Math.abs(mx - x - (pos * width) / 100);
        if (d < nearest) {
          nearest = d;
          a.stop = i;
        }
      });
    });
    y += 31;
    const i = a.stop,
      stop = stops[i];
    const fixed = !i || i === stops.length - 1;
    button(x, y, 27, 25, "<", i ? () => a.stop-- : null);
    button(x + 32, y, 27, 25, ">", i < stops.length - 1 ? () => a.stop++ : null);
    text("Stop " + (i + 1) + " / " + stops.length, x + 70, y + 13, 12, ink, true);
    if (i) check(right - 127, y, 65, "Hard", stop[2], (v) => (stop[2] = v));
    button(
      right - 56,
      y,
      56,
      25,
      "Delete",
      fixed
        ? null
        : () => {
            stops.splice(i, 1);
            a.stop--;
          },
    );
    y += 30;
    picker(stop, 1, "Color");
    if (!fixed) {
      // A ramp is a reusable gradient. Give the stop a physical readout
      // for a strand of the reference pile length.
      slider(
        x,
        y,
        width,
        "At pile length",
        stop[0],
        stops[i - 1][0] + 1,
        stops[i + 1][0] - 1,
        (n) => (stop[0] = n),
        "",
        false,
        (stop[0] * s.lengthMm * 0.01).toFixed(1) + " mm",
      );
      y += 29;
    }
    const bw = (width - 10) / 3;
    button(
      x,
      y,
      bw,
      26,
      "Add stop",
      stops.length < 10
        ? () => {
            let index = 1;
            for (let j = 2; j < stops.length; j++)
              if (stops[j][0] - stops[j - 1][0] > stops[index][0] - stops[index - 1][0]) index = j;
            const pos = Math.round((stops[index][0] + stops[index - 1][0]) / 2),
              o = Math.round((pos * 31) / 100) * 4;
            stops.splice(index, 0, [pos, hex(lut.slice(o, o + 3)), false]);
            a.stop = index;
          }
        : null,
    );
    button(x + bw + 5, y, bw, 26, "Fox bands", () => {
      p.ramp = ramp1.map((v) => [...v]);
      a.stop = 0;
    });
    button(right - bw, y, bw, 26, "Two colors", () => {
      p.ramp = [
        [0, stops[0][1], false],
        [100, stops.at(-1)![1], false],
      ];
      a.stop = 0;
    });
    y += 33;
  }
  if (tab < 2) {
    if (p.faceMask) {
      const side = p.faceSide === 1 ? "Left " : p.faceSide === -1 ? "Right " : "";
      button(
        x,
        y,
        width,
        29,
        side + (p.faceMask === "head" ? "Head" : regions[p.faceMask]) + " only   ·   Clear mask ×",
        () => {
          delete p.faceMask;
          delete p.faceSide;
        },
        "on",
      );
      y += 34;
    }
    const pattern = tab === 1 && p.pattern ? textures.get(p.pattern) : undefined;
    if (pattern) {
      button(
        x,
        y,
        width,
        28,
        "Mask · " + short(pattern.name, width - 152, 12) + "    ×   Clear",
        () => (p.pattern = ""),
        "on",
      );
      y += 34;
    }
    heading("Coat layer");
    y += grid(x, y, width, 28, layerNames, 4, p.coat, (i) => {
      p.coat = i;
      if (!i) a.isolate = false;
      a.mode = 0;
    });
    if (p.coat) {
      check(x, y, width, "Show only " + layerNames[p.coat], a.isolate, (v) => (a.isolate = v));
      y += 26;
    }
    heading(tab ? "Color tools" : "Grooming tools", a.tool);
    y += grid(
      x,
      y,
      width,
      28,
      tools[tab],
      4,
      tools[tab].findIndex((t) => t === a.tool),
      (i) => a.setTool(tools[tab][i]),
    );
    hint(tab ? ctools[p.dye] : gtools[p.groom]);
    if (!tab) {
      if (isContinuous(a.tool)) {
        const tool = a.tool;
        const length = tool === "Cut" || tool === "Grow";
        const down = tool === "Cut" || tool === "Thin";
        const key =
          tool === "Cut"
            ? "clip"
            : tool === "Grow"
              ? "growLimit"
              : tool === "Thin"
                ? "thinLimit"
                : "thickenLimit";
        slider(
          x,
          y,
          width,
          down ? "Minimum" : "Maximum",
          p[key] ?? (down ? 0 : length ? 80 : 100),
          tool === "Grow" ? 1 : 0,
          length ? 450 : 100,
          (v) => (p[key] = v),
          length ? " mm" : "%",
        );
        y += 29;
      }
      if (a.tool === "Tuft") {
        slider(x, y, width, "Length", p.tuftLength ?? 80, 3, 300, (v) => (p.tuftLength = v), " mm");
        y += 29;
        slider(x, y, width, "Tip spread", p.spread ?? 12, 0, 100, (v) => (p.spread = v));
        y += 29;
      }
      if (a.tool === "Whorl") range(p, "dragAngle", "Spin", -80, 80, "");
    } else {
      if (p.dye === "Ramp") ramp();
      else if (p.dye !== "Restore") {
        picker(p, "pigment", "Pigment");
        const sw = (width - 4 * (swatches.length - 1)) / swatches.length;
        swatches.forEach((c, i) => {
          const left = x + i * (sw + 4);
          box(left, y + 3, sw, 21, c, 5);
          if (hit(left, y, sw, 27, () => (p.pigment = c)) || p.pigment === c)
            box(left - 1, y + 2, sw + 2, 23, ink, 5, 1.5);
        });
        y += 31;
        if (["Sample", "Tips", "Band"].includes(p.dye))
          range(
            p,
            "bandA",
            p.dye === "Sample" ? "Sample at" : "From",
            0,
            p.dye === "Band" ? 449 : 450,
            " mm",
            false,
            (n) => {
              if (p.dye === "Band") p.bandB = Math.max(p.bandB, n + 1);
            },
          );
        if (["Roots", "Band"].includes(p.dye))
          range(p, "bandB", "Until", 1, 450, " mm", false, (n) => {
            if (p.dye === "Band") p.bandA = Math.min(p.bandA, n - 1);
          });
        if (["Roots", "Tips", "Band"].includes(p.dye)) range(p, "fade", "Edge fade", 0, 180, " mm");
        if (p.dye === "Speckle") range(p, "pepper", "Fraction", 1, 100);
      }
      if (p.dye !== "Sample" && !pattern) {
        button(
          x,
          y + 4,
          width,
          27,
          "Fill " +
            (p.coat ? layerNames[p.coat].toLowerCase() : "all layers") +
            " at " +
            Math.round(b.strength) +
            "%",
          () => {
            a.model.fill(p.dye);
            a.say("Layer filled");
          },
        );
        y += 37;
      }
    }
    if (!tab || p.dye !== "Sample") {
      const flow = isContinuous(a.tool);
      const length = a.tool === "Cut" || a.tool === "Grow";
      const speed = length
        ? ((trimRate * b.strength) / 100).toFixed(1) + " mm/s"
        : (coverageRate * b.strength).toFixed(1) + "%/s";
      heading("Brush", flow ? speed + " at center" : "Visible fibers");
      w.radius(x, y, width, b);
      y += 29;
      range(b, "strength", flow ? "Speed" : "Strength", 1, 100);
      if (!pattern) y = w.falloffControl(x, y, width, b);
      check(x, y, 86, "Mirror X", b.mirrorX, (v) => (b.mirrorX = v));
      check(x + width * 0.5, y, 100, "Pressure", b.pressure, (v) => (b.pressure = v));
      y += 28;
    }
    heading("Inspect fibers");
    slider(
      x,
      y,
      width,
      "Visible length",
      a.inspect || 451,
      1,
      451,
      (n) => (a.inspect = n === 451 ? 0 : n),
      " mm",
      true,
      a.inspect ? null : "Full",
    );
    y += 29;
    hint("Hide the ends to check dye bands. Changes here leave the full fibers intact.");
  } else if (tab === 2) {
    heading("Coat", "Base dimensions");
    scene("lengthMm", "Pile length", " mm");
    scene("guides", "Density", "");
    const area = a.model.surface.area;
    text("Fibers / m\u00b2", x, y + 10, 11.7, mute);
    text(
      area.toFixed(3) + " m\u00b2  \u00b7  " + Math.round(area * s.guides) + " target",
      right,
      y + 10,
      11.7,
      mint,
      false,
      1,
    );
    y += 28;
    range(
      s,
      "diameterUm",
      "Root diameter",
      ...limits.diameterUm,
      " \u00b5m",
      true,
      (v) => (s.tipUm = Math.min(s.tipUm, v)),
    );
    range(
      s,
      "tipUm",
      "Tip diameter",
      0,
      Math.round(s.diameterUm),
      " \u00b5m",
      true,
      (v) => (s.tipUm = Math.min(s.diameterUm, v)),
    );
    hint(
      "Density sets fibers per square metre. Grooming, distance and fine fluff affect the visible count.",
    );
    scene("variation", "Tone jitter");
    scene("bundle", "Plush locks");
    picker(s, "back", "Backing");
    heading("Fiber response");
    scene("sheen", "Sheen");
    scene("rough", "Roughness");
    scene("trans", "Backlight");
    heading("Fine fluff", "Maximum fibers per guide");
    y += grid(x, y, width, 28, ["1x", "2x", "4x", "8x", "16x"], 5, Math.log2(a.maxCopies), (i) =>
      a.setDetail(a.aggressive, 2 ** i),
    );
    heading("Distance LOD");
    hint("Strand detail adjusts as you zoom.");
    const v = a.view;
    text(
      v.far
        ? "Baked color + normals"
        : v.visibleGuides +
            " samples   ·   " +
            v.steps +
            " segments   ·   " +
            v.width +
            " × " +
            v.height,
      x,
      y + 10,
      11.6,
      mint,
    );
    y += 31;
  } else {
    heading("Key light", "World space");
    y += grid(
      x,
      y,
      width,
      27,
      lights.map((l) => l[0]),
      2,
      -1,
      (i) => a.setLight(i),
    );
    const cx = x + width / 2,
      cy = y + 66,
      r = 54;
    box(x, y, width, 132, bar, 8);
    ring(cx, cy, r, r, control);
    ring(cx, cy, r, r, edge, 1);
    ring(cx, cy, r * 0.55, r * 0.55, edge, 1);
    line(cx - r, cy, cx + r, cy, edge, 1);
    line(cx, cy - r, cx, cy + r, edge, 1);
    const radius = (r * (90 - s.alt)) / 88;
    const lx = cx + Math.sin(rad * s.az) * radius,
      ly = cy + Math.cos(rad * s.az) * radius;
    line(cx, cy, lx, ly, accent, 1.5);
    ring(lx, ly, 6, 6, s.tint);
    ring(cx + r * Math.sin(camera.yaw * rad), cy + r * Math.cos(camera.yaw * rad), 3, 3, mint);
    hit(
      cx - 65,
      cy - 65,
      130,
      130,
      (mx, my) => {
        s.az = Math.round(Math.atan2(mx - cx, my - cy) / rad);
        s.alt = Math.round(clamp(90 - (Math.hypot(mx - cx, my - cy) * 88) / r, 2, 90));
        a.spin = false;
      },
      true,
      true,
    );
    button(
      right - 68,
      cy - 13,
      58,
      26,
      a.spin ? "Stop" : "Sweep",
      () => (a.spin = !a.spin),
      a.spin ? "on" : "",
    );
    y += 138;
    scene("az", "Azimuth", "°");
    scene("alt", "Elevation", "°");
    scene("power", "Intensity");
    picker(s, "tint", "Key color");
    heading("Studio");
    scene("fill", "Fill");
    scene("rim", "Edge light");
    if (!a.display) {
      scene("shadow", "Shadows");
      scene("exposure", "Exposure");
    }
    picker(s, "bg", "Backdrop");
    if (a.body) {
      heading("Point light", "World space");
      scene("lamp", "Intensity");
      scene("lampAz", "Azimuth", "°");
      scene("lampAlt", "Elevation", "°");
      scene("lampDistance", "Distance", " cm");
      picker(s, "lampTint", "Lamp color");
    }
  }
  if (!a.display && tab >= 2 && (a.inspect > 0 || a.isolate)) {
    button(x, y, width, 28, "Show full coat", () => {
      a.isolate = false;
      a.inspect = 0;
    });
    y += 32;
  }
  finishScroll(a, w, y, top);
}
