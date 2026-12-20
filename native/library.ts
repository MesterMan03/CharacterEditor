// The offline baker and geometry checks read the same declarative packs as the VMs.
import { installPack } from "../mods/editor/scripts/character/library.ts";
import type { CharacterPack } from "../mods/fur/scripts/sdk.ts";
import { collection as fursuit } from "../mods/fursuit/scripts/collection.ts";
export const collections = { fursuit } as unknown as Record<string, CharacterPack>;
export function installCollections() {
  for (const [name, pack] of Object.entries(collections)) installPack(name, pack);
}
