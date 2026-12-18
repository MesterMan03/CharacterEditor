# Fur Lab reference implementation

Run the following commands in `CharacterEditor/fur-lab`. The extracted playground and CPU tests have no external package dependencies. The release HTML in the sibling `Whatever-Fur-Lab-Kit` is read only when regenerating expected values or building the side-by-side GPU test.

## Open the playground

```powershell
bun run build.mjs
```

Open [dist/Fur-Lab.html](dist/Fur-Lab.html) in a desktop browser. It includes the interface, six shaders and [Moonrise](examples/Moonrise.json). It runs offline. Click **Save swatch** for editable v1 JSON or **PNG** to export the render.

## Use the model without a browser

```js
import { createSwatch } from "./src/swatch.mjs";

const coat = createSwatch(0);
coat.brush.size = 9;
coat.palette.coat = 3; // Guard
coat.beginStroke("Comb", -0.18, 0.02);
coat.dragTo(0.18, 0.04, 0.8);
coat.endStroke();
coat.palette.pigment = "#ffe1ab";
coat.fill("Tips");
const recipe = coat.save();
coat.undo();
coat.redo();
coat.load(recipe);
```

- `createSwatch(0..5)` returns a separate model. The `brush`, `palette`, `scene` and `camera` objects are live settings. Keep values within the ranges in [recipe.mjs](src/recipe.mjs). Treat `fiber` and `colors` as read-only views. Direct writes bypass history and GPU revision tracking.
- Stroke coordinates are backing X and Z in −0.5 to +0.5. Pass normalized pressure. `endStroke(true)` cancels a stroke. `sample(x,z)` returns a hex color or null, leaving the choice of tool to the caller.
- `load` validates before replacement. `save` returns a detached object between strokes. Use `parseRecipe(text)` to read v1 JSON with the size limit.
- [view.mjs](src/view.mjs) builds the camera and projection. [frame.mjs](src/frame.mjs) computes both sets of uniforms. [webgl.mjs](src/webgl.mjs) expects a dedicated WebGL 2 context and six shader strings. [software.mjs](src/software.mjs) accepts a 2D context. The browser adapter in [web/main.mjs](web/main.mjs) owns input, redraw scheduling and file I/O.

## Export known inputs for the native renderer

```powershell
node export.mjs 0
node export.mjs examples/Moonrise.json
```

[export.mjs](export.mjs) accepts a preset index or a v1 JSON path. Each run writes an 80-byte-per-root stream, an RGBA8 atlas and a JSON manifest with SHA-256 digests, attribute order and both passes’ uniforms for all three quality levels under `dist/fixtures/<name>`. Re-exporting the same name replaces that fixture. The raw buffers contain the final state. Keep the recipe for undo and further editing.

## Verify the extraction

```powershell
node test/compare.mjs
bun run test/build-smoke.mjs
bun run test/build-gpu.mjs
```

1. The Node runner compares against [40 recorded cases](test/golden.json) and checks malformed imports, history, hard stops and camera projection. `node test/compare.mjs --record` deliberately replaces the expected values using the hash-checked original HTML. The normal check is independent of the kit.
2. Open [dist/smoke.html](dist/smoke.html) for a scripted browser check of the bundled controls. It exercises a pen stroke, undo and redo, the guard layer, a ramp change, band painting, sampling, statistics, lighting, quality and Moonrise.
3. Open [dist/compare.html](dist/compare.html) on the same GPU used for comparison. It runs both implementations on separate WebGL 2 contexts, compares every RGBA byte, measures time to a blocking readback, and checks draw and upload counts. It runs synchronously and may take several seconds. Add `#frames` to the URL to save original PNGs instead of timing. The shipped kit is required to build this test page.

The [rendering notes](../docs/fur-lab.md) cover the algorithm, measured times and the first engine integration points.
