import { buildCage, type Bone } from "../character/cage.ts";
import { dot } from "../model/sheet.ts";
import type { Editor } from "../editor/Editor.ts";
import type { Widgets } from "./widgets.ts";
import { stops, rangeFor, editLink, neutralValue, type Channel } from "../character/links.ts";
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
type Dial = {
  label: string;
  key: "angle" | "pitch" | "turn" | "swing" | "bend" | "sway" | "roll";
  lo: number;
  hi: number;
  color: string;
};
const arcStep = 0.081;
const colors = ["#ff928a", "#83bfff", "#da9cff"];
function rotations(part: Part, local: boolean) {
  const axes: Dial[] = [];
  const add = (key: Dial["key"], label: string, lo: number, hi: number) =>
    axes.push({ key, label, lo, hi, color: colors[axes.length] });
  if (local) {
    add("bend", "Bend", ...rangeFor(part, "bend"));
    add("sway", "Side", ...rangeFor(part, "sway"));
    add("roll", "Twist", ...rangeFor(part, "roll"));
  } else if (part === "head") {
    add("pitch", "Chin up", -24, 24);
    add("turn", "Turn", -54, 54);
    add("angle", "Lean", -25, 25);
  } else if (part === "tail") {
    add("angle", "Raise", -45, 75);
    add("swing", "Sweep", -100, 100);
  } else if (part === "arm" || part === "forearm") {
    add("pitch", part === "arm" ? "Reach" : "Elbow", -30, part === "arm" ? 64 : 108);
    add("angle", "Spread", part === "arm" ? -15 : -45, 40);
    if (part === "forearm") add("turn", "Across", -95, 95);
  } else if (part === "hand") {
    add("pitch", "Bend", -65, 66);
    add("turn", "Palm", -145, 145);
  } else if (part === "foot") add("turn", "Toes", -40, 40);
  else if (part === "thigh" || part === "shin") {
    const thigh = part === "thigh";
    add("pitch", thigh ? "Forward" : "Knee", thigh ? -32 : 0, thigh ? 32 : 44);
    add("angle", thigh ? "Spread" : "Stance", thigh ? -9 : -28, thigh ? 38 : 32);
  }
  return axes;
}
export function handles(a: Editor) {
  const b = a.body!,
    c = a.characters,
    id = socket(c.part, c.side);
  return a.model.surface.body!.cage.bones.map((bone) => {
    const path = bone.path.map((v): Point => {
      const [x, y] = a.view.project(...v);
      return [x, y + 52];
    });
    const selected = bone.id === id,
      local = c.shapePage === 2;
    const index = Math.min(c.sectionIndex, path.length - 2);
    const [x, y] = path[local ? index : 0],
      [tx, ty] = path[local ? index + 1 : path.length - 1];
    const span = Math.hypot(tx - x, ty - y);
    const ux = span > 2 ? (tx - x) / span : 0,
      uy = span > 2 ? (ty - y) / span : 1;
    const flip = (uy < 0 ? 1 : -1) * (bone.side || 1),
      nx = -uy * flip,
      ny = ux * flip;
    const mid: Point = local ? [(x + tx) / 2, (y + ty) / 2] : path[Math.floor(path.length / 2)];
    const p = profile(b, bone.part, bone.side);
    const edit = b.parts[bone.id].links?.[index] ?? {};
    const radius = clamp(
      a.view.K * p.width * 0.005 * (local ? (edit.width ?? 100) / 100 : 1) + 9,
      24,
      110,
    );
    const grip: Point = [mid[0] + radius * nx, mid[1] + radius * ny];
    const extension = local ? Math.max(0, 21 - span * 0.5) : 0;
    const offset = local && span < 35 ? 16 : 0;
    const tip: Point = [tx + ux * extension - nx * offset, ty + uy * extension - ny * offset];
    const ring = clamp(radius + 26, 51, 86);
    const dials = selected
      ? rotations(bone.part, local).map((d, j) => {
          const theta = Math.atan2(ny, nx) + [0.8, -0.8, Math.PI][j];
          const value = local
            ? (edit[d.key as Channel] ?? 0)
            : (p[d.key as "angle" | "pitch" | "turn" | "swing"] ?? 0);
          const dx = Math.cos(theta),
            dy = Math.sin(theta);
          const x = mid[0] + dx * ring,
            y = mid[1] + dy * ring;
          const visible = x >= a.left + 18 && y >= 111 && y <= 605;
          const hit = (mx: number, my: number) => {
            if (!visible) return false;
            if (Math.hypot(mx - x, my - y) <= 12) return true;
            const px = mx - mid[0],
              py = my - mid[1],
              r = Math.hypot(px, py);
            return Math.abs(r - ring) < 8 && px * dx + py * dy >= r * Math.cos(4 * arcStep + 0.05);
          };
          return { ...d, value, theta, x, y, visible, hit };
        })
      : [];
    return {
      bone,
      path,
      span,
      ux,
      uy,
      nx,
      ny,
      mid,
      grip,
      radius,
      tip,
      dials,
      ring,
      local,
      index,
      edit,
      selected,
    };
  });
}
function distance(path: Point[], x: number, y: number) {
  let d = Infinity,
    index = 0;
  for (let i = 1; i < path.length; i++) {
    const [px, py] = path[i - 1],
      dx = path[i][0] - px,
      dy = path[i][1] - py;
    const t = clamp(((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1));
    const a = Math.hypot(px + dx * t - x, py + dy * t - y);
    if (a < d) {
      d = a;
      index = i - 1;
    }
  }
  return { d, index };
}
export function nearestSection(a: Editor, x: number, y: number) {
  const h = handles(a).find((h) => h.selected);
  return h ? distance(h.path, x, y).index : 0;
}

function focusBone(a: Editor, bone: Bone) {
  const c = a.model.camera,
    { r, u } = a.view.B;
  const p = a.characters.profile;
  // Keep the entire chain in reach, even when it curls back past the root.
  const bounds = (axis: number[]) => {
    const values = bone.path.map((v) => dot(v, axis));
    const lo = Math.min(...values),
      hi = Math.max(...values);
    return { center: (lo + hi) * 0.5, size: hi - lo };
  };
  const horizontal = bounds(r),
    vertical = bounds(u);
  const pad = Math.max(0.12, 0.012 * Math.max(p.width, p.depth));
  const unit = Math.min(a.stage * 0.68, 640 * 0.76);
  const k = Math.min(
    3.35 * unit,
    (a.stage * 0.75) / (horizontal.size + pad),
    400 / (vertical.size + pad),
  );
  c.zoom = k / unit;
  c.x = clamp((-k * horizontal.center) / a.stage, -3, 3);
  c.y = clamp(0.01 + (k * vertical.center) / 640, -3, 3);
  a.characters.portrait = false;
  a.dirty = true;
}

// Project a small rotation around each local axis once, at grab time. A
// damped solve ignores the hidden axis when looking along a bending plane.
function grabSection(a: Editor, bone: Bone, index: number, x: number, y: number) {
  const c = a.characters,
    b = a.body!,
    view = a.view;
  const { id, part, side } = bone;
  const prior = b.parts[id].links?.[index] ?? {};
  const base = view.project(...bone.path[index + 1]);
  const derivative = (key: "bend" | "sway") => {
    const value = prior[key] ?? 0;
    const step = value > 0 ? -1 : 1;
    const parts = editLink(b, part, side, false, index, { [key]: value + step });
    const changed = buildCage({ ...b, parts }).bones.find((t) => t.id === id)!;
    const p = view.project(...changed.path[index + 1]);
    return [(p[0] - base[0]) / step, (p[1] - base[1]) / step];
  };
  let axes: number[][] | undefined;
  a.active = {
    initialZoom: a.model.camera.zoom,
    visual: true,
    control: (mx, my) => {
      const dx = mx - x,
        dy = my - y;
      if (mx < a.left || my < 52 || my > 676 || (!a.model.shaping && Math.hypot(dx, dy) < 3))
        return;
      axes ??= [derivative("bend"), derivative("sway")];
      const [[ax, ay], [bx, by]] = axes;
      const u = ax * ax + ay * ay + 0.2,
        v = bx * bx + by * by + 0.2,
        w = ax * bx + ay * by;
      const det = u * v - w * w,
        alongA = dx * ax + dy * ay,
        alongB = dx * bx + dy * by;
      c.edit({
        parts: editLink(b, part, side, c.link, index, {
          bend: (prior.bend ?? 0) + (v * alongA - w * alongB) / det,
          sway: (prior.sway ?? 0) + (u * alongB - w * alongA) / det,
        }),
      });
    },
  };
}
export function beginProportion(a: Editor, x: number, y: number) {
  const c = a.characters;
  if (!c.showBones) return false;
  const all = handles(a),
    h = all.find((h) => h.selected);
  if (h) {
    const length = Math.hypot(x - h.tip[0], y - h.tip[1]) <= 10;
    const girth = Math.hypot(x - h.grip[0], y - h.grip[1]) <= 11;
    const dial = h.dials.find((d) => d.hit(x, y));
    if (length || girth || dial) {
      const b = a.body!,
        p = c.profile,
        scale = a.view.K;
      const side = h.bone.side,
        part = h.bone.part;
      const change = (mx: number, my: number) => {
        if (mx < a.left || my < 52 || my > 676) return;
        const dx = mx - x,
          dy = my - y;
        if (Math.hypot(dx, dy) < 0.3 && !a.model.shaping) return;
        if (dial) {
          const delta = -dx * Math.sin(dial.theta) + dy * Math.cos(dial.theta);
          const value = clamp(
            Math.round(dial.value + (delta * (dial.hi - dial.lo)) / 145),
            dial.lo,
            dial.hi,
          );
          c.edit({
            parts: h.local
              ? editLink(b, part, side, c.link, h.index, { [dial.key]: value })
              : proportion(
                  b,
                  part,
                  side,
                  c.link,
                  dial.key as "angle" | "pitch" | "turn" | "swing",
                  value,
                ),
          });
        } else {
          const delta = length ? dx * h.ux + dy * h.uy : dx * h.nx + dy * h.ny;
          if (h.local) {
            const ratio = 1 + delta / Math.max(32, length ? h.span : h.radius - 9);
            c.edit({
              parts: editLink(
                b,
                part,
                side,
                c.link,
                h.index,
                length
                  ? { length: (h.edit.length ?? 100) * ratio }
                  : { width: (h.edit.width ?? 100) * ratio, depth: (h.edit.depth ?? 100) * ratio },
              ),
            });
          } else {
            const v = length
              ? p.length * (1 + delta / Math.max(14, h.span))
              : p.width + (delta * 200) / scale;
            c.edit({ parts: proportion(b, part, side, c.link, length ? "length" : "girth", v) });
          }
        }
      };
      a.active = { control: change, visual: true, initialZoom: a.model.camera.zoom };
      return true;
    }
  }
  const nearest = all.map((h) => ({ h, ...distance(h.path, x, y) })).sort((a, b) => a.d - b.d)[0];
  if (!nearest || nearest.d > 10) return false;
  c.shapePage = c.shapePage === 2 || nearest.h.selected ? 2 : 0;
  c.sectionIndex = nearest.index;
  c.part = nearest.h.bone.part;
  c.side = nearest.h.bone.side || 1;
  c.group = 0;
  if (c.shapePage === 2) grabSection(a, nearest.h.bone, c.sectionIndex, x, y);
  a.scroll = 0;
  a.dirty = true;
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
    const pair = h.bone.part === c.part && c.link;
    const hit = distance(h.path, cursor.x, cursor.y);
    for (let i = 0; i < h.path.length; i++) {
      const [x, y] = h.path[i];
      const hot = cursor.inside && !a.active && hit.d < 9 && hit.index === i - 1;
      const on = (h.selected || pair) && (!h.local || i - 1 === h.index);
      const color = on ? (h.selected ? amber : "#f8dea2") : hot ? ink : "#bba5eb";
      if (i) {
        const [px, py] = h.path[i - 1];
        if (Math.min(px, x) > a.left + 4) {
          w.line(px, py, x, y, bar, on ? 7 : 4, 0.64);
          w.line(px, py, x, y, color, on ? 3.5 : 2, on || hot ? 1 : 0.75);
        }
      }
      if (x < a.left + 5) continue;
      const r = on ? 4.7 : !i || i === h.path.length - 1 ? 3.7 : h.local ? 3 : 2;
      w.ring(x, y, r + 1.4, r + 1.4, bar);
      w.ring(x, y, r, r, color, r > 2 ? 1.6 : 0);
    }
  }
  if (active) {
    const {
      grip: [gx, gy],
      mid: [x, y],
      nx,
      ny,
      path,
      tip: [tx, ty],
      ring,
      dials,
      local,
      index,
    } = active;
    if (gx > a.left + 12 && x > a.left) {
      w.line(x, y, gx, gy, bar, 4, 0.65);
      w.line(x, y, gx, gy, sea, 1.7);
      w.ring(gx, gy, 10, 10, bar);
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
      const end = path[local ? index + 1 : path.length - 1];
      if (local) w.line(end[0], end[1], tx, ty, amber, 1.8);
      w.ring(tx, ty, 9, 9, bar);
      w.ring(tx, ty, 7.5, 7.5, amber);
      w.ring(tx, ty, 3, 3, bar);
    }
    for (const d of dials) {
      if (!d.visible) continue;
      const hot = cursor.inside && d.hit(cursor.x, cursor.y);
      for (let i = -4; i < 4; i++) {
        const t = d.theta + i * arcStep;
        const ax = x + ring * Math.cos(t),
          ay = y + ring * Math.sin(t),
          bx = x + ring * Math.cos(t + arcStep),
          by = y + ring * Math.sin(t + arcStep);
        w.line(ax, ay, bx, by, bar, 5, 0.7);
        w.line(ax, ay, bx, by, d.color, 2.4);
      }
      w.ring(d.x, d.y, 10, 10, bar);
      w.ring(d.x, d.y, 8, 8, hot ? ink : d.color);
      w.text(d.label[0], d.x, d.y, 10, bar, true, 0.5);
      if (hot || (a.active?.control && a.active.visual)) {
        const sx = clamp(d.x, a.left + 53, a.width - 55),
          sy = d.y < 139 ? d.y + 24 : d.y - 23;
        w.box(sx - 47, sy - 10, 94, 20, bar, 5);
        w.text(d.label + "  " + d.value + "°", sx, sy, 11.5, d.color, true, 0.5);
      }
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
    c.sectionIndex = 0;
    c.group = 0;
    a.scroll = 0;
  };
  w.text("Proportions", x, y + 12, 14, ink, true);
  const selected = a.model.surface.body!.cage.bones.find((t) => t.id === socket(c.part, c.side));
  if (selected && c.shapePage !== 1)
    w.button(x + width - 194, y, 70, 24, "Focus", () => focusBone(a, selected), "plain", 12);
  w.check(x + width - 111, y, 111, "Show bones", c.showBones, (v) => (c.showBones = v));
  y += 33;
  y +=
    w.grid(
      x,
      y,
      width,
      28,
      ["Whole", "Sections", "Build & pose"],
      3,
      [0, 2, 1].indexOf(c.shapePage),
      (i) => {
        c.shapePage = [0, 2, 1][i];
        a.scroll = 0;
      },
    ) + 6;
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
  if (c.shapePage === 2 && base.width) {
    const count = stops[c.part].length,
      i = Math.min(count - 1, c.sectionIndex);
    const current = c.selection.links?.[i] ?? {};
    const bone = a.model.surface.body!.cage.bones.find((t) => t.id === socket(c.part, c.side))!;
    const set = (patch: Parameters<typeof editLink>[5]) =>
      c.edit({ parts: editLink(b, c.part, bone.side, c.link, i, patch) });
    const limited = a.model.surface.body!.cage.limited.includes(bone.id);
    w.text(
      labels[c.part] + "   " + (i + 1) + " / " + count + (limited ? "    Bend limited" : ""),
      x,
      y + 12,
      13,
      limited ? amber : ink,
      true,
    );
    w.button(x + width - 91, y, 91, 24, "Reset section", () => set(null), "plain", 11.5);
    y += 30;
    y += w.grid(
      x,
      y,
      width,
      25,
      stops[c.part].map((_, k) => String(k + 1)),
      Math.min(count, 5),
      i,
      (k) => {
        c.sectionIndex = k;
      },
      3,
    );
    const slider = (k: Channel, label: string) => {
      w.slider(
        x,
        y,
        width,
        label,
        current[k] ?? neutralValue(k),
        ...rangeFor(c.part, k),
        (v) => set({ [k]: v }),
        neutralValue(k) ? "%" : "\u00b0",
        true,
      );
      y += 29;
    };
    for (const d of rotations(c.part, true)) {
      w.ring(x + 3, y + 14, 3, 3, d.color);
      const old = x;
      x += 10;
      width -= 10;
      slider(d.key as Channel, d.label);
      width += 10;
      x = old;
    }
    slider("length", "Length");
    slider("width", "Width");
    slider("depth", "Depth");
    y =
      w.wrap(
        limited
          ? "Ease an earlier bend to allow more rotation."
          : "Drag to bend. Arcs rotate. Gold stretches. Mint resizes.",
        x,
        y + 11,
        width - 4,
        12,
      ) + 12;
    w.button(
      x,
      y,
      width,
      26,
      "Reset all sections here",
      () => {
        let parts = b.parts;
        for (let j = 0; j < count; j++)
          parts = editLink({ ...b, parts }, c.part, bone.side, c.link, j, null);
        c.edit({ parts });
      },
      "plain",
    );
    return y + 38;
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
    [colors[0], "Drag along a colored arc to rotate."],
  ]) {
    w.ring(x + 6, y + 7, 4, 4, color);
    w.text(hint, x + 19, y + 7, 11.9, mute);
    y += 21;
  }
  return y + 7;
}
