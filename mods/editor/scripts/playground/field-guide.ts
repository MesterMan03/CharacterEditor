import type { Guides } from "./guides.ts";
import type { Session } from "./session.ts";
import { P, clamp, distance, type Point3 } from "./space.ts";
import { fieldForce, movable, type Field } from "./logic.ts";
import { honey, cyan, mute, fmt, ink, bar } from "./ui.ts";
import { title } from "./motion.ts";

export const fieldHints: Record<Field["mode"], string> = {
  vortex: "Swirls objects around the centre and draws them inward.",
  float: "Counters gravity and damps movement. Strength 10 balances ordinary gravity.",
  attract: "Pulls objects toward the centre.",
  repel: "Pushes objects away from the centre.",
  wind: "Blows along the chosen direction. Change Y to tilt the wind.",
  lift: "Pushes upward. Set a negative strength to push down.",
};
function arrow(g: Guides, start: Point3, v: Point3, length: number, color: string) {
  const end = P.plus(start, P.unit(v, [0, 1, 0]), length);
  const a = g.at(start),
    b = g.at(end);
  if (!a || !b || !g.visible(b, 0)) return;
  const x = b.x - a.x,
    y = b.y - a.y,
    n = Math.hypot(x, y);
  if (n < 4) return;
  g.line(start, end, bar, 4, 0.65);
  g.line(start, end, color, 2, 0.96);
  const k = Math.min(8, n * 0.45) / n;
  for (const sign of [-0.54, 0.54])
    g.w.line(b.x, b.y, b.x - (x - y * sign) * k, b.y - (y + x * sign) * k, color, 2, 0.95);
}
export function forceGuide(
  g: Guides,
  s: Session,
  f: Field,
  state: "preview" | "selected" | "other",
) {
  const at = (f.attach ? s.objects.get(f.attach)?.position : undefined) ?? f.at;
  const hot = state !== "other",
    r = f.radius;
  if (!g.camera.visible(at, r)) return;
  const live = f.enabled && !!f.strength;
  const c = !live ? mute : state === "preview" ? cyan : state === "selected" ? honey : "#c1b6ec";
  g.dot(at, c, hot ? 6 : 4, true);
  if (!hot && s.fields.size > 6) return;
  g.circle(at, r, c, 1, hot ? 0.83 : 0.41);
  if (!hot) {
    g.label(at, title(f.mode) + (live ? "" : " · Off"), c);
    return;
  }
  g.circle(at, r, c, 2, 0.39);
  g.circle(at, r, c, 0, 0.39);
  // Draw a ground footprint even when the centre is elevated.
  if (at[1] > 0.08 && at[1] < r)
    g.circle([at[0], 0.02, at[2]], Math.sqrt(r * r - at[1] * at[1]), c, 1, 0.28);
  let count = 0;
  if (live) {
    for (const o of s.objects.values()) {
      if (!movable(o) || o.id === f.attach || distance(at, o.position) > r) continue;
      if (++count > 28) continue;
      const v = fieldForce(f, P.minus(o.position, at), s.gravity, o.velocity);
      if (P.length(v) < 0.001) continue;
      g.dot(o.position, ink, 3);
      arrow(g, o.position, v, clamp(r * 0.35, 0.27, 2), ink);
    }
    const phase = s.prefs.values.reduced ? 0.5 : (s.seconds * 0.85) % 1;
    for (let j = 0; j < 10; j++) {
      const u = (j * Math.PI) / 5;
      const p: Point3 = [
        Math.cos(u) * r * 0.58,
        (at[1] > 0.4 ? 0 : 0.18) * r,
        Math.sin(u) * r * 0.58,
      ];
      const v = fieldForce(f, p, s.gravity);
      if (P.length(v) < 0.001) continue;
      const n = P.unit(v, [0, 1, 0]);
      const start = P.plus(P.plus(at, p), n, (phase - 0.5) * r * 0.36);
      arrow(g, start, n, r * 0.25, c);
    }
  }
  const status = !live ? "Off" : count + " in range";
  g.label(
    at,
    (state === "preview" ? "Place   ·   " : "") +
      title(f.mode) +
      "   " +
      fmt(r, 1) +
      " m   ·   " +
      status,
    c,
    state === "preview" ? 27 : -28,
  );
}
