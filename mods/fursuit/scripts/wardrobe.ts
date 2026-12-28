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
const contours: Record<string, NonNullable<Cut["contour"]>> = {
  "chest-soft-shell": [24, 5, 2, 1],
  "chest-hero": [76, 11, 6, 6],
  "chest-plush": [6, 9, 3, 0],
  "chest-jacket": [52, 4, 8, 2],
  "waist-padded": [34, 3, -1, 0],
  "waist-dumpling": [12, 9, -3, 0],
  "waist-shaped": [26, 3, -6, 1],
  "hips-padded": [21, 1, 6, 2],
  "hips-drop-seat": [30, 2, 12, 5],
  "hips-trim": [46, 1, 4, 2],
};
export function finishCut(c: BodyComponent): BodyComponent {
  if (contours[c.id]) return { ...c, contour: contours[c.id] };
  const paw = trim[c.id];
  if (!paw) return c;
  if (c.id === "hand-open")
    return { ...c, bend: -2.1, sections: palm, paw: { ...paw, spread: 122, curl: 0.14 } };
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
    contour: [49, 8, 3, 4],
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
    contour: [-21, 11, 1, -3],
    sections: [
      [0, 1, 1, 0, 0],
      [0.3, 1.08, 1.09, 0, 1.8],
      [0.56, 1, 1.08, 0, 2.1],
      [0.88, 0.94, 1, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("chest", "crew", "Crew", 43, 30, 27, 22, {
    contour: [32, 4, 2, 1],
    sections: [
      [0, 1, 1, 0, 0],
      [0.34, 1, 1.025, 0, 0.63],
      [0.68, 0.985, 1.01, 0, 0],
      [0.94, 0.941, 1.09, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("waist", "tuck", "Rib tuck", 33, 26, 21, 15, {
    contour: [28, 3, -4, 1],
    sections: [
      [0, 1, 1, 0, 0],
      [0.46, 0.95, 0.97, 0, 0],
      [1, 1.06, 1, 0, 0],
    ],
  }),
  cut("waist", "barrel", "Soft barrel", 44, 34, 18, 17, {
    contour: [36, 4, -2, 0],
    sections: [
      [0, 1, 1, 0, 0],
      [0.46, 1.02, 1.02, 0, 1.1],
      [1, 1, 1, 0, 1.1],
    ],
  }),
  cut("waist", "fleece", "Fleece", 39, 30, 20, 20, {
    contour: [15, 2, -2, 0],
    sections: [
      [0, 1, 1, 0, 0],
      [0.46, 1, 1.02, 0, 0.6],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("hips", "pear", "Pear", 51, 35, 23, 23, {
    contour: [28, 1, 7, 4],
    sections: [
      [0, 1, 1, 0, 0],
      [0.52, 1.05, 1.06, 0, -0.5],
      [1, 0.91, 0.95, 0, 0],
    ],
  }),
  cut("hips", "sport", "Runner", 41, 29, 20, 12, {
    contour: [46, 0, 6, 3],
    sections: [
      [0, 1, 1, 0, 0],
      [0.52, 0.98, 1.07, 0, -1.35],
      [1, 0.96, 0.94, 0, 0],
    ],
  }),
  cut("hips", "scoop", "Scoop", 45, 32, 20, 20, {
    contour: [23, 0, 6, 1],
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
  // Keep the new patterns at the end so existing catalog indices are stable.
  cut("head", "vulpine", "Fox mask", 36, 34, 36, 19, {
    bend: 2.4,
    sections: [
      [0, 0.89, 0.95, 0, 0.1],
      [0.33, 1.02, 1.01, 0, -0.5],
      [0.54, 0.94, 1.02, 0, -0.7],
      [0.75, 0.87, 1, 0, -0.4],
      [0.9, 0.84, 0.89, 0, 0],
      [1, 0.88, 0.74, 0, 0],
    ],
  }),
  cut("head", "hare", "Sweetheart", 40, 37, 35, 15, {
    bend: 1.9,
    sections: [
      [0, 0.91, 0.88, 0, 1.2],
      [0.14, 1.04, 0.96, 0, 0],
      [0.33, 1.09, 1, 0, 0],
      [0.54, 0.97, 1, 0, 0],
      [0.75, 0.91, 1.03, 0, -0.6],
      [1, 1.16, 1.04, 0, -0.9],
    ],
  }),
  cut("head", "hawk", "Hawk", 36, 39, 32, 12, {
    bend: 3.1,
    sections: [
      [0, 1, 0.91, 0, 0],
      [0.33, 0.97, 1.04, 0, -0.6],
      [0.54, 1.02, 1.12, 0, -1.7],
      [0.75, 1.06, 1.14, 0, -2.8],
      [0.9, 1.15, 1.24, 0, -3.3],
      [1, 1.08, 1.12, 0, -3.8],
    ],
  }),
  cut("head", "hart", "Hart", 33, 35, 39, 13, {
    bend: 2.8,
    sections: [
      [0, 0.85, 0.87, 0, 1.6],
      [0.33, 0.92, 0.94, 0, 0.8],
      [0.54, 0.97, 1, 0, 0],
      [0.75, 1.09, 1.03, 0, -1.3],
      [1, 1.06, 1.09, 0, -2.5],
    ],
  }),
  cut("head", "drake", "Drake", 39, 41, 33, 8, {
    bend: 3.8,
    sections: [
      [0, 0.93, 0.87, 0, 0.8],
      [0.33, 1.05, 1, 0, 0],
      [0.54, 1.02, 1.04, 0, -0.5],
      [0.75, 1.02, 1.19, 0, -2.1],
      [0.9, 1.05, 1.31, 0, -3.5],
      [1, 1.04, 1.39, 0, -4.7],
    ],
  }),
  cut("head", "cub", "Cub", 42, 36, 34, 16, {
    bend: 1.3,
    sections: [
      [0, 0.99, 0.91, 0, 0],
      [0.33, 1.04, 0.98, 0, 0],
      [0.54, 1.08, 1, 0, 0],
      [0.75, 1.14, 1.01, 0, 0],
      [0.9, 1.09, 0.96, 0, 0],
      [1, 1.11, 0.86, 0, 0],
    ],
  }),
  cut("neck", "bib", "Shawl", 30, 29, 9, 47, {
    contour: [-12, 9, 4, -3],
    sections: [
      [0, 1, 1, 0, 0],
      [0.44, 1.14, 1.03, 0, 0.6],
      [1, 0.86, 0.9, 0, 0],
    ],
  }),
  cut("neck", "arch", "Arched", 21, 24, 14, 24, {
    contour: [18, 1, 6, 2],
    sections: [
      [0, 1, 1, 0, 0],
      [0.44, 0.98, 1, 0, -0.6],
      [1, 1.05, 1, 0, 1.4],
    ],
  }),
  cut("chest", "mantle", "Broad mantle", 56, 36, 31, 34, {
    contour: [87, 12, 8, 7],
    sections: [
      [0, 0.87, 0.92, 0, 0],
      [0.24, 0.94, 1, 0, 0.4],
      [0.43, 0.96, 1.06, 0, 1.2],
      [0.71, 1.02, 1.02, 0, 0.8],
      [0.94, 1.07, 1.08, 0, -0.3],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("chest", "dove", "Puffed bib", 42, 39, 26, 42, {
    contour: [-32, 15, 2, -3],
    sections: [
      [0, 1, 1, 0, 0],
      [0.24, 1.13, 1.01, 0, 1.7],
      [0.5, 1.08, 1.05, 0, 2.2],
      [0.71, 0.98, 1, 0, 1.4],
      [0.94, 0.88, 0.99, 0, 0.6],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("chest", "vest", "Box vest", 47, 31, 32, 16, {
    contour: [92, 3, 3, 2],
    sections: [
      [0, 1.08, 1, 0, 0],
      [0.24, 1.11, 1, 0, 0],
      [0.65, 0.99, 1, 0, 0],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("chest", "slope", "Sloped yoke", 39, 28, 30, 17, {
    contour: [23, 6, 1, 2],
    sections: [
      [0, 1, 1, 0, 0],
      [0.24, 0.99, 0.92, 0, 0],
      [0.56, 1, 1, 0, 0],
      [0.94, 0.88, 0.91, 0, 0],
      [1, 0.94, 1, 0, 0],
    ],
  }),
  cut("waist", "saddle", "High waist", 32, 26, 25, 13, {
    contour: [40, 3, -7, 1],
    sections: [
      [0, 1.22, 1.12, 0, 0],
      [0.46, 1.04, 1.01, 0, 0],
      [1, 0.95, 0.94, 0, 0.4],
    ],
  }),
  cut("waist", "column", "Straight cut", 43, 31, 23, 14, {
    contour: [84, 2, 1, 0],
    sections: [
      [0, 1, 1, 0, 0],
      [0.46, 1, 1, 0, -0.5],
      [1, 1.02, 1, 0, 0],
    ],
  }),
  cut("waist", "pear", "Low apron", 48, 37, 22, 25, {
    contour: [-5, 10, -3, 0],
    sections: [
      [0, 1.17, 1.07, 0, 1.4],
      [0.46, 1.04, 1.06, 0, 1.1],
      [1, 0.96, 1, 0, 1.3],
    ],
  }),
  cut("hips", "haunch", "High haunch", 55, 37, 25, 31, {
    contour: [39, 0, 11, 6],
    sections: [
      [0, 1, 0.97, 0, -1.2],
      [0.52, 1.04, 1, 0, -1.4],
      [1, 0.82, 0.9, 0, 0],
    ],
  }),
  cut("hips", "flank", "Flared flank", 48, 33, 24, 24, {
    contour: [61, 1, 8, 3],
    sections: [
      [0, 1.09, 1, 0, -0.4],
      [0.52, 1.03, 1.07, 0, 0],
      [1, 0.89, 0.93, 0, 0.4],
    ],
  }),
  cut("hips", "trunk", "Block cut", 45, 31, 18, 16, {
    contour: [92, 3, 3, 1],
    sections: [
      [0, 1, 1, 0, 0],
      [0.52, 0.98, 0.99, 0, 0],
      [1, 1.07, 1.02, 0, 0],
    ],
  }),
  cut("thigh", "drum", "Padded knee", 28, 34, 34, 25, {
    stance: digi,
    bend: 12,
    sections: [
      [0, 1, 1, 0, 0],
      [0.12, 0.98, 0.98, 0, -1.2],
      [0.38, 1.03, 1.12, 0, 0.2],
      [0.75, 1.13, 1.18, 0, 2.9],
      [1, 0.95, 1.02, 0, 1.3],
    ],
  }),
  cut("shin", "anklet", "Low heel", 18, 22, 36, 18, {
    stance: digi,
    bend: 11,
    end: 1.04,
    sections: [
      [0, 1, 1, 0, 0],
      [0.17, 1, 0.97, 0, 1],
      [0.39, 0.88, 0.84, 0, 0],
      [0.59, 1.06, 1.09, 0, -2.4],
      [0.77, 1.13, 1.05, 0, -1.2],
      [1, 1, 1, 0, 0],
    ],
  }),

  // A deep, high shoulder and a soft drop over the cuff. The bright
  // contrast between clipped and long pieces is carried by the pile.
  cut("arm", "set-in", "Set-in sleeve", 20, 21, 28, 47, {
    bend: 0.6,
    sections: [
      [0, 1, 1, 0, 0],
      [0.12, 1.15, 1.16, -0.75, 0],
      [0.34, 1.18, 1.16, -0.2, 0],
      [0.7, 1.03, 1, 0, -0.7],
      [1, 1.06, 1.09, 0, 0],
    ],
  }),
  cut("arm", "bolero", "Drop shoulder", 19, 23, 29, 25, {
    bend: -1.6,
    sections: [
      [0, 1, 1, 0, 0],
      [0.12, 0.87, 1.01, 0, 0.5],
      [0.34, 0.94, 1.03, 0, -0.4],
      [0.7, 1.24, 1.31, 0.25, -2.6],
      [1, 0.97, 1.06, 0, -1],
    ],
  }),
  cut("arm", "crest", "Wing mantle", 17, 24, 24, 58, {
    bend: 4.7,
    sections: [
      [0, 1, 1, 0, 0],
      [0.12, 1.28, 1.21, 0.42, -1.7],
      [0.34, 1.07, 1.16, 0, -1.4],
      [0.7, 0.85, 0.87, 0, -0.2],
      [1, 0.84, 0.86, 0, 0],
    ],
  }),
  cut("forearm", "ruff", "Flag cuff", 18, 21, 23, 55, {
    end: 1.04,
    bend: -2,
    sections: [
      [0, 1, 1, 0, 0],
      [0.21, 0.91, 0.86, 0, 0],
      [0.44, 1, 1.05, 0, -1.1],
      [0.76, 1.21, 1.43, 0.43, -3.3],
      [1, 0.92, 1, 0, 0],
    ],
  }),
  cut("forearm", "brushed", "Long guard", 17, 18, 26, 38, {
    bend: -1.4,
    end: 1.13,
    sections: [
      [0, 1, 1, 0, 0],
      [0.21, 1.15, 1.17, 0, -0.6],
      [0.44, 1.1, 1.09, 0.2, -0.5],
      [0.76, 1, 0.93, 0, 0],
      [1, 1.08, 1.02, 0, 0],
    ],
  }),
  cut("forearm", "gauntlet", "Gauntlet", 19, 19, 21, 9, {
    end: 1.37,
    bend: -3.8,
    sections: [
      [0, 1, 1, 0, 0],
      [0.21, 0.97, 1.07, 0.4, 0],
      [0.44, 1.09, 1.04, 0.7, 0],
      [0.76, 0.93, 0.9, 0, 0],
      [1, 1.18, 1.23, 0, 0],
    ],
  }),
  cut("hand", "pocket", "Pocket paw", 17, 14, 15, 12, {
    bend: -2.7,
    paw: { ...tips("round", 3, 105, 129, 0, 1), curl: 0.87, lengths: [91, 105, 81] },
    sections: palm,
  }),
  cut("hand", "rake", "Raking claw", 21, 13, 19, 7, {
    bend: -3.3,
    paw: {
      ...tips("tapered", 4, 131, 84, 29),
      curl: 0.42,
      lengths: [106, 116, 104, 89],
      claw: "#eddac3",
    },
    sections: palm,
  }),
  cut("hand", "otter", "River glove", 16, 11, 17, 14, {
    bend: -2.8,
    paw: { ...tips("round", 5, 102, 72, 8), curl: 0.38, lengths: [93, 107, 105, 91, 78] },
    sections: palm,
  }),
  cut("thigh", "trouser", "Straight leg", 25, 28, 37, 48, {
    stance: plant,
    bend: 0.6,
    sections: [
      [0, 1, 1, 0, 0],
      [0.12, 1.04, 1.01, 0, 0],
      [0.38, 0.95, 0.97, 0, 0],
      [0.75, 1.02, 1.04, 0, 0],
      [1, 1.13, 1.15, 0, -0.52],
    ],
  }),
  cut("shin", "gaiter", "Plush gaiter", 21, 23, 37, 43, {
    stance: plant,
    bend: 2.4,
    end: 1.46,
    sections: [
      [0, 1, 1, 0, 0],
      [0.17, 1.1, 1.02, 0, 0],
      [0.39, 1.02, 0.97, 0, -0.64],
      [0.59, 1.1, 1.1, 0, 0],
      [0.77, 1.44, 1.3, 0, 0.67],
      [1, 1.04, 1.04, 0, 0],
    ],
  }),
  cut("shin", "hare", "Rabbit hock", 20, 24, 29, 26, {
    stance: digi,
    bend: 9.6,
    end: 1.31,
    sections: [
      [0, 1, 1, 0, 0],
      [0.17, 1.11, 1.09, 0, 0.87],
      [0.39, 0.96, 1.01, 0, -0.41],
      [0.59, 0.94, 1.05, 0, -0.1],
      [0.77, 1.34, 1.32, 0, -0.4],
      [1, 1, 1, 0, 0],
    ],
  }),
  cut("foot", "street", "Outdoor paw", 27, 16, 36, 13, {
    stance: plant,
    paw: { ...tips("round", 4, 115, 91, 12), outsole: true, lengths: [95, 106, 108, 93] },
    sections: sole,
  }),
  cut("foot", "stomp", "Bunny boot", 33, 19, 42, 18, {
    stance: digi,
    paw: { ...tips("round", 3, 109, 0), outsole: true, lengths: [105, 106, 94] },
    sections: sole,
  }),
  cut("foot", "rake", "Raptor", 24, 15, 35, 7, {
    stance: digi,
    paw: { ...tips("tapered", 3, 126, 97, 36), claw: "#ffe2b7", lengths: [101, 129, 88] },
    sections: sole,
  }),
  cut("tail", "pennon", "Fan tail", 32, 7, 59, 12, {
    bend: 41,
    bias: -0.07,
    sections: [
      [0, 0.46, 1, 0, 0],
      [0.25, 0.64, 1, 0, 0],
      [0.54, 0.92, 0.83, 0, 0],
      [0.8, 1.42, 0.72, 0, 0],
      [0.9, 1.92, 0.63, 0, 0],
      [1, 1.96, 0.48, 0, 0],
    ],
  }),
  cut("tail", "fox", "Brush", 31, 32, 89, 61, {
    bend: 28,
    bias: -0.19,
    sections: [
      [0, 0.76, 0.74, 0, 0],
      [0.29, 0.91, 0.93, 0, 0],
      [0.52, 1.01, 1.06, 0, 0],
      [0.71, 1.04, 1.12, 0, 0],
      [0.9, 0.7, 0.73, 0, 0],
      [1, 0.3, 0.3, 0, 0],
    ],
  }),
];
