import type { Editor } from "../editor/Editor.ts";
import type { Widgets } from "./widgets.ts";
import type { Bone } from "../character/cage.ts";
import {
  labels,
  parts,
  paired,
  profile,
  socket,
  option,
  dimensionRange,
  type Part,
} from "../character/catalog.ts";
import {
  poseNames,
  poseParts,
  buildsList,
  buildProportions,
  clearProportions,
  proportion,
  type Dimension,
} from "../character/proportions.ts";
import { clamp } from "../math.ts";
import { bar, ink, mute } from "./paint.ts";

type Point = [number, number];
const amber = "#ffca7b",
  sea = "#76e5cf";
export function handles(a: Editor) {
  const b = a.body!,
    c = a.characters;
  const id = socket(c.part, c.side);
  return a.model.surface.body!.cage.bones.map((bone) => {
    const path = bone.path.map((v): Point => {
      const [x, y] = a.view.project(...v);
      return [x, y + 52];
    });
    const [x, y] = path[0],
      [tx, ty] = path.at(-1)!;
    const span = Math.hypot(tx - x, ty - y);
    const ux = span > 2 ? (tx - x) / span : 0,
      uy = span > 2 ? (ty - y) / span : 1;
    const flip = (uy < 0 ? 1 : -1) * (bone.side || 1);
    const nx = -uy * flip,
      ny = ux * flip;
    const p = profile(b, bone.part, bone.side);
    const mid = path.length > 2 ? path[Math.floor(path.length / 2)] : [(x + tx) / 2, (y + ty) / 2];
    const radius = Math.max(19, a.view.K * p.width * 0.005 + 9);
    const grip: Point = [mid[0] + radius * nx, mid[1] + radius * ny];
    return { bone, path, span, ux, uy, nx, ny, mid, grip, radius, selected: bone.id === id };
  });
}
function distance(path: Point[], x: number, y: number) {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [px, py] = path[i - 1],
      dx = path[i][0] - px,
      dy = path[i][1] - py;
    const t = clamp(((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1));
    nearest = Math.min(nearest, Math.hypot(px + dx * t - x, py + dy * t - y));
  }
  return nearest;
}
function select(a: Editor, bone: Bone) {
  const c = a.characters;
  c.part = bone.part;
  c.side = bone.side || 1;
  c.group = 0;
  a.scroll = 0;
  a.dirty = true;
}
export function beginProportion(a: Editor, x: number, y: number) {
  const c = a.characters;
  if (!c.showBones) return false;
  const all = handles(a);
  const h = all.find((h) => h.selected);
  if (h) {
    const [tx, ty] = h.path.at(-1)!;
    const length = Math.hypot(x - tx, y - ty) <= 11;
    const girth = Math.hypot(x - h.grip[0], y - h.grip[1]) <= 12;
    if (length || girth) {
      const b = a.body!,
        p = c.profile,
        scale = a.view.K;
      const change = (mx: number, my: number) => {
        if (mx < a.left || my < 52 || my > 676) return;
        const delta = length
          ? (mx - x) * h.ux + (my - y) * h.uy
          : (mx - x) * h.nx + (my - y) * h.ny;
        if (Math.abs(delta) < 0.2 && !a.model.shaping) return;
        const v = length
          ? p.length * (1 + delta / Math.max(14, h.span))
          : p.width + (delta * 200) / scale;
        const next = proportion(b, c.part, c.side, c.link, length ? "length" : "girth", v);
        c.edit({ parts: next });
      };
      a.active = { control: change, visual: true, initialZoom: a.model.camera.zoom };
      return true;
    }
  }
  const nearest = all.map((h) => ({ h, d: distance(h.path, x, y) })).sort((a, b) => a.d - b.d)[0];
  if (!nearest || nearest.d > 10) return false;
  c.shapePage = 0;
  select(a, nearest.h.bone);
  return true;
}

export function drawBones(a: Editor, w: Widgets) {
  const c = a.characters;
  if (!c.showBones) return;
  const all = handles(a),
    active = all.find((h) => h.selected),
    cursor = a.pointer;
  w.bounds(101, 614);
  for (const h of all.sort((a, b) => Number(a.selected) - Number(b.selected))) {
    const pairedOn = h.bone.part === c.part && c.link;
    const hover = !a.active && cursor.inside && distance(h.path, cursor.x, cursor.y) <= 9;
    const color = h.selected ? amber : pairedOn ? "#f8dea2" : hover ? ink : "#bba5eb";
    const weight = h.selected ? 3.5 : 2;
    for (let i = 1; i < h.path.length; i++) {
      const [px, py] = h.path[i - 1],
        [qx, qy] = h.path[i];
      if (Math.min(px, qx) < a.left + 5) continue;
      w.line(px, py, qx, qy, bar, weight + 3, 0.66);
      w.line(px, py, qx, qy, color, weight, h.selected || hover ? 1 : 0.73);
    }
    for (const [px, py] of [h.path[0], h.path.at(-1)!]) {
      if (px < a.left + 5) continue;
      const r = h.selected ? 5 : 3.5;
      w.ring(px, py, r + 1.4, r + 1.4, bar);
      w.ring(px, py, r, r, color, 1.8);
    }
  }
  if (active) {
    const {
      grip: [gx, gy],
      mid: [x, y],
      nx,
      ny,
      path,
    } = active;
    const [tx, ty] = path.at(-1)!;
    if (gx > a.left + 12 && x > a.left) {
      w.line(x, y, gx, gy, bar, 4, 0.62);
      w.line(x, y, gx, gy, sea, 1.6);
      w.ring(gx, gy, 9.5, 9.5, bar);
      w.ring(gx, gy, 8, 8, sea);
      w.line(gx - nx * 4, gy - ny * 4, gx + nx * 4, gy + ny * 4, bar, 2);
      for (const s of [-1, 1])
        for (const q of [-1, 1])
          w.line(
            gx + nx * 4 * s,
            gy + ny * 4 * s,
            gx + nx * 1.6 * s + ny * 2.35 * q,
            gy + ny * 1.6 * s - nx * 2.35 * q,
            bar,
            1.3,
          );
    }
    if (tx > a.left + 10) {
      w.ring(tx, ty, 9, 9, bar);
      w.ring(tx, ty, 7.5, 7.5, amber);
      w.ring(tx, ty, 3, 3, bar);
    }
  }
  w.bounds();
}
export function proportions(a: Editor, w: Widgets, x: number, y: number, width: number) {
  const c = a.characters,
    b = a.body!,
    p = c.profile,
    base = option(c.part, c.selection.style);
  const choose = (part: Part) => {
    c.part = part;
    c.group = 0;
    a.scroll = 0;
  };
  w.text("Proportions", x, y + 12, 14, ink, true);
  w.check(x + width - 111, y, 111, "Show bones", c.showBones, (v) => (c.showBones = v));
  y += 33;
  y +=
    w.grid(x, y, width, 28, ["Selected part", "Build & pose"], 2, c.shapePage, (i) => {
      c.shapePage = i;
      a.scroll = 0;
    }) + 6;
  if (c.shapePage === 1) {
    w.text("Build", x, y + 11, 13.5, ink, true);
    y += 30;
    y += w.grid(x, y, width, 29, buildsList, 3, -1, (i) =>
      c.edit({ parts: buildProportions(b, buildsList[i]) }),
    );
    y =
      w.wrap(
        "Change girth and muscle fullness around the bones. Height, colors and brush edits stay in place.",
        x + 1,
        y + 12,
        width - 3,
        12,
      ) + 14;
    w.text("Pose", x, y + 11, 13.5, ink, true);
    y += 30;
    y += w.grid(x, y, width, 27, ["Lead left", "Lead right"], 2, c.poseSide === 1 ? 0 : 1, (i) => {
      c.poseSide = i ? -1 : 1;
    });
    y += w.grid(x, y, width, 30, poseNames, 3, -1, (i) =>
      c.edit({ parts: poseParts(b, poseNames[i], c.poseSide) }),
    );
    y =
      w.wrap(
        "Choose a pose, then select a bone to adjust its angle. Stand relaxes the joints and keeps your build.",
        x + 1,
        y + 12,
        width - 3,
        12,
      ) + 17;
    w.button(
      x,
      y,
      width,
      28,
      "Reset build and pose",
      () => c.edit({ parts: clearProportions(b) }),
      "plain",
    );
    return y + 42;
  }
  y += w.grid(
    x,
    y,
    width,
    28,
    parts.map((k) => labels[k]),
    3,
    parts.indexOf(c.part),
    (i) => choose(parts[i]),
    4,
  );
  y += 6;
  if (paired(c.part)) {
    const size = (width - 116) * 0.5;
    for (const [i, side] of ([1, -1] as const).entries())
      w.button(
        x + i * (size + 5),
        y,
        size,
        26,
        i ? "Right" : "Left",
        () => (c.side = side),
        c.side === side ? "on" : "",
      );
    w.check(x + width - 97, y, 97, "Link pair", c.link, (v) => (c.link = v));
    y += 35;
  }
  const adjust = (key: Parameters<typeof proportion>[4], value: number) =>
    c.edit({ parts: proportion(b, c.part, c.side, c.link, key, value) });
  if (base.width) {
    w.text(labels[c.part], x, y + 11, 13, ink, true);
    w.text(p.name, x + width, y + 11, 12, mute, false, 1);
    y += 28;
    const axis = (key: Dimension, label: string) => {
      const [lo, hi] = dimensionRange(base[key]);
      w.slider(
        x,
        y,
        width,
        label,
        p[key] * 10,
        Math.round(lo * 10),
        Math.round(hi * 10),
        (v) => adjust(key, v / 10),
        "",
        true,
        Number(p[key].toFixed(1)) + " cm",
      );
      y += 29;
    };
    axis(
      "length",
      ["head", "chest", "hips", "neck", "waist"].includes(c.part) ? "Height" : "Length",
    );
    axis("width", "Width");
    axis("depth", c.part === "foot" ? "Height" : "Depth");
    if (c.part === "head") {
      w.slider(x, y, width, "Turn", p.turn ?? 0, -54, 54, (v) => adjust("turn", v), "°", true);
      y += 29;
      w.slider(x, y, width, "Chin up", p.pitch ?? 0, -24, 24, (v) => adjust("pitch", v), "°", true);
      y += 29;
      w.slider(x, y, width, "Tilt", p.angle ?? 0, -25, 25, (v) => adjust("angle", v), "°", true);
      y += 29;
    } else {
      w.slider(
        x,
        y,
        width,
        "Fullness",
        p.volume ?? 0,
        -45,
        70,
        (v) => adjust("volume", v),
        "%",
        true,
      );
      y += 29;
      if (p.volume) {
        w.slider(
          x,
          y,
          width,
          "Fullest at",
          p.peak ?? 45,
          15,
          85,
          (v) => adjust("peak", v),
          "%",
          true,
        );
        y += 29;
      }
    }
    if (c.part === "arm" || c.part === "forearm" || c.part === "tail") {
      const tail = c.part === "tail";
      w.slider(
        x,
        y,
        width,
        tail ? "Raise" : "Spread",
        p.angle ?? 0,
        tail || c.part === "forearm" ? -45 : -15,
        tail ? 75 : 40,
        (v) => adjust("angle", v),
        "°",
        true,
      );
      y += 29;
      if (tail) {
        w.slider(
          x,
          y,
          width,
          "Sweep",
          p.swing ?? 0,
          -100,
          100,
          (v) => adjust("swing", v),
          "°",
          true,
        );
        y += 29;
        w.slider(x, y, width, "Drape", p.drape ?? 0, 0, 100, (v) => adjust("drape", v), "%", true);
        y += 29;
      }
    }
    if (c.part === "arm" || c.part === "forearm" || c.part === "hand") {
      const arm = c.part === "arm",
        wrist = c.part === "hand";
      w.slider(
        x,
        y,
        width,
        arm ? "Reach forward" : wrist ? "Wrist bend" : "Elbow bend",
        p.pitch ?? 0,
        wrist ? -65 : -30,
        arm ? 64 : wrist ? 66 : 108,
        (v) => adjust("pitch", v),
        "°",
        true,
      );
      y += 29;
    }
    if (c.part === "forearm") {
      w.slider(
        x,
        y,
        width,
        "Swing across",
        p.turn ?? 0,
        -95,
        95,
        (v) => adjust("turn", v),
        "°",
        true,
      );
      y += 29;
    }
    if (c.part === "thigh" || c.part === "shin") {
      const thigh = c.part === "thigh";
      w.slider(
        x,
        y,
        width,
        thigh ? "Spread" : "Stance",
        p.angle ?? 0,
        thigh ? -9 : -28,
        thigh ? 38 : 32,
        (v) => adjust("angle", v),
        "°",
        true,
      );
      y += 29;
      w.slider(
        x,
        y,
        width,
        thigh ? "Step" : "Knee bend",
        p.pitch ?? 0,
        thigh ? -32 : 0,
        thigh ? 32 : 44,
        (v) => adjust("pitch", v),
        "°",
        true,
      );
      y += 29;
    }
    if (c.part === "hand" || c.part === "foot") {
      const lim = c.part === "foot" ? 40 : 145;
      w.slider(
        x,
        y,
        width,
        c.part === "foot" ? "Toe angle" : "Palm turn",
        p.turn ?? 0,
        -lim,
        lim,
        (v) => adjust("turn", v),
        "°",
        true,
      );
      y += 29;
    }
    w.button(
      x,
      y,
      width,
      26,
      "Reset this part",
      () => c.edit({ parts: clearProportions(b, c.part, c.side, c.link) }),
      "plain",
    );
    y += 35;
  } else y = w.wrap("Choose a tail in Parts to shape it.", x, y + 8, width, 12);
  for (const [color, hint] of [
    [amber, "Drag the end to stretch."],
    [sea, "Drag the side to resize all around."],
  ]) {
    w.ring(x + 6, y + 7, 4, 4, color);
    w.text(hint, x + 19, y + 7, 11.9, mute);
    y += 21;
  }
  return y + 7;
}
