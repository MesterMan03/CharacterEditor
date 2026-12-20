# Character Editor

This build opens the fursuit gallery. Choose **Start building** for a fresh suit or click one of 16 portraits. The Human and Furry collections are disabled in this test project. Their source folders remain available. See the [rendered studies and references](docs/studies/README.md) for all 14 new projects and the face grooming comparison.

## Build a character

1. **Anatomy → Parts** swaps one of twelve body regions. Unlink the pair to change a single limb. For gloves and footwear with separate digits, set the count, spread and pad size, then choose a digit to vary its length. Hands have a shared curl and an offset for each finger.
2. **Shape** shows the fitted bones. Use **Whole** to resize a part or **Sections** to shape individual links. Click a link or its number, then drag the link to bend it. Drag along a colored arc to rotate around one axis. Gold stretches and mint resizes. **Focus** zooms to the selected part. Press **F** to frame the full suit. Try **Build & pose → Athletic** for shoulders, chest and upper arms in one step. See [shaping and animating a suit](docs/rig.md) for the controls, game skeleton and ragdoll setup.
3. **Face** frames the head. Pick a region on the model or in the panel. Drag it into place. Click the style name to see all its cuts. Use **Shape**, **Position** and **Coat** to adjust one feature at a time. Unlink paired features for a folded ear, asymmetric brows or mismatched eyes. **Visor** turns the facial features into lights. Switch it off to bring back the soft face.
4. **Sculpt** refines the visible surface. A stroke stays on the surface where it starts. Fine head brushes add local detail. **Clear sculpt** preserves groom and dye.
5. **Grooming** changes the fur. **Colors** changes the palette, markings and dye. Under **Patterns**, choose a mask, pigment and angle. Click for a single print or drag with positive spacing for repeats. Use **Restore** to reveal the coat below.
6. **Extras** pins an accessory to the suit. Drag to move it. Match a pair, duplicate a piece, or adjust the fit and color of a single one. Mirrored body pieces follow their respective sleeves.
7. **Randomize** starts a new look. Undo brings back your previous work. Use **Ctrl+N** for the gallery, **Ctrl+S** to save an editable project and **Ctrl+O** to open one. **PNG** exports a picture of the current view.

Keep the project's content mods installed. History stays in the current session. See [character mods and offline baking](docs/character-mods.md) to add a collection or ship a baked actor without the editor.

## Run in a browser

The Web target in the sibling Whatever checkout compiles client scripts to JavaScript functions. The browser runs them directly alongside the WebAssembly engine and WebGPU renderer. Only include trusted mods. They can access the page, its storage and browser APIs.

Use **Web (WebGPU)** in a rebuilt Studio or run the following from CharacterEditor with the matching exporter. The first export can rebuild the player kit.

```powershell
../Whatever/target/character-editor/debug/wmod.exe package . --target web --output builds/Web-Browser
bun ../Whatever/tools/serve-web.ts builds/Web-Browser 8140
```

Open [the local editor](http://127.0.0.1:8140/). Right drag orbits, middle drag pans and the wheel zooms. Publish the entire site directory or upload the ZIP. Keep the scripts, assets and player from the same build together.

For a repeatable local comparison, run `node native/web-check.cjs builds/Web-Browser` on Windows with Edge and `playwright-core` available. The test uses an isolated browser profile, measures 25 input samples per drag and checks the saved camera, grooming and sculpt edits after a reload. Timings cover CPU work in the player frame call, including any catch-up ticks. GPU completion and display latency are outside the measurement.

## Run on Windows x64

Use the sibling Whatever checkout with the graphics SDK changes in this workspace. From that checkout run `bun run build:runtime`, `bun run build:guest` and `bun run build:native`. The player needs the JavaScriptCore libraries under `target/debug/jsc`. Use this trusted local configuration only with trusted mods.

The launcher selects the newest complete editor and player pair under the sibling checkout's `target/debug` or `target/character-editor/debug`. Pass `-Bin` to choose a specific build. The separate directory allows rebuilding while another Studio is open.

From CharacterEditor run `pwsh -File run.ps1 -Editor`, then choose **Play client** or press F5. Run `pwsh -File run.ps1` to start the player directly. Open the project in Studio or run `../Whatever/target/debug/wmod.exe project bind-sdk .` to refresh the ignored TypeScript SDK paths.

### Physical sizes

One local engine unit is one metre. Dimensions, section offsets, falloff and brush radius use centimetres. Pile length, cut targets, dye boundaries and temporary inspection lengths use millimetres. Root and tip diameters use micrometres. The pile length is a reference for the preset, so the undercoat and guard hairs keep their different lengths. A cut target uses the current pile scale. Resizing the pile later scales the groom. Dye bands use each individual shaft's length at paint time. Gradient stops are shared from root to tip and show their position at the reference length.

Strength, inner radius percentage and light response remain dimensionless. **Fibers > Density** sets the target number of base fibers per square metre. The panel shows the measured area and the resulting target before grooming, distance LOD, surface contact and optional fine fluff. A 300 cm square covers 100 times the area of a 30 cm square. At the same density it has 100 times the target population.

The editor keeps 131,072 stable grooming guides. It measures triangle area relative to UV area, thins compressed regions and generates additional roots on stretched triangles. Changing tessellation alone leaves the density unchanged. Generated roots inherit their guide's color, shape and contact limit. The order buffer holds up to 1,572,864 base candidates, enough for a 320 cm square at maximum density. More extreme deformations use a representative subset. This measures the authored mesh before any game entity transform.

Character projects store the fitted body, shape edits, accessories and brush data together. The original flat and curved swatch formats remain available to offline rendering and conversion tools. The character picker and project loader accept character projects only.

## Mod layout

- [core](mods/core/mod.toml) owns the [initial scene](mods/core/scenes/studio.wscene), camera, backing mesh and ambient light. It has no dependencies or script.
- [fur](mods/fur/mod.toml) publishes the [renderer SDK](mods/fur/scripts/sdk.ts) and [strand shader](mods/fur/assets/shaders/coat.wgsl). It starts no workbench and creates no camera, lights or panels.
- [fursuit](mods/fursuit/mod.toml) registers the twelve-slot wardrobe, face styles, editable examples, material masks and attachments.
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

Right drag or Space orbits, middle drag or Shift pans, and the wheel zooms. Two contacts pinch and pan. **Shift + wheel**, the bracket keys and the radius slider use the same 0.1–15 cm scale. Steps start at 0.05 cm and increase at 2, 5 and 10 cm. **Inner radius** sets the full-strength disk inside the outer brush ring. The gap between rings fades smoothly to zero.

Hold **Cut**, **Grow**, **Thin** or **Thicken** over an area. The setting is a stop, so a light tap makes a small adjustment. Full strength at the center trims or grows 18 mm per second, or changes coverage by 60 percentage points per second. A stroke never reverses strands that are already beyond its stop. **Ctrl+Z** and **Ctrl+Y** undo and redo whole gestures.

**Comb** aims and straightens the pile. **Tame** removes frizz, **Uncurl** undoes waves, **Separate** loosens clumps and **Smooth** relaxes all three. **Direction**, **Length** and **Density** restore one property to its base value. **Reset** restores all groom properties in the patch and preserves dye.

In **Face → Coat**, use **Groom here** or **Dye here** to limit the brush to a panel. Use **Groom head** for the whole head. Clear the mask to work on the rest of the suit. **Original**, **Short** (4 mm) and **Bare** change the starting lengths while preserving brush work. The cheek and forelock padding control changes the fabric below the strands. Underfur, awn and guard layers can each be brushed or dyed independently. Lenses and hard surfaces have no pile.

The circular brush uses a projected spatial index frozen at the start of each drag. Top view targets roots. Lower angles use a point along each curved shaft and a coarse depth test to avoid painting through the pile. The picker approximates visibility, so the outline cannot predict every moving tip. The projection is recorded with new strokes for repeatable saves. Older strokes still replay in root space.

At close range, Studio targets 98,304 base samples per square metre and eight segments before the material mask. **Fibers > Fine fluff** sets the maximum fibers per guide in Fine. The default cap is 8x. The 16x option reaches its full density at a projected width of 3,440 pixels. When moving, Fine tapers toward 2x over 90 ms. After 160 ms of inactivity, the children return over another 160 ms. Child fibers inherit the guide's dye, mix the lean with a compatible neighbor when available, and vary root position, length, splay, tone and curl phase. Brush edits and picking still operate on the guides. The visible count is submitted instances, including candidates rejected for density or layer isolation.

**Settings** can further reduce guide counts and tessellation during interaction. PNGs use a separate orthographic camera for the character, attached items and visible coat. Framing, light selection and edge coverage may differ from the scene.

### Game LOD

Pass `{aggressive:true, span:projectedWidthInPixels}` to a baked coat's update to switch automatically. Older descriptors retain strands until rebaked. `copies` is the desired count per guide from 1 to 16. For mixed distances, `planCoats(spans, previousFarFlags, budget)` splits a default 131,072-guide budget across projected widths. Supply zero for invisible surfaces. It returns per-slot update options and can send small shares to the mesh. The previous flags argument is accepted for compatibility and can be an empty array. The current plan depends only on visible widths and budget. Equal-size actors share the same level. With aggressive updates, the supplied copy count acts as an upper bound. The budget covers unit-area guide prefixes. Authored area, skinning, overdraw, extra copies and shading affect the final cost.

For a distant crowd, group placements sharing a surface and material. Create `distantBatch("game://coat.surface.bin", capacity)` once per group. Each frame call `batch.update(matrices, data.material)` with a Float32Array of visible column-major world transforms, 16 floats each. An empty array hides the batch. Call `batch.destroy()` on removal. This path needs only the surface file and material. Reserve individual full coat attachments for near shots because each owns its guide storage and light maps.

### Project files

Editable JSON recipes live under `%LOCALAPPDATA%\Whatever\character_editor\editor\swatches`. Copy a character JSON into that folder to open a shared project. The examples in the gallery already include their saved work. The file stores the current mesh, coat settings and strokes. Strokes made before reshaping share the surface they were painted on for reproducible replay. Mesh undo history stays in memory. Undo and redo swap affected records directly. Large sessions still consume memory and loading a work file replays its strokes.

## Checks

- `bun native/studies-check.ts` opens the gallery projects, checks surface anchors and mesh indices, and verifies a pose edit, undo and save round trip for each project.
- `bun native/groom-check.ts` checks timed limits, inverse tools, head masks and millimetre-scale brushes on each layer.
- `bun native/proportion-check.ts`, `bun native/pose-check.ts` and `bun native/paw-check.ts` test the skeleton, bilateral edits, wrist orientation, thumb placement and finger curl.
- `bun native/head-check.ts` and `bun native/seam-check.ts` check fitted fabric, sculpting, retained paint and continuity through style changes.

- `bun native/check.ts` checks the browser fixtures against the model, projected brushes, replay, history, touch and LOD.
- `bun native/mesh-check.ts` checks seam topology, framing, sculpt tools, hidden walls, brush selection, undo and saved projects.
- `bun ../Whatever/node_modules/typescript/bin/tsc --noEmit` checks the client and SDK.
- `pwsh -File native/smoke.ps1` checks the patched scene, native panels, shaping, sculpting, side painting, undo and redo, files and PNG export.
- `pwsh -File native/smoke.ps1 -Standalone` bakes a fitted character, Moonrise and a sculpted tube, then runs the separate game without the editor. Both tests use non-activating background mode and isolated storage. Add `-Bin ../Whatever/target/character-editor/debug` for the separate Studio build.
- [Density and distance measurements](docs/native/distance.md) cover the current rasterizer. Use `native/optics.ps1` for controlled PNGs.
- [Earlier measured results](docs/native/scene-profile.md) include idle, Studio and Fine comparisons. [Scene profiling](native/profile.ps1) runs an isolated, offscreen 1920 by 1057 player. Run `./native/profile.ps1 -Bin ../Whatever/target/character-editor/debug` then `bun native/profile-report.ts (Get-ChildItem .bench/split/profile/latest -Recurse -Filter capture.json).FullName`. The report separates presentations of the cached frame from fresh world submissions.
- [Rendering and simulation research](docs/fur-research.md) links the local text library and future work.
- [Previous benchmarks](docs/native/README.md) describe the original offscreen renderer. The graphics-only benchmark does not measure the new main scene and native panel compositor. [Fur Lab](fur-lab/README.md) remains an independent browser reference.

[Body type references](docs/references/README.md) describe the planned character workflow.
