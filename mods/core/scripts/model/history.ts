import type { TiledLayout } from "../render/layout.ts";
import { slots, stride } from "./recipe.ts";

// One replaceable checkpoint. Untouched tiles have no copy and are restored
// from the preset. The stroke log remains the only persistent edit history.
export function history(layout: TiledLayout, roots: Float32Array, colors: Uint8Array) {
  const { offsets, edited } = layout;
  let length = 0;
  const geometry: Float32Array[] = [];
  const pigment: Uint8Array[] = [];

  function clear() {
    length = 0;
    geometry.length = pigment.length = 0;
    edited.fill(0);
  }

  function remember(count: number) {
    for (let i = 0; i < edited.length; i++) {
      if (edited[i] & 1) {
        const src = roots.subarray(offsets[i] * stride, offsets[i + 1] * stride);
        if (geometry[i]) geometry[i].set(src);
        else geometry[i] = src.slice();
      }
      if (edited[i] & 2) {
        const src = colors.subarray(offsets[i] * slots * 4, offsets[i + 1] * slots * 4);
        if (pigment[i]) pigment[i].set(src);
        else pigment[i] = src.slice();
      }
    }
    length = count;
    edited.fill(0);
  }

  function restore(count: number, original: Float32Array, dye: Uint8Array) {
    if (count < length) clear();
    roots.set(original);
    colors.set(dye);
    geometry.forEach((data, i) => roots.set(data, offsets[i] * stride));
    pigment.forEach((data, i) => colors.set(data, offsets[i] * slots * 4));
    edited.fill(0);
    layout.all();
    return length;
  }
  return { clear, remember, restore };
}
