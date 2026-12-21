import { type UI, bar, ink, mute, deep, short, cyan, rose, honey, fmt } from "./ui.ts";
import type { Session } from "./session.ts";
import { limbLabel } from "./limbs.ts";
import { clamp } from "./space.ts";

export function scope(ui: UI, color: string, zoom: number) {
  const { w, width } = ui,
    x = width / 2,
    y = 360,
    r = 307;
  // Four convex-strip masks reach the corners of any aspect ratio. Keep
  // each panel under the native limit of 32 paths and overlap AA edges.
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const strips: [number, number][][] = [];
      for (let n = 0; n < 29; ++n) {
        const theta = (n * Math.PI) / 58,
          next = ((n + 1) * Math.PI) / 58;
        const p = x + b * r * Math.cos(theta),
          q = x + b * r * Math.cos(next);
        const h = y + a * (r * Math.sin(theta) - 1.3),
          k = y + a * (r * Math.sin(next) + 1.3);
        const end = (b + 1) / 2;
        strips.push([
          [p / width, h / 720],
          [end, h / 720],
          [end, k / 720],
          [q / width, k / 720],
        ]);
      }
      const edge = (y + a * (r - 1.6)) / 720,
        outer = 0.5 + b * 0.5;
      strips.push([
        [0.5, edge],
        [outer, edge],
        [outer, 0.5 + a * 0.5],
        [0.5, 0.5 + a * 0.5],
      ]);
      w.polygons(0, 0, width, 720, strips, "#0c0b14", 1);
    }
  w.ring(x, y, r + 3, r + 3, "#100e19", 10);
  w.ring(x, y, r - 4, r - 4, color, 1.3, 0.61);
  for (const d of [-1, 1]) {
    w.line(x + 10 * d, y, x + (r - 2) * d, y, deep, 1.65);
    w.line(x, y + 10 * d, x, y + (r - 2) * d, deep, 1.65);
    for (let j = 1; j <= 6; j++) {
      const n = j % 3 === 0 ? 8 : 4,
        p = j * d * 28;
      w.line(x + p, y - n, x + p, y + n, deep, 1.6);
      w.line(x - n, y + p, x + n, y + p, deep, 1.6);
    }
    w.line(x + 180 * d, y, x + (r - 2) * d, y, deep, 5);
    w.line(x, y + 180 * d, x, y + (r - 2) * d, deep, 5);
  }
  w.box(x + 17, y + 190, 53, 24, deep, 5, 0, 0.83);
  w.text(fmt(zoom, 1) + "×", x + 43, y + 202, 12, color, true, 0.5);
}
export function crosshair(ui: UI, x: number, y: number, color = ink, spread = 5) {
  const w = ui.w;
  for (const [a, b] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    const u = x + a * spread,
      v = y + b * spread;
    w.line(u, v, u + 6 * a, v + 6 * b, deep, 3.8, 0.65);
    w.line(u, v, u + 6 * a, v + 6 * b, color, 1.6);
  }
  w.ring(x, y, 2, 2, ink);
}
export function drawAim(ui: UI, s: Session, actor?: string, x = ui.width / 2, y = 360) {
  const { w, width, input: i } = ui,
    h = s.weapons,
    gun = h.get(actor),
    def = h.weapon(actor);
  const a = actor ? s.actors.get(actor) : undefined,
    f =
      h.feedback?.shooter === (actor || undefined) || h.feedback?.shooter === (actor ?? "")
        ? h.feedback
        : undefined;
  if (gun && def) {
    const scoped = !!(actor && gun.scoped);
    if (scoped) scope(ui, def.color, def.zoom ?? 1);
    if (s.prefs.values.reticle) {
      if (!scoped)
        crosshair(
          ui,
          x,
          y,
          ink,
          4 + Math.min(11, def.spread ?? 0) * (1 - gun.zoom * 0.78) + gun.kick,
        );
      else {
        w.ring(x, y, 3.5, 3.5, deep);
        w.ring(x, y, 2.1, 2.1, def.color);
      }
    }
    const l = width - 255,
      hud = actor && width >= 1080 ? 623 : 536;
    w.box(l, hud + 0, 232, 73, deep, 12, 0, 0.88);
    w.box(l + 14, hud + 16, 4, 19, def.color, 2);
    w.text(short(def.name, 125, 14, true), l + 27, hud + 25, 14, ink, true);
    const status = a?.limbs.has("armR")
      ? "Limp"
      : gun.loading
        ? "Reload"
        : h.endless
          ? "∞"
          : gun.rounds + " / " + def.magazine;
    w.text(status, width - 39, hud + 24, 15, gun.loading ? honey : def.color, true, 1);
    const frac = clamp(
      gun.loading ? 1 - gun.loading / def.reload : h.endless ? 1 : gun.rounds / def.magazine,
      0,
      1,
    );
    w.box(l + 15, hud + 45, 201, 5, ink, 3, 0, 0.14);
    if (frac > 0) w.box(l + 15, hud + 45, 201 * frac, 5, gun.loading ? honey : def.color, 3);
    if (!gun.loading && def.magazine <= 20 && !h.endless)
      for (let k = 1; k < def.magazine; k++)
        w.box(l + 14 + (201 * k) / def.magazine, hud + 45, 1.5, 5, deep);
    w.text(
      "Reload  " + i.label("reload") + "     " + (actor ? "Hands  0" : "Deselect  Esc"),
      l + 15,
      hud + 61,
      10.5,
      mute,
    );
    if (f && f.marker > 0) {
      const k = clamp(f.marker * 8, 0, 1),
        c = f.disabled ? rose : cyan;
      if (f.marker > 0.61)
        for (const dx of [-1, 1])
          for (const dy of [-1, 1]) {
            w.line(x + dx * 9, y + dy * 9, x + dx * 15, y + dy * 15, deep, 4.2, 0.6);
            w.line(x + dx * 9, y + dy * 9, x + dx * 15, y + dy * 15, c, 2.15);
          }
      const label = short(
        f.name +
          (f.label ? "  ·  " + f.label : "") +
          (f.down ? "  ·  Down" : f.disabled ? "  ·  Limp" : ""),
        193,
        12,
        true,
      );
      const ox = clamp(x - 108, 6, width - 222),
        oy = scoped ? 619 : clamp(y + 80, 8, 601);
      w.box(ox, oy, 216, 36, deep, 8, 0, 0.8 * k);
      w.text(label, ox + 108, oy + 15, 12, c, true, 0.5);
      if (f.damage > 0) w.box(ox + 12, oy + 27, 192 * f.damage, 3, c, 2, 0, k);
    }
  } else if (s.prefs.values.reticle) {
    w.ring(x, y, 3.8, 3.8, bar, 0, 0.6);
    w.ring(x, y, 2.5, 2.5, ink);
  }
  if (a) {
    let top = 683;
    if (a.stagger) {
      const t = a.stagger;
      ui.badge(
        18,
        top - 3,
        t.remaining
          ? "Down   ·   " + fmt(t.remaining, 1) + " s"
          : "Knockdown   ·   " + Math.round(t.damage * 100) + "%",
        t.remaining ? rose : honey,
      );
      top -= 34;
    }
    for (const state of a.limbs.states.values()) {
      const disabled = state.remaining > 0;
      const label = limbLabel(state.limb);
      w.box(18, top - 16, 162, 28, deep, 7, 0, 0.84);
      w.text(label, 29, top - 2, 12, ink);
      w.text(
        disabled ? fmt(state.remaining, 1) + " s" : fmt(state.damage * 100, 0) + "%",
        168,
        top - 2,
        12,
        disabled ? rose : honey,
        true,
        1,
      );
      top -= 34;
    }
  }
}
