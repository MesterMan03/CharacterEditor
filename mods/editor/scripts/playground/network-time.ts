// The simulation tick advances once per update, and stops when paused.
// Measure freshness against the host's monotonic clock. No synchronized
// clocks, client timestamps, or assumptions about display refresh rate.
const lifetimeMs = 750;
type Stamp = { sample: number; tick: number; sent: number };
export class SentFrames {
  private ring: Stamp[] = [];
  sent(sample: number, tick: number, now: number) {
    // At 30 samples/s this retains over two seconds of history per player.
    this.ring[sample % 64] = { sample, tick, sent: now };
  }
  recent(tick: number, now: number, sample?: number) {
    if (sample === undefined) {
      // Discrete tool actions carry only the tick. Several snapshots can
      // share it when the host pauses the simulation.
      return this.ring.some((v) => v.tick === tick && now >= v.sent && now - v.sent <= lifetimeMs);
    }
    const v = this.ring[sample % 64];
    return v?.sample === sample && v.tick === tick && now >= v.sent && now - v.sent <= lifetimeMs;
  }
}

// A frame can acknowledge several inputs at once. Time the newest one so
// slow rendering does not count the time between the coalesced inputs twice.
export class InputDelay {
  private waiting = new Map<number, number>();
  ms?: number;
  sent(serial: number, now: number) {
    this.waiting.set(serial, now);
  }
  received(ack: number, now: number) {
    const sent = this.waiting.get(ack);
    if (sent === undefined) return;
    for (const n of this.waiting.keys()) if (n <= ack) this.waiting.delete(n);
    const elapsed = Math.max(0, now - sent);
    this.ms = this.ms === undefined ? elapsed : this.ms + (elapsed - this.ms) * 0.18;
  }
  // Enough room for ~30 movement updates/s on longer trips. Always bound
  // the queue, coalescing taps and mouse deltas once it fills.
  get limit() {
    return Math.max(3, Math.min(8, Math.ceil((this.ms ?? 0) * 0.03) + 1));
  }
}
