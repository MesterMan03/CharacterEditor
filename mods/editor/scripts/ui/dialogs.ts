import { bodyPicker } from "./bodyPicker.ts";
import type { Widgets } from "./widgets.ts";
import type { Editor } from "../editor/Editor.ts";
import { ink, mute, mint, accent, edge, bar, paper } from "./paint.ts";
import { hex, rgb } from "../math.ts";
import { coats } from "../editor/Editor.ts";
import { swatches } from "./inspector.ts";

export function dialog(a: Editor, w: Widgets) {
  const d = a.dialog!,
    { button, text, box, wrap, hit, slider } = w;
  const { kind } = d;
  if (kind === "New character") return bodyPicker(a, w);
  const h = {
    Settings: 240,
    "Coat preset": 354,
    Color: 315,
    Open: 410,
    Shortcuts: 365,
    "Discard edits?": 186,
    "Save project": 211,
    "Export PNG": 211,
  }[kind];
  const width = 400,
    x = (a.width - width) / 2,
    y = (720 - h) / 2;
  a.hits = [];
  box(0, 0, a.width, 720, "#030609", 0, 0, 0.64);
  hit(x, y, width, h, () => {});
  box(x, y, width, h, paper, 13);
  box(x, y, width, h, edge, 13, 1);
  text(kind === "Open" ? "Open project" : kind, x + 22, y + 30, 17, ink, true);
  button(x + 351, y + 15, 30, 30, "×", () => a.close(), "plain", 20);
  if (kind === "Settings") {
    box(x + 22, y + 56, 356, 1, edge);
    w.check(x + 22, y + 75, 238, "Reduce quality while editing", a.adaptive, (v) =>
      a.setAdaptive(v),
    );
    w.check(x + 290, y + 75, 88, "VSync", a.vsync, (v) => a.setVsync(v));
    wrap(
      a.adaptive
        ? "Fewer strands are drawn while you edit or move the camera. Full detail returns after a 160 ms pause."
        : "Keep the selected quality while you edit, move the camera or adjust lighting.",
      x + 22,
      y + 119,
      343,
      12.5,
    );
    button(x + 22, y + 184, 157, 34, "Keyboard shortcuts", () => a.modal("Shortcuts"));
    button(x + 287, y + 184, 91, 34, "Done", () => a.close(), "solid");
  } else if (kind === "Coat preset") {
    const colors = ["#d77332", "#9796a0", "#f5f2e7", "#875235", "#339d9e", "#b6a597", "#6c73c5"];
    coats.forEach((s, i) => {
      const b = y + 58 + i * 40;
      button(
        x + 22,
        b,
        356,
        34,
        s + (i === 6 ? "  ·  27 strokes" : ""),
        () => a.replace(() => a.presetLoad(i)),
        i === a.preset ? "on" : "",
        13,
      );
      box(x + 34, b + 8, 18, 18, colors[i], 5);
    });
  } else if (kind === "Color") {
    const valid = d.value.length === 6;
    const c = "#" + d.value.padEnd(6, "0"),
      channels = rgb(c);
    box(x + 22, y + 57, 126, 37, c, 6);
    box(x + 155, y + 57, 223, 37, bar, 6);
    text("#" + d.value.toUpperCase() + "|", x + 170, y + 75, 14, d.select ? mint : ink);
    ["Red", "Green", "Blue"].forEach((label, i) => {
      slider(
        x + 22,
        y + 103 + 31 * i,
        356,
        label,
        channels[i],
        0,
        255,
        (v) => {
          const values = rgb("#" + d.value.padEnd(6, "0"));
          values[i] = v;
          d.value = hex(values).slice(1);
          d.select = false;
        },
        "",
      );
    });
    swatches.forEach((c, i) => {
      box(x + 22 + i * 36, y + 204, 31, 26, c, 6);
      hit(x + 22 + i * 36, y + 204, 31, 26, () => {
        d.value = c.slice(1);
        d.select = true;
      });
    });
    text("Type hex or mix RGB", x + 22, y + 270, 12, mute);
    button(x + 254, y + 252, 124, 36, "Apply color", valid ? () => a.applyColor() : null, "solid");
  } else if (kind === "Open") {
    const files = d.names.slice(d.page * 7, d.page * 7 + 7);
    if (!files.length) text("No saved projects yet", x + 22, y + 91, 14, mute);
    for (const [i, s] of files.entries()) {
      button(x + 22, y + 60 + i * 36, 356, 31, s.slice(0, 45), () => a.open(s));
    }
    if (d.names.length > 7) {
      button(x + 22, y + 319, 42, 24, "<", d.page ? () => d.page-- : null);
      button(x + 72, y + 319, 42, 24, ">", d.page * 7 + 7 < d.names.length ? () => d.page++ : null);
    }
    text("Copy project or swatch JSON files into", x + 22, y + 361, 12, mute);
    text(
      "%LOCALAPPDATA% / Whatever / character_editor / editor / swatches",
      x + 22,
      y + 382,
      11.4,
      mint,
    );
  } else if (kind === "Discard edits?") {
    wrap(
      "This will replace your current edits. Save a copy first to keep your work.",
      x + 22,
      y + 68,
      346,
      13,
    );
    button(x + 157, y + 127, 90, 35, "Cancel", () => a.close());
    button(x + 255, y + 127, 123, 35, "Replace", d.action ?? null, "solid");
  } else if (kind === "Shortcuts") {
    [
      ["Right drag  /  Space", "Orbit"],
      ["Middle drag  /  Shift", "Pan"],
      ["Scroll", "Zoom at cursor"],
      ["Shift + scroll  /  [  ]", "Resize brush"],
      ["Ctrl Z  /  Ctrl Y", "Undo  /  redo"],
      ["Ctrl S  /  Ctrl O", "Save  /  open"],
    ].forEach(([key, label], i) => {
      const ty = y + 68 + i * 32;
      text(key, x + 22, ty, 13, mint, true);
      text(label, x + 221, ty, 13);
      box(x + 22, ty + 16, 356, 1, edge);
    });
    wrap(
      "F frames the mesh. H hides the controls. In Anatomy, R restores the square and Esc cancels a drag.",
      x + 22,
      y + 279,
      352,
      12.5,
    );
  } else if (d.ext) {
    box(x + 22, y + 55, 356, 39, bar, 6);
    text(d.value + "|", x + 33, y + 74, 13, d.select ? mint : ink);
    text(d.ext, x + 366, y + 74, 12, mute, false, 1);
    const replace = d.confirm === d.value.trim() + d.ext;
    text(
      replace
        ? "That file exists. Replace it?"
        : kind === "Export PNG"
          ? "Save the view without the controls."
          : "Save your mesh and coat together. Press Enter to save.",
      x + 22,
      y + 119,
      12,
      replace ? accent : mute,
    );
    button(x + 242, y + 150, 136, 35, replace ? "Replace file" : kind, () => a.save(), "solid");
  }
}
