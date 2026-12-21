import type { List, Click } from "./ui.ts";
import { accent, mute, dim, control, ink, cyan, short, fmt, icon, rose } from "./ui.ts";
import type { Dialogs } from "./dialogs.ts";
import { component, type Point3, clamp } from "./space.ts";
import type { Session } from "./session.ts";
import type { Object3D } from "./room.ts";

export const axisColors = [rose, cyan, "#99c9ff"];
export const axes = ["X", "Y", "Z"] as const;
export type Mask = [boolean, boolean, boolean];
export const full = (): Mask => [true, true, true];
export const empty = (): Mask => [false, false, false];
export function rowItem(
  l: List,
  label: string,
  subtitle: string,
  run: Click,
  glyph: string,
  active = false,
  tint = accent,
  tip?: string,
) {
  const { w, x, y, width, ui } = l;
  if (l.visible) {
    const h = subtitle ? 46 : 37;
    const r = subtitle ? 32 : 27;
    const name = short(label, width - r - 51, 13, true);
    const detail = short(subtitle, width - r - 49, 11);
    const clipped = name !== label || subtitle !== detail;
    const hint = clipped ? [label, subtitle, tip].filter(Boolean).join("\n") : tip;
    const hot = ui.hit(x, y, width, h, run, false, hint);
    w.box(
      x,
      y,
      width,
      h,
      hot ? "#4c465e" : active ? "#433954" : control,
      8,
      0,
      hot || active ? 1 : 0.64,
    );
    if (active) w.box(x, y, width, h, tint, 8, 1, 0.4);
    w.box(x + 7, y + (h - r) * 0.5, r, r, tint, 6, 0, active ? 0.21 : 0.12);
    icon(w, glyph, x + 7 + r * 0.5, y + h * 0.5, subtitle ? 18 : 16, tint);
    const left = x + r + 16;
    w.text(name, left, y + (subtitle ? 15.7 : h * 0.5), 13, ink, true);
    if (subtitle) w.text(detail, left, y + 32, 11, active ? tint : mute);
    icon(w, active ? "check" : "right", l.right - 17, y + h * 0.5, 13, active ? tint : dim);
  }
  l.space(subtitle ? 52 : 42);
}
export function subject(
  l: List,
  s: Session,
  dialogs: Dialogs,
  label = "Character",
  current = s.subject?.id,
  onPick: (id: string) => void = (id) => s.choose(id),
  exclude?: string,
) {
  const entries = [...s.actors.values()].filter((o) => o.id !== exclude);
  const selected = entries.find((o) => o.id === current);
  if (!entries.length) {
    l.note("Add a character first.");
    return;
  }
  const options = entries.map((a) => ({
    label: a.name,
    detail: a.status + "   ·   " + a.id,
    icon: "cast",
    run: () => onPick(a.id),
    active: a === selected,
  }));
  field(l, label, selected?.name ?? "Choose…", () => dialogs.choose(label, options));
  return selected;
}
export function field(l: List, label: string, value: string, run: Click, color = accent) {
  const { w, x, y, ui, width } = l;
  const left = Math.round(width * 0.35);
  if (l.visible) {
    const hot = ui.hit(x, y, width, 31, run, false, label + "  ·  " + value);
    w.box(x + left, y, width - left, 31, hot ? "#494458" : control, 7);
    w.text(short(label, left - 4, 12.5), x + 1, y + 15, 12.5, hot ? ink : mute);
    w.text(short(value, width - left - 34, 12.5, true), x + left + 10, y + 15, 12.5, color, true);
    icon(w, "down", l.right - 15, y + 15.5, 13, mute);
  }
  l.space(37);
}
export function masks(l: List, label: string, v: Mask, set: (n: Mask) => void) {
  const { w, ui, x, y, width } = l;
  if (l.visible) {
    const start = width * 0.38;
    w.text(label, x + 1, y + 14, 12, mute);
    const size = (width - start + 4) / 3;
    axes.forEach((axis, k) => {
      const left = x + start + k * size;
      const hot = ui.hit(
        left,
        y,
        size - 4,
        28,
        () => {
          const newMask: Mask = [...v];
          newMask[k] = !v[k];
          set(newMask);
        },
        false,
        (v[k] ? "Release " : "Lock ") + axis,
      );
      w.box(
        left,
        y,
        size - 4,
        28,
        v[k] ? axisColors[k] : control,
        6,
        0,
        v[k] ? (hot ? 0.38 : 0.2) : hot ? 1 : 0.66,
      );
      w.text(axis, left + size * 0.5 - 2, y + 14, 12, v[k] ? axisColors[k] : dim, true, 0.5);
    });
  }
  l.space(34);
}
// Drag a value horizontally. Shift gives finer control, Ctrl snaps to tenths.
// Double-sided sliders can waste most of their track near zero, so these
// controls are relative. A click without a drag opens direct numeric input.
export function vector(
  l: List,
  dialogs: Dialogs,
  label: string,
  v: Point3,
  set: (n: Point3) => void,
  unit = "m",
  scale = 0.005,
  lo = -500,
  hi = 500,
  reset: number | (() => void) = 0,
) {
  const { w, x, y, ui, width } = l;
  if (l.visible) {
    const step = (width + 5) / 3,
      i = ui.input;
    if (label) {
      w.text(label, x + 1, y + 9, 12.2, mute);
      ui.symbol(
        l.right - 22,
        y - 1,
        22,
        20,
        "reset",
        () => (typeof reset === "function" ? reset() : set([reset, reset, reset])),
        "Reset " + label,
        false,
        13,
      );
    }
    const top = y + (label ? 22 : 0);
    axes.forEach((axis, k) => {
      const left = x + step * k,
        initial = i.p.x,
        c = axisColors[k];
      const push = (value: number) => set(component(v, k, +clamp(value, lo, hi).toFixed(5)));
      let moved = false;
      const hot = ui.hit(
        left,
        top,
        step - 5,
        30,
        (px) => {
          const dx = px - initial;
          if (Math.abs(dx) >= 2) moved = true;
          if (moved) {
            const f = (i.shift ? 0.1 : i.ctrl ? 5 : 1) * scale;
            const value = v[k] + dx * f;
            const snapped = i.ctrl ? Math.round(value / (scale * 20)) * scale * 20 : value;
            push(snapped);
          } else if (!i.held)
            dialogs.name(
              (label || "Value") + " · " + axis,
              fmt(v[k], 5),
              "Apply",
              (s) => {
                const n = Number(s);
                if (!Number.isFinite(n) || n < lo || n > hi)
                  throw Error("Enter a value between " + lo + " and " + hi);
                push(n);
              },
              unit ? "Units in " + unit + "    ·    " + lo + " to " + hi : lo + " to " + hi,
              17,
              /[^\d.-]/g,
            );
        },
        true,
        "Drag to adjust · Shift for fine control · Click to type",
      );
      w.box(left, top, step - 5, 30, hot ? "#50485f" : control, 6);
      w.text(axis, left + 8, top + 15, 11, c, true);
      const value = fmt(v[k], Math.abs(v[k]) >= 10 ? 1 : 3) + (unit === "°" ? unit : "");
      w.text(
        short(value, step - 31, 11.8),
        left + step - 13,
        top + 15,
        11.8,
        hot ? ink : mute,
        false,
        1,
      );
    });
  }
  l.space(label ? 58 : 36);
}
export const palette = [
  "#fcf8f6",
  "#7d819c",
  "#272438",
  "#b99df2",
  "#ce79ba",
  "#ef7081",
  "#eb9958",
  "#fbd364",
  "#b3de83",
  "#65dcb0",
  "#56b9cf",
  "#718edf",
];
export function swatches(
  l: List,
  dialogs: Dialogs,
  label: string,
  hex: string,
  set: (color: string) => void,
) {
  const { w, x, y, width, ui } = l;
  if (l.visible) {
    w.text(label, x + 1, y + 12, 12, mute);
    ui.button(
      l.right - 78,
      y - 2,
      78,
      25,
      hex,
      () =>
        dialogs.name(
          "Custom color",
          hex.slice(1),
          "Apply",
          (value) => {
            if (!/^[a-f0-9]{6}$/i.test(value)) throw Error("Use a six digit hex color");
            set("#" + value.toLowerCase());
          },
          "Six digit hex color",
          6,
          /[^a-f0-9]/gi,
        ),
      "",
      12,
      "Type a hex color",
    );
    const step = width / palette.length;
    palette.forEach((rgb, j) => {
      const cx = x + (j + 0.5) * step,
        cy = y + 42;
      const hot = ui.hit(cx - step / 2, cy - 12, step, 25, () => set(rgb), false, rgb);
      const r = step * 0.414;
      w.ring(cx, cy, r, r, rgb);
      if (hot || hex.toLowerCase() === rgb) w.ring(cx, cy, r + 1.3, r + 1.3, ink, 1.5);
    });
  }
  l.space(62);
}
export function rename(dialogs: Dialogs, s: Session, o: Object3D) {
  dialogs.name(
    "Rename " + (o.kind === "actor" ? "character" : "object"),
    o.name,
    "Rename",
    (v) => s.edit("rename", () => (o.name = v)),
    "",
    64,
    /[\x00-\x1f]/g,
  );
}
export function boneName(k: string) {
  const [joint, n] = k.split(".");
  const side = /[LR]$/.exec(joint)?.[0];
  const base = side ? joint.slice(0, -1) : joint;
  const words: Record<string, string> = {
    arm: "Upper arm",
    forearm: "Forearm",
    foot: "Foot",
    shin: "Shin",
    thigh: "Thigh",
    hand: "Hand",
    hips: "Hips",
    tail: "Tail",
    chest: "Chest",
    neck: "Neck",
    head: "Head",
    waist: "Waist",
  };
  return (
    (side ? (side === "L" ? "Left " : "Right ") : "") + (words[base] ?? base) + (n ? " " + n : "")
  );
}
