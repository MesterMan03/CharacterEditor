import { bakeSurface } from "../mods/editor/scripts/render/bakeSurface.ts";
import { rgb } from "../mods/editor/scripts/math.ts";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import type { BakedCoat } from "../mods/fur/scripts/sdk.ts";

export async function bake(source: string, base: string, descriptor: string) {
  const layout = tiledLayout();
  const model = createSwatch(0, layout);
  const recipe = parseRecipe(await Bun.file(source).text());
  for (const _ of model.loadSteps(recipe)) {
    /* offline replay */
  }
  const {
    side,
    length,
    thickness,
    density,
    taper,
    exposure,
    shadow,
    sheen,
    rough,
    trans,
    variation,
  } = model.scene;
  const surface = bakeSurface(model.fiber, model.colors, model.scene, rgb(model.scene.back));
  const data: BakedCoat = {
    surfaceWords: surface.length,
    version: 1,
    count: layout.order.length,
    material: {
      side,
      length,
      thickness,
      density,
      taper,
      exposure,
      shadow,
      sheen,
      rough,
      trans,
      variation,
    },
  };
  await mkdir(dirname(base), { recursive: true });
  await mkdir(dirname(descriptor), { recursive: true });
  await Bun.write(base + ".surface.bin", new Uint8Array(surface.buffer));
  await Bun.write(base + ".roots.bin", new Uint8Array(model.fiber.buffer));
  await Bun.write(base + ".dye.bin", model.colors);
  await Bun.write(base + ".order.bin", new Uint8Array(layout.order.buffer));
  await Bun.write(descriptor, JSON.stringify(data, null, 2) + "\n");
}
if (import.meta.main) {
  const [input, base, json] = process.argv.slice(2);
  if (!input || !base || !json)
    throw Error("Usage: bun native/bake.ts swatch.json assets/coat scripts/coat.json");
  await bake(input, base, json);
}
