import type { Vec, Vertex } from "../model/sheet.ts";

// Keys are local to the pattern section. Swapping an ear cannot reindex
// the muzzle, and replacing a part then switching back restores the edits.
export type LayerEdit = {
  // Millimetres, tangent slopes, curl, frizz, clumping and coverage.
  groom?: number[];
  // Packed colours from root to tip, or one swatch for solid dye.
  dye?: number[];
};
export type Guide = LayerEdit & {
  // Unspecified layers inherit the common edit. An explicit empty edit
  // restores just that layer to its original fabric.
  layers?: Partial<Record<number, LayerEdit>>;
};
export const layerEdit = (g: Guide | undefined, layer: number) => g?.layers?.[layer] ?? g;
export const sameValues = (a?: number[], b?: number[]) =>
  a === b || !!(a && b && a.length === b.length && a.every((v, i) => v === b[i]));
export const sameLayer = (a?: LayerEdit, b?: LayerEdit) =>
  sameValues(a?.dye, b?.dye) && sameValues(a?.groom, b?.groom);
export const baseColors = new WeakMap<Vertex, number>();
export type Relief = {
  splits: number[];
  rounds?: number[];
  offsets: Record<number, Vec>;
  guides: Record<number, Guide>;
};
export type HeadEdits = Record<string, Relief>;
export const noRelief = (): Relief => ({ splits: [], offsets: {}, guides: {} });
export const maxSplits = 16000;
export const guides = new WeakMap<Vertex, Guide>();
export function clearRelief(edits?: HeadEdits) {
  if (!edits) return;
  const result: HeadEdits = {};
  for (const [id, v] of Object.entries(edits)) {
    if (Object.keys(v.guides).length) result[id] = { ...v, offsets: {} };
  }
  return result;
}

export function checkRelief(edits: HeadEdits) {
  const bad = () => {
    throw Error("Invalid head edits");
  };
  const record = (v: unknown) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!record(edits)) bad();
  let splits = 0;
  for (const [name, e] of Object.entries(edits)) {
    const m = /^.{1,250}\/([1-9]\d{0,4})\/(\d{1,7})$/.exec(name);
    if (
      !m ||
      !record(e) ||
      !Array.isArray(e.splits) ||
      e.splits.length % 2 ||
      !record(e.offsets) ||
      !record(e.guides)
    )
      bad();
    if (e.rounds !== undefined) {
      if (!Array.isArray(e.rounds) || e.rounds.at(-1) !== e.splits.length) bad();
      let end = 0;
      for (const stop of e.rounds) {
        if (!Number.isInteger(stop) || stop % 2 || stop <= end) bad();
        end = stop;
      }
    }
    let size = Number(m![1]);
    const used = new Set<number>();
    splits += e.splits.length / 2;
    if (splits > maxSplits) bad();
    for (let k = 0; k < e.splits.length; k += 2) {
      const a = e.splits[k],
        b = e.splits[k + 1];
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b <= a || b >= size++) bad();
      const pair = a * 131072 + b;
      if (used.has(pair)) bad();
      used.add(pair);
    }
    const key = (k: string) => Number.isInteger(+k) && +k >= 0 && +k < size && String(+k) === k;
    for (const [k, v] of Object.entries(e.offsets))
      if (
        !key(k) ||
        !Array.isArray(v) ||
        v.length !== 3 ||
        v.some((x) => !Number.isFinite(x) || Math.abs(x) > 1)
      )
        bad();
    for (const [k, g] of Object.entries(e.guides)) {
      if (!key(k) || !record(g)) bad();
      if (g.layers !== undefined) {
        if (!record(g.layers) || Object.keys(g.layers).some((k) => !["1", "2", "3"].includes(k)))
          bad();
      }
      for (const layer of [g, ...Object.values(g.layers ?? {})]) {
        if (!record(layer)) bad();
        const value = layer!;
        if (
          value.groom !== undefined &&
          (!Array.isArray(value.groom) ||
            value.groom.length !== 7 ||
            value.groom.some(
              (x, j) =>
                !Number.isFinite(x) ||
                x < [0, -8, -8, 0, 0, 0, 0][j] ||
                x > [13500, 8, 8, 2, 2, 2, 2][j],
            ))
        )
          bad();
        if (
          value.dye !== undefined &&
          (!Array.isArray(value.dye) ||
            ![1, 32].includes(value.dye.length) ||
            value.dye.some((x) => !Number.isInteger(x) || x < 0 || x > 0xffffff))
        )
          bad();
      }
    }
  }
}
