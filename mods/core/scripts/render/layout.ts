import type { Graphics } from "@whatever-engine/api";
import type { Swatch } from "../model/swatch.ts";
import type { Stroke } from "../model/recipe.ts";
import { count, stride, slots, grid } from "../model/recipe.ts";

// Keep the source identity of every hair, but make one patch of the coat a
// handful of contiguous GPU writes. 4x4 brush cells share one storage tile.
export function tiledLayout() {
  const edge = 4;
  const side = grid / edge;
  const tile = (x: number, y: number) => Math.floor(y / edge) * side + Math.floor(x / edge);
  const offsets = new Uint32Array(side * side + 1);
  const changes = new Uint8Array(side * side);
  // GPU flushes and undo checkpoints consume independent sets of dirty tiles.
  const edited = new Uint8Array(side * side);
  const order = new Uint32Array(count);
  let rebuilt = true;
  function arrange(fiber: Float32Array, colors: Uint8Array, cells: number[][]) {
    const source = fiber.slice();
    const dye = new Uint32Array(colors.buffer);
    const original = dye.slice();
    let at = 0;
    for (let t = 0; t < changes.length; t++) {
      offsets[t] = at;
      for (let y = 0; y < edge; y++) {
        const row = (Math.floor(t / side) * edge + y) * grid;
        for (let x = 0; x < edge; x++) {
          const cell = cells[row + (t % side) * edge + x];
          for (let k = 0; k < cell.length; k++) {
            const id = cell[k];
            order[id] = at;
            cell[k] = at;
            for (let s = 0; s < stride; s++) fiber[at * stride + s] = source[id * stride + s];
            for (let s = 0; s < slots; s++) dye[at * slots + s] = original[id * slots + s];
            at++;
          }
        }
      }
    }
    offsets[changes.length] = at;
    // Spatial coherence within each prefix helps the depth cache and dye reads.
    // Every LOD ends on a block boundary, so it still uses exactly the seeded subset.
    for (let i = 0; i < count; i += 4096) order.subarray(i, i + 4096).sort();
    rebuilt = true;
    changes.fill(3);
  }
  function all(kind?: Stroke["kind"]) {
    const mask = kind === "groom" ? 1 : kind === "dye" ? 2 : 3;
    for (let i = 0; i < changes.length; i++) {
      changes[i] |= mask;
      if (kind) edited[i] |= mask;
    }
  }
  function dirty(kind: Stroke["kind"], left: number, right: number, top: number, bottom: number) {
    const bit = kind === "groom" ? 1 : 2;
    for (let y = Math.floor(top / edge); y <= Math.floor(bottom / edge); ++y) {
      for (let k = tile(left, y * edge); k <= tile(right, y * edge); ++k) {
        changes[k] |= bit;
        edited[k] |= bit;
      }
    }
  }
  function write(bit: number, dest: Graphics.Buffer, src: Float32Array | Uint8Array, step: number) {
    for (let i = 0; i < changes.length; ) {
      if (!(changes[i] & bit)) {
        ++i;
        continue;
      }
      const start = offsets[i] * step;
      while (i < changes.length && changes[i] & bit) ++i;
      dest.write(src.subarray(start, offsets[i] * step), start * src.BYTES_PER_ELEMENT);
    }
  }
  function flush(lab: Swatch, roots: Graphics.Buffer, dye: Graphics.Buffer, ids: Graphics.Buffer) {
    if (rebuilt) ids.write(order);
    write(1, roots, lab.fiber, stride);
    write(2, dye, lab.colors, slots * 4);
    changes.fill(0);
    rebuilt = false;
  }
  return { arrange, all, dirty, flush, order, offsets, edited };
}

export type TiledLayout = ReturnType<typeof tiledLayout>;
