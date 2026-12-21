import type { Reel } from "./tape-file.ts";
import { check } from "./rules.ts";

export type Rows = Reel["frames"][number]["rows"];
export type Reference = [string, number[]][];
// The roster carries one complete frame. Every following packet is relative
// to that fixed reference, never to an earlier packet. A busy client may
// therefore jump straight to the latest sample with no recovery round trip.
export function reference(rows: Rows): Reference {
  return rows.map(([id, data]) => {
    check(data, "Incomplete initial transform");
    return [id, data];
  });
}
export function checkReference(base: Reference, widths: Map<string, number>) {
  check(Array.isArray(base) && base.length === widths.size, "Missing initial transforms");
  const unique = new Set<string>();
  for (const pair of base) {
    check(Array.isArray(pair) && pair.length === 2, "Invalid initial transform");
    const [id, data] = pair;
    check(
      !unique.has(id) &&
        Array.isArray(data) &&
        data.length === widths.get(id) &&
        data.every((n) => Number.isSafeInteger(n) && Math.abs(n) <= 1e10),
      "Invalid initial transform",
    );
    unique.add(id);
  }
}
// An entry starts with the roster index, then runs of [start, count, ...values].
// Bridge up to two unchanged scalars when that is cheaper than a new header.
// Values retain the recording's original precision, including small finger bends.
export function differences(base: Reference, rows: Rows, indexes: ReadonlyMap<string, number>) {
  check(rows.length === base.length, "Scene changed during capture");
  const updates: number[][] = [];
  for (const [id, now] of rows) {
    const index = indexes.get(id);
    check(index !== undefined && now, "Missing live track");
    const prev = base[index][1];
    check(now.length === prev.length, "Character changed during capture");
    let change: number[] | undefined;
    for (let i = 0; i < now.length;) {
      if (now[i] === prev[i]) {
        i++;
        continue;
      }
      change ??= [index];
      const start = i;
      let end = i + 1;
      for (i = end; i < now.length && i - end <= 2; i++) if (now[i] !== prev[i]) end = i + 1;
      change.push(start, end - start);
      for (let j = start; j < end; j++) change.push(now[j] - prev[j]);
    }
    if (change) updates.push(change);
  }
  return updates;
}
export function expand(base: Reference, updates: number[][]): Reference {
  check(Array.isArray(updates) && updates.length <= base.length, "Invalid motion sample");
  const result = base.slice();
  for (const run of updates) {
    check(Array.isArray(run) && run.length >= 4, "Invalid motion track");
    const index = run[0];
    check(
      Number.isSafeInteger(index) &&
        index >= 0 &&
        index < base.length &&
        result[index] === base[index],
      "Unknown or repeated motion track",
    );
    const [id, original] = base[index];
    check(run.length <= 1 + original.length * 3, "Motion track too large");
    const data = original.slice();
    let end = 0;
    for (let i = 1; i < run.length;) {
      const offset = run[i++],
        count = run[i++];
      check(
        Number.isSafeInteger(offset) &&
          offset >= end &&
          Number.isSafeInteger(count) &&
          count >= 1 &&
          offset + count <= data.length &&
          i + count <= run.length,
        "Malformed motion range",
      );
      end = offset + count;
      for (let j = offset; j < end; j++) {
        const change = run[i++];
        check(Number.isSafeInteger(change) && Math.abs(change) <= 2e10, "Invalid motion value");
        data[j] += change;
      }
    }
    result[index] = [id, data];
  }
  return result;
}
