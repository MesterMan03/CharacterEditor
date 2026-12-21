import type { Blueprint, Plan } from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";
const blush = "#fa6380",
  navy = "#363650",
  mint = "#72dfce",
  gold = "#ffca60";
type Item = Plan["parts"][number];
const block = (id: string, at: Point3, size: Point3, color: string, fixed = true): Item => ({
  id,
  prop: "stunts:block",
  at,
  options: { size, color, fixed },
});
const sweeper: Blueprint = {
  id: "sweeper",
  name: "Jump the sweeper",
  description:
    "Stand on a colored spot and jump when the bar arrives. Adjust the axle speed in Wiring.",
  parts: [
    {
      id: "hub",
      prop: "stunts:drum",
      at: [0, 0.21, 0],
      options: { fixed: true, color: navy, size: [0.96, 0.42, 0.96] },
    },
    { id: "arm", prop: "boom", at: [0, 0.63, 0], options: { mass: 65 } },
    {
      id: "cap",
      prop: "stunts:drum",
      at: [0, 0.92, 0],
      options: { fixed: true, size: [0.67, 0.22, 0.67], color: gold },
    },
    ...[blush, mint, gold, "#8c86ff"].map((color, i): Item => ({
      id: "spot-" + i,
      prop: "stunts:drum",
      at: [
        Math.cos(Math.PI * 0.5 * i + 0.73) * 2.65,
        0.04,
        Math.sin(Math.PI * 0.5 * i + 0.73) * 2.65,
      ],
      options: { size: [1.2, 0.08, 1.2], fixed: true, color, friction: 1 },
    })),
  ],
  joints: [
    {
      kind: "motor",
      a: "hub",
      b: "arm",
      localA: [0, 0.42, 0],
      axis: [0, 1, 0],
      speed: 1.75,
      force: 1100,
      damping: 180,
    },
  ],
};
export function dominoes(n: number, curve: number): Plan {
  const parts: Item[] = [];
  let x = 0,
    z = 0;
  for (let i = 0; i < n; i++) {
    const theta = (i * curve * Math.PI) / 180;
    const k = block(
      "tile-" + i,
      [x, 0.415, z],
      [0.46, 0.82, 0.127],
      [blush, mint, gold, navy][i % 4],
      false,
    );
    k.angles = [0, i * curve, 0];
    k.options!.mass = 1.2;
    parts.push(k);
    x += Math.sin(theta) * 0.34;
    z += Math.cos(theta) * 0.34;
  }
  return { parts };
}
const gallery: Blueprint = {
  id: "gallery",
  name: "Tin can alley",
  description:
    "Shoot the five targets. The scoreboard counts one hit per target per shot, including ricochets.",
  parts: [
    block("shelf", [0, 0.83, 0], [4.4, 0.15, 0.65], navy),
    ...[-1, 1].map((k, i) => block("post-" + i, [k * 1.98, 0.39, 0], [0.22, 0.78, 0.62], mint)),
    ...Array.from({ length: 5 }, (_, i): Item => ({
      id: "target-" + i,
      prop: "target",
      at: [(i - 2) * 0.75, 1.29, 0],
    })),
    block("beam", [0, 2.1, 0], [4.4, 0.16, 0.41], navy),
    ...[-1, 1].map((k, i) => block("stand-" + i, [k * 2.08, 1.44, 0], [0.15, 1.18, 0.4], blush)),
    ...[-1, 1].map((k, i): Item => ({
      id: "light-" + i,
      prop: i ? "stunts:aqua" : "stunts:pink",
      at: [k * 1.87, 2.33, 0],
      options: { fixed: true, on: !!i },
    })),
  ],
  signals: [0, 1].map((i) => ({
    source: "beam",
    target: "light-" + i,
    event: "timer",
    action: "activate",
    interval: 0.83,
  })),
};
const wrecking: Blueprint = {
  id: "swing",
  name: "Wrecking ball",
  description:
    "Pull the ball with the physics gun and let go. Use a stack of crates as a backstop.",
  parts: [
    ...[-1, 1].map((k, i) => block("post-" + i, [k * 1.61, 1.99, 0], [0.18, 3.98, 0.42], navy)),
    block("rail", [0, 4, 0], [3.6, 0.19, 0.39], gold),
    {
      id: "ball",
      prop: "stunts:ball",
      at: [0, 1.83, -2],
      options: { mass: 48, size: [1.12, 1.12, 1.12], color: blush, bounce: 0.22 },
    },
    ...[-1, 0, 1].map((k, i): Item => ({
      id: "case-" + i,
      prop: "stunts:crate",
      at: [k * 0.89, 0.45, 1.77],
    })),
    ...[-0.5, 0.5].map((k, i): Item => ({
      id: "tower-" + i,
      prop: "stunts:crate",
      at: [k * 0.89, 1.31, 1.77],
    })),
    { id: "peak", prop: "stunts:crate", at: [0, 2.19, 1.77] },
  ],
  joints: [{ a: "rail", b: "ball", kind: "rope", length: 2.96 }],
};
const vortex: Blueprint = {
  id: "vortex",
  name: "Anti-gravity blender",
  description: "Drop in props or walk into the ring for a very floaty spin.",
  parts: [
    {
      id: "base",
      prop: "stunts:drum",
      at: [0, 0.054, 0],
      options: { size: [3.8, 0.108, 3.8], color: navy, fixed: true },
    },
    ...Array.from({ length: 10 }, (_, i): Item => ({
      id: "ball-" + i,
      prop: "stunts:ball",
      at: [Math.cos(0.628 * i) * 1, 0.45 + i * 0.08, Math.sin(0.628 * i)],
      options: { color: [mint, blush, gold][i % 3], size: [0.34, 0.34, 0.34] },
    })),
  ],
  fields: [
    { attach: "base", mode: "vortex", radius: 3.3, strength: 14 },
    { attach: "base", mode: "float", radius: 3.35, strength: 12, falloff: false },
  ],
};
const spring: Blueprint = {
  id: "bungee",
  name: "Bungee buddies",
  description: "A pair of bouncy friends on an elastic leash. Lead them around a corner.",
  parts: [-1, 1].map((k, i) => ({
    id: "buddy-" + i,
    prop: "buddy",
    at: [k, 0.56, 0],
    behavior: "fetch",
  })),
  joints: [{ kind: "spring", a: "buddy-0", b: "buddy-1", length: 1.68, stiffness: 55, damping: 3 }],
};
export const blueprints: Blueprint[] = [
  sweeper,
  gallery,
  wrecking,
  spring,
  vortex,
  { id: "dominoes", name: "Domino spiral", ...dominoes(25, 11) },
];
