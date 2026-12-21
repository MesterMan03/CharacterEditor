import type { UI } from "./ui.ts";
import { ink, mute, cyan, rose, accent, short } from "./ui.ts";
import type { Preferences } from "./preferences.ts";
import {
  buttons,
  padActions,
  padLabels,
  padNames,
  padButtons,
  swapPad,
  type Button,
  type PadAction,
} from "./padmap.ts";
export class PadSettings {
  action?: PadAction;
  target?: Button;
  notice = "";
  constructor(private readonly prefs: Preferences) {}
  reset() {
    this.action = undefined;
    this.target = undefined;
    this.notice = "";
  }
  listen(action: PadAction, button?: Button) {
    this.action = action;
    this.target = button;
    this.notice = "";
  }
  private commit() {
    const a = this.action,
      b = this.target;
    if (!a || !b) return;
    const { next } = swapPad(this.prefs.padKeys, a, b);
    this.prefs.padKeys = next;
    this.prefs.changed();
    this.reset();
    this.notice = padLabels[a] + "   ·   " + padNames[b];
  }
  draw(ui: UI, x: number, top: number, width: number, bottom: number) {
    const prefs = this.prefs,
      keys = prefs.padKeys,
      i = ui.input,
      { w } = ui,
      y = top + 39;
    if (this.action) {
      if (i.edge("Escape")) this.reset();
      else
        for (const p of i.pads) {
          const code = buttons.find((k) => p.wasPressed(k));
          if (code) {
            this.target = code;
            break;
          }
        }
    }
    const a = this.action,
      b = this.target;
    const other = a && b ? swapPad(keys, a, b).conflict : undefined;
    w.box(x, y, width, 58, a ? "#403650" : "#242331", 10);
    if (a) {
      const title = padLabels[a] + "    " + (b ? "→  " + padNames[b] : "");
      w.text(short(title, width - 187, 13, true), x + 13, y + 18, 13, ink, true);
      const note = other
        ? "Swap with " + padLabels[other] + " (" + padNames[keys[a]] + ")?"
        : b
          ? "Current button"
          : "Press a button or pick one below.";
      w.text(short(note, width - 187, 12), x + 13, y + 39, 12, other ? rose : mute);
      ui.button(
        x + width - 159,
        y + 13,
        72,
        32,
        other ? "Swap" : "Done",
        () => (b ? this.commit() : this.reset()),
        "accent",
        12.5,
      );
      ui.button(x + width - 82, y + 13, 72, 32, "Cancel", () => this.reset(), "", 12);
    } else {
      w.text("Choose a button to remap", x + 13, y + 18, 13, ink, true);
      w.text(
        this.notice || "This layout applies to all local gamepads.",
        x + 13,
        y + 39,
        12,
        this.notice ? cyan : mute,
      );
      ui.button(
        x + width - 112,
        y + 13,
        102,
        32,
        "Reset all",
        () => {
          prefs.padKeys = { ...padButtons };
          prefs.changed();
          this.notice = "Default gamepad buttons restored";
        },
        "",
        12,
      );
    }
    const list = ui.list(
      "settings/pad/" + (a ? "edit" : "view"),
      x + 3,
      top + 107,
      width - 10,
      bottom,
    );
    if (a) {
      for (const k of buttons) {
        const name = padActions.find((t) => keys[t] === k)!;
        if (list.visible) {
          if (ui.hit(list.x, list.y, list.width, 31, () => (this.target = k)) || b === k)
            w.box(list.x, list.y, list.width, 31, accent, 7, 0, 0.1);
          w.text(padNames[k], list.x + 9, list.y + 15, 13, b === k ? accent : ink, true);
          w.text(
            padLabels[name],
            list.right - 10,
            list.y + 15,
            13,
            b === k ? accent : mute,
            false,
            1,
          );
        }
        list.space(33);
      }
    } else {
      for (const k of padActions) {
        const changed = keys[k] !== padButtons[k];
        if (list.visible) {
          if (ui.hit(list.x, list.y, list.width - (changed ? 81 : 0), 32, () => this.listen(k)))
            w.box(list.x, list.y, list.width, 32, accent, 7, 0, 0.07);
          w.text(padLabels[k], list.x + 7, list.y + 16, 13, ink);
          ui.button(
            list.right - 213,
            list.y + 1,
            134,
            30,
            padNames[keys[k]],
            () => this.listen(k),
            changed ? "on" : "",
            12.5,
          );
          if (changed)
            ui.button(
              list.right - 73,
              list.y + 1,
              72,
              30,
              "Reset",
              () => this.listen(k, padButtons[k]),
              "clear",
              12,
            );
        }
        list.space(36);
      }
      list.header("Fixed buttons");
      list.note(
        "Start joins a party. Back leaves. While a mount is pending, Y accepts and B declines. The left stick moves and the right stick looks around.",
      );
      const v = prefs.values;
      list.slider(
        "Look speed",
        v.padLook,
        30,
        450,
        5,
        (k) => {
          v.padLook = k;
          prefs.changed();
        },
        "°/s",
      );
      list.slider("Deadzone", v.deadzone, 0.05, 0.48, 0.01, (k) => {
        v.deadzone = k;
        prefs.changed();
      });
      list.toggle("Invert Y", v.padInvert, (k) => {
        v.padInvert = k;
        prefs.changed();
      });
    }
    list.finish();
  }
}
