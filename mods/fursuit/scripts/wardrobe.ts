import type { BodyComponent, BodySlot } from "@mods/fur";

// Both sides share a sewing pattern. Each ring describes [station, width,
// depth, side offset, front offset] on the same socket as the other cuts.
// Sizes here are full dimensions in cm, followed by the pile in mm.
type Cut = Omit<
  BodyComponent,
  "family" | "slot" | "width" | "depth" | "length" | "pile" | "id" | "name"
>;
function cut(
  slot: BodySlot,
  id: string,
  name: string,
  width: number,
  depth: number,
  length: number,
  pile: number,
  shape: Cut = {},
): BodyComponent {
  return {
    family: "fursuit",
    id: slot + "-" + id,
    name,
    slot,
    width,
    depth,
    length,
    pile,
    ...shape,
  };
}
type Trim = NonNullable<BodyComponent["paw"]>;
function tips(
  kind: Trim["kind"],
  digits: number,
  spread: number,
  pads: number,
  clawMm = 0,
  contrast?: number,
): Trim {
  return { kind, digits, spread, pads, claw: "#302637", clawMm, contrast };
}
const plant = "plantigrade",
  digi = "digitigrade";
const palm: Cut["sections"] = [
  [0, 1, 1, 0, 0],
  [0.44, 0.941, 0.82, 0, 0],
  [0.77, 0.936, 0.67, 0, 0],
  [1, 0.787, 0.53, 0, 0],
];
const sole: Cut["sections"] = [
  [0, 1, 1, 0, 0],
  [0.26, 1, 0.95, 0, -0.8],
  [0.53, 0.92, 0.82, 0, -2],
  [0.86, 0.94, 0.8, 0, -2],
  [1, 1, 0.79, 0, -2],
];
// Update the original gloves in place so old projects keep their slot IDs.
const trim: Record<string, Trim> = {
  "hand-puffy-paw": tips("round", 3, 105, 98),
  "hand-bean-paw": tips("round", 3, 114, 124, 12, 1),
  "hand-glove": tips("tapered", 4, 95, 78, 6),
  "hand-soft": tips("round", 3, 98, 86),
  "hand-open": tips("round", 4, 107, 95),
  "foot-toon-stomp": tips("round", 3, 106, 100, 10),
  "foot-slipper": tips("round", 4, 101, 110),
  "foot-nimble": tips("tapered", 4, 94, 83, 17),
};
export function finishCut(c: BodyComponent): BodyComponent {
  const paw = trim[c.id];
  if (!paw) return c;
  return { ...c, paw, sections: c.sections ?? (c.slot === "hand" ? palm : sole) };
}

export const wardrobe: BodyComponent[] = [
  cut("head", "round", "Round shell", 38, 35, 34, 10, {
    sections: [
      [0, 0.96, 0.97, 0, 0],
      [0.31, 1.05, 1, 0, 0],
      [0.67, 1, 1.02, 0, 0],
      [1, 0.97, 1, 0, 0],
    ],
  }),
  cut("head", "dome", "High dome", 34, 36, 39, 15, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.29, 0.94, 1, 0, 0],
      [0.74, 1.05, 1.025, 0, -0.9],
      [1, 1.18, 1.2, 0, -1.7],
    ],
  }),
  cut("head", "button", "Button", 42, 34, 32, 8, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.25, 1.06, 1.025, 0, 0],
      [0.68, 0.96, 1, 0, 0],
      [1, 1.15, 1, 0, 0],
    ],
  }),
  cut("head", "streamline", "Streamline", 33, 35, 35, 6, {
    bias: 0.06,
    sections: [
      [0, 1, 0.96, 0, 0],
      [0.35, 1, 1, 0, 0.4],
      [0.63, 1, 1, 0, 0],
      [1, 1, 1.15, 0, -2.5],
    ],
  }),
  cut("neck", "cape", "Mantle", 29, 28, 8, 66, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.44, 1.08, 1.046, 0, 0.44],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("neck", "tall", "High collar", 20, 21, 17, 14, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.44, 0.98, 1, 0, 0.41],
      [1, 1, 1, 0, 0.3],
    ],
  }),
  cut("neck", "rolled", "Rolled edge", 25, 25, 6, 24, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.44, 1.06, 1.016, 0, 0.55],
      [1, 0.99, 1, 0, 0],
    ],
  }),
  cut("chest", "taper", "Power taper", 50, 33, 28, 19, {
    sections: [
      [0, 1, 0.97, 0, 0],
      [0.24, 0.94, 0.92, 0, 0],
      [0.52, 1, 1.07, 0, 1.1],
      [0.71, 1.08, 1.045, 0, 1.5],
      [0.94, 1.05, 1, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("chest", "keel", "Round keel", 45, 36, 27, 19, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.3, 1.08, 1.09, 0, 1.8],
      [0.56, 1, 1.08, 0, 2.1],
      [0.88, 0.94, 1, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("chest", "crew", "Crew", 43, 30, 27, 22, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.34, 1, 1.025, 0, 0.63],
      [0.68, 0.985, 1.01, 0, 0],
      [0.94, 0.941, 1.09, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("waist", "tuck", "Rib tuck", 33, 26, 21, 15, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.46, 0.95, 0.97, 0, 0],
      [1, 1.06, 1, 0, 0],
    ],
  }),
  cut("waist", "barrel", "Soft barrel", 44, 34, 18, 17, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.46, 1.05, 1.1, 0, 1.81],
      [1, 1, 1, 0, 1.1],
    ],
  }),
  cut("waist", "fleece", "Fleece", 39, 30, 20, 20, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.46, 1, 1.02, 0, 0.6],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("hips", "pear", "Pear", 51, 35, 23, 23, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.52, 1.05, 1.06, 0, -0.5],
      [1, 0.91, 0.95, 0, 0],
    ],
  }),
  cut("hips", "sport", "Runner", 41, 29, 20, 12, {
    sections: [
      [0, 1, 1, 0, 0],
      [0.52, 0.98, 1.07, 0, -1.35],
      [1, 0.96, 0.94, 0, 0],
    ],
  }),
  cut("hips", "scoop", "Scoop", 45, 32, 20, 20, {
    sections: [
      [0, 0.98, 1, 0, 0],
      [0.52, 1, 1, 0, -0.5],
      [1, 0.99, 1.02, 0, 0],
    ],
  }),
  cut("arm", "cap", "Capped", 18, 19, 27, 17, {
    bend: 1.9,
    sections: [
      [0, 1, 1, 0, 0],
      [0.21, 1.16, 1.04, 0.4, 0],
      [0.47, 1.06, 1.13, 0, 1],
      [0.78, 1.03, 1.07, 0, 0],
      [1, 0.96, 0.98, 0, 0],
    ],
  }),
  cut("arm", "raglan", "Raglan", 16, 17, 26, 21, {
    bend: -0.6,
    sections: [
      [0, 1, 1, 0, 0],
      [0.26, 1, 1.01, 0.35, 0],
      [0.65, 0.99, 1.02, 0, 0],
      [1, 0.98, 1, 0, 0],
    ],
  }),
  cut("arm", "plume", "Plumed", 17, 21, 23, 38, {
    bend: 5.7,
    sections: [
      [0, 1, 1, 0, 0],
      [0.28, 1, 1.08, 0, -0.6],
      [0.75, 0.96, 1.22, 0, -2],
      [1, 0.97, 1.05, 0, -1],
    ],
  }),
  cut("forearm", "brace", "Bracer", 16, 18, 24, 16, {
    end: 1.06,
    bend: -2,
    sections: [
      [0, 1, 1, 0, 0],
      [0.27, 1.06, 1.09, 0, 0.5],
      [0.52, 0.99, 0.96, 0, 0],
      [1, 0.93, 1, 0, 0],
    ],
  }),
  cut("forearm", "bell", "Bell cuff", 17, 17, 23, 26, {
    end: 1.28,
    bend: -2,
    sections: [
      [0, 1, 1, 0, 0],
      [0.25, 0.84, 0.9, 0, 0],
      [0.69, 1.02, 1.08, 0, 0.5],
      [1, 1.12, 1.1, 0, 0.8],
    ],
  }),
  cut("forearm", "fitted", "Fitted", 14, 15, 23, 19, {
    end: 1.14,
    bend: -2.8,
    sections: [
      [0, 1, 1, 0, 0],
      [0.27, 1.01, 1.04, 0, 0],
      [0.7, 1, 1, 0, 0.35],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("hand", "pillow", "Cushion paw", 21, 15, 17, 10, {
    bend: -3,
    paw: tips("round", 3, 110, 114),
    sections: palm,
  }),
  cut("hand", "mitt", "Soft mitt", 17, 12, 16, 8, {
    bend: -3,
    paw: tips("round", 4, 102, 92),
    sections: palm,
  }),
  cut("hand", "nimble", "Long fingers", 16, 11, 15, 5, {
    bend: -4,
    paw: tips("tapered", 4, 108, 66, 8),
    sections: palm,
  }),
  cut("hand", "split", "Split mitt", 16, 14, 17, 5, {
    bend: -3,
    paw: tips("split", 2, 100, 0),
    sections: palm,
  }),
  cut("hand", "web", "Webbed", 18, 11, 18, 5, {
    bend: -2,
    paw: tips("web", 4, 127, 0, 8),
    sections: palm,
  }),
  cut("hand", "fan", "Feather fan", 21, 11, 23, 8, {
    bend: 3,
    paw: tips("fan", 6, 124, 0, 0, 2),
    sections: palm,
  }),
  cut("thigh", "spring", "High spring", 27, 32, 33, 22, {
    stance: digi,
    bend: 9.5,
    sections: [
      [0, 1, 1, 0, 0],
      [0.25, 1.03, 1, 0, 0],
      [0.51, 1.065, 1.05, 0, 0.4],
      [0.75, 1, 1.075, 0, 0.6],
      [1, 0.93, 0.96, 0, 0],
    ],
  }),
  cut("thigh", "sprinter", "Sprinter", 23, 28, 37, 14, {
    stance: plant,
    bend: 2.5,
    sections: [
      [0, 1, 1, 0, 0],
      [0.22, 1.04, 1.08, 0, 0],
      [0.48, 1, 1.055, 0, 0.81],
      [0.75, 0.97, 0.99, 0, 0.7],
      [1, 0.89, 0.92, 0, 0],
    ],
  }),
  cut("thigh", "bloom", "Bloomers", 29, 33, 32, 32, {
    stance: plant,
    bend: 3.6,
    sections: [
      [0, 1, 1, 0, 0],
      [0.23, 1.08, 1.04, 0.5, 0],
      [0.51, 1.08, 1.07, 0.6, 0],
      [0.8, 1, 1.0, 0, 0],
      [1, 0.92, 0.92, 0, 0],
    ],
  }),
  cut("shin", "high", "High hock", 20, 23, 35, 17, {
    stance: digi,
    bend: 14,
    end: 1.14,
    sections: [
      [0, 1, 1, 0, 0],
      [0.2, 0.98, 1, 0, 0],
      [0.49, 1, 1.04, 0, -1],
      [0.68, 1, 1, 0, 0],
      [1, 0.97, 1, 0, 0],
    ],
  }),
  cut("shin", "calf", "Sculpted calf", 17, 19, 35, 14, {
    stance: plant,
    bend: 2.2,
    end: 1.19,
    sections: [
      [0, 1, 1, 0, 0],
      [0.18, 1, 1.01, 0, 0],
      [0.39, 1.05, 1.08, 0, -0.84],
      [0.75, 0.92, 0.98, 0, 0],
      [1, 0.93, 1, 0, 0],
    ],
  }),
  cut("shin", "boot", "Boot cut", 19, 21, 33, 22, {
    stance: plant,
    bend: 3.7,
    end: 1.34,
    sections: [
      [0, 1, 1, 0, 0],
      [0.39, 0.97, 0.96, 0, 0],
      [0.68, 1.09, 1, 0, 0],
      [0.77, 1.25, 1.16, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("foot", "plush", "Cloud step", 24, 17, 33, 11, {
    stance: digi,
    paw: tips("round", 3, 113, 102),
    sections: sole,
  }),
  cut("foot", "padded", "Padded sole", 21, 16, 30, 8, {
    stance: plant,
    paw: tips("round", 4, 106, 96),
    sections: sole,
  }),
  cut("foot", "split", "Cloven hoof", 18, 16, 24, 4, {
    stance: digi,
    paw: tips("split", 2, 100, 0),
    sections: sole,
  }),
  cut("foot", "talon", "Splayed talons", 20, 13, 28, 3, {
    stance: plant,
    paw: tips("tapered", 3, 135, 0, 34),
    sections: sole,
  }),
  cut("foot", "web", "Webbed", 23, 14, 32, 4, {
    stance: plant,
    paw: tips("web", 4, 120, 0, 8),
    sections: sole,
  }),
  cut("tail", "spindle", "Spindle", 28, 26, 63, 18, {
    bend: 4,
    bias: 0.18,
    sections: [
      [0, 1.52, 1.48, 0, 0],
      [0.21, 1.06, 1.09, 0, 0],
      [0.47, 0.94, 1.06, 0, 0],
      [0.73, 1.01, 1.09, 0, 0],
      [1, 0.68, 0.71, 0, 0],
    ],
  }),
  cut("tail", "pompom", "Pom", 22, 23, 18, 23, {
    bend: 60,
    sections: [
      [0, 1, 1, 0, 0],
      [0.3, 1.02, 1, 0, 0],
      [0.7, 1.1, 1.08, 0, 0],
      [1, 1.32, 1.32, 0, 0],
    ],
  }),
  cut("tail", "taper", "Long taper", 17, 15, 96, 12, {
    bend: -2,
    bias: 0.4,
    sections: [
      [0, 1.72, 1.55, 0, 0],
      [0.21, 1.05, 1.05, 0, 0],
      [0.51, 0.79, 0.78, 0, 0],
      [0.85, 0.61, 0.6, 0, 0],
      [1, 0.64, 0.65, 0, 0],
    ],
  }),
  cut("tail", "cord", "Whip", 9, 9, 119, 3, {
    bend: -5,
    bias: 0.26,
    sections: [
      [0, 1.75, 1.75, 0, 0],
      [0.24, 1, 1, 0, 0],
      [0.55, 0.76, 0.76, 0, 0],
      [0.85, 0.87, 0.87, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("tail", "club", "Tuft tip", 13, 12, 92, 28, {
    bend: 15,
    sections: [
      [0, 1.52, 1.52, 0, 0],
      [0.33, 0.55, 0.55, 0, 0],
      [0.58, 0.44, 0.44, 0, 0],
      [0.79, 1.19, 1.25, 0, 0],
      [1, 1.46, 1.41, 0, 0],
    ],
  }),
  cut("tail", "paddle", "Paddle", 23, 10, 74, 6, {
    bend: 2,
    sections: [
      [0, 1.1, 1.33, 0, 0],
      [0.25, 0.73, 1, 0, 0],
      [0.66, 1.08, 0.87, 0, 0],
      [0.9, 1.45, 0.78, 0, 0],
      [1, 1.53, 0.75, 0, 0],
    ],
  }),
  cut("tail", "pennant", "Pennant", 24, 9, 46, 19, {
    bend: 37,
    sections: [
      [0, 0.9, 1, 0, 0],
      [0.31, 0.69, 1, 0, 0],
      [0.68, 1, 1, 0, 0],
      [1, 1.92, 1.41, 0, 0],
    ],
  }),
  cut("tail", "bob", "Bob", 14, 15, 31, 20, { bend: 83, bias: 0.15 }),
  cut("tail", "flush", "No tail", 0, 0, 0, 0),
];
