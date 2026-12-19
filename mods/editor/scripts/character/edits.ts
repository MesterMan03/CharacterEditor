import { count, slots, stride } from "../model/recipe.ts";
import { fields } from "../model/history.ts";

// Only authored guides go into a character project. Consecutive identical
// solid dyes share a run. Float words are exact, so repeated saves don't
// accumulate error. This codec also runs inside the VM without Buffer/btoa.
const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const codes = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) codes[abc.charCodeAt(i)] = i;
export function encodeEdits(painted: Uint8Array, fiber: Float32Array, colors: Uint8Array) {
  const chunks: string[] = [];
  let block = "",
    bits = 0,
    n = 0;
  function byte(value: number) {
    bits = (bits << 8) | (value & 255);
    n += 8;
    while (n >= 6) {
      n -= 6;
      block += abc[(bits >>> n) & 63];
    }
    if (block.length >= 4096) {
      chunks.push(block);
      block = "";
    }
  }
  function word(value: number) {
    byte(value);
    byte(value >>> 8);
    byte(value >>> 16);
    byte(value >>> 24);
  }
  const roots = new Uint32Array(fiber.buffer),
    dye = new Uint32Array(colors.buffer);
  for (let i = 0; i < count; i++) {
    const mask = painted[i];
    if (!mask) continue;
    let length = 1,
      solid = (mask & 2) !== 0;
    const color = dye[i * slots];
    if (solid)
      for (let j = 1; j < slots; j++)
        if (dye[i * slots + j] !== color) {
          solid = false;
          break;
        }
    if (solid && mask === 2) {
      next: while (i + length < count && length < 4096 && painted[i + length] === 2) {
        for (let j = 0; j < slots; j++) if (dye[(i + length) * slots + j] !== color) break next;
        length++;
      }
    }
    word(i | (mask << 17) | (Number(solid) << 19) | ((length - 1) << 20));
    if (mask & 1) for (const k of fields) word(roots[i * stride + k]);
    if (solid) word(color);
    else if (mask & 2) for (let j = 0; j < slots; j++) word(dye[i * slots + j]);
    i += length - 1;
  }
  if (n) block += abc[(bits << (6 - n)) & 63];
  chunks.push(block);
  return chunks.join("");
}
export function decodeEdits(
  text: string,
  painted?: Uint8Array,
  fiber?: Float32Array,
  colors?: Uint8Array,
) {
  function fail(): never {
    throw Error("Invalid guide edits");
  }
  if (typeof text !== "string" || text.length > count * (1 + fields.length + slots) * 6) fail();
  let at = 0,
    bits = 0,
    n = 0,
    last = -1;
  const roots = fiber ? new Uint32Array(fiber.buffer) : null,
    dye = colors ? new Uint32Array(colors.buffer) : null;
  const wordView = new Uint32Array(1),
    numberView = new Float32Array(wordView.buffer);
  function byte() {
    while (n < 8) {
      const c = codes[text.charCodeAt(at++)];
      if (!(c >= 0)) fail();
      bits = (bits << 6) | c;
      n += 6;
    }
    n -= 8;
    return (bits >>> n) & 255;
  }
  const word = () => (byte() | (byte() << 8) | (byte() << 16) | (byte() << 24)) >>> 0;
  while (at < text.length) {
    const h = word(),
      id = h & 131071,
      mask = (h >>> 17) & 3,
      solid = !!(h & (1 << 19)),
      end = id + (h >>> 20) + 1;
    if (
      id <= last ||
      end > count ||
      !mask ||
      (solid && !(mask & 2)) ||
      (end > id + 1 && (!solid || mask !== 2))
    )
      fail();
    last = end - 1;
    painted?.fill(mask, id, end);
    if (mask & 1)
      for (const k of fields) {
        wordView[0] = word();
        const v = numberView[0];
        if (
          !Number.isFinite(v) ||
          Math.abs(v) > (k === 2 ? 13500 : 8) ||
          (k !== 4 && k !== 5 && v < 0)
        )
          fail();
        if (roots) roots[id * stride + k] = wordView[0];
      }
    if (solid) {
      const color = word();
      if (color >>> 24 !== 255) fail();
      dye?.fill(color, id * slots, end * slots);
    } else if (mask & 2)
      for (let j = 0; j < slots; j++) {
        const color = word();
        if (color >>> 24 !== 255) fail();
        if (dye) dye[id * slots + j] = color;
      }
  }
  if ((bits & ((1 << n) - 1)) !== 0) fail();
}
