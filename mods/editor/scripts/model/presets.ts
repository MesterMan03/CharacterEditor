import type { RampStop } from "./recipe.ts";
import { PI, rgb, clamp, smooth, mix } from "../math.ts";
import { count, stride, grid, slots } from "./recipe.ts";
function hash(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, z: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    s = smooth(x - ix),
    t = smooth(z - iz),
    n = ix + iz * 17137 + 163713;
  return mix(mix(hash(n), hash(n + 1), s), mix(hash(n + 17137), hash(n + 17138), s), t);
}
export function makeRamp(stops: RampStop[]) {
  const p = stops.map<[number, number[], boolean]>((a) => [a[0], rgb(a[1]), a[2]]),
    out = new Uint8Array(slots * 4);
  for (let j = 0; j < slots; j++) {
    let t = (j / (slots - 1)) * 100,
      i = 1;
    while (i < p.length - 1 && p[i][0] < t) i++;
    const a = p[i - 1],
      b = p[i],
      f = b[2] ? +(t >= b[0]) : clamp((t - a[0]) / (b[0] - a[0]));
    for (let k = 0; k < 3; k++) out[j * 4 + k] = Math.round(mix(a[1][k], b[1][k], f));
    out[j * 4 + 3] = 255;
  }
  return out;
}
function gradient(s: string) {
  return makeRamp(
    s.split(" ").map((w) => {
      const [t, c] = w.split("/");
      return [Number(t.replace("!", "")), "#" + c, t.includes("!")];
    }),
  );
}
const red = [
  "0/433639 48/985336 100/df965a",
  "0/54342b 30/b6541d 80/ee8634 100/f7a75c",
  "0/674435 42/d96d28 71/f69a3c 74!/9c4920 93!/eda25c 100/f8ddb1",
  "0/3e2d29 47/9d4821 72/da6c24 80!/3a2521 100/241d20",
];
const white = [
  "0/82756c 42/c6b8a4 100/efe2d0",
  "0/968879 40/e5d9c6 100/fffaed",
  "0/b9a893 56/efe4d4 100/fffcf2",
  "0/87817b 60/fcf3e7 100/fffdf5",
];
const silver = [
  "0/1c1920 60/37343c 100/56545b",
  "0/171922 56/343640 100/86888d",
  "0/211e24 62/302f39 68!/cccacf 85/eeece1 92!/26242a 100/17161c",
  "0/17171e 70/22232a 100/39353a",
];
const dark = [
  "0/191516 60/302326 100/412c20",
  "0/38231c 56/342625 100/251d20",
  "0/2a1b18 60/332522 100/1b1715",
  "0/201619 100/1f1512",
];
const tan = [
  "0/675849 55/b39572 100/e4ca99",
  "0/74543c 50/c58950 100/e4bb83",
  "0/523c30 29/b68459 40!/513a27 60!/dfa967 88!/382a22 100/3e2e22",
  "0/a47850 80/dbb779 100/2a2621",
];
const teal = [
  "0/113239 60/175963 100/258482",
  "0/16404a 74/298982 100/4ab095",
  "0/194953 56/207874 82/3ebc9d 100/92dfba",
  "0/193f44 100/51bfad",
];
const banks = [red, white, silver, dark, tan, teal].map((l) => l.map(gradient));

export function* initializeSteps(
  id: number,
  fiber: Float32Array,
  colors: Uint8Array,
  groups: number[][],
  batch: number,
) {
  let rng = 38192741;
  function random() {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return rng / 4294967296;
  }
  groups.forEach((a) => (a.length = 0));
  for (let i = 0; i < count; i++) {
    if (i && i % batch === 0) yield;
    const n = i * stride,
      x = random() - 0.5,
      z = random() - 0.5,
      v = random(),
      l = v < 0.42 ? 0 : v < 0.78 ? 1 : 2;
    groups[Math.floor((x + 0.5) * grid) + Math.floor((z + 0.5) * grid) * grid].push(i);
    const a = noise(5 * x + 4, 5 * z),
      b = noise(17 * x + 8, 17 * z - 3),
      c = noise(48 * x, 48 * z),
      d = noise(7 * x + 1, 9 * z - 2),
      shade = random();
    let idx = l === 2 && random() < (id === 0 ? 0.165 : 0.24) ? 3 : l,
      bank = 0;
    if (id === 0) {
      const edge = x - 0.13 * Math.sin(z * 4 + 0.65) + 0.095 * (a - 0.5) + 0.055 * (b - 0.5);
      if (edge < -0.275 + (random() - 0.5) * 0.045) bank = 1;
      else if (edge > 0.355 + (random() - 0.5) * 0.08 && random() < 0.58) bank = 3;
      else if (l === 2 && shade < 0.16) idx = 1;
    }
    if (id === 1) bank = 2;
    if (id === 2 || id === 5) bank = 1;
    if (id === 3)
      bank = Math.sin(x * 31 + z * 4 + a * 3.8 + b * 1.1) > 0.38 + (random() - 0.5) * 0.3 ? 3 : 4;
    if (id === 4) bank = 5;
    colors.set(banks[bank][idx], i * slots * 4);
    const len = [
        [17, 32, 49],
        [19, 37, 55],
        [26, 38, 53],
        [9, 17, 26],
        [14, 20, 23],
        [16, 23, 29],
      ][id][l],
      fluff = id === 4 || id === 5;
    const jx = random() + random() - 1,
      jz = random() + random() - 1,
      s = fluff ? 0.28 : 1,
      coherent = (a - 0.5) * 1.25 + (b - 0.5) * 0.52 + (c - 0.5) * 0.18;
    const dx =
        s * (-0.15 + coherent + Math.sin(z * 8 + x * 4) * 0.34) + jx * (l === 0 ? 0.48 : 0.24),
      dz =
        s * (1.55 + x * 0.36 + (d - 0.5) * 0.95 + (b - 0.5) * 0.22) + jz * (l === 0 ? 0.45 : 0.22);
    const cx = x * 27,
      cz = z * 27;
    let lockX = 0,
      lockZ = 0,
      dist = 100;
    for (let px = Math.floor(cx) - 1; px <= Math.floor(cx) + 1; px++)
      for (let pz = Math.floor(cz) - 1; pz <= Math.floor(cz) + 1; pz++) {
        const k = px + pz * 1097 + 8008,
          lx = px + hash(k) - cx,
          lz = pz + hash(k + 74822) - cz,
          q = lx * lx + lz * lz;
        if (q < dist) {
          dist = q;
          lockX = lx / 27;
          lockZ = lz / 27;
        }
      }
    fiber.set(
      [
        x,
        z,
        len * (1 + (random() - 0.5) * (fluff ? 0.19 : 0.33) + 0.18 * (a - 0.5) + 0.09 * (c - 0.5)),
        l,
        dx,
        dz,
        (fluff ? 0.13 : 0.041) * (0.36 + random()),
        (0.032 + 0.055 * random()) * (l === 0 ? 2 : 1),
        fluff ? 0.25 : 0.52,
        lockX,
        lockZ,
        random() * 2 * PI,
        (shade - 0.5) * 0.53 + (b - 0.5) * 0.24 + (a - 0.5) * 0.19 + (c - 0.5) * 0.11,
        0.98,
        random(),
        (0.76 + random() * 0.42) * [0.84, 1, 1.08][l],
        jx,
        jz,
        random(),
        random(),
      ],
      n,
    );
  }
}
