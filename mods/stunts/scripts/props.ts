import type { Part, Prop, Stage } from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";

const cream = "#f1e7d8",
  steel = "#5e6578",
  rubber = "#272635",
  sun = "#ffb448",
  red = "#df604d",
  blue = "#60b5e8",
  green = "#63cec0";
const block = (
  size: Point3,
  color: string,
  position: Point3 = [0, 0, 0],
  angles?: Point3,
): Part => ({ shape: "box", size, color, position, angles });
const cylinder = (
  size: Point3,
  color: string,
  position: Point3 = [0, 0, 0],
  angles?: Point3,
): Part => ({ shape: "cylinder", size, color, position, angles });
const ball = (d: number, color: string, position: Point3 = [0, 0, 0]): Part => ({
  shape: "ball",
  size: [d, d, d],
  color,
  position,
});
const prop = (id: string, name: string, part: Part, options: Partial<Prop> = {}): Prop => ({
  id,
  name,
  category: "Shapes",
  ...part,
  ...options,
});
const sides = [-1, 1];
const corners = (make: (x: number, z: number) => Part) =>
  sides.flatMap((x) => sides.map((z) => make(x, z)));
const legs = (x: number, y: number, z: number, h: number) =>
  corners((i, j) => block([0.065, h, 0.065], steel, [i * x, y, j * z]));
const trim = (width: number, height: number, depth: number, color: string) => [
  ...sides.map((x) => block([0.047, height, 0.043], color, [x * width * 0.5, 0, depth * 0.5])),
  ...sides.map((y) => block([width, 0.047, 0.043], color, [0, y * height * 0.5, depth * 0.5])),
];
export const props: Prop[] = [
  prop("block", "Block", block([0.7, 0.7, 0.7], blue), { mass: 4 }),
  prop("ball", "Rubber ball", ball(0.49, red), { mass: 1.1, bounce: 0.78 }),
  prop("drum", "Cylinder", cylinder([0.6, 0.8, 0.6], green), { mass: 3 }),
  prop("ramp", "Ramp", { shape: "ramp", color: blue, size: [2, 1.15, 3] }, { fixed: true }),
  prop("plank", "Plank", block([2, 0.105, 0.36], "#ce9365"), { mass: 2 }),
  prop("wall", "Wall", block([3, 3, 0.18], "#a4a8ba"), { fixed: true }),
  prop("pillar", "Pillar", cylinder([0.6, 2.4, 0.6], cream), { fixed: true }),
  prop("floor", "Platform", block([3, 0.18, 3], steel), { fixed: true }),
  prop("crate", "Shipping crate", block([0.84, 0.84, 0.84], "#a96437"), {
    mass: 7,
    category: "Warehouse",
    parts: sides.flatMap((i) => [
      ...trim(0.78, 0.78, 0.86 * i, "#e8ae69"),
      block([1, 0.087, 0.04], "#e8ae69", [0, 0, 0.427 * i], [0, 0, 45]),
      block([0.13, 0.14, 0.02], cream, [0.21, -0.19, 0.425 * i]),
    ]),
  }),
  prop("barrel", "Oil drum", cylinder([0.56, 0.86, 0.56], red), {
    mass: 10,
    category: "Warehouse",
    parts: [
      ...[-0.394, -0.18, 0.18, 0.394].map((y) => cylinder([0.586, 0.046, 0.586], steel, [0, y, 0])),
      cylinder([0.09, 0.025, 0.09], rubber, [0.13, 0.43, 0.09]),
    ],
  }),
  prop("pallet", "Pallet", block([1.13, 0.13, 0.86], "#956341"), {
    mass: 8,
    category: "Warehouse",
    parts: [-3, -2, -1, 0, 1, 2, 3].map((x) =>
      block([0.13, 0.045, 0.88], "#cf9562", [x * 0.155, 0.073, 0]),
    ),
  }),
  prop("cone", "Marker", cylinder([0.29, 0.52, 0.29], red), {
    category: "Warehouse",
    mass: 1,
    parts: [
      block([0.45, 0.07, 0.45], rubber, [0, -0.246, 0]),
      cylinder([0.294, 0.112, 0.294], cream, [0, 0.089, 0]),
    ],
  }),
  prop(
    "tire",
    "Tyre",
    { shape: "ring", size: [0.8, 0.29, 0.8], color: rubber },
    { mass: 4, category: "Warehouse", bounce: 0.36 },
  ),
  prop(
    "bag",
    "Punching bag",
    { shape: "capsule", color: red, size: [0.45, 1.18, 0.45] },
    {
      mass: 12,
      category: "Practice",
      parts: [
        ...sides.map((y) => cylinder([0.459, 0.094, 0.459], rubber, [0, y * 0.315, 0])),
        block([0.25, 0.12, 0.02], cream, [0, 0.1, 0.22]),
      ],
    },
  ),
  prop(
    "pin",
    "Bowling pin",
    { shape: "capsule", size: [0.2, 0.56, 0.2], color: cream },
    {
      mass: 0.95,
      category: "Practice",
      parts: [
        cylinder([0.204, 0.045, 0.204], red, [0, 0.111, 0]),
        cylinder([0.204, 0.025, 0.204], red, [0, 0.17, 0]),
      ],
    },
  ),
  prop("bowling", "Bowling ball", ball(0.39, "#5350a6"), {
    mass: 12,
    category: "Practice",
    parts: [
      [0.06, 0.07],
      [-0.045, 0.074],
      [0, -0.032],
    ].map(([x, y]) => ball(0.047, rubber, [x, y, 0.17])),
  }),
  prop("mat", "Landing mat", block([2.5, 0.28, 2.1], blue), {
    fixed: true,
    category: "Practice",
    bounce: 0.56,
    parts: [block([2.51, 0.068, 2.12], cream, [0, 0, 0])],
  }),
  prop("cube", "Foam cube", block([0.57, 0.57, 0.57], "#f4818a"), {
    mass: 0.4,
    category: "Practice",
    bounce: 0.41,
  }),
  prop("chair", "Chair", block([0.54, 0.9, 0.52], green), {
    category: "Furniture",
    mass: 5,
    parts: [
      ...legs(0.2, -0.25, 0.19, 0.4),
      block([0.54, 0.09, 0.52], green),
      block([0.54, 0.38, 0.07], green, [0, 0.26, -0.22]),
    ],
    boundsOnly: true,
  }),
  prop("table", "Table", block([1.68, 0.78, 0.89], "#ce9566"), {
    category: "Furniture",
    mass: 18,
    parts: [...legs(0.7, -0.02, 0.35, 0.74), block([1.68, 0.078, 0.89], "#d4a47b", [0, 0.35, 0])],
    boundsOnly: true,
  }),
  prop("sofa", "Sofa", block([2, 0.84, 0.84], "#7660ab"), {
    category: "Furniture",
    mass: 30,
    parts: [
      ...legs(0.88, -0.36, 0.32, 0.12),
      block([1.98, 0.32, 0.82], "#7460a8", [0, -0.15, 0]),
      block([1.94, 0.5, 0.21], "#a08ad0", [0, 0.17, -0.31]),
      ...sides.map((i) => block([0.21, 0.4, 0.83], "#917cc5", [0.89 * i, 0.02, 0])),
    ],
    boundsOnly: true,
  }),
  prop("mirror", "Standing mirror", block([1.55, 2.52, 0.092], rubber), {
    device: "mirror",
    fixed: true,
    category: "Stage",
    parts: [
      ...trim(1.55, 2.52, 0.126, steel),
      ...sides.map((x) => block([0.12, 0.08, 0.56], steel, [x * 0.56, -1.23, 0])),
    ],
  }),
  prop("glass", "Mirror wall", block([4, 3, 0.09], rubber), {
    device: "mirror",
    fixed: true,
    category: "Stage",
  }),
  prop("light", "Studio lamp", ball(0.24, "#ffdd9e"), {
    category: "Stage",
    fixed: true,
    device: "lamp",
    power: 4,
  }),
  prop("pink", "Rose lamp", ball(0.24, "#ff638d"), {
    category: "Stage",
    fixed: true,
    device: "lamp",
    power: 4,
  }),
  prop("aqua", "Aqua lamp", ball(0.24, "#54e3ff"), {
    category: "Stage",
    fixed: true,
    device: "lamp",
    power: 4,
  }),
  prop("pad", "Launch pad", block([1.6, 0.12, 1.6], steel), {
    device: "pad",
    category: "Machines",
    power: 11,
    fixed: true,
    parts: [
      block([1.46, 0.06, 1.46], green, [0, 0.049, 0]),
      ...sides.map((x) => block([0.74, 0.01, 0.14], cream, [x * 0.26, 0.08, 0], [0, x * 42, 0])),
    ],
  }),
  prop("rocket", "Thruster", cylinder([0.49, 0.78, 0.49], steel), {
    device: "thruster",
    mass: 3,
    power: 49,
    category: "Machines",
    parts: [cylinder([0.44, 0.2, 0.44], sun, [0, -0.387, 0]), ball(0.46, red, [0, 0.34, 0])],
  }),
  prop("plate", "Pressure plate", block([1.16, 0.093, 1.16], rubber), {
    device: "plate",
    fixed: true,
    category: "Machines",
    parts: [block([1.02, 0.05, 1.02], sun, [0, 0.044, 0])],
  }),
  prop("fan", "Lift fan", cylinder([1.42, 0.19, 1.42], steel), {
    device: "fan",
    category: "Machines",
    fixed: true,
    power: 21,
    parts: [0, 60, 120].map((a) => block([1.18, 0.04, 0.16], green, [0, 0.087, 0], [0, a, 0])),
  }),
  prop("magnet", "Magnet", ball(0.65, blue), {
    device: "magnet",
    category: "Machines",
    fixed: true,
    power: 19,
    parts: [cylinder([0.67, 0.17, 0.67], red)],
  }),
  prop("belt", "Conveyor", block([1.5, 0.2, 3.8], rubber), {
    device: "conveyor",
    category: "Machines",
    fixed: true,
    power: 6,
    parts: [-3, -2, -1, 0, 1, 2, 3].map((i) => block([1.43, 0.04, 0.075], sun, [0, 0.1, i * 0.52])),
  }),
  prop("spinner", "Spinning bar", block([3.8, 0.21, 0.23], red), {
    device: "motor",
    category: "Machines",
    fixed: true,
    power: 1.8,
    parts: [cylinder([0.39, 0.33, 0.39], steel)],
  }),
  prop("balloon", "Balloon", ball(0.71, "#eb81c1"), {
    device: "balloon",
    mass: 0.37,
    power: 4.7,
    category: "Machines",
    parts: [cylinder([0.14, 0.11, 0.14], red, [0, -0.369, 0])],
  }),
];

export const stages: Stage[] = [
  {
    id: "studio",
    name: "Studio",
    ground: "#777489",
    tile: "#9997ad",
    sky: "#333144",
    horizon: "#8a869c",
    description: "A quiet, open room for posing and portraits.",
  },
  {
    id: "grid",
    name: "Open grid",
    ground: "#8790a3",
    tile: "#cdd2de",
    sky: "#5b8bc7",
    horizon: "#f6e8df",
    size: 180,
    description: "Room for large builds and extremely long throws.",
  },
  {
    id: "rehearsal",
    name: "Mirror room",
    ground: "#796b72",
    tile: "#b8928c",
    sky: "#413342",
    horizon: "#dec1bd",
    objects: [
      { prop: "glass", at: [0, 1.5, -2.8] },
      { prop: "aqua", at: [2.7, 2.45, -1.7] },
      { prop: "pink", at: [-2.7, 2.45, -1.7] },
    ],
    description: "A wide mirror with two coloured lights.",
  },
  {
    id: "yard",
    name: "Stunt yard",
    ground: "#778287",
    tile: "#adbcbc",
    sky: "#4d8abc",
    horizon: "#e6eced",
    size: 90,
    objects: [
      { prop: "crate", at: [2, 0.42, 0] },
      { prop: "crate", at: [2, 1.27, 0] },
      { prop: "barrel", at: [2.9, 0.45, -0.5] },
      { prop: "ramp", at: [-3, 0.575, -2] },
      { prop: "pad", at: [0, 0.06, -4] },
      { prop: "mat", at: [-3, 0.14, -5] },
      { prop: "plate", at: [2.4, 0.047, -3.3] },
      { prop: "spinner", at: [2.6, 0.82, -5.5] },
      { prop: "wall", at: [0, 1.5, -9] },
      { prop: "wall", at: [3, 1.5, -9] },
      { prop: "wall", at: [-3, 1.5, -9] },
    ],
    description: "Launchers, crates and a low-flying obstacle.",
  },
];
