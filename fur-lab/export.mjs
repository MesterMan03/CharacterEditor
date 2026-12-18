import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { endianness } from "node:os";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createSwatch } from "./src/swatch.mjs";
import { presets, parseRecipe, stride, slots, count } from "./src/recipe.mjs";
import { makeView, levels } from "./src/view.mjs";
import { mainUniforms, depthUniforms } from "./src/frame.mjs";

// A render-only fixture for porting the draw path independently of brush replay.
const arg = process.argv[2] ?? "0";
const id = /^[0-5]$/.test(arg) ? Number(arg) : null;
if (endianness() !== "LE") throw Error("Fur Lab fixture export requires a little-endian host");
let recipe;
if (id === null) {
  if (statSync(arg).size > 12582912) throw Error("Swatch exceeds 12 MiB");
  recipe = parseRecipe(readFileSync(arg, "utf8"));
}
const lab = createSwatch(id ?? recipe.preset);
if (recipe) lab.load(recipe);
const label = id === null ? basename(arg, ".json") : presets[id];
const dir = join(
  fileURLToPath(new URL("./dist/fixtures/", import.meta.url)),
  label.replace(/[^a-z0-9_-]+/gi, "-"),
);
mkdirSync(dir, { recursive: true });
function dump(file, data) {
  writeFileSync(join(dir, file), data);
  return { file, bytes: data.byteLength, sha256: createHash("sha256").update(data).digest("hex") };
}
const manifest = {
  preset: lab.preset,
  name: label,
  instances: {
    ...dump("roots.f32le", lab.fiber),
    count,
    strideBytes: stride * 4,
    attributes: [
      ["rootX", "rootZ", "lengthMm", "layer"],
      ["slopeX", "slopeZ", "curl", "frizz"],
      ["clump", "lockX", "lockZ", "phase"],
      ["tone", "density", "densityRoll", "width"],
      ["jitterX", "jitterZ", "speckleRoll", "frequencyRoll"],
    ],
  },
  dye: { ...dump("dye.rgba8", lab.colors), format: "rgba8unorm", width: 2048, height: 2048, slots },
  views: levels.map(({ name, n, steps }, quality) => {
    const view = makeView(lab.camera, 1024, 800, { quality });
    const main = mainUniforms(lab, view);
    return {
      name,
      instanceCount: n,
      verticesPerStrip: 2 * (steps + 1),
      main,
      depth: depthUniforms(main),
    };
  }),
};
writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(dir);
