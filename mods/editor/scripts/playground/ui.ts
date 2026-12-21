import { type Field, type Settings } from "@mods/playground";
import {
  measure,
  ink,
  mute,
  accent,
  paper,
  bar,
  edge,
  control,
  type Painter,
} from "../ui/paint.ts";
import { icon } from "../ui/icons.ts";
import { clamp } from "../math.ts";
import type { Controls } from "./input.ts";
export { ink, mute, accent, paper, bar, edge, control, measure, icon };
export const cyan = "#8be7d4",
  rose = "#ff9eac",
  honey = "#ffd299",
  dim = "#9691a7",
  deep = "#171522";
export type Click = () => void;
type Action = (x: number, y: number) => void;
type Style = "" | "accent" | "on" | "muted" | "danger" | "clear" | "go";
export const short = (s: string, width: number, size = 13, bold = false) => {
  if (measure(s, size, bold) <= width) return s;
  let remaining = width - measure("…", size, bold);
  let result = "";
  for (const ch of s) {
    remaining -= measure(ch, size, bold);
    if (remaining < 0) break;
    result += ch;
  }
  return result + "…";
};
export function wrapText(text: string, width: number, size = 12) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if (!word) continue;
      if (line && measure(line + " " + word, size) > width) {
        lines.push(line);
        line = "";
      }
      if (measure(word, size) > width) {
        for (const letter of word) {
          if (line && measure(line + letter, size) > width) {
            lines.push(line);
            line = "";
          }
          line += letter;
        }
      } else line += (line ? " " : "") + word;
    }
    if (line) lines.push(line);
  }
  return lines;
}
export const fmt = (n: number, digits = 2) => Number(n.toFixed(digits)).toString();
export function ribbon(w: Painter, x: number, y: number, s: number) {
  const blade = (dx: number, fill: string) =>
    w.polygons(
      x + s * dx,
      y,
      s * 0.64,
      s * 0.62,
      [
        [
          [0, 1],
          [0.6, 0],
          [1, 0],
          [0.4, 1],
        ],
      ],
      fill,
    );
  blade(0, ink);
  blade(0.41, accent);
}
export function chevron(w: Painter, x: number, y: number, color = ink, size = 6) {
  w.line(x - size / 2, y - size, x + size / 2, y, color, 1.7);
  w.line(x + size / 2, y, x - size / 2, y + size, color, 1.7);
}
export function triangle(w: Painter, x: number, y: number, r: number, c: string) {
  w.polygons(
    x - r * 0.8,
    y - r,
    r * 1.65,
    r * 2,
    [
      [
        [0, 0],
        [1, 0.5],
        [0, 1],
      ],
    ],
    c,
  );
}
type Hit = { action: Action; drag: boolean };
export class UI {
  private candidate?: Hit;
  private active?: Action;
  private lower = 0;
  private upper = 720;
  private hint?: string;
  private scrolls = new Map<string, { scroll: number; max: number }>();
  blocked = false;
  locked = false;
  constructor(
    readonly w: Painter,
    readonly input: Controls,
  ) {}
  get width() {
    return this.input.width;
  }
  begin() {
    const i = this.input;
    this.w.start(i.width, i.scale, i.fit);
    this.lower = 0;
    this.upper = 720;
    this.hint = undefined;
    this.candidate = undefined;
    this.blocked = !!this.active;
    this.locked = false;
  }
  reset() {
    this.candidate = undefined;
    this.active = undefined;
    this.blocked = false;
    this.hint = undefined;
  }
  clip(top = 0, bottom = 720) {
    this.lower = top;
    this.upper = bottom;
    this.w.clip(0, top, this.width, bottom - top);
  }
  contains(x: number, y: number, width: number, h: number) {
    const p = this.input.p;
    return (
      !this.locked &&
      p.inside &&
      p.x >= x &&
      p.x < x + width &&
      p.y >= Math.max(y, this.lower) &&
      p.y < Math.min(this.upper, y + h)
    );
  }
  block(x: number, y: number, width: number, h: number) {
    if (this.contains(x, y, width, h)) {
      this.blocked = true;
      this.candidate = undefined;
      this.hint = undefined;
    }
  }
  help(x: number, y: number, width: number, h: number, text: string) {
    if (this.contains(x, y, width, h)) this.hint = text;
  }
  modal() {
    this.clip();
    this.locked = false;
    this.blocked = true;
    // Drop hits from the page behind the dialog. A slider pressed inside
    // the dialog owns the pointer through release, even beyond its bounds.
    this.candidate = undefined;
    this.hint = undefined;
  }
  hit(x: number, y: number, width: number, h: number, action: Action, drag = false, tip?: string) {
    const over = this.contains(x, y, width, h);
    if (over) {
      this.blocked = true;
      this.candidate = { action, drag };
      this.hint = tip;
    }
    return over;
  }
  button(
    x: number,
    y: number,
    width: number,
    h: number,
    label: string,
    run: Click | null,
    style: Style = "",
    size = 12,
    tip?: string,
  ) {
    const { w } = this;
    const truncated = measure(label, size, true) > width - 11;
    const hint = truncated ? (tip && tip !== label ? label + "\n" + tip : label) : tip;
    const hot = !!run && this.hit(x, y, width, h, run, false, hint);
    if (!run && hint && this.contains(x, y, width, h)) this.hint = hint;
    const solid = style === "accent" || style === "go",
      on = style === "on";
    const fill = solid
      ? style === "go"
        ? cyan
        : accent
      : on
        ? "#67557e"
        : style === "danger"
          ? "#662e43"
          : control;
    if (style !== "clear" || hot)
      w.box(
        x,
        y,
        width,
        h,
        hot ? (solid ? ink : "#625675") : fill,
        7,
        0,
        run ? (style === "muted" ? 0.48 : solid ? 1 : 0.87) : 0.36,
      );
    if (on) w.box(x, y, width, h, accent, 7, 1, 0.43);
    w.text(
      short(label, width - 11, size, solid || on),
      x + width / 2,
      y + h / 2 - 0.6,
      size,
      !run
        ? dim
        : solid
          ? deep
          : style === "danger"
            ? rose
            : on
              ? "#f0e2ff"
              : style === "clear" && !hot
                ? mute
                : ink,
      solid || on,
      0.5,
    );
    return hot;
  }
  symbol(
    x: number,
    y: number,
    width: number,
    h: number,
    name: string,
    run: Click | null,
    tip: string,
    lit = false,
    size = 17,
  ) {
    const hot = !!run && this.hit(x, y, width, h, run, false, tip);
    if (lit || hot) this.w.box(x, y, width, h, lit ? accent : "#777286", 7, 0, lit ? 0.2 : 0.28);
    icon(this.w, name, x + width / 2, y + h / 2, size, run ? (lit || hot ? accent : ink) : dim);
    return hot;
  }
  badge(x: number, y: number, label: string, color = accent) {
    const size = measure(label, 11, true) + 18;
    this.w.box(x, y - 10, size, 20, color, 6, 0, 0.13);
    this.w.text(label, x + size * 0.5, y - 0.4, 11, color, true, 0.5);
    return size;
  }
  list(key: string, x: number, top: number, width: number, bottom: number) {
    const state = this.scrolls.get(key) ?? { scroll: 0, max: 0 };
    this.scrolls.set(key, state);
    if (this.contains(x - 10, top, width + 26, bottom - top)) {
      this.blocked = true;
      state.scroll = clamp(state.scroll - this.input.wheel * 34, 0, state.max);
    }
    this.clip(top, bottom);
    return new List(this, x, top, width, bottom, state);
  }
  scroll(key: string, value = 0) {
    this.scrolls.set(key, { scroll: value, max: value });
  }
  finish() {
    const { w, input: i } = this;
    if (this.hint?.trim() && !this.active) {
      const lines = wrapText(this.hint, Math.min(390, this.width - 52), 12);
      const size = Math.min(
        Math.max(...lines.map((line) => measure(line, 12))) + 24,
        this.width - 12,
      );
      const height = 12 + 17 * lines.length;
      const x = clamp(i.p.x + 12, 6, this.width - 6 - size);
      const y = clamp(i.p.y + 19 + height > 714 ? i.p.y - height - 9 : i.p.y + 19, 6, 714 - height);
      this.clip();
      w.box(x, y, size, height, "#0f0d17", 7, 0, 0.98);
      w.box(x, y, size, height, accent, 7, 1, 0.34);
      lines.forEach((v, k) => w.text(v, x + 12, y + 14 + 17 * k, 12, ink));
    }
    w.finish();
    if (this.active) {
      const drag = this.active;
      if (!i.held || !i.focused) this.active = undefined;
      if (i.held || (i.released && i.p.inside)) drag(i.p.x, i.p.y);
    } else if (i.pressed && this.candidate) {
      const { action, drag } = this.candidate;
      if (drag) this.active = action;
      action(i.p.x, i.p.y);
    }
  }
}
export class List {
  y: number;
  constructor(
    public ui: UI,
    public x: number,
    readonly top: number,
    public width: number,
    readonly bottom: number,
    private state: { scroll: number; max: number },
  ) {
    this.y = top - state.scroll + 5;
  }
  get w() {
    return this.ui.w;
  }
  get right() {
    return this.x + this.width;
  }
  get visible() {
    return this.y >= this.top - 90 && this.y < this.bottom + 12;
  }
  space(h = 8) {
    const y = this.y;
    this.y += h;
    return y;
  }
  header(label: string, value = "", color = accent) {
    if (this.visible) {
      this.w.text(label, this.x + 1, this.y + 14, 13.5, color, true);
      if (value) this.w.text(value, this.right - 1, this.y + 14, 11.5, mute, false, 1);
    }
    this.y += 31;
  }
  rule() {
    this.w.box(this.x, this.y + 7, this.width, 1, ink, 0, 0, 0.1);
    this.y += 16;
  }
  note(text: string, color = mute, size = 12) {
    for (const line of wrapText(text, this.width - 5, size)) {
      if (this.visible) this.w.text(line, this.x + 1, this.y + 8, size, color);
      this.y += size + 5;
    }
    this.y += 5;
  }
  button(label: string, run: Click | null, style: Style = "", height = 32, tip?: string) {
    if (this.visible)
      this.ui.button(this.x, this.y, this.width, height, label, run, style, 12.5, tip);
    this.y += height + 6;
  }
  row(items: [string, Click | null, Style?, string?][], h = 30) {
    const span = (this.width + 5) / items.length;
    if (this.visible)
      items.forEach(([label, run, style, tip], i) =>
        this.ui.button(this.x + span * i, this.y, span - 5, h, label, run, style, 12, tip),
      );
    this.y += h + 6;
  }
  options<T extends string>(
    labels: readonly T[],
    current: T,
    set: (v: T) => void,
    cols = 3,
    describe: (s: T) => string = (s) => s,
  ) {
    for (let i = 0; i < labels.length; i += cols) {
      const chunk = labels.slice(i, i + cols);
      this.row(
        chunk.map((v) => [describe(v), () => set(v), v === current ? "on" : "", describe(v)]),
        28,
      );
    }
  }
  select<T>(
    label: string,
    values: readonly T[],
    current: T,
    update: (value: T) => void,
    describe: (v: T) => string = String,
  ) {
    const { ui, x, y, width, w } = this,
      at = values.indexOf(current);
    if (this.visible) {
      const shift = (d: number) => {
        if (values.length) update(values[(Math.max(0, at) + d + values.length) % values.length]);
      };
      const value = at < 0 ? "—" : describe(current);
      const a = Math.min(width * 0.44, measure(label, 12) + 12);
      if (label) w.text(short(label, a - 8, 12), x + 1, y + 14, 12, mute);
      w.box(x + a, y, width - a, 29, control, 6, 0, 0.72);
      ui.symbol(x + a, y, 26, 29, "left", values.length > 1 ? () => shift(-1) : null, "Previous");
      ui.symbol(
        this.right - 26,
        y,
        26,
        29,
        "right",
        values.length > 1 ? () => shift(1) : null,
        "Next",
      );
      const hot = ui.hit(x + a + 26, y, width - a - 52, 29, () => shift(1), false, value);
      w.text(
        short(value, width - a - 52, 12),
        x + (a + width) * 0.5,
        y + 14,
        12,
        hot ? accent : ink,
        false,
        0.5,
      );
    }
    this.y += 35;
  }
  toggle(label: string, on: boolean, set: (b: boolean) => void, tip?: string) {
    const { x, y, width, w } = this;
    if (this.visible) {
      const hot = this.ui.hit(
        x,
        y,
        width,
        29,
        () => set(!on),
        false,
        tip ?? (measure(label, 12.5) > width - 47 ? label : undefined),
      );
      w.text(short(label, width - 47, 12.5), x + 1, y + 14, 12.5, hot ? accent : ink);
      w.box(this.right - 34, y + 5, 34, 18, on ? accent : hot ? "#75698a" : edge, 10);
      w.ring(this.right - (on ? 9 : 25), y + 14, 6, 6, on ? bar : ink);
    }
    this.y += 31;
  }
  slider(
    label: string,
    value: number,
    lo: number,
    hi: number,
    step: number,
    set: (n: number) => void,
    suffix = "",
  ) {
    const { x, y, width, w } = this;
    if (this.visible) {
      const a = x + 4,
        b = width - 8;
      const drag = (px: number) =>
        set(
          +clamp(
            lo + Math.round((clamp((px - a) / b, 0, 1) * (hi - lo)) / step) * step,
            lo,
            hi,
          ).toFixed(5),
        );
      const valueText = fmt(value, step < 0.01 ? 3 : 2) + suffix;
      const shown = short(label, width - measure(valueText, 12.5, true) - 12, 12.5);
      const hot = this.ui.hit(x, y, width, 39, drag, true, shown !== label ? label : undefined);
      const n = b * clamp((value - lo) / (hi - lo || 1), 0, 1);
      w.text(shown, x + 1, y + 9, 12.5, hot ? accent : mute);
      w.text(valueText, this.right - 1, y + 9, 12.5, ink, true, 1);
      w.box(a, y + 27, b, 3.5, control, 2);
      w.box(a, y + 27, n, 3.5, hot ? ink : accent, 2);
      w.ring(a + n, y + 28.75, hot ? 6 : 5, 5, accent);
    }
    this.y += 44;
  }
  fields(fields: Field[] | undefined, state: Settings, change: () => void) {
    for (const f of fields ?? []) {
      const set = (v: boolean | number | string) => {
        state[f.key] = v;
        change();
      };
      if ("min" in f)
        this.slider(
          f.name,
          Number(state[f.key]),
          f.min,
          f.max,
          f.step ?? (f.max - f.min) / 100,
          set,
        );
      else if ("options" in f) this.select(f.name, f.options, String(state[f.key]), set);
      else this.toggle(f.name, !!state[f.key], set);
    }
  }
  finish() {
    const { ui, x, width, w, bottom, top, state: s } = this;
    const h = bottom - top;
    s.max = Math.max(0, this.y + s.scroll + 6 - bottom);
    s.scroll = clamp(s.scroll, 0, s.max);
    if (s.max) {
      const thumb = Math.max(28, (h * h) / (s.max + h)),
        range = h - thumb;
      const bar = top + (s.scroll / s.max) * range;
      const hot = ui.hit(
        x + width + 1,
        top,
        12,
        h,
        (_, y) => (s.scroll = clamp(((y - top - thumb * 0.5) * s.max) / range, 0, s.max)),
        true,
      );
      w.box(x + width + 7, top, 3, h, ink, 2, 0, 0.06);
      w.box(
        x + width + (hot ? 5 : 6),
        bar,
        hot ? 6 : 4,
        thumb,
        hot ? accent : mute,
        3,
        0,
        hot ? 0.94 : 0.53,
      );
    }
    ui.clip();
  }
}
