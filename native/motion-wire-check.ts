import assert from "node:assert/strict";
import {
  type Reference,
  reference,
  checkReference,
  differences,
  expand,
} from "../mods/editor/scripts/playground/motion-wire.ts";
let seed = 420;
const draw = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
// Compare the exact integer transforms, including reordered entities, short
// runs, untouched props, gaps and changes right at the end of a joint chain.
const base: Reference = Array.from({ length: 220 }, (_, i) => [
  "id-" + i,
  Array.from({ length: i < 4 ? 523 : 8 }, () => Math.round(1e6 * draw())),
]);
const sizes = new Map(base.map(([id, n]) => [id, n.length]));
const indexed = new Map(base.map(([id], i) => [id, i]));
const frozen = JSON.stringify(base);
checkReference(base, sizes);
assert.deepEqual(reference(base), base);
assert.deepEqual(differences(base, base, indexed), []);
for (let i = 0; i < 320; i++) {
  const density = (i % 64) / 63;
  const frame: Reference = base.map(([id, data], k) => [
    id,
    k > 4 && draw() < 0.83
      ? data
      : data.map((n) => (draw() < density ? Math.round(1e6 * draw()) : n)),
  ]);
  const diff = differences(base, i % 3 ? frame : frame.slice().reverse(), indexed);
  const decoded = expand(base, JSON.parse(JSON.stringify(diff)));
  assert.deepEqual(decoded, frame);
}
assert.equal(JSON.stringify(base), frozen);
const one: Reference = [["one", [0, 0, 0, 0]]];
for (const frame of [
  false,
  [null],
  [[0, 1, 1]],
  [[0, 0, 1, 0, 0, 2, 1, 0]],
  [[1, 0, 1, 0]],
  [[0, 3, 2, 1, 1]],
  [[0, -1, 1, 0]],
  [[0, 0, 1, null]],
  [[0, 0, 0, 1]],
  [[0, 0, 1, 0.1]],
  [[0, 0, 1, 1e12]],
  [
    [0, 0, 1, 1],
    [0, 2, 1, 1],
  ],
  [[0, 0, 1, 1, 3]],
])
  assert.throws(() => expand(one, frame as number[][]));
assert.throws(() => checkReference([...base, base[0]], sizes));
assert.throws(() => checkReference([base[0], ...base.slice(0, -1)], sizes));
assert.throws(() => checkReference([["one", [0, 0, 0, NaN]]], new Map([["one", 4]])));
console.log(
  "320 independent motion samples matched exactly. Invalid ranges, duplicate rows and bad references rejected.",
);
