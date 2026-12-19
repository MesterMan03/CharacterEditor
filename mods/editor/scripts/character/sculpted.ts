import type { Vec, Vertex } from "../model/sheet.ts";

// Keys are local to the pattern section. Swapping an ear cannot reindex
// the muzzle, and replacing a part then switching back restores the edits.
export type Guide = {
  // Millimetres, tangent slopes, curl, frizz, clumping and coverage.
  groom?: number[];
  // Packed colours from root to tip, or one swatch for solid dye.
  dye?: number[];
};
export type Relief = {
  splits: number[];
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
    let size = Number(m![1]);
    splits += e.splits.length / 2;
    if (splits > maxSplits) bad();
    for (let k = 0; k < e.splits.length; k += 2) {
      const a = e.splits[k],
        b = e.splits[k + 1];
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b <= a || b >= size++) bad();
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
      if (
        g.groom !== undefined &&
        (!Array.isArray(g.groom) ||
          g.groom.length !== 7 ||
          g.groom.some(
            (x, j) =>
              !Number.isFinite(x) ||
              x < [0, -8, -8, 0, 0, 0, 0][j] ||
              x > [600, 8, 8, 2, 2, 2, 2][j],
          ))
      )
        bad();
      if (
        g.dye !== undefined &&
        (!Array.isArray(g.dye) ||
          ![1, 32].includes(g.dye.length) ||
          g.dye.some((x) => !Number.isInteger(x) || x < 0 || x > 0xffffff))
      )
        bad();
    }
  }
}
