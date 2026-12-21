import type { Graphics } from "@whatever-engine/api";
import type { View } from "./view.ts";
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
  let previousPrefix = 0,
    previousSector = -1,
    visible = 0;
  const sorted = new Uint32Array(count);
  const culled = new Uint8Array(changes.length);
  const reach = new Float32Array(changes.length);
  // Upper bound on deviations from each root including curl, lock, and splay.
  // Recompute only touched cells, independently of camera motion.
  function visibility(view: View | undefined, lab: Swatch | undefined, screen: number) {
    for (let t = 0; t < changes.length; ++t) {
      let outside = 0;
      if (view && lab) {
        if (changes[t] & 1 || !reach[t]) {
          const f = lab.fiber;
          let length = 0;
          for (let k = offsets[t] * stride; k < offsets[t + 1] * stride; k += stride) {
            const lock = 9 * f[k + 8] * (Math.abs(f[k + 9]) + Math.abs(f[k + 10]));
            length = Math.max(
              length,
              f[k + 2] * (1.1 + 0.424 * f[k + 6] + 0.076 * f[k + 7] + lock),
            );
          }
          reach[t] = length;
        }
        const { K, B, H, CX, CY, distance } = view;
        const x = ((t % side) + 0.5) / side - 0.5,
          z = (Math.floor(t / side) + 0.5) / side - 0.5;
        const radius = 0.70711 / side + 0.009 + (1.06 * reach[t] * lab.scene.lengthMm) / 25000;
        const px = CX + K * (B.r[0] * x + B.r[2] * z),
          py = CY - K * (B.u[0] * x + B.u[2] * z);
        // Bound both the perspective world view and orthographic PNG.
        const parallax = (Math.abs(B.v[0] * x + B.v[2] * z) + radius) / distance;
        const pad = K * radius + Math.max(screen / 2, H / 2 + 12) * parallax + 4;
        outside = +(px < -pad || px > screen + pad || py < -pad - 52 || py > H + pad + 28);
      }
      if (culled[t] !== outside) rebuilt = true;
      culled[t] = outside;
    }
  }
  const rank = new Uint32Array(count);
  const tiles = new Uint32Array(changes.length);
  let previousClip = "",
    previousFractional = false;
  // For expensive settled shots, tighten the bound per guide within surviving
  // tiles. Partition the same array in place. Shadows still see every caster.
  function refine(view: View, lab: Swatch, screen: number) {
    const { B, K, H, CX, CY, distance } = view;
    const f = lab.fiber;
    const scale = lab.scene.lengthMm / 25000;
    let kept = 0;
    for (let i = 0; i < visible; ++i) {
      const packed = sorted[i],
        k = (packed & 0x1ffff) * stride;
      const x = f[k],
        z = f[k + 1];
      const len = 1.06 * f[k + 2] * scale;
      const lock = Math.min(1, len * 9) * f[k + 8] * (Math.abs(f[k + 9]) + Math.abs(f[k + 10]));
      const radius = 0.009 + len * (1.1 + 0.424 * f[k + 6] + 0.076 * f[k + 7]) + lock;
      const px = CX + K * (B.r[0] * x + B.r[2] * z),
        py = CY - K * (B.u[0] * x + B.u[2] * z);
      const parallax = (Math.abs(B.v[0] * x + B.v[2] * z) + radius) / distance;
      const pad = K * radius + Math.max(screen / 2, H / 2 + 12) * parallax + 4;
      if (px < -pad || px > screen + pad || py < -pad - 52 || py > H + pad + 28) continue;
      sorted[i] = sorted[kept];
      sorted[kept++] = packed;
    }
    visible = kept;
  }
  // Sort only the 144 tiles. Inside each tile a linear scan of the inverse
  // permutation preserves both storage locality and the exact LOD subset.
  function drawOrder(
    n: number,
    yaw: number,
    view?: View,
    lab?: Swatch,
    screen = view?.W ?? 0,
    fractional = false,
    force = false,
  ) {
    if (force || previousFractional !== fractional) rebuilt = true;
    previousFractional = fractional;
    visibility(view, lab, screen);
    const clip =
      view && view.copies >= 4 && lab
        ? [
            view.K,
            view.H,
            screen,
            view.CX,
            view.CY,
            ...view.B.v,
            yaw,
            lab.groomRevision,
            lab.scene.lengthMm,
          ].join()
        : "";
    if (clip !== previousClip) rebuilt = true;
    previousClip = clip;
    const sector = Math.round(yaw / 30);
    if (!rebuilt && previousPrefix === n && previousSector === sector) return;
    const angle = (sector * Math.PI) / 6;
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    for (let t = 0; t < tiles.length; t++) {
      const d = (t % side) * dx + Math.floor(t / side) * dz;
      tiles[t] = (Math.round((2 * side - d) * 32) + culled[t] * 4096) * tiles.length + t;
    }
    tiles.sort();
    let at = 0;
    visible = 0;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i] % tiles.length;
      for (let id = offsets[t]; id < offsets[t + 1]; id++) {
        if (rank[id] >= n) continue;
        // Pack the original 4096-guide block above the 17-bit root ID only
        // during a fade. Sorting and culling can then change draw indices
        // without changing which guides belong to the partial block.
        sorted[at++] = fractional ? 0x80000000 | ((rank[id] >>> 12) << 17) | id : id;
      }
      if (!culled[t]) visible = at;
    }
    if (clip && view && lab) refine(view, lab, screen);
    previousSector = sector;
    previousPrefix = n;
    rebuilt = false;
    return sorted.subarray(0, at);
  }
  function* arrangeSteps(
    fiber: Float32Array,
    colors: Uint8Array,
    cells: number[][],
    batch: number,
  ) {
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
            if (at && at % batch === 0) yield;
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
    for (let i = 0; i < count; i++) rank[order[i]] = i;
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
    for (let i = 0; i < changes.length;) {
      if (!(changes[i] & bit)) {
        ++i;
        continue;
      }
      const start = offsets[i] * step;
      while (i < changes.length && changes[i] & bit) ++i;
      dest.write(src.subarray(start, offsets[i] * step), start * src.BYTES_PER_ELEMENT);
    }
  }
  function flush(lab: Swatch, roots: Graphics.Buffer, dye: Graphics.Buffer) {
    write(1, roots, lab.fiber, stride);
    write(2, dye, lab.colors, slots * 4);
    for (let t = 0; t < changes.length; ++t) if (changes[t] & 1) reach[t] = 0;
    changes.fill(0);
  }
  function markRoot(kind: Stroke["kind"], x: number, z: number) {
    const k = tile(
      Math.min(grid - 1, Math.floor((x + 0.5) * grid)),
      Math.min(grid - 1, Math.floor((z + 0.5) * grid)),
    );
    const mask = kind === "groom" ? 1 : 2;
    changes[k] |= mask;
    edited[k] |= mask;
  }
  function invalidate(tiles: Uint8Array) {
    for (let i = 0; i < changes.length; i++) changes[i] |= tiles[i];
  }
  return {
    get visible() {
      return visible;
    },
    markRoot,
    invalidate,
    arrangeSteps,
    all,
    dirty,
    flush,
    drawOrder,
    order,
    offsets,
    edited,
  };
}

export type TiledLayout = ReturnType<typeof tiledLayout>;
