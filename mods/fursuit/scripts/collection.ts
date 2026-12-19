import type { CharacterPack, SuitPattern } from "@mods/fur";
import forms from "./forms.json";
import content from "./content.json";
import wedge from "./wedge.json";
import apple from "./apple.json";

const patterns: Record<string, SuitPattern> = {
  "head-wedge": wedge as unknown as SuitPattern,
  "head-apple": apple as unknown as SuitPattern,
};

export const collection: CharacterPack = {
  ...(content as unknown as CharacterPack),
  components: (content as unknown as CharacterPack).components.map((c) =>
    patterns[c.id]
      ? { ...c, pattern: patterns[c.id] }
      : { ...c, ...forms[c.id as keyof typeof forms] },
  ),
};
