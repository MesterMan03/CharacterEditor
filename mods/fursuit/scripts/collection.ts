import type { BodyAttachment, CharacterPack, SuitPattern } from "@mods/fur";
import { stencils } from "./stencils";
import { projects } from "./projects";
import { looks, starter } from "./looks";
import { finishCut, wardrobe } from "./wardrobe";
import forms from "./forms.json";
import content from "./content.json";
import wedge from "./wedge.json";
import apple from "./apple.json";

const patterns: Record<string, SuitPattern> = {
  "head-wedge": wedge as unknown as SuitPattern,
  "head-apple": apple as unknown as SuitPattern,
};

const attachments: [NonNullable<BodyAttachment["shape"]>, string, number, string][] = [
  ["Blossom", "Blossom", 13, "#fb838b"],
  ["Star", "Star", 9, "#f7b258"],
  ["Heart", "Heart", 9, "#dd4262"],
  ["Wing", "Feathers", 41, "#e8e4d7"],
  ["Antler", "Antler", 28, "#b69067"],
  ["Horn", "Horn", 22, "#ceab82"],
  ["Sprout", "Sprout", 16, "#58936a"],
  ["Tuft", "Tuft", 16, "#ebe3c9"],
  ["Feather", "Feather", 19, "#71d2d6"],
  ["Spiral", "Coil", 29, "#c69860"],
  ["Antenna", "Antenna", 24, "#352941"],
  ["Feelers", "Plume", 25, "#40304b"],
  ["Fan", "Membrane", 60, "#ef6e21"],
  ["Fin", "Fin", 35, "#80bcca"],
  ["Glasses", "Glasses", 34, "#251d2e"],
  ["Beads", "Beads", 43, "#1bbfc7"],
  ["Ring", "Ring", 8, "#e1ac59"],
  ["Port", "Beacon", 12, "#baaeca"],
  ["Plate", "Shell", 23, "#cad3ef"],
  ["Flare", "Blades", 19, "#b7c8e4"],
  ["Sail", "Web wing", 61, "#867dd3"],
  ["Spine", "Spines", 24, "#b7897a"],
  ["Sweep", "Taper horn", 32, "#dbaf7a"],
  ["Spur", "Spur", 18, "#cac7dd"],
  ["Fluke", "Tail fin", 30, "#39b7bf"],
  ["Ridge", "Scutes", 22, "#8ac4bc"],
  ["Rod", "Band tip", 18, "#f1d8cf"],
  ["Vaned", "Layered wing", 60, "#ffdca2"],
  ["Sickle", "Raked fin", 24, "#54799a"],
  ["Fork", "Split fin", 34, "#56729a"],
  ["Branch", "Beam", 32, "#634c44"],
];
export const collection: CharacterPack = {
  ...(content as unknown as CharacterPack),
  textures: [...(content as unknown as CharacterPack).textures, ...stencils],
  attachments: [
    ...(content as unknown as CharacterPack).attachments,
    ...attachments.map(([shape, name, size, color]) => ({
      id: shape.toLowerCase(),
      name,
      shape,
      size,
      color,
    })),
  ],
  bodyTypes: (content as unknown as CharacterPack).bodyTypes.map((b) => ({
    ...b,
    portrait: "base",
    starter,
    examples: [...(b.examples ?? []), ...looks].map((v) => ({
      ...v,
      portrait: v.id,
      project: projects[v.id],
    })),
    palettes: [...(b.palettes ?? []), ...looks.map((q) => q.colors!)],
  })),
  components: [
    ...(content as unknown as CharacterPack).components.map((c) =>
      patterns[c.id]
        ? { ...c, pattern: patterns[c.id] }
        : finishCut({ ...c, ...forms[c.id as keyof typeof forms] }),
    ),
    ...wardrobe,
  ],
};
