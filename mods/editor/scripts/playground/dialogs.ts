import { Window } from "@whatever-engine/api";
import {
  type UI,
  type Click,
  ink,
  mute,
  bar,
  accent,
  short,
  measure,
  icon,
  control,
  honey,
  cyan,
  rose,
} from "./ui.ts";
import { popup } from "./menu.ts";
import { clamp } from "./space.ts";
import type { Preferences } from "./preferences.ts";

export type Choice = {
  label: string;
  detail?: string;
  key?: string;
  icon?: string;
  color?: string;
  group?: string;
  run: Click;
  active?: boolean;
};
type Ask = { kind: "ask"; title: string; note: string; action: string; yes: Click };
type Naming = {
  kind: "name";
  title: string;
  note: string;
  action: string;
  apply: (value: string) => void;
  select: boolean;
  limit: number;
  pattern?: RegExp;
};
type Picker = {
  kind: "list";
  title: string;
  items: Choice[];
  index: number;
  focus: boolean;
  fav: boolean;
  group: string;
  grouping: boolean;
  select: boolean;
};
type Dialog = Ask | Naming | Picker;
const shade = "#090813";
export const cleanName = (s: string) =>
  s
    .replace(/[^A-Za-z0-9 _-]/g, "")
    .trim()
    .slice(0, 40);
export class Dialogs {
  active?: Dialog;
  text = "";
  private notice = "";
  private scrollKey = "options";
  private reset = false;
  constructor(
    readonly prefs: Preferences,
    readonly interrupt: () => void,
  ) {}
  get visible() {
    return !!this.active;
  }
  private start(form: Dialog, text = "") {
    this.interrupt();
    this.active = form;
    this.notice = "";
    this.text = text;
    this.reset = true;
    Window.setInputMode(form.kind === "ask" ? "pointer" : "text");
  }
  close = () => {
    this.active = undefined;
    this.notice = "";
    Window.setInputMode("pointer");
  };
  ask(title: string, note: string, action: string, yes: Click) {
    this.start({ kind: "ask", title, note, action, yes });
  }
  name(
    title: string,
    value: string,
    action: string,
    apply: (v: string) => void,
    note = "",
    limit = 40,
    pattern?: RegExp,
  ) {
    this.start({ kind: "name", title, action, apply, note, limit, pattern, select: true }, value);
  }
  choose(title: string, items: Choice[], grouping = false) {
    this.start({
      kind: "list",
      title,
      items,
      index: 0,
      focus: false,
      group: "All",
      grouping,
      fav: false,
      select: false,
    });
  }
  private input(ui: UI, d: Naming | Picker) {
    const i = ui.input;
    let value = this.text;
    if (i.ctrl && i.edge("KeyA")) d.select = true;
    if (i.edge("Backspace") || i.edge("Delete")) {
      value = d.select ? "" : value.slice(0, -1);
      d.select = false;
    }
    const typed = (i.p.text ?? "").replace(
      d.kind === "list" ? /[\x00-\x1f]/g : (d.pattern ?? /[^A-Za-z0-9 _-]/g),
      "",
    );
    if (typed && !i.ctrl) {
      value = (d.select ? "" : value) + typed;
      d.select = false;
    }
    value = value.slice(0, d.kind === "list" ? 72 : d.limit);
    if (value !== this.text) {
      this.text = value;
      this.notice = "";
      if (d.kind === "list") {
        d.index = 0;
        d.focus = false;
        this.reset = true;
      }
    }
  }
  private entry(ui: UI, d: Naming | Picker, x: number, y: number, width: number) {
    const w = ui.w;
    const search = d.kind === "list";
    w.box(x, y, width, 41, control, 9, 0, 0.92);
    w.box(x, y, width, 41, accent, 9, 1.3, 0.73);
    if (search) icon(w, "search", x + 20, y + 20, 17, mute);
    const px = x + (search ? 40 : 14),
      t = short(this.text, x + width - px - 35, 15),
      n = measure(t, 15);
    if (d.select && t) w.box(px - 3, y + 8, n + 7, 25, accent, 4, 0, 0.31);
    if (!t && search) w.text("Search by name, type or pack", px, y + 20, 14, mute);
    else w.text(t, px, y + 20, 15, ink);
    if (!d.select) w.box(px + n + 1, y + 10, 1.6, 20, accent, 1);
    ui.hit(x, y, width - 36, 41, () => (d.select = false));
    if (t)
      ui.symbol(
        x + width - 36,
        y + 3,
        32,
        34,
        "close",
        () => {
          this.text = "";
          d.select = false;
          this.reset = true;
        },
        "Clear",
      );
  }
  private named(ui: UI, d: Naming) {
    const { w } = ui,
      x = ui.width * 0.5 - 222,
      y = 257;
    w.box(x, y, 444, 206, bar, 16);
    w.box(x, y, 444, 206, ink, 16, 1, 0.12);
    w.text(short(d.title, 382, 21, true), x + 27, y + 35, 21, ink, true);
    this.entry(ui, d, x + 26, y + 63, 392);
    const value = this.text.trim();
    const save = () => {
      if (!value) return;
      this.close();
      try {
        d.apply(value);
      } catch (e) {
        this.start(d, value);
        this.notice = e instanceof Error ? e.message : String(e);
      }
    };
    w.text(
      short(this.notice || d.note || "Enter to confirm, Esc to cancel", 392, 12),
      x + 27,
      y + 125,
      12,
      this.notice ? rose : mute,
    );
    ui.button(x + 165, y + 150, 113, 35, "Cancel", this.close, "clear", 13);
    ui.button(x + 286, y + 150, 132, 35, d.action, value ? save : null, "accent", 13);
    if (ui.input.edge("Enter") || ui.input.edge("NumpadEnter")) save();
  }
  private picker(ui: UI, d: Picker) {
    const { w, input: i } = ui,
      width = Math.min(616, ui.width - 84),
      x = (ui.width - width) / 2,
      y = 63;
    const favs = this.prefs.favorites;
    const favorite = (key?: string) => !!key && favs.includes(key);
    const terms = this.text.toLowerCase().trim().split(/\s+/);
    const entries = d.items.filter((item) => {
      if (d.fav && !favorite(item.key)) return false;
      if (d.group !== "All" && item.group !== d.group) return false;
      const t = (
        item.label +
        " " +
        (item.detail ?? "") +
        " " +
        (item.group ?? "") +
        " " +
        (item.key ?? "")
      ).toLowerCase();
      return terms.every((q) => t.includes(q));
    });
    const stars = d.items.some((a) => a.key);
    const buttons = d.grouping
      ? ([...new Set(d.items.map((a) => a.group).filter(Boolean))] as string[])
      : [];
    const head = y + 64,
      top = head + (buttons.length ? 98 : 56);
    const bottom = 605,
      h = 51;
    w.box(x, y, width, 594, bar, 18);
    w.box(x, y, width, 594, ink, 18, 1, 0.13);
    w.text(short(d.title, width - 146, 23, true), x + 26, y + 34, 23, ink, true);
    w.text(String(entries.length), x + width - 69, y + 35, 13, accent, true, 1);
    ui.symbol(x + width - 56, y + 16, 35, 35, "close", this.close, "Cancel");
    this.entry(ui, d, x + 24, head, width - (stars ? 99 : 48));
    if (stars)
      ui.symbol(
        x + width - 64,
        head,
        40,
        41,
        "star",
        () => {
          d.fav = !d.fav;
          d.index = 0;
          this.reset = true;
        },
        "Show favorites",
        d.fav,
        20,
      );
    if (buttons.length) {
      const labels = ["All", ...buttons];
      const span = (width - 42) / labels.length;
      labels.forEach((v, n) =>
        ui.button(
          x + 24 + span * n,
          head + 52,
          span - 6,
          29,
          v,
          () => {
            d.group = v;
            d.index = 0;
            this.reset = true;
          },
          d.group === v ? "on" : "clear",
          11.5,
          v,
        ),
      );
    }
    const delta = Number(i.edge("ArrowDown")) - Number(i.edge("ArrowUp"));
    if (delta) {
      d.focus = true;
      d.index = clamp(d.index + delta, 0, Math.max(0, entries.length - 1));
      this.reset = true;
    }
    if (this.reset) {
      ui.scroll(this.scrollKey, Math.max(0, h * (d.index - 3)));
      this.reset = false;
    }
    const pick = (v: Choice) => {
      this.close();
      v.run();
    };
    const l = ui.list(this.scrollKey, x + 23, top, width - 53, bottom);
    if (!entries.length) {
      w.text(
        d.fav ? "No matching favorites" : "No matches",
        ui.width * 0.5,
        top + 95,
        16,
        mute,
        true,
        0.5,
      );
      if (d.fav)
        w.text(
          "Click a star in the full list to save an item.",
          ui.width * 0.5,
          top + 123,
          13,
          mute,
          false,
          0.5,
        );
    }
    for (const [j, item] of entries.entries()) {
      if (!l.visible) {
        l.space(h);
        continue;
      }
      const p = l.space(h),
        left = l.x;
      const label = short(item.label, l.width - 125, 14, true);
      const detail = item.detail && short(item.detail, l.width - 117, 11.5);
      const tip =
        label !== item.label || detail !== item.detail
          ? [item.label, item.detail].filter(Boolean).join("\n")
          : undefined;
      const hot = ui.hit(left, p, l.width, 46, () => pick(item), false, tip);
      const key = item.key;
      const chosen = (d.focus || !!this.text) && d.index === j;
      if (hot || chosen || item.active)
        w.box(left, p, l.width, 46, hot ? "#4c435e" : chosen ? "#3b3550" : "#302a40", 9);
      const c = item.color ?? (item.active ? cyan : accent);
      w.box(left + 6, p + 5, 36, 36, c, 8, 0, 0.12);
      icon(w, item.icon ?? "right", left + 24, p + 23, 18, c);
      w.text(label, left + 55, p + (item.detail ? 15 : 23), 14, ink, true);
      if (detail) w.text(detail, left + 55, p + 32, 11.5, mute);
      if (key) {
        const on = favorite(key);
        if (
          ui.hit(
            l.right - 44,
            p + 3,
            39,
            39,
            () => {
              this.prefs.favorites = on
                ? favs.filter((x) => x !== key)
                : [key, ...favs].slice(0, 200);
              this.prefs.changed();
            },
            false,
            on ? "Remove favorite" : "Save favorite",
          )
        )
          w.box(l.right - 44, p + 3, 39, 39, honey, 8, 0, 0.12);
        icon(w, "star", l.right - 24, p + 23, 18, on ? honey : mute, on ? 2.45 : 1.35);
      }
    }
    l.finish();
    w.box(x + 24, bottom + 1, width - 48, 1, ink, 0, 0, 0.1);
    w.text("↑ ↓  Browse      Enter  Choose      Esc  Close", x + 29, bottom + 25, 12, mute);
    if (stars) w.text("★  Favorites", x + width - 28, bottom + 25, 12, honey, false, 1);
    if (i.edge("Enter") || i.edge("NumpadEnter")) {
      const item = entries[d.index];
      if (item) pick(item);
    }
  }
  draw(ui: UI) {
    const d = this.active;
    if (!d) return;
    const i = ui.input;
    ui.modal();
    if (i.edge("Escape")) {
      this.close();
      return;
    }
    if (d.kind === "ask") {
      const yes = () => {
        this.close();
        d.yes();
      };
      popup(ui, d.title, d.note, d.action, yes, this.close);
      if (i.edge("Enter")) yes();
      return;
    }
    ui.w.box(0, 0, ui.width, 720, shade, 0, 0, 0.73);
    this.input(ui, d);
    if (d.kind === "name") this.named(ui, d);
    else this.picker(ui, d);
  }
}
