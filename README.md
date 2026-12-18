# Character Editor

A Whatever Engine client for grooming and painting a coat with 131,072 editable guides and up to 2,097,152 GPU strand instances before culling and density rejection. The current surface is a flat swatch. The renderer follows a mesh entity's world transform. Arbitrary surface sampling, skinning and fur simulation are future work.

See the [character mesh plan](docs/arbitrary-meshes.md) for the proposed path from swatches to groomable, animated characters.

## Run on Windows x64

Use the sibling Whatever checkout with the graphics SDK changes in this workspace. From that checkout run `bun run build:runtime`, `bun run build:guest` and `bun run build:native`. The player needs the JavaScriptCore libraries under `target/debug/jsc`. Use this trusted local configuration only with trusted mods.

The launcher selects the newest complete editor and player pair under the sibling checkout's `target/debug` or `target/character-editor/debug`. Pass `-Bin` to choose a specific build. The separate directory allows rebuilding while another Studio is open.

From CharacterEditor run `pwsh -File run.ps1 -Editor`, then choose **Play client** or press F5. Run `pwsh -File run.ps1` to start the player directly. Open the project in Studio or run `../Whatever/target/debug/wmod.exe project bind-sdk .` to refresh the ignored TypeScript SDK paths.

## Mod layout

- [core](mods/core/mod.toml) owns the [initial scene](mods/core/scenes/studio.wscene), camera, backing mesh and ambient light. It has no dependencies or script.
- [fur](mods/fur/mod.toml) publishes the [renderer SDK](mods/fur/scripts/sdk.ts) and [strand shader](mods/fur/assets/shaders/coat.wgsl). It starts no workbench and creates no camera, lights or panels.
- [editor](mods/editor/mod.toml) depends directly on core and fur. Its [scene patch](mods/editor/changes/patch/core/scenes/studio.wscene) adds the floor, key and rim lights and enables camera MSAA. The [client](mods/editor/scripts/app.ts) attaches to the named entities. Widgets use native ScreenPanel entities with retained clipping groups. The mod handles pointer and keyboard input.

The main coat draws camera-facing ribbons in the engine scene depth buffer. It reads the active camera, mesh world pose and the engine's ambient, directional and point light uniform. The first directional light supplies the strand self-shadow map. The standard uniform covers four directional lights and eight point lights. Clustered spots, baked probes and engine shadow sampling are outside this path.

## Ship a coat in a game

Include `mods/fur` in the game's project alongside its own independent core and a client mod. In the client mod's manifest declare direct dependencies on `core = "*"` and `fur = "^0.1.0"`. The game supplies a mesh with a unit XZ surface at local Y zero, a camera and lights.

Bake a work file once during asset preparation. For example, from this checkout run

```powershell
bun native/bake.ts mods/editor/scripts/model/Moonrise.json ../MyGame/mods/game/assets/coat ../MyGame/mods/game/scripts/coat.json
```

This writes the three guide streams, a 42.5 KiB filtered surface map and a material descriptor. A full swatch uses 26.5 MiB on disk before packaging. There are no brushes, UI, camera settings, lamps, stroke records or undo buffers in this output. The client imports the descriptor and loads the binary assets from its own mod namespace.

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

## Edit a swatch

Choose **Hide UI** in the status bar or press **H** for a full-width inspection view. Drag to orbit, use the wheel to zoom and choose **Show UI** or press **H** to resume editing. Whatever Studio also has its own **Hide UI** toggle in the viewport toolbar. Disable **VSync** under **Settings** for uncapped profiling.

Choose a preset. **Groom** changes shape and **Color** paints the whole pile or a selected layer. Moonrise replays 27 editable strokes. Right drag or Space orbits, middle drag or Shift pans, and the wheel zooms. Shift + wheel changes brush size over the canvas, as do the bracket keys. Use Ctrl+Z and Ctrl+Y for history, and Ctrl+S and Ctrl+O for files. Two contacts pinch and pan.

The circular brush uses a projected spatial index frozen at the start of each drag. Top view targets roots. Lower angles use a point along each curved shaft and a coarse depth test to avoid painting through the pile. The picker approximates visibility, so the outline cannot predict every moving tip. The projection is recorded with new strokes for repeatable saves. Older strokes still replay in root space.

At close range, Studio uses 98,304 guides and eight segments. **Fibers > Fine fluff** sets the maximum fibers per guide in Fine. The default cap is 8x. The 16x option reaches its full density at a projected width of 3,440 pixels. When moving, Fine tapers toward 2x over 90 ms. After 160 ms of inactivity, the children return over another 160 ms. Child fibers inherit the guide's dye, mix the lean with a compatible neighbor when available, and vary root position, length, splay, tone and curl phase. Brush edits and picking still operate on the guides. The visible count is submitted instances, including candidates rejected for density or layer isolation.

**Fibers > Distance LOD > Aggressive** gradually thins the coat as it shrinks on screen. Each fiber has a stable fade interval. Guard hairs and edge fibers tend to survive longest. Curve vertices move into place as segments are added, and the shader tapers newly generated fibers. The baked surface fades in underneath the pile and smoothly blends between its four texture resolutions.

For a standard coat viewed from above, strands alone cover the old 192-pixel switch. The mesh starts contributing below 155 projected pixels. Its full height and opacity arrive at 58 pixels, with the remaining wisps tapering away by 28 pixels. Long coats and grazing angles keep detail longer. The zoom range extends down to 1% for testing. Brush strokes, isolation, tip inspection and PNG exports use the strand path. The 100 and 400 previews share one mesh draw in Aggressive mode. The regular previews share a rendered texture. Choose **Single** to paint.

**Settings** can further reduce guide counts and tessellation during interaction. PNGs use the strand path with the same optical model and a separate orthographic camera. Framing, light selection and edge coverage may differ from the scene.

### Game LOD

Pass `{aggressive:true, span:projectedWidthInPixels}` to a baked coat's update to switch automatically. Older descriptors retain strands until rebaked. `copies` is the desired count per guide from 1 to 16. For mixed distances, `planCoats(spans, previousFarFlags, budget)` splits a default 131,072-guide budget across projected widths. Supply zero for invisible surfaces. It returns per-slot update options and can send small shares to the mesh. The previous flags argument is accepted for compatibility and can be an empty array. The current plan depends only on visible widths and budget. Equal-size actors share the same level. With aggressive updates, the supplied copy count acts as an upper bound. The budget covers guides only. It excludes skinning, overdraw, extra copies and shading.

For a distant crowd, group placements sharing a surface and material. Create `distantBatch("game://coat.surface.bin", capacity)` once per group. Each frame call `batch.update(matrices, data.material)` with a Float32Array of visible column-major world transforms, 16 floats each. An empty array hides the batch. Call `batch.destroy()` on removal. This path needs only the surface file and material. Reserve individual full coat attachments for near shots because each owns its guide storage and light maps.

Work files store editable JSON recipes under `%LOCALAPPDATA%\Whatever\character_editor\editor\swatches`. Earlier versions used `core\swatches`. Copy old recipes into the editor folder to open them. The open session keeps reversible per-stroke changes in memory. Undo and redo swap affected records directly. There is no fixed stroke, point or cumulative work cap. Large sessions still consume memory and loading a work file replays its strokes.

## Checks

- `bun native/check.ts` checks the browser fixtures against the model, projected brushes, replay, history, touch and LOD.
- `bun ../Whatever/node_modules/typescript/bin/tsc --noEmit` checks the client and SDK.
- `pwsh -File native/smoke.ps1` checks the patched scene, native panels, side painting, undo and redo, files and PNG export.
- `pwsh -File native/smoke.ps1 -Standalone` bakes Moonrise and runs the separate game without the editor. Both tests set Whatever's non-activating background mode and use isolated storage.
- [Density and distance measurements](docs/native/distance.md) cover the current rasterizer. Use `native/optics.ps1` for controlled PNGs.
- [Earlier measured results](docs/native/scene-profile.md) include idle, Studio and Fine comparisons. [Scene profiling](native/profile.ps1) runs an isolated, offscreen 1920 by 1057 player. Run `./native/profile.ps1 -Bin ../Whatever/target/character-editor/debug` then `bun native/profile-report.ts (Get-ChildItem .bench/split/profile/latest -Recurse -Filter capture.json).FullName`. The report separates presentations of the cached frame from fresh world submissions.
- [Rendering and simulation research](docs/fur-research.md) links the local text library and future work.
- [Previous benchmarks](docs/native/README.md) describe the original offscreen renderer. The graphics-only benchmark does not measure the new main scene and native panel compositor. [Fur Lab](fur-lab/README.md) remains an independent browser reference.

[Body type references](docs/references/README.md) describe the planned character workflow.
