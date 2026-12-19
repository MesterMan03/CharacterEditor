import type { TiledLayout } from "../render/layout.ts";
import { count, slots, stride, type Stroke } from "./recipe.ts";

// One record per affected root, even if a drag crosses it repeatedly.
// Swapping in place lets the same record serve as both undo and redo.
export const fields = [2, 4, 5, 6, 7, 8, 13];
export function history(layout: TiledLayout, roots: Float32Array, colors: Uint8Array) {
  const geometry = new Uint32Array(roots.buffer);
  const dye = new Uint32Array(colors.buffer);
  const seen = new Uint8Array(count);
  const painted = new Uint8Array(count);
  const scratch = new Uint32Array(count * (slots + 1));
  let used = 0;
  function capture(id: number, kind: Stroke["kind"]) {
    if (seen[id]) return;
    seen[id] = 1;
    scratch[used++] = (id << 2) | painted[id];
    painted[id] |= kind === "dye" ? 2 : 1;
    if (kind === "dye") {
      for (let j = 0; j < slots; j++) scratch[used++] = dye[id * slots + j];
    } else {
      for (let j = 0; j < fields.length; j++) scratch[used++] = geometry[id * stride + fields[j]];
    }
  }
  function clear() {
    seen.fill(0);
    used = 0;
    layout.edited.fill(0);
  }
  function finish(op: Stroke) {
    const words = scratch.slice(0, used);
    const tiles = layout.edited.slice();
    clear();
    return { op, words, tiles };
  }
  function swap({ op, words, tiles }: ReturnType<typeof finish>) {
    const paint = op.kind === "dye";
    const array = paint ? dye : geometry;
    const size = paint ? slots : fields.length;
    for (let i = 0; i < words.length; ) {
      const id = words[i] >>> 2,
        mask = words[i] & 3;
      words[i++] = (id << 2) | painted[id];
      painted[id] = mask;
      const base = id * (paint ? slots : stride);
      for (let j = 0; j < size; j++) {
        const k = base + (paint ? j : fields[j]);
        const old = array[k];
        array[k] = words[i];
        words[i++] = old;
      }
    }
    layout.invalidate(tiles);
  }
  return { capture, clear, finish, swap, painted };
}
