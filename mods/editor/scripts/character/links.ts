import type { Body, Part, Side, Socket } from "./catalog.ts";
import { clamp } from "../math.ts";

// Keep link counts stable across different cuts of the same part.
// Index zero starts at the parent. Length and the two radii are percentages.
export type LinkEdit = Partial<
  Record<"bend" | "sway" | "roll" | "length" | "width" | "depth", number>
>;
export type Channel = keyof LinkEdit;
export const stops: Record<Part, number[]> = {
  hips: [0.52, 1],
  waist: [0.46, 1],
  chest: [0.24, 0.43, 0.71, 1],
  neck: [0.44, 1],
  head: [0.42, 1],
  arm: [0.34, 0.7, 1],
  forearm: [0.44, 0.76, 1],
  hand: [0.44, 1],
  thigh: [0.38, 0.75, 1],
  shin: [0.39, 0.59, 0.77, 1],
  foot: [0.45, 1],
  tail: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
};
export const linkKeys: Channel[] = ["bend", "sway", "roll", "length", "width", "depth"];
export function rangeFor(part: Part, k: Channel): [number, number] {
  const face = part === "head",
    tail = part === "tail";
  if (k === "length") return face ? [83, 120] : [60, 155];
  if (k === "width" || k === "depth") return face ? [78, 125] : [45, 185];
  let a = 21;
  if (tail) a = k === "roll" ? 48 : 38;
  else if (face) a = 10;
  else if (part === "neck") a = 18;
  else if (part === "foot" || part === "hand") a = 24;
  else if (part === "chest" || part === "hips" || part === "waist") a = 14;
  return [-a, a];
}
export const neutralValue = (k: Channel) =>
  k === "bend" || k === "sway" || k === "roll" ? 0 : 100;
export function validLinks(part: Part, edits: LinkEdit[]) {
  return (
    Array.isArray(edits) &&
    edits.length <= stops[part].length &&
    edits.every(
      (e) =>
        e &&
        typeof e === "object" &&
        !Array.isArray(e) &&
        Object.keys(e).every((key) => {
          const k = key as Channel;
          if (!linkKeys.includes(k)) return false;
          const [min, max] = rangeFor(part, k),
            v = e[k];
          return v !== undefined && Number.isFinite(v) && v >= min && v <= max;
        }),
    )
  );
}
export function editLink(
  b: Body,
  part: Part,
  side: Side,
  mirror: boolean,
  index: number,
  patch: LinkEdit | null,
) {
  if (!Number.isInteger(index) || index < 0 || index >= stops[part].length)
    throw Error("Invalid section");
  const parts = { ...b.parts };
  if (part in parts) side = 0;
  for (const s of mirror && side ? [1, -1] : [side]) {
    const id = (part + (s === 1 ? "L" : s === -1 ? "R" : "")) as Socket;
    if (!parts[id]) throw Error("Missing side for " + part);
    const sel = { ...parts[id] },
      links = sel.links?.slice() ?? [];
    while (links.length <= index) links.push({});
    const edit = patch ? { ...links[index], ...patch } : {};
    for (const k of linkKeys) {
      if (edit[k] === undefined) continue;
      edit[k] = clamp(Math.round(edit[k]!), ...rangeFor(part, k));
      if (edit[k] === neutralValue(k)) delete edit[k];
    }
    links[index] = edit;
    while (links.length && !Object.keys(links.at(-1)!).length) links.pop();
    if (links.length) sel.links = links;
    else delete sel.links;
    parts[id] = sel;
  }
  return parts;
}
