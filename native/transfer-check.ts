import assert from "node:assert/strict";
import {
  Incoming,
  Transfer,
  maxOutstanding,
  pieceSize,
  receipt,
  recipeLimit,
  type Piece,
} from "../mods/editor/scripts/playground/outfit-stream.ts";

// A receiver with an arbitrary delay must apply bounded backpressure even
// while another connection can finish its transfer in the same game.
const run = (text: string) => {
  const tx = new Transfer(3, text),
    rx = new Incoming();
  const queue: Piece[] = [];
  let peak = 0,
    ticks = 0,
    accepted = 0;
  let result: string | undefined;
  while (!tx.done && ticks < 50000) {
    for (let i = 0; i < 50; i++) {
      const p = tx.next();
      if (!p) break;
      assert.equal(Buffer.from(p.content, "utf8").toString("utf8"), p.content);
      queue.push(p);
    }
    peak = Math.max(peak, queue.length);
    assert.ok(queue.length <= maxOutstanding);
    ticks++;
    if (ticks % 13) continue;
    const piece = queue.shift()!;
    assert.ok(piece && piece.offset === accepted);
    accepted += piece.content.length;
    result = rx.take(piece);
    tx.confirm(receipt(piece));
    assert.equal(tx.progress, accepted / text.length);
  }
  assert.equal(accepted, text.length);
  assert.equal(peak, Math.min(maxOutstanding, Math.ceil(text.length / pieceSize)));
  assert.equal(tx.next(), undefined);
  assert.equal(queue.length, 0);
  assert.equal(result, text);
};
run("a");
run("x".repeat(pieceSize));
run("x".repeat(pieceSize - 1) + "🐾é");
run("x".repeat(5923436));
run("x".repeat(recipeLimit));
if (process.argv[2]) run(await Bun.file(process.argv[2]).text());
const tx = new Transfer(1, "a".repeat(3 * pieceSize));
const rx = new Incoming();
const first = tx.next()!,
  second = tx.next()!;
assert.throws(() => tx.confirm({ model: 2, offset: pieceSize }));
assert.throws(() => tx.confirm(receipt(second)));
assert.throws(() => tx.confirm({ model: 1, offset: 1 }));
assert.throws(() => rx.take(second));
assert.equal(rx.take(first), undefined);
assert.throws(() => rx.take(first));
assert.throws(() => rx.take({ ...second, model: 5 }));
assert.throws(() => rx.take({ ...second, total: 2 * pieceSize }));
tx.confirm(receipt(first));
assert.throws(() => tx.confirm(receipt(first)));
assert.throws(() => new Transfer(1, ""));
assert.throws(() => new Transfer(1, "a".repeat(recipeLimit + 1)));
console.log("Character streaming passed slow receivers, size limits, Unicode and invalid receipts");
