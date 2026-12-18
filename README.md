# Character Editor

The first playable milestone is a fully editable coat swatch in Whatever Engine 0.17.0. It uses the engine's TypeScript loader, retained graphics API and WGSL. The browser demo is an independent compatibility reference.

![Character Editor](docs/native/Groom.png)

## Run on Windows x64

Use `pwsh -File run.ps1 -Editor` to open the project in the sibling Whatever checkout, then choose **Play client** or F5. `pwsh -File run.ps1` starts the player directly. Both expect the debug build from `bun run build:native` in `../Whatever`. The current project uses JavaScriptCore for trusted local scripts. Only use this configuration with mods you trust.

The checkout's editor checks the selected mode at launch. **Server** starts a headless console. This project has a client entry only, so use **Play client** for the swatch. Its core manifest leaves `sides` unset for compatibility with older editors that check both modes before Play. Projects targeting the updated editor can declare `sides = ["client"]` or `sides = ["server"]` under `[mod]`.

The [project](whatever.wproject) opens directly in Whatever. The [mod manifest](mods/core/mod.toml) selects [client.ts](mods/core/scripts/client.ts). All editor code is loaded from individual TypeScript files. The engine provides the SDK and populates the ignored `.whatever/tsconfig.sdk.json` on project open.

## Work on a coat

- Choose a preset at the top. Moonrise replays 27 editable strokes. Use **Groom** to shape the coat and **Color** to dye individual layers or the whole pile. Top view makes it easier to find the roots under leaning hair.
- Drag to paint. Right drag or Space orbits, middle drag or Shift pans, and the wheel zooms around the pointer. Use the bracket keys for brush size, Ctrl+Z and Ctrl+Y for history, and Ctrl+S and Ctrl+O for files. Two contacts pinch and pan on supported devices.
- **Settings → Reduce quality while editing** defaults to off. With it on, each active stroke, camera move or lighting adjustment temporarily lowers strand counts and tessellation. After 160 ms of inactivity the selected quality returns. The brush always edits the complete coat. The preference is stored separately from recipes.
- **Fibers** controls the material and swatch size. The 100 and 400 previews share one cached coat across animated tiles. Choose **Single** to resume editing.
- Save and open version 1 swatch JSON files in `%LOCALAPPDATA%\Whatever\character_editor\core\swatches`. Copy external recipes there to import. **PNG** exports the current view without the interface. The offscreen coat target is capped at 2.45 million pixels to fit the 128 MiB mod graphics budget with 4× MSAA. The UI draws separately at window resolution.

## Code and evidence

| Area | Source |
| --- | --- |
| Stroke model, presets, recipe validation and replay | [model](mods/core/scripts/model/) |
| Root ordering, incremental uploads, distance scaling and passes | [render](mods/core/scripts/render/) and [WGSL](mods/core/assets/shaders/) |
| State, input, dialogs and controls | [editor](mods/core/scripts/editor/) and [ui](mods/core/scripts/ui/) |
| Performance and images | [Native benchmarks, data and captures](docs/native/README.md) |
| Original browser implementation | [Rendering notes](docs/fur-lab.md) and [browser tests](fur-lab/README.md) |
| Later body work | [Character references and chooser text](docs/references/README.md) |

Run `bun native/check.ts` to compare complete strand and dye buffers, recipes, mirrored tools, history, Moonrise, LOD and touch behavior. Run `node fur-lab/test/compare.mjs` to check the reference against its original fixtures. From a configured project, `node ../Whatever/node_modules/typescript/bin/tsc` checks the native TypeScript under strict mode.

Use `pwsh -File native/smoke.ps1` for desktop launch, file round-trip, preference persistence and PNG checks. Use `pwsh -File native/benchmark.ps1` for the WebGL and DX12 comparison. These tools stage independent projects under `.bench`. The font data is prebuilt. To regenerate it, run `native/font.py` with NumPy and Pillow and the sibling engine's starter font.
