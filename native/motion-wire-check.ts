import assert from "node:assert/strict";
import { InputDelay, SentFrames } from "../mods/editor/scripts/playground/network-time.ts";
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

// Simulate the same network with different host update rates, including
// a paused host. No sample ever relies on a client-supplied wall clock.
for (const hz of [0, 30, 60, 120, 240, 480, 1000]) {
  const history = new SentFrames();
  assert.equal(history.recent(0, 0, 0), false);
  for (let i = 1; i <= 180; i++) {
    const tick = Math.floor((i * hz) / 30);
    const now = (i * 1000) / 30;
    history.sent(i, tick, now);
    if (i > 9) {
      const earlier = Math.floor(((i - 9) * hz) / 30);
      assert.equal(history.recent(earlier, now, i - 9), true);
      assert.equal(history.recent(earlier, now), true);
      assert.equal(history.recent(earlier + 1, now, i - 9), false);
    }
    if (i > 24) assert.equal(history.recent(Math.floor(((i - 24) * hz) / 30), now, i - 24), false);
    if (i > 64) assert.equal(history.recent(tick, now, i - 64), false);
    assert.equal(history.recent(tick, now - 1, i), false);
    assert.equal(history.recent(tick + 1, now), false);
  }
  assert.equal(history.recent(6 * hz, 7000), false);
}
const input = new InputDelay();
input.sent(1, 0);
input.sent(2, 20);
input.sent(3, 40);
input.received(2, 215);
assert.equal(input.ms, 195);
assert.equal(input.limit, 7);
input.received(2, 500);
assert.equal(input.ms, 195);
input.received(3, 3040);
assert.equal(input.limit, 8);
for (let i = 4; i < 90; i++) {
  input.sent(i, i * 1000);
  input.received(i, i * 1000 + 12);
}
assert.equal(input.limit, 3);
assert.ok(Math.abs(input.ms! - 12) < 0.001);
console.log(
  "Input timing passed from pause to 1000 updates/s, including 300 ms delay and stale or unmatched samples.",
);
