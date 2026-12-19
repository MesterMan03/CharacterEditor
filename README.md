# Character Editor

Create an editable character in Whatever Engine. Choose **Human**, **Furry** or **Fursuit** at startup. The **Chase** and **Apex** examples use the same parts, material and brush system as other suits. Use **Single sheet** for the original swatch workflow.

## Build a character

1. Use **Anatomy → Parts** to pick a region on the model, swap its profile, then set dimensions in centimetres and pile in millimetres. Turn off linked sides to change one limb. Use the leg controls to switch between digitigrade and plantigrade stances.
2. Use **Sculpt** to brush across the joined surface. **Head** frames the face. Only the fursuit family has a static **Face** panel. Pick an expression first, then refine the features. Fitted heads also have cheek depth and muzzle controls.
3. Under **Grooming**, click with **Tuft** to lift a lock or drag to aim it. **Shift + wheel** changes brush radius. **Fibers → Plush locks** changes the taper and lighting of each bundle.
4. **Colors → Coat** sets the base palette and markings. Under **Patterns**, choose a mask, pigment and angle, then click on the coat. Positive spacing repeats stamps as you drag. Use **Restore** to reveal the underlying coat.
5. Under **Extras**, place a decoration on the surface and drag it to move it. You can adjust its size, color, offset and orientation. Decorations are rigid.
6. **Randomize** starts a new look in the selected family. Undo restores the previous look. Press **H** to hide or restore the interface and **Ctrl+N** to open the picker.

Save a project to keep editable parts and authored brush data. Keep its content mods installed. History stays in the current session. See [character mods and offline baking](docs/character-mods.md) to add a collection or ship a baked actor without the editor.

## Run on Windows x64

Use the sibling Whatever checkout with the graphics SDK changes in this workspace. From that checkout run `bun run build:runtime`, `bun run build:guest` and `bun run build:native`. The player needs the JavaScriptCore libraries under `target/debug/jsc`. Use this trusted local configuration only with trusted mods.

The launcher selects the newest complete editor and player pair under the sibling checkout's `target/debug` or `target/character-editor/debug`. Pass `-Bin` to choose a specific build. The separate directory allows rebuilding while another Studio is open.

From CharacterEditor run `pwsh -File run.ps1 -Editor`, then choose **Play client** or press F5. Run `pwsh -File run.ps1` to start the player directly. Open the project in Studio or run `../Whatever/target/debug/wmod.exe project bind-sdk .` to refresh the ignored TypeScript SDK paths.

## Make a hollow tube

1. Open **Anatomy → Shape**. In **Grid** view the two sides that can join are purple. Increase **Base width** to about 180 cm and choose **Half turn** to see the open curve.
2. Choose **Connect edges**. The sides now share a row of vertices. Both rims stay open. Choose **End** to look through the tube, or **Reopen seam** to return to the previous bend. Width becomes circumference while the seam is closed.
3. Adjust **Sideways curve** and **Vertical arch** for the overall silhouette. In **Profile**, click the surface to place a cross section. Drag to shift it, or change the width, depth and falloff radius in the panel. Add a section close to either end for a taper or combine several for a more complex outline.
4. In **Sculpt**, hold the left button and move to paint. **Build** and **Carve** add and subtract material. **Inflate** and **Deflate** follow individual normals. **Pinch**, **Spread**, **Crease** and **Ridge** shape lines. **Flatten**, **Smooth** and **Restore** clean up local edits. **Grab** pulls one patch with the cursor. Enable **Mirror** to work on both sides. Shift + wheel changes the radius.
5. Switch between **Clay**, **Grid** and **Fur**. The left rail opens **Grooming**, **Colors**, **Fibers** and **Lighting**. Right drag orbits, Shift + drag pans and the wheel zooms. **F** frames the mesh, **H** hides the UI and **R** in Anatomy resets the shape. Esc cancels an active mesh edit. Each completed drag, seam change or reset is one undo step.

Ctrl+S saves the editable mesh and coat together. Ctrl+O opens a project or an old swatch. PNG exports the selected view without the UI. The surface starts as a thin, two-sided 32 by 20 grid. Fine brushes automatically subdivide nearby patches, including over the seam. **Grid** shows the changing detail. **Clear sculpting** removes both the offsets and the extra detail while keeping the profile. The mesh can still fold through itself under strong pulls. Refinement is bounded to four levels per patch and 8,192 cells across the object.

### Physical sizes

One local engine unit is one metre. Dimensions, section offsets, falloff and brush radius use centimetres. Pile length, cut targets, dye boundaries and temporary inspection lengths use millimetres. Root and tip diameters use micrometres. The pile length is a reference for the preset, so the undercoat and guard hairs keep their different lengths. A cut target uses the current pile scale. Resizing the pile later scales the groom. Dye bands use each individual shaft's length at paint time. Gradient stops are shared from root to tip and show their position at the reference length.

Strength, hardness and light response remain dimensionless. **Fibers > Density** sets the target number of base fibers per square metre. The panel shows the measured area and the resulting target before grooming, distance LOD, surface contact and optional fine fluff. A 300 cm square covers 100 times the area of a 30 cm square. At the same density it has 100 times the target population.

The editor keeps 131,072 stable grooming guides. It measures triangle area relative to UV area, thins compressed regions and generates additional roots on stretched triangles. Changing tessellation alone leaves the density unchanged. Generated roots inherit their guide's color, shape and contact limit. The order buffer holds up to 1,572,864 base candidates, enough for a 320 cm square at maximum density. More extreme deformations use a representative subset. This measures the authored mesh before any game entity transform.

Existing projects use the previous guide value as the density for one square metre. The editor converts version 1 project sizes on import and retains the original interpretation of past strokes. Saving writes version 2.

## Mod layout

- [core](mods/core/mod.toml) owns the [initial scene](mods/core/scenes/studio.wscene), camera, backing mesh and ambient light. It has no dependencies or script.
- [fur](mods/fur/mod.toml) publishes the [renderer SDK](mods/fur/scripts/sdk.ts) and [strand shader](mods/fur/assets/shaders/coat.wgsl). It starts no workbench and creates no camera, lights or panels.
- [editor](mods/editor/mod.toml) depends directly on core and fur. Its [scene patch](mods/editor/changes/patch/core/scenes/studio.wscene) adds the studio backdrop, key and rim lights and enables camera MSAA. The [client](mods/editor/scripts/app.ts) supplies indexed geometry to the existing coat entity. The native ScreenPanel widgets use rounded fills, vector icons, retained clipping groups and [Inter](mods/editor/assets/fonts/Inter-LICENSE).

The main coat draws camera-facing ribbons in the engine scene depth buffer. It reads the active camera, mesh world pose and the engine's ambient, directional and point light uniform. The first directional light supplies the strand self-shadow map. The standard uniform covers four directional lights and eight point lights. Clustered spots, baked probes and engine shadow sampling are outside this path.

## Ship a coat in a game

Include `mods/fur` in the game's project alongside its own independent core and a client mod. In the client mod's manifest declare direct dependencies on `core = "*"` and `fur = "^0.1.0"`. The game supplies the camera, lights and a mesh entity.

Bake a work file once during asset preparation. For example, from this checkout run

```powershell
bun native/bake.ts mods/editor/scripts/model/Moonrise.json ../MyGame/mods/game/assets/coat ../MyGame/mods/game/scripts/coat.json
```

Replace the first path with a saved project to bake your shape. Both formats write three guide streams and a material descriptor. The game loads its own assets and needs no editor code or undo data.

- A flat swatch writes a v1 descriptor and a 42.5 KiB filtered surface map. Use a unit XZ surface at local Y zero.
- A shaped sheet writes a v4 descriptor, `coat.mesh.json` and `coat.anchors.bin`. Set the entity's mesh to `game://coat.mesh.json`. The renderer resolves each guide against the actual stitched triangles. The order stream includes additional roots and the descriptor records its length separately from the guide count. The SDK still reads v2 and v3 baked meshes with their original populations. Rebake those meshes for area-aware density. This path adjusts strand detail with distance and skips the flat distance atlas and crowd preview.

```ts
import { Engine, Scene } from "@whatever-engine/api";
import { attachBakedCoat } from "@mods/fur";
import data from "./coat.json";

let coat: ReturnType<typeof attachBakedCoat>;
Engine.on("init", () => {
  const surface = Scene.initialScene()!.get("coat");
  coat = attachBakedCoat(surface, "game://coat", data);
});
Engine.on("tick", () => coat.update());
```

Call `coat.destroy()` on removal. Games with prepared typed arrays can use `attachCoat` instead. See the [standalone test game](native/game.ts) and its [staging script](native/standalone.ts). Neither the editor mod nor its scene patch is installed in that fixture.

### Surface contact

For shaped coats the GPU checks four segments along each guide against a hierarchy of triangle bounds. It trims the shaft just before the first intersection. The main draw, shadows and PNG export use the same cutoff. The check runs on attachment, mesh, groom or pile-length changes. Camera motion and dye edits reuse the result. Generated children share their guide's test. Tiny folds, sharp curls and divergent children may still intersect. This is a rendering approximation and does not change the saved groom.

## Groom and paint

Choose **Hide UI** in the status bar or press **H** for a full-width inspection view. Drag to orbit, use the wheel to zoom and choose **Show UI** or press **H** to resume editing. Whatever Studio also has its own **Hide UI** toggle in the viewport toolbar. Disable **VSync** under **Settings** for uncapped profiling.

Choose a coat preset. **Grooming** changes the pile and **Colors** paints the whole coat or a selected layer. Moonrise replays 27 editable strokes. Right drag or Space orbits, middle drag or Shift pans, and the wheel zooms. Shift + wheel changes brush size over the canvas, as do the bracket keys. Use Ctrl+Z and Ctrl+Y for history. Two contacts pinch and pan.

The circular brush uses a projected spatial index frozen at the start of each drag. Top view targets roots. Lower angles use a point along each curved shaft and a coarse depth test to avoid painting through the pile. The picker approximates visibility, so the outline cannot predict every moving tip. The projection is recorded with new strokes for repeatable saves. Older strokes still replay in root space.

At close range, Studio targets 98,304 base samples per square metre and eight segments before the material mask. **Fibers > Fine fluff** sets the maximum fibers per guide in Fine. The default cap is 8x. The 16x option reaches its full density at a projected width of 3,440 pixels. When moving, Fine tapers toward 2x over 90 ms. After 160 ms of inactivity, the children return over another 160 ms. Child fibers inherit the guide's dye, mix the lean with a compatible neighbor when available, and vary root position, length, splay, tone and curl phase. Brush edits and picking still operate on the guides. The visible count is submitted instances, including candidates rejected for density or layer isolation.

For flat swatches, **Fibers > Distance LOD > Aggressive** gradually thins the coat as it shrinks on screen. Each fiber has a stable fade interval. Guard hairs and edge fibers tend to survive longest. Curve vertices move into place as segments are added, and the shader tapers newly generated fibers. The baked surface fades in underneath the pile and smoothly blends between its four texture resolutions.

For a standard coat viewed from above, strands alone cover the old 192-pixel switch. The mesh starts contributing below 155 projected pixels. Its full height and opacity arrive at 58 pixels, with the remaining wisps tapering away by 28 pixels. Long coats and grazing angles keep detail longer. The zoom range extends down to 0.01x for testing. Brush strokes, isolation, tip inspection and PNG exports use the strand path. The 100 and 400 previews share one mesh draw in Aggressive mode. The regular previews share a rendered texture. Choose **Single** to paint.

**Settings** can further reduce guide counts and tessellation during interaction. PNGs use a separate orthographic camera for the indexed sheet and any visible coat. Framing, light selection and edge coverage may differ from the scene.

### Game LOD

Pass `{aggressive:true, span:projectedWidthInPixels}` to a baked coat's update to switch automatically. Older descriptors retain strands until rebaked. `copies` is the desired count per guide from 1 to 16. For mixed distances, `planCoats(spans, previousFarFlags, budget)` splits a default 131,072-guide budget across projected widths. Supply zero for invisible surfaces. It returns per-slot update options and can send small shares to the mesh. The previous flags argument is accepted for compatibility and can be an empty array. The current plan depends only on visible widths and budget. Equal-size actors share the same level. With aggressive updates, the supplied copy count acts as an upper bound. The budget covers unit-area guide prefixes. Authored area, skinning, overdraw, extra copies and shading affect the final cost.

For a distant crowd, group placements sharing a surface and material. Create `distantBatch("game://coat.surface.bin", capacity)` once per group. Each frame call `batch.update(matrices, data.material)` with a Float32Array of visible column-major world transforms, 16 floats each. An empty array hides the batch. Call `batch.destroy()` on removal. This path needs only the surface file and material. Reserve individual full coat attachments for near shots because each owns its guide storage and light maps.

### Project files

Editable JSON recipes live under `%LOCALAPPDATA%\Whatever\character_editor\editor\swatches`. Copy older recipes from `core\swatches` into the editor folder to open them. The file stores the current mesh, coat settings and strokes. Strokes made before reshaping share the surface they were painted on for reproducible replay. Mesh undo history stays in memory. Undo and redo swap affected records directly. Large sessions still consume memory and loading a work file replays its strokes.

## Checks

- `bun native/check.ts` checks the browser fixtures against the model, projected brushes, replay, history, touch and LOD.
- `bun native/mesh-check.ts` checks seam topology, framing, sculpt tools, hidden walls, brush selection, undo and saved projects.
- `bun ../Whatever/node_modules/typescript/bin/tsc --noEmit` checks the client and SDK.
- `pwsh -File native/smoke.ps1` checks the patched scene, native panels, shaping, sculpting, side painting, undo and redo, files and PNG export.
- `pwsh -File native/smoke.ps1 -Standalone` bakes Moonrise and a sculpted tube and runs the separate game without the editor. Both tests use non-activating background mode and isolated storage. Add `-Bin ../Whatever/target/character-editor/debug` for the separate Studio build.
- [Density and distance measurements](docs/native/distance.md) cover the current rasterizer. Use `native/optics.ps1` for controlled PNGs.
- [Earlier measured results](docs/native/scene-profile.md) include idle, Studio and Fine comparisons. [Scene profiling](native/profile.ps1) runs an isolated, offscreen 1920 by 1057 player. Run `./native/profile.ps1 -Bin ../Whatever/target/character-editor/debug` then `bun native/profile-report.ts (Get-ChildItem .bench/split/profile/latest -Recurse -Filter capture.json).FullName`. The report separates presentations of the cached frame from fresh world submissions.
- [Rendering and simulation research](docs/fur-research.md) links the local text library and future work.
- [Previous benchmarks](docs/native/README.md) describe the original offscreen renderer. The graphics-only benchmark does not measure the new main scene and native panel compositor. [Fur Lab](fur-lab/README.md) remains an independent browser reference.

[Body type references](docs/references/README.md) describe the planned character workflow.
