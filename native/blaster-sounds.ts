// Short, original arcade effects. Run once with Bun to regenerate the pack.
// No build-time dependency, remote samples or speaker access.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
const out = join(import.meta.dir, "../mods/blasters/assets/sounds");
await mkdir(out, { recursive: true });
const rate = 32000,
  tau = 2 * Math.PI;
let state = 757992;
const noise = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2147483648 - 1;
function chirp(t: number, a: number, b: number, length: number) {
  return Math.sin(tau * (b * t + (a - b) * length * (1 - Math.exp(-t / length))));
}
function pop(t: number, n: number) {
  if (t < 0) return 0;
  return 0.63 * n * Math.exp(-t * 111) + 0.4 * chirp(t, 460, 105, 0.004) * Math.exp(-t * 75);
}
const patches: Record<string, [number, (t: number, n: number, low: number) => number]> = {
  zip: [
    0.28,
    (t, n, l) =>
      0.46 * pop(t, n) +
      0.55 * Math.exp(-23 * t) * chirp(t, 1500, 261, 0.04) +
      0.33 * l * Math.exp(-34 * t),
  ],
  soda: [
    0.14,
    (t, n, l) =>
      0.45 * pop(t, n) +
      0.44 * Math.exp(-45 * t) * (chirp(t, 660, 95, 0.033) + 0.5 * chirp(t, 1560, 540, 0.013)) +
      1.1 * l * Math.exp(-66 * t),
  ],
  needle: [
    0.47,
    (t, n, l) =>
      0.53 * pop(t, n) +
      0.43 * Math.exp(-14 * t) * chirp(t, 2310, 430, 0.031) +
      0.27 * Math.exp(-9 * t) * chirp(t, 1457, 902, 0.116) +
      0.34 * l * Math.exp(-41 * t),
  ],
  confetti: [
    0.49,
    (t, n, l) =>
      Math.exp(-16 * t) * (0.44 * chirp(t, 158, 49, 0.027) + 1.2 * l + 0.29 * n) +
      0.29 * pop(t - 0.112, n) +
      0.33 * pop(t - 0.188, n),
  ],
  skip: [
    0.32,
    (t, n, l) =>
      0.44 * pop(t, n) +
      0.57 * Math.exp(-22 * t) * chirp(t, 410, 1420, 0.035) +
      0.21 * Math.exp(-9 * t) * chirp(t, 862, 620, 0.07) +
      0.25 * l * Math.exp(-39 * t),
  ],
  hoover: [
    0.44,
    (t, n, l) =>
      0.41 * pop(t, n) +
      Math.exp(-11 * t) *
        (0.55 * chirp(t, 70, 477, 0.111) + 0.18 * chirp(t, 125, 1243, 0.227) + 0.56 * l),
  ],
  click: [
    0.41,
    (t, n, l) =>
      0.66 * pop(t, n) +
      0.43 * pop(t - 0.053, n) +
      0.8 * pop(t - 0.213, l) +
      0.6 * pop(t - 0.239, n),
  ],
  rocket: [
    0.62,
    (t, n, l) =>
      0.62 * pop(t, n) +
      0.75 * Math.exp(-t * 14) * chirp(t, 296, 52, 0.029) +
      (0.9 * l + 0.12 * n + 0.31 * chirp(t, 915, 201, 0.15)) *
        (1 - Math.exp(-t * 46)) *
        Math.exp(-t * 6.4),
  ],
  boom: [
    0.96,
    (t, n, l) =>
      0.29 * pop(t, n) +
      0.57 * Math.exp(-t * 4.9) * chirp(t, 188, 42, 0.044) +
      0.31 * chirp(t, 329, 72, 0.076) * Math.exp(-t * 7) +
      (1.4 * l + 0.23 * n * Math.exp(-t * 6)) * Math.exp(-t * 4.8) +
      0.21 * pop(t - 0.179, n) +
      0.18 * pop(t - 0.259, l),
  ],
};
for (const [id, [seconds, sample]] of Object.entries(patches)) {
  const count = Math.floor(rate * seconds);
  const wav = Buffer.alloc(44 + 2 * count);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(2 * rate, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(2 * count, 40);
  let low = 0;
  for (let i = 0; i < count; i++) {
    const n = noise();
    low += 0.2 * (n - low);
    const x = sample(i / rate, n, low) * Math.min(i / 28, 1, (count - i) / 300);
    wav.writeInt16LE(Math.round(24000 * Math.tanh(x * 1.1)), 44 + 2 * i);
  }
  await Bun.write(join(out, id + ".wav"), wav);
}
