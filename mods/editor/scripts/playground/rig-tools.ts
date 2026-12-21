import type { Attachment } from "@mods/playground";
import { P, nearSegment, zero, type Point3 } from "./space.ts";
import { Fitted, sideChange, leg, jointLabel } from "./skeleton.ts";
import type { Cursor, Toolbox } from "./toolbox.ts";
import { type List, fmt, cyan, honey, rose, accent, dim } from "./ui.ts";
import type { Guides } from "./guides.ts";
import { field, vector } from "./widgets.ts";
export const jointChoices = (fit: Fitted, carrier = false) =>
  fit.list.filter((k) => !carrier || !leg(k));
export type Picked = { at: Point3; anchor: Attachment };
export function chooseAnchor(
  p: Cursor,
  fit: Fitted,
  mode: "Joint" | "Bone" | "Surface" = "Bone",
): Picked | undefined {
  const hit = fit.pick(p.ray, 1.05);
  if (mode === "Surface" && hit) {
    const a = hit.anchor;
    const offset = P.rotate(P.inverse(fit.world[a.joint].rotation), P.minus(hit.at, fit.point(a)));
    return { at: hit.at, anchor: { ...a, offset } };
  }
  let best: Picked | undefined,
    score = 15;
  // In X-ray mode weight screen distance more than depth, so short links
  // under thick fur and links behind the torso can still be selected.
  for (const l of fit.model.links) {
    const { start, end } = fit.segment(l);
    const v = nearSegment(p.ray, start, mode === "Joint" ? start : end);
    if (v.t < 0.03) continue;
    const d = ((v.distance / v.t) * 360) / Math.tan((24 * Math.PI) / 180);
    const value = d + v.t * 0.085;
    if (value < score) {
      score = value;
      best = { at: v.center, anchor: { joint: l.name, fraction: v.fraction } };
    }
  }
  if (best) return best;
  if (hit) {
    const a = { ...hit.anchor, fraction: mode === "Joint" ? 0 : hit.anchor.fraction };
    return { at: fit.point(a), anchor: a };
  }
}
export function drawRig(
  g: Guides,
  f: Fitted,
  color = cyan,
  carrier = false,
  selected?: string,
  mainOnly = false,
) {
  for (const l of f.model.links) {
    const name = l.name;
    const protectedLeg = carrier && leg(name);
    const { start, end } = f.segment(l);
    const hot = selected === name;
    const c = protectedLeg ? dim : hot ? honey : color;
    g.line(
      start,
      end,
      c,
      hot ? 3.5 : mainOnly ? 2.45 : 1.55,
      protectedLeg ? 0.34 : hot ? 0.99 : 0.67,
    );
    if (!protectedLeg && (!mainOnly || !name.includes(".") || hot))
      g.dot(start, c, hot ? 4.6 : name.includes(".") ? 1.9 : 3.2);
  }
}
export function jointMenu(
  l: List,
  b: Toolbox,
  label: string,
  fit: Fitted,
  value: string,
  assign: (name: string) => void,
  carrier = false,
  root = false,
) {
  field(
    l,
    label,
    value ? jointLabel(value) : "Body root",
    () =>
      b.dialogs.choose(label, [
        ...(root ? [{ label: "Body root", icon: "pivot", run: () => assign("") }] : []),
        ...jointChoices(fit, carrier).map((k) => ({
          label: jointLabel(k),
          icon: "pivot",
          detail: k + (fit.passive.has(k) ? "   ·   Limp" : ""),
          run: () => assign(k),
          active: k === value,
        })),
      ]),
    carrier ? cyan : accent,
  );
}
export function attachmentFields(
  l: List,
  b: Toolbox,
  label: string,
  fit: Fitted,
  a: Attachment | undefined,
  set: (a: Attachment | undefined) => void,
  carrier = false,
  root = false,
) {
  jointMenu(
    l,
    b,
    label,
    fit,
    a?.joint ?? "",
    (k) => set(k ? { joint: k, fraction: a?.fraction ?? 0 } : undefined),
    carrier,
    root,
  );
  if (!a) return;
  l.slider(
    "Along bone",
    100 * (a.fraction ?? 0),
    0,
    100,
    0.5,
    (v) => set({ ...a, fraction: v / 100 }),
    "%",
  );
  vector(
    l,
    b.dialogs,
    "Local offset",
    a.offset ?? zero(),
    (v) => set({ ...a, offset: v }),
    "m",
    0.001,
    -3,
    3,
  );
}
export const flipPoint = (v: Point3): Point3 => [-v[0], v[1], v[2]];
export const flipAngle = (v: Point3): Point3 => [v[0], -v[1], -v[2]];
export const flipAttachment = (a: Attachment): Attachment => ({
  joint: sideChange(a.joint),
  fraction: a.fraction,
  offset: a.offset && flipPoint(a.offset),
});
export const flipPose = (v: Record<string, Point3>): Record<string, Point3> =>
  Object.fromEntries(Object.entries(v).map(([k, r]) => [sideChange(k), flipAngle(r)]));
export function pickGuide(
  g: Guides,
  p: Cursor | undefined,
  fit: Fitted,
  mode: "Joint" | "Bone" | "Surface",
  carrier = false,
) {
  if (!p) return;
  const hover = chooseAnchor(p, fit, mode);
  if (!hover) return;
  const no = carrier && leg(hover.anchor.joint),
    c = no ? rose : honey;
  g.dot(hover.at, c, 6, true);
  g.label(
    hover.at,
    no
      ? "Reserved for walking"
      : jointLabel(hover.anchor.joint) + "  " + fmt((hover.anchor.fraction ?? 0) * 100, 0) + "%",
    c,
  );
}
export function fitPoint(f: Fitted, anchor?: Attachment) {
  return anchor ? f.point(anchor) : f.root.position;
}
export function mirrorNames(f: Fitted, a: string) {
  const other = sideChange(a);
  return other !== a && f.bones.has(other) ? other : "";
}
