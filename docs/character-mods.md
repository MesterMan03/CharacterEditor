# Character collections

The renderer mod `fur` owns the drawing API and the registry transport. A game imports `@mods/fur` and can omit all editor and collection mods. The editor subscribes at startup with `watchCharacterLibrary`. Each provider runs in its own VM. Registration is append-only, and the editor qualifies IDs with the provider's mod ID to avoid collisions.

## Add a collection

Declare a client mod with `fur = "^0.1.0"` under `[dependencies]`, register its entry script, and enable it in the project. Use the existing `mods/furry` folder as a working example. Use a single pack to publish related entries atomically. These calls also exist individually as `registerBodyType`, `registerComponent`, `registerTexture` and `registerAttachment`.

```ts
import { registerCharacterPack } from "@mods/fur";

registerCharacterPack({
  bodyTypes: [{
    id: "pine", name: "Pine", base: "Furry",
    description: "Lean build with a dense winter ruff.",
    colors: ["#635444", "#f4e5cb", "#332836", "#996645", "#563c32"],
    defaults: { neck: ["ruff"] }
  }],
  components: [{
    id: "ruff", name: "Winter ruff", family: "pine",
    slot: "neck", width: 18, depth: 17, length: 12, pile: 53
  }],
  textures: [{
    id: "diamond", name: "Diamond", kind: "mask",
    rows: ["00f00", "0fff0", "fffff", "0fff0", "00f00"]
  }],
  attachments: []
});
```

Include a complete base collection for the remaining slots in this example. A standalone type must supply all twelve regions. The base convention selects human, furry or fixed-head suit behavior. Explicit defaults come first, followed by the selected type, related types and other installed parts. The editor stores fully qualified selections. A provider can offer starting looks with `examples` and coordinated color sets with `palettes`.

### Surface, pile and color

Dimensions and cross-section offsets are in centimetres. Pile and comb vectors use millimetres. Each section supplies a position from root to tip, multipliers for width and depth, then lateral and forward offsets. The shared control cage joins neck, torso, arms, legs and tail. Catmull–Clark subdivision and locally stitched refinement preserve one material chart per original quad. Sculpt displacements and painted guides retain their identities across tessellation changes.

The optional `sculpt`, `groom`, `guideMap`, `lining`, `paw` and `pattern` fields support more specific designs. Their units and packing are defined on `BodyComponent` and `SuitPanel` in `mods/fur/scripts/sdk.ts`. See the two complete suit examples in `mods/fursuit/scripts`. The fitted inserts and comb maps were calibrated from the two supplied Blender references. The original Blender projects and comparison renders stay outside the package. Fitted facial inserts follow the skull and have their own controls. They are separate from the continuous body sculpt and paint surface.

A mask uses a rectangular grid of hexadecimal opacity values, with 0 transparent and f fully opaque. A coat uses hexadecimal indices into `palette` and accepts a repeat count. The editable body channels are coat, bib, points, accent and pads. Surface anchors for decorations use local coordinates, with triangle coordinates on rigid inserts. Rigid attachments have independent transforms and colors.

### Bake for another game

Install any additional content packs in the offline library in `native/library.ts` before baking a save that refers to them. Run from the project root.

```powershell
bun native/bake.ts character.json mods/game/assets/actor mods/game/scripts/actor.json
```

Ship the resulting descriptor, mesh, anchors, order, dye, roots and any pile buffer. Give the actor a mesh renderer using `game://actor.mesh.json` and `fur://shaders/character.wgsl`, enable `castShadows`, call `attachBakedCoat(entity, "game://actor", descriptor)`, and update it with projected scale each frame. Destroy the handle when the actor leaves. See `native/game.ts` and `native/standalone.ts` for a complete smoke-test consumer.

## Verification

- `bun native/character-check.ts` validates seeded looks, mirrored stances, manifold edges, mask and tuft strokes, exact undo, saving and replay.
- `./native/characters.ps1` captures the reference poses, mood and feature variations, plus the shadow and family tests.
- `./native/characters.ps1 -Wardrobe` exercises the native picker, both examples, the color pages, tuft tool, export and randomizer.
- `./native/smoke.ps1 -Standalone -Bin ../Whatever/target/character-editor/debug` loads the baked assets in a renderer-only test game.

## Design references

The leg options separate heel placement and padded hock volume, as illustrated in [NeonSlushie's suit guide](https://www.neonslushie.com/fursuit-information) and [More Fur Less's examples](https://www.morefurless.com/products). The [Stripes turnaround](https://www.weasyl.com/~pulex/submissions/2313708/stripes-fursuit-ref) and [SquirrelCurls portfolio](https://www.squirrelcurls.com/portfolio/character-design) informed the division between large color zones and small stamps. The [Kemonokapi gallery](https://www.kemonokapi.com/gallery.html) and [Animagus Studios gallery](https://www.animagusstudios.com/gallery.html) informed the separation of ears, lids, brows and snouts. [Forest](https://www.chaoticreations.co.uk/forest-fallow-raptor) and [Nuke Creations](https://nukecreations.com/new-gallery) inspired the range of removable decorations.
