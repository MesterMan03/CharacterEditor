import { gallery } from "./gallery.ts";
import { beginPreviews, finishPreviews } from "./previews.ts";
import { drawBones } from "./proportions.ts";
import { textures } from "../character/catalog.ts";
import { stampContour } from "../character/pattern.ts";
import type { Widgets } from "./widgets.ts";
import type { Painter } from "./paint.ts";
import type { Editor } from "../editor/Editor.ts";
import { ink, mute, accent, bar, measure, paper } from "./paint.ts";
import { projection } from "../model/projected.ts";
import { modes, qualities, tabs } from "../editor/Editor.ts";
import { widgets } from "./widgets.ts";
import { inspector } from "./inspector.ts";
import { dialog } from "./dialogs.ts";
import { icon } from "./icons.ts";
import { anatomy } from "./anatomy.ts";

// Mirroring needs an acceleration structure over the visible triangles.
// Its camera-space projection is stable between pointer events.
const cursors = new WeakMap<
  Editor,
  { surface: Editor["model"]["surface"]; key: string; index: ReturnType<typeof projection> }
>();
function brushCenters(a: Editor, x: number, y: number) {
  const { surface, brush } = a.model;
  if (!brush.mirrorX && !brush.mirrorY) return [[x, y, 1, 1]];
  const p = a.projection;
  const key = [p.yaw, p.tilt, p.ox, p.oy, p.distance, p.height, "sheet" in p].join();
  let entry = cursors.get(a);
  if (entry?.surface !== surface || entry.key !== key) {
    entry = { surface, key, index: projection(p, surface) };
    cursors.set(a, entry);
  }
  return entry.index.centers(x, y, brush);
}

function mark(w: Widgets, x: number) {
  // Folded ribbon.
  w.paths(
    x - 20,
    13,
    40,
    32,
    [
      [
        [0.07, 0.8],
        [0.45, 0.18],
        [0.61, 0.18],
        [0.23, 0.8],
        [0.07, 0.8],
      ],
      [
        [0.42, 0.8],
        [0.8, 0.18],
        [0.94, 0.18],
        [0.56, 0.8],
        [0.42, 0.8],
      ],
    ],
    ink,
    2.7,
  );
  w.line(x - 14, 37, x - 1, 20, ink, 2.7);
  w.line(x, 37, x + 14, 20, accent, 2.8);
}

export function drawUI(a: Editor, paint: Painter) {
  const w = widgets(a, paint);
  const { box, button, ring, text, gradient, hit } = w;
  const { width, pointer: p, model: lab, view: v } = a;
  const cx = a.left + a.stage / 2,
    compact = width < 990;
  w.start(width, a.scale, a.fit);
  const previews = beginPreviews(a);
  if (gallery(a, w)) {
    w.finish();
    return;
  }
  if (!a.body) {
    // The picker is the whole workspace until a character is ready.
    box(0, 0, width, 720, "#181621");
    if (a.dialog) dialog(a, w);
    if (a.navigation && !a.job)
      button(
        15,
        13,
        104,
        32,
        a.navigation.draft ? "Cancel edit" : "Main menu",
        a.navigation.home,
        "plain",
        13,
      );
    if (a.job || a.notice)
      text(
        a.job ? a.job.message + "…" : a.notice,
        width / 2,
        a.dialog ? 687 : 360,
        14,
        accent,
        false,
        0.5,
      );
    w.finish();
    return;
  }
  if (a.hiddenUI) {
    button(width - 111, 13, 94, 32, "Show UI  H", () => a.toggleUI());
    w.finish();
    return;
  }
  const rail = a.panelX - 19,
    mx = rail / 2;
  let tip: { x: number; y: number; s: string } | undefined;
  function tool(
    x: number,
    y: number,
    name: string,
    title: string,
    run: (() => void) | null,
    sz = 21,
  ) {
    const hot = !!run && hit(x - 17, y - 17, 34, 34, run);
    if (hot) {
      box(x - 16, y - 16, 32, 32, "#9285ae", 7, 0, 0.34);
      tip = { x, y: y + 40, s: title };
    }
    icon(w, name, x, y, sz, !run ? "#767282" : hot ? accent : ink);
  }
  // The viewport runs under the edge of the inspector. Its fade is retained
  // by the engine along with the rest of the widgets.
  if (!previews) gradient(0, 0, a.panel, 720, "#18171f", "#1c1b25", 0.99, 0.91);
  gradient(a.panel, 0, Math.min(120, a.stage * 0.18), 720, "#1c1b25", "#1c1b25", 0.91, 0);
  gradient(0, 0, rail, 720, "#0d0c13", "#18171f", 0.37, 0.22);
  box(rail - 1, 69, 1, 573, ink, 0, 0, 0.08);
  mark(w, mx);
  if (a.navigation && hit(6, 8, rail - 12, 42, a.navigation.home))
    tip = { x: 62, y: 62, s: a.navigation.draft ? "Cancel edit" : "Main menu" };
  text("Character Editor", rail + 1, 28, 23, ink, true);
  if (a.navigation?.draft)
    button(a.panel - 118, 12, 102, 32, "Cancel edit", a.navigation.home, "plain", 13);
  else button(a.panel - 92, 12, 70, 32, "+  New", () => a.modal("New character"), "plain", 13);
  const selected = a.tab;
  const sections: [number, string][] = [
    [4, "anatomy"],
    [0, "groom"],
    [1, "brush"],
    [2, "layers"],
    [3, "sun"],
  ];
  for (const [i, [tab, name]] of sections.entries()) {
    const y = 87 + i * 59,
      on = tab === selected;
    const hot = hit(mx - 24, y - 25, 48, 50, () => a.setTab(tab));
    if (on) {
      box(mx - 26, y - 26, 52, 52, accent, 11, 0, 0.055);
      gradient(mx - 24, y - 24, 48, 48, "#b29bdd", "#737085", 0.63, 0.35, 9);
      box(mx - 24, y - 24, 48, 48, "#efe5ff", 9, 1, 0.36);
      box(mx - 24, y - 20, 2.5, 40, "#cfadff", 1.5);
      gradient(mx - 23, y - 19, 16, 38, "#ceb0ff", "#c9a9fb", 0.24, 0, 6);
    } else if (hot) box(mx - 24, y - 24, 48, 48, "#9b90b2", 9, 0, 0.24);
    icon(w, name, mx, y, 29, on || hot ? ink : mute, on ? 1.85 : 1.6);
    if (hot && !on) tip = { x: rail + 49, y, s: tabs[tab] };
  }
  text(tabs[selected], a.panelX, 84, 24, ink, true);
  if (a.body) {
    const bx = a.panel - 162;
    const over = hit(bx, 68, 140, 32, () => a.modal("New character"));
    box(bx, 68, 140, 32, "#878095", 6, 0, over ? 0.36 : 0.18);
    let label = a.name;
    while (measure(label, 12) > 99) label = label.slice(0, -1);
    text(label + (label !== a.name ? "\u2026" : ""), bx + 12, 84, 12.5);
    icon(w, "down", bx + 123, 84, 15, mute);
  }
  tool(mx, 615, "settings", "Settings", () => a.modal("Settings"), 24);
  if (a.anatomy) anatomy(a, w);
  else inspector(a, w);
  if (previews) finishPreviews(a);
  if (a.navigation && !a.job) {
    const hot = hit(mx - 23, 535, 46, 46, a.navigation.play);
    box(mx - 20, 538, 40, 40, hot ? ink : accent, 10);
    w.polygons(
      mx - 6,
      549,
      15,
      18,
      [
        [
          [0, 0],
          [1, 0.5],
          [0, 1],
        ],
      ],
      bar,
    );
    if (hot)
      tip = {
        x: 97,
        y: 558,
        s: a.navigation.draft ? "Apply to scene   F5" : "Send to Playground   F5",
      };
    if (width - a.panel > (compact ? 459 : 587))
      button(
        width - (compact ? 461 : 585),
        13,
        126,
        32,
        a.navigation.draft ? "Apply   F5" : "Playground   F5",
        a.navigation.play,
        a.navigation.draft ? "solid" : "on",
        12,
      );
    else if (a.navigation.draft)
      button(a.panel + 12, 106, 108, 30, "Apply   F5", a.navigation.play, "solid", 12);
  }

  // Lightweight command strip, kept outside the hit area of the inspector.
  const tw = compact ? 311 : 435,
    tx = width - tw - 16;
  box(tx, 10, tw, 39, "#12111b", 9, 0, 0.59);
  tool(tx + 23, 29, "undo", "Undo   Ctrl Z", lab.strokeCount ? () => a.undo() : null);
  tool(tx + 61, 29, "redo", "Redo   Ctrl Y", lab.redoCount ? () => a.redo() : null);
  box(tx + 84, 19, 1, 21, ink, 0, 0, 0.17);
  function command(
    dx: number,
    sz: number,
    symbol: string,
    label: string,
    run: (() => void) | null,
  ) {
    const x = tx + dx;
    const hot = !!run && hit(x, 11, sz, 37, run);
    if (hot) box(x, 14, sz, 31, "#9687ac", 5, 0, 0.26);
    icon(w, symbol, x + 16, 29, 20, !run ? "#7a7885" : hot ? accent : ink);
    text(label, x + 31, 29, 12.5, run ? ink : mute);
  }
  command(91, 76, "open", "Open", () => a.files("Open"));
  command(170, 72, "save", "Save", () => a.files("Save project"));
  if (!compact) command(246, 71, "camera", "PNG", a.crowd ? null : () => a.files("Export PNG"));
  else tool(tx + 263, 29, "camera", "Export PNG", a.crowd ? null : () => a.files("Export PNG"));
  if (compact) tool(tx + 294, 29, "sun", "Lighting", () => a.setTab(3), 18);
  else {
    box(tx + 320, 19, 1, 21, ink, 0, 0, 0.17);
    command(327, 104, "sun", "Lighting", () => a.setTab(3));
  }

  if (a.anatomy && a.section === 4) drawBones(a, w);
  if (a.body && a.anatomy) {
    const x = a.left + 15;
    button(x, 67, 85, 29, "Randomize", () => a.characters.shuffle(), "", 12);
    button(
      x + 91,
      67,
      65,
      29,
      a.characters.portrait ? "Body" : "Head",
      () => (a.characters.portrait ? a.frameMesh() : a.characters.focus(12, 2)),
      a.characters.portrait ? "on" : "",
      12,
    );
    if (a.characters.placing || a.characters.moving) {
      const label = a.characters.placing ? "Click to attach" : "Click to move";
      button(cx - 89, 155, 178, 29, label + "    ·    Esc", () => a.characters.cancel(), "on", 12);
    }
  }
  if (a.showingMesh) {
    const len = 180,
      x = width - len - 17;
    box(x, 64, len, 35, bar, 9, 0, 0.66);
    for (const [i, name] of ["Clay", "Grid", "Fur"].entries()) {
      const mode = [1, 2, 0][i];
      button(
        x + 4 + 58 * i,
        68,
        56,
        27,
        name,
        () => a.setMeshView(mode),
        a.meshView === mode ? "on" : "plain",
      );
    }
  } else {
    const x = a.left + 14,
      small = a.stage < 525;
    const bw = small ? 50 : 61;
    box(x, 65, bw * 4 + 8, 35, bar, 8, 0, 0.66);
    for (const [i, m] of modes.entries()) {
      button(
        x + 4 + i * bw,
        69,
        bw - 1,
        27,
        m,
        i === 0 && a.crowd
          ? null
          : () => {
              if (i === 3) a.setTab(3);
              else if (i === 0 && a.tab > 1) a.setTab(0);
              a.mode = i;
            },
        a.mode === i ? "on" : "plain",
        12,
      );
    }
    const qx = small ? x : width - 205,
      qy = small ? 106 : 65;
    box(qx, qy, 188, 35, bar, 8, 0, 0.66);
    for (const [i, q] of qualities.entries()) {
      button(
        qx + 4 + 60 * i,
        qy + 4,
        59,
        27,
        q,
        () => (a.quality = i),
        a.quality === i ? "on" : "plain",
        12,
      );
    }
  }
  if (!a.crowd) {
    const y = 640;
    box(cx - 163, y - 18, 326, 36, bar, 10, 0, 0.66);
    for (const [i, [label, yaw, tilt]] of (
      [
        ["Front", 0, 0],
        ["Side", 90, 0],
        ["Reset view", 14, 3],
      ] as const
    ).entries()) {
      button(
        cx - 159 + i * 52,
        y - 14,
        i === 2 ? 82 : 51,
        28,
        label,
        () => {
          if (a.body && a.characters.portrait && i !== 2) {
            a.characters.focus(yaw, tilt);
            return;
          }
          a.camera(yaw, tilt);
          if (i !== 2 && (a.showingMesh || a.deformed)) a.frameMesh();
        },
        "plain",
        12,
      );
    }
    box(cx + 34, y - 10, 1, 20, ink, 0, 0, 0.18);
    button(cx + 41, y - 14, 28, 28, "\u2212", () => a.zoom(0.8), "plain", 17);
    text(lab.camera.zoom.toFixed(2) + "x", cx + 94, y, 12, ink, false, 0.5);
    button(cx + 126, y - 14, 28, 28, "+", () => a.zoom(1.25), "plain", 17);
  }
  if (
    (a.sculpting || (a.editable && !a.mode)) &&
    p.inside &&
    p.x >= a.left &&
    p.y > 52 &&
    p.y < 676 &&
    !a.dialog &&
    !a.hits.some((h) => p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h)
  ) {
    const [u, z] = v.screen(p.x, p.y - 52);
    const brush = a.sculpting ? a.sculpt : lab.brush;
    const r = (v.K * brush.size) / 100;
    const centers = a.sculpting ? [[u, z, 1, 1]] : brushCenters(a, u, z);
    for (const [x, y, sx, sy] of centers) {
      const px = v.CX + x * v.K,
        py = v.CY - y * v.K + 52;
      const stamp =
        a.tab === 1 && a.tool !== "Sample" && lab.palette.pattern
          ? textures.get(lab.palette.pattern)
          : undefined;
      if (stamp) {
        const paths = stampContour(stamp, lab.palette.angle ?? 0, sx, sy);
        if (paths.length) {
          w.paths(px - r, py - r, r * 2, r * 2, paths, bar, 3.1);
          w.paths(px - r, py - r, r * 2, r * 2, paths, sx === 1 && sy === 1 ? ink : accent, 1.4);
        }
        continue;
      }
      if (a.tool === "Tuft" && a.active?.mode === 0) {
        w.line(a.active.x, a.active.y, p.x, p.y, accent, 2);
        ring(a.active.x, a.active.y, r, r, accent, 1.45);
      }
      ring(px, py, r + 1.5, r + 1.5, bar, 2.8);
      ring(px, py, r, r, sx === 1 && sy === 1 ? ink : accent, 1.4);
      const core = (brush.hard ?? 25) * 0.01 * r;
      if (core > 2.5 && core < r - 1.5) {
        ring(px, py, core, core, bar, 2.4, 0.56);
        ring(px, py, core, core, accent, 1, 0.91);
      }
      ring(px, py, 1.5, 1.5, ink);
    }
  }
  // Key hints are real mouse targets as well.
  const key = (x: number, k: string, label: string, len: number, action: () => void) => {
    const hot = hit(x - 6, 675, len, 36, action);
    box(x, 682, 23, 20, hot ? accent : mute, 4, 1, 0.92);
    text(k, x + 11.5, 692, 11, ink, true, 0.5);
    text(label, x + 31, 692, 12, hot ? ink : mute);
  };
  key(23, "H", "Hide UI", 94, () => a.toggleUI());
  key(122, "F", "Frame", 93, () => a.frameMesh());
  if (a.anatomy) key(219, "R", "Clear sculpt", 124, () => a.resetShape());
  else button(213, 678, 120, 28, "Shortcuts", () => a.modal("Shortcuts"), "plain");
  if (!a.crowd) {
    const action =
      a.body && a.anatomy && a.section !== 2
        ? a.section === 0
          ? "Pick part"
          : a.section === 4
            ? "Shape"
            : a.section === 3
              ? "Place"
              : "Orbit"
        : a.anatomy && a.section === 1
          ? "Section"
          : a.sculpting
            ? a.sculpt.tool
            : a.editable && !a.mode
              ? "Brush"
              : a.mode === 3
                ? "Light"
                : a.mode === 2
                  ? "Pan"
                  : "Rotate";
    const label =
      (a.anatomy && a.section > 0) || (a.editable && !a.mode)
        ? "Right drag \u00b7 rotate"
        : "Scroll \u00b7 zoom";
    const x = width - 357;
    icon(w, "mouse", x, 692, 18, ink, 1.3);
    text(action, x + 15, 692, 12, mute);
    icon(w, "mouse", x + 100, 692, 18, ink, 1.3);
    text(label, x + 115, 692, 12, mute);
    icon(w, "pan", width - 108, 692, 16, ink, 1.3);
    text("Shift \u00b7 pan", width - 93, 692, 12, mute);
  }
  if (a.notice || a.job) {
    const s = a.job ? a.job.message + "\u2026" : a.notice;
    const size = Math.min(13, ((a.stage - 52) / measure(s, 13)) * 13);
    const len = measure(s, size) + 36;
    box(cx - len / 2, 114, len, 35, bar, 8, 0, 0.92);
    text(s, cx, 131, size, accent, false, 0.5);
  }
  if (tip && !a.dialog && !a.active) {
    const len = measure(tip.s, 12) + 22,
      left = Math.max(4, Math.min(width - len - 4, tip.x - len / 2));
    box(left, tip.y - 14, len, 28, paper, 6);
    box(left, tip.y - 14, len, 28, ink, 6, 1, 0.16);
    text(tip.s, left + len / 2, tip.y, 12, ink, false, 0.5);
  }
  if (a.dialog) dialog(a, w);
  w.finish();
}
