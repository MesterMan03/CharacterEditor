import type { Toolbox } from "./toolbox.ts";
import { type UI, icon, bar, ink, mute, dim, accent } from "./ui.ts";
import { rowLetters, hotkeys } from "./hotbar.ts";
export function hotbar(b: Toolbox, ui: UI, left: number, base: number, timeWidth: number) {
  const { w, input: i } = ui,
    span = ui.width - left,
    n = hotkeys.length;
  const gap = span < 525 ? 2 : 4,
    badge = 39;
  const size = Math.min(43, (span - 16 - timeWidth - 8 - 6 - badge) / n - gap);
  const rack = n * (size + gap) + badge + 6,
    full = rack + timeWidth + 8;
  const x = left + (span - full) * 0.5;
  const expanded = b.s.prefs.values.stacked;
  const height = expanded ? rowLetters.length * 46 + 4 : 48;
  const top = base + 48 - height;
  ui.block(x, top, rack, height);
  ui.block(x + rack, base, timeWidth + 8, 48);
  if (ui.contains(x, top, rack, height) && i.wheel) b.showRow(b.row - Math.sign(i.wheel));
  const toggle =
    (expanded ? "Fold" : "Show all rows") +
    "   " +
    i.label("stack") +
    "   ·   " +
    i.label("prevRow") +
    " / " +
    i.label("nextRow") +
    " or scroll to switch";
  w.box(x, top, rack, height, bar, 11, 0, 0.94);
  w.box(x, top, rack, height, ink, 11, 1, 0.09);
  for (let row = 0; row < rowLetters.length; row++) {
    const current = row === b.row;
    if (!expanded && !current) continue;
    const slots = b.rowSlots(row),
      cy = expanded ? top + 6 + row * 46 : base + 5;
    const value = rowLetters[row];
    const over = ui.hit(
      x + 4,
      cy,
      badge - 1,
      38,
      () => (current ? b.stack() : b.showRow(row)),
      false,
      current ? toggle : "Switch to row " + value,
    );
    if (over || current) w.box(x + 5, cy, badge - 4, 38, over ? "#5d4c77" : "#3f384e", 7);
    w.text(
      value,
      x + badge * 0.5 + 3,
      cy + (current ? 14 : 19),
      13,
      current ? accent : mute,
      true,
      0.5,
    );
    if (current) icon(w, expanded ? "down" : "up", x + badge * 0.5 + 3, cy + 28, 11, accent);
    for (let j = 0; j < n; j++) {
      const id = slots[j],
        t = b.tools.get(id);
      const cx = x + badge + 5 + j * (size + gap);
      const hot = ui.hit(
        cx,
        cy,
        size,
        38,
        () => {
          if (i.shift || !t) b.configure(j, row);
          else {
            b.showRow(row);
            b.arm(id);
          }
        },
        false,
        (t?.name ?? "Missing tool") + "   " + value + hotkeys[j] + "  ·  Shift-click to assign",
      );
      const on = current && b.tool === id;
      if (hot || on) w.box(cx, cy, size, 38, on ? "#5d4c77" : "#3f384e", 7);
      if (on) w.box(cx, cy, size, 38, accent, 7, 1, 0.58);
      icon(
        w,
        t?.icon ?? "plus",
        cx + size * 0.5 + (size > 35 ? 2 : 0),
        cy + 21,
        Math.min(18, size - 8),
        on ? ink : (t?.color ?? mute),
      );
      w.text(hotkeys[j], cx + 3, cy + 6, 8.5, on ? accent : current ? mute : dim, true);
    }
  }
  return { tx: x + rack + 8, top };
}
