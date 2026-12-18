import type { Widgets } from "./widgets.ts";
import type { Painter } from "./paint.ts";
import type { Editor } from "../editor/Editor.ts";
import { ink, mute, mint, accent, edge, bar, measure } from "./paint.ts";
import { projection } from "../model/projected.ts";
import { modes, qualities } from "../editor/Editor.ts";
import { widgets } from "./widgets.ts";
import { inspector } from "./inspector.ts";

import { dialog } from "./dialogs.ts";

function brand(w: Widgets) {
  const { text } = w;
  text("CE", 18, 26, 17, accent, true);
  text("Character Editor", 52, 26, 18, ink, true);
}

export function drawUI(a: Editor, paint: Painter) {
  const w = widgets(a, paint);
  const { box, button, line, ring, text, bounds } = w;
  const width = a.width,
    W = a.stage,
    p = a.pointer,
    lab = a.model;
  w.start(width, a.scale, a.fit);
  if (a.hiddenUI) {
    button(width - 102, 12, 90, 30, "Show UI  H", () => a.toggleUI());
    w.finish();
    return;
  }
  box(0, 0, width, 52, bar);
  box(0, 51, width, 1, edge);
  brand(w);
  const compact = width < 900;
  const px = compact ? 210 : 235,
    pw = compact ? 120 : 171;
  if (!compact) box(218, 13, 1, 26, edge);
  button(
    px,
    10,
    pw,
    32,
    (_x, y, c) => {
      let name = a.name;
      while (measure(name, 13, true) > pw - 48) name = name.slice(0, -1);
      text(name + (name !== a.name ? "…" : ""), px + 12, y, 13, c, true);
      line(px + pw - 21, y - 2, px + pw - 17, y + 2, mute);
      line(px + pw - 17, y + 2, px + pw - 13, y - 2, mute);
    },
    () => a.modal("Coat preset"),
  );
  for (let i = 0; i < 2; i++) {
    button(
      px + pw + 9 + i * 36,
      10,
      32,
      32,
      i ? "Redo" : "Undo",
      i ? (lab.redoCount ? () => a.redo() : null) : lab.strokeCount ? () => a.undo() : null,
      "plain",
      10,
    );
  }
  if (width > 1010)
    text(
      lab.strokeCount + (lab.strokeCount === 1 ? " stroke" : " strokes"),
      px + pw + 88,
      26,
      12,
      mute,
    );
  const saveW = compact ? 63 : 119;
  button(
    width - saveW - 16,
    10,
    saveW,
    32,
    compact ? "Save" : "Save swatch",
    () => a.files("Save swatch"),
    "solid",
    13,
  );
  button(width - saveW - 91, 10, 67, 32, "Open", () => a.files("Open"), "", 13);
  if (width > 660)
    button(width - saveW - 157, 10, 58, 32, "PNG", a.crowd ? null : () => a.files("Export PNG"));
  button(width - saveW - 251, 10, 86, 32, "Settings", () => a.modal("Settings"), "plain", 13);
  if (width > 1000)
    button(width - saveW - 293, 10, 36, 32, "?", () => a.modal("Shortcuts"), "plain", 15);

  const v = a.view;
  bounds(52, 692);
  if (a.editable && !a.mode && p.inside && p.x < W && p.y > 52 && p.y < 692 && !a.dialog) {
    const [u, z] = v.screen(p.x, p.y - 52),
      r = (v.K * lab.brush.size) / 100;
    for (const [cx, cy, sx, sz] of projection(a.projection).centers(u, z, lab.brush)) {
      const x = v.CX + cx * v.K,
        y = v.CY - cy * v.K + 52;
      ring(x, y, r + 1.5, r + 1.5, bar, 2.8);
      ring(x, y, r, r, sx === 1 && sz === 1 ? ink : mint, 1.3);
      ring(x, y, 1.7, 1.7, ink);
    }
  }
  bounds(52, 692);
  const compactStage = W < 535,
    bw = compactStage ? 48 : 64;
  box(16, 68, bw * 4 + 10, 38, bar, 9, 0, 0.95);
  modes.forEach((m, i) => {
    const choose = () => {
      if (i === 3) a.setTab(3);
      else if (i === 0 && a.tab > 1) a.setTab(0);
      a.mode = i;
    };
    button(
      21 + i * bw,
      72,
      bw - 1,
      30,
      m,
      i === 0 && a.crowd ? null : choose,
      a.mode === i ? "on" : "plain",
      compactStage ? 11 : 12,
    );
  });
  const qx = compactStage ? 16 : W - 212,
    qy = compactStage ? 113 : 68;
  box(qx, qy, 196, 38, bar, 9, 0, 0.95);
  qualities.forEach((q, i) =>
    button(
      qx + 5 + 62 * i,
      qy + 4,
      61,
      30,
      q,
      () => (a.quality = i),
      a.quality === i ? "on" : "plain",
    ),
  );
  const cx = W / 2,
    by = 638;
  if (!a.crowd) {
    box(cx - 171, by, 342, 38, bar, 10, 0, 0.95);
    (
      [
        ["Top", 0, 90],
        ["Side", 67, 9],
        ["Reset view", 23, 43],
      ] as const
    ).forEach(([s, yaw, tilt], i) => {
      button(
        cx - 166 + i * 55,
        by + 4,
        i === 2 ? 83 : 53,
        30,
        s,
        () => a.camera(yaw, tilt),
        "plain",
      );
    });
    box(cx + 36, by + 8, 1, 22, edge);
    button(cx + 43, by + 4, 30, 30, "−", () => a.zoom(0.8), "plain", 16);
    text(Math.round(lab.camera.zoom * 100) + "%", cx + 103, by + 19, 12, ink, true, 0.5);
    button(cx + 134, by + 4, 30, 30, "+", () => a.zoom(1.25), "plain", 16);
  }
  if (a.notice || a.job) {
    const s = a.job ? a.job.message + "…" : a.notice;
    const size = Math.min(13, ((W - 48) / measure(s, 13)) * 13);
    const nw = measure(s, size) + 28;
    box(cx - nw / 2, 122, nw, 33, bar, 8);
    text(s, cx, 138, size, mint, false, 0.5);
  }
  bounds();
  box(0, 692, W, 28, bar);
  const state = a.crowd ? String(a.crowd ** 2) + "x" : a.preview ? "Preview" : qualities[a.quality];
  ring(19, 706, 3, 3, a.preview ? accent : mint);
  text(state, 30, 706, 11.7, a.preview ? accent : mint, true);
  button(90, 694, 80, 24, "Hide UI  H", () => a.toggleUI(), "plain", 11.5);
  if (W > 760) text("Scroll to zoom    ·    Shift + scroll to resize brush", 188, 706, 11.5, mute);
  text(
    v.far ? "Baked mesh" : v.meshMix ? "Mesh + fibers" : v.instances + " fibers   /   " + v.copies + "x",
    W - 16,
    706,
    11.6,
    mute,
    false,
    1,
  );
  inspector(a, w);
  if (a.dialog) dialog(a, w);
  w.finish();
}
