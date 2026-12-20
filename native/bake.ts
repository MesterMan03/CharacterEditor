import { bindRig } from "./rig.ts";
import { installCollections } from "./library.ts";
import { characterGeometry, pileGeometry } from "../mods/editor/scripts/character/appearance.ts";
import { packPile } from "../mods/editor/scripts/character/geometry.ts";
import { bakeSurface } from "../mods/editor/scripts/render/bakeSurface.ts";
import { rgb } from "../mods/editor/scripts/math.ts";
import { mkdir } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { surfaceOrder } from "../mods/editor/scripts/render/population.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import { parseRecipe } from "../mods/editor/scripts/model/recipe.ts";
import { flat, packSheet } from "../mods/editor/scripts/model/sheet.ts";
import type { BakedCoat } from "../mods/fur/scripts/sdk.ts";

export async function bake(source: string, base: string, descriptor: string) {
  installCollections();
  const layout = tiledLayout();
  const model = createSwatch(0, layout);
  const recipe = parseRecipe(await Bun.file(source).text());
  for (const _ of model.loadSteps(recipe)) {
    /* offline replay */
  }
  const { lengthMm, diameterUm, tipUm, guides, exposure, shadow, sheen, rough, trans, variation } =
    model.scene;
  const { shape, reach } = model.surface;
  const { vertices, indices } = shape.body ? characterGeometry(model) : model.surface;
  const pile = shape.body ? packPile(pileGeometry(model)) : undefined;
  // The legacy distance atlas represents a flat tile. A shaped sheet ships
  // its real triangles and local attachment frames in place of that atlas.
  const surface = flat(shape)
    ? bakeSurface(model.fiber, model.colors, model.scene, rgb(model.scene.back))
    : undefined;
  const stream = surface ? undefined : packSheet(model.surface);
  const order = surface ? layout.order : surfaceOrder(model.surface, model.fiber, layout.order);
  if (!order.length) throw Error("Cannot bake a mesh with no usable surface");
  const data: BakedCoat = {
    ...(surface
      ? { version: 1, surfaceWords: surface.length }
      : {
          version: 4,
          sheet: {
            packedWords: stream!.length,
            population: order.length,
            columns: model.surface.cols,
            rows: model.surface.lines,
            closed: shape.closed,
            radius: reach,
          },
        }),
    ...(shape.body ? { character: true } : {}),
    ...(pile
      ? { pile: { area: pile.area, detailed: pile.detailed, words: pile.data.length } }
      : {}),
    count: layout.order.length,
    material: {
      lengthMm,
      diameterUm,
      tipUm,
      guides,
      exposure,
      shadow,
      sheen,
      rough,
      trans,
      variation,
      bundle: model.scene.bundle,
    },
  };
  await mkdir(dirname(base), { recursive: true });
  await mkdir(dirname(descriptor), { recursive: true });
  if (shape.body && stream) {
    const rig = bindRig(model, { vertices, indices }, stream, pile);
    const stem = descriptor.replace(/\.json$/i, "") + ".rig";
    const source = JSON.stringify(rig);
    const imports: string[] = [],
      names: string[] = [];
    // The VM limits individual modules to 4 MiB. Keep binary data out
    // of the entry point, including for large custom heads.
    for (let i = 0; i < source.length; i += 2500000) {
      const name = "chunk" + names.length,
        file = stem + "." + names.length + ".json";
      await Bun.write(file, JSON.stringify({ data: source.slice(i, i + 2500000) }));
      imports.push("import " + name + " from " + JSON.stringify("./" + basename(file)) + ";");
      names.push(name + ".data");
    }
    await Bun.write(
      stem + ".ts",
      imports.join("\n") + "\nexport default JSON.parse([" + names.join(",") + "].join(''));\n",
    );
  }
  if (pile) await Bun.write(base + ".pile.bin", new Uint8Array(pile.data.buffer));
  if (surface) {
    await Bun.write(base + ".surface.bin", new Uint8Array(surface.buffer));
  } else {
    await Bun.write(base + ".mesh.json", JSON.stringify({ vertices, indices, doubleSided: true }));
    await Bun.write(
      base + ".anchors.bin",
      new Uint8Array(stream!.buffer, stream!.byteOffset, stream!.byteLength),
    );
  }
  await Bun.write(base + ".roots.bin", new Uint8Array(model.fiber.buffer));
  await Bun.write(base + ".dye.bin", model.colors);
  await Bun.write(
    base + ".order.bin",
    new Uint8Array(order.buffer, order.byteOffset, order.byteLength),
  );
  await Bun.write(descriptor, JSON.stringify(data, null, 2) + "\n");
}
if (import.meta.main) {
  const [input, base, json] = process.argv.slice(2);
  if (!input || !base || !json)
    throw Error("Usage: bun native/bake.ts swatch.json assets/coat scripts/coat.json");
  await bake(input, base, json);
}
