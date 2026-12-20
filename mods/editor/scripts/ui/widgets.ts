import type { Painter } from "./paint.ts";
import type { Editor } from "../editor/Editor.ts";
import { measure, ink, mute, accent, mint, bar, control, edge } from "./paint.ts";
import { radiusAt, radiusLabel, radiusStep, radiusSteps } from "../model/brush.ts";
import { clamp } from "../math.ts";

export function widgets(a: Editor, paint: Painter) {
  const { box, text, line, ring } = paint;
  a.hits = [];
  const p = a.pointer;
  let lower = 0,
    upper = 720;
  function bounds(y = 0, end = 720) {
    lower = y;
    upper = end;
    paint.clip(0, y, a.width, end - y);
  }
  function hit(
    x: number,
    y: number,
    w: number,
    h: number,
    run: (x: number, y: number) => void,
    drag = false,
    visual = false,
  ) {
    const top = Math.max(lower, y),
      bottom = Math.min(upper, y + h);
    if (top >= bottom) return false;
    a.hits.push({ x, y: top, w, h: bottom - top, run, drag, visual });
    return p.inside && p.x >= x && p.x < x + w && p.y >= top && p.y < bottom;
  }
  function button(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string | ((x: number, y: number, color: string) => void),
    run: (() => void) | null,
    style = "",
    size = 12,
  ) {
    const enabled = !!run;
    const hover = enabled && hit(x, y, w, h, run);
    const on = style === "on",
      solid = style === "solid";
    const bg = solid ? (hover ? "#eadfff" : accent) : on ? "#736195" : hover ? "#635a78" : control;
    if (style !== "plain" || hover)
      box(x, y, w, h, bg, 6, 0, solid ? 1 : on ? 0.54 : hover ? 0.68 : 0.72);
    if (on) box(x, y, w, h, accent, 6, 1, 0.58);
    const color = !enabled
      ? "#85808f"
      : solid
        ? "#261933"
        : on
          ? accent
          : style === "plain" && !hover
            ? mute
            : ink;
    if (typeof label === "string") text(label, x + w / 2, y + h / 2, size, color, solid || on, 0.5);
    else label(x + w / 2, y + h / 2, color);
  }
  function grid(
    x: number,
    y: number,
    w: number,
    h: number,
    labels: readonly string[],
    cols: number,
    selected: number,
    change: (i: number) => void,
    gap = 5,
  ) {
    const bw = (w - gap * (cols - 1)) / cols;
    for (const [i, s] of labels.entries()) {
      button(
        x + (i % cols) * (bw + gap),
        y + Math.floor(i / cols) * (h + gap),
        bw,
        h,
        s,
        () => change(i),
        i === selected ? "on" : "",
        12,
      );
    }
    return Math.ceil(labels.length / cols) * (h + gap);
  }
  function slider(
    x: number,
    y: number,
    w: number,
    title: string,
    n: number,
    min: number,
    max: number,
    change: (v: number) => void,
    unit = "%",
    visual = false,
    label?: string | null,
  ) {
    text(title, x, y + 14, 12.5);
    const ox = x + 97,
      len = w - 151;
    const f = clamp((n - min) / Math.max(1, max - min));
    const hot = hit(
      ox - 6,
      y,
      len + 12,
      28,
      (mx) => change(Math.round(min + clamp((mx - ox) / len) * (max - min))),
      true,
      visual,
    );
    box(ox, y + 12.5, len, 3, "#666171", 1.5, 0, 0.72);
    paint.gradient(ox, y + 12.5, len * f, 3, "#9069e3", accent, 0.82, 1, 1.5);
    ring(ox + len * f, y + 14, hot ? 10 : 8, 8, accent, 0, hot ? 0.18 : 0.08);
    ring(ox + len * f, y + 14, hot ? 6.5 : 5.5, 5, hot ? ink : accent);
    text(label ?? Math.round(n) + unit, x + w, y + 14, 12, mute, false, 1);
  }
  function check(
    x: number,
    y: number,
    w: number,
    title: string,
    on: boolean,
    change: (v: boolean) => void,
  ) {
    const hot = hit(x, y, w, 24, () => change(!on));
    box(x, y + 5, 14, 14, on ? mint : hot ? ink : "#878296", 4, on ? 0 : 1);
    if (on) {
      line(x + 3, y + 12, x + 6, y + 15, bar);
      line(x + 6, y + 15, x + 11, y + 9, bar);
    }
    text(title, x + 20, y + 12, 11.8, on || hot ? ink : mute);
  }
  function wrap(str: string, x: number, y: number, w: number, font = 12, color = mute) {
    let line = "";
    for (const word of str.split(" ")) {
      if (line && measure(line + " " + word, font) > w) {
        text(line, x, y, font, color);
        line = "";
        y += font + 5;
      }
      line += (line ? " " : "") + word;
    }
    text(line, x, y, font, color);
    return y + font + 5;
  }
  function color(
    x: number,
    y: number,
    w: number,
    label: string,
    value: string,
    change: (v: string) => void,
  ) {
    text(label, x, y + 15, 12.5);
    const hot = hit(x + w - 125, y, 125, 30, () =>
      a.modal("Color", { value: value.slice(1), input: true, select: true, change }),
    );
    box(x + w - 125, y + 2, 125, 26, hot ? edge : control, 5);
    box(x + w - 119, y + 6, 32, 18, value, 3);
    text(value.toUpperCase(), x + w - 47, y + 15, 12, ink, false, 0.5);
  }
  function radius(x: number, y: number, width: number, b: { size: number }) {
    slider(
      x,
      y,
      width,
      "Radius",
      radiusStep(b.size),
      0,
      radiusSteps,
      (v) => (b.size = radiusAt(v)),
      "",
      false,
      radiusLabel(b.size),
    );
  }
  function falloffControl(x: number, y: number, width: number, b: { hard?: number }) {
    slider(x, y, width, "Inner radius", b.hard ?? 25, 0, 100, (v) => (b.hard = v));
    return (
      wrap(
        "Full strength inside the inner ring. The outer edge fades to zero.",
        x,
        y + 39,
        width - 4,
        11.5,
      ) + 3
    );
  }
  return {
    ...paint,
    radius,
    falloffControl,
    hit,
    bounds,
    button,
    check,
    grid,
    slider,
    wrap,
    color,
  };
}

export type Widgets = ReturnType<typeof widgets>;
