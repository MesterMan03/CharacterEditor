# Character collections

The renderer mod `fur` owns the drawing API and the registry transport. A game imports `@mods/fur` and can omit all editor and collection mods. The editor subscribes at startup with `watchCharacterLibrary`. Each provider runs in its own VM. Registration is append-only, and the editor qualifies IDs with the provider's mod ID to avoid collisions.

## Add a collection

Declare a client mod with `fur = "^0.1.0"` under `[dependencies]`, register its entry script, and enable it in the project. Use the existing `mods/fursuit` folder as a working example. Use a single pack to publish related entries atomically. These calls also exist individually as `registerBodyType`, `registerComponent`, `registerTexture` and `registerAttachment`.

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

Include a complete base collection for the remaining slots in this example. A standalone type must supply all twelve regions. The base convention selects human, furry or fursuit behavior. Explicit defaults come first, followed by the selected type, related types and other installed parts. The editor stores fully qualified selections. A provider can offer starting looks with `examples` and coordinated color sets with `palettes`.

### Component previews

The editor renders the visible choices on the active character. A part uses its fully qualified style ID and the selected side and link settings. Face styles use the same form overrides as the editor, including light patterns on visors. Keep existing face indices stable when adding styles because projects store those indices. Extras use a sample mounting point until the player picks a location.

Register the part or attachment in your pack. The picker builds temporary geometry and caches its offscreen render while the page is visible. Browsing leaves the character, history and PNG exports unchanged.

Use `./native/showcase.ps1 -PublishPortraits` to refresh the starter and example portraits in the creation menu. Git LFS stores those portraits and the study renders.

### Surface, pile and color

Dimensions and cross-section offsets are in centimetres. Pile and comb vectors use millimetres. Each section supplies a position from root to tip, multipliers for width and depth, then lateral and forward offsets. The shared control cage joins neck, torso, arms, legs and tail. Catmull–Clark subdivision and locally stitched refinement preserve one material chart per original quad. Sculpt displacements and painted guides retain their identities across tessellation changes.

For fursuit hips, waist, chest and neck, `contour` is an optional tuple `[squareness, front, back, dart]`. Squareness ranges from −50 to 100. The remaining fields range from −20 to 25 percent of the section depth. A negative back pad draws in the spine. Waist fullness crosses the joins into the hips and ribs. Fitted sculpt data takes precedence on its own rings.

The optional `sculpt`, `groom`, `guideMap`, `lining`, `paw` and `pattern` fields support more specific designs. Their units and packing are defined on `BodyComponent` and `SuitPanel` in `mods/fur/scripts/sdk.ts`. The fursuit pack provides 156 interchangeable cuts across twelve regions. The [wardrobe](../mods/fursuit/scripts/wardrobe.ts) defines reusable cross sections, while [looks](../mods/fursuit/scripts/looks.ts) contains only recipes. The fitted inserts and comb maps were calibrated from the two supplied Blender references. The original Blender projects and comparison renders stay outside the package. Fitted faces follow the skull and retain their feature controls. To sculpt a fitted face, press on the visible head in **Anatomy → Sculpt**. The stroke stays on the surface where it started. Small brushes refine nearby triangles automatically. **Clear sculpt** removes offsets while keeping painted and groomed detail. The fabric has independent **Underfur**, **Awn** and **Guard** layers. **All** edits them together. The display, lens and enamel material paths stay smooth. Bare head fabric still accepts a Grow brush.

The editor stores edits in `sheet.headEdits`, keyed by head style, panel role (including side), original vertex count and index count. Keep the vertex order and triangle layout stable when revising a panel. Replacing an ear leaves cheek edits intact. Switching back to a compatible section restores its edits.

- `splits` holds successive pairs of local vertex IDs. Each pair adds one midpoint. `rounds` holds cumulative array lengths after each refinement pass so replay preserves earlier triangulation. The current budget is 16,000 midpoint additions per character, including stored edits to inactive sections.
- `offsets` maps vertex IDs to displacements in engine units. `guides` maps them to optional groom and dye overrides. A groom stores length in millimetres, two tangent slopes, curl, frizz, clumping and coverage. Dye stores one packed RGB value or 32 values from root to tip.
- A head attachment stores its section and original triangle index offset in `support`, with barycentric coordinates `u` and `v`. Subdivision resolves those coordinates on the new triangles. If a replacement removes that section, placement falls back to the saved location relative to the head.

A mask uses a rectangular grid of hexadecimal opacity values, with 0 transparent and f fully opaque. A coat uses hexadecimal indices into `palette` and accepts a repeat count. The editable body channels are coat, bib, points, accent and pads. Surface anchors for decorations use local coordinates, with triangle coordinates on rigid inserts. Rigid attachments have independent transforms and colors.

### Editable proportions and face settings

A body type can provide a `starter` and an array of `examples`. The examples can reference a square portrait asset and a serialized character project. A supplied project is checked against the selected family and goes through the normal project loader. It may include brush strokes, pose changes and surface pins. The gallery does not add geometry. The compact examples without project data still work.

- **Build.** A socket can override width, depth and length. Fullness uses `volume`, with `peak` along the segment. Angle, pitch, turn, tail swing and drape determine the cage and the frames of attached parts. Optional `links` shape individual sections from root to tip. The baker uses the fitted chains to generate a skeleton, skin weights and physics joints.
- **Paws.** A digit cut can override digit count, spread, pads, pad color, claws and tip contrast. The thumb is separate. On a foot, set `paw.outsole` for a treaded outdoor sole. Finger curl is in the range 0–1.6. A digit can override length (65–155 percent) and add a local curl offset. The independent settings follow the digit when the wrist turns.
- **Face.** The shared values are in `face.fit`. Paired features may have partial overrides in `face.left` and `face.right`. Dimensions use percent, offsets use millimetres and rotations use degrees. A transformation preserves the original section IDs. The jaw follows the muzzle, and the tongue follows the jaw. Changing a cut can select a different section. `face.crown` selects a scalp cut and `face.ruff` selects neck trim. Both default to zero in older recipes. Slider limits and viewport drags share `fitRange` in `placement.ts`. Positions are resolved on the finished padding, so a curved brow follows the socket beneath it.
- **Groom.** Short and bare bases retain independent regional lengths. The scalp and orbital support limit the raised foam under the cheeks and fringe. Brush data stays on top of that fitted cloth. Each saved guide may include sparse layer overrides, so unedited fibers inherit their shared data. Keep the matching version of `mods/fur` with baked projects that use these overrides.
- **Masks.** Use `faceMask` and `faceSide` to restrict the brush to a panel and optionally one side. The whole-head mask includes the body fabric beneath the facial inserts. A cheek stroke cannot spill onto the lip or eye.

The [study notes](studies/README.md) document how the same controls were used across species.

### Bake for another game

Install any additional content packs in the offline library in `native/library.ts` before baking a save that refers to them. Run from the project root.

```powershell
bun native/bake.ts character.json mods/game/assets/actor mods/game/scripts/actor.json
```

Ship the resulting descriptor, mesh, anchors, order, dye, roots and any pile buffer. Give the actor a mesh renderer using `game://actor.mesh.json` and `fur://shaders/character.wgsl`, enable `castShadows`, call `attachBakedCoat(entity, "game://actor", descriptor)`, and update it with projected scale each frame. Destroy the handle when the actor leaves. See `native/game.ts` and `native/standalone.ts` for a complete smoke-test consumer.

For animation or ragdolls, include the matching `actor.rig.ts` and numbered JSON files beside the descriptor. Follow the [game integration guide](rig.md).

## Verification

- `bun native/cloth-check.ts --stress` checks the final body triangles after subdivision, including combined elbow angles, all builds and poses, individual slider endpoints and randomized bodies.
- `bun native/fit-check.ts --stress` checks connected head parts. `bun native/jaw-check.ts --stress` checks tongue clearance across mouth shapes and expressions.
- `bun native/pad-check.ts --stress` and `bun native/attachment-check.ts --stress` check paw details and accessory contacts.
- `bun native/visor-check.ts` checks Wedge dimensions, display placement and triangle area.
- `bun native/chain-check.ts` checks joint containment, the baked hierarchy, limits, sectional edits, facial mapping, undo and replay.
- `bun native/studies-check.ts` loads all fourteen shipped projects. It checks mesh indices, attachment bookmarks, undo, guide buffers and serialization.
- `bun native/pose-check.ts` and `bun native/proportion-check.ts` cover tilted heads, linked sides, mesh continuity, pose changes and base coats.
- `bun native/character-check.ts` validates seeded looks, mirrored stances, manifold edges, mask and tuft strokes, exact undo, saving and replay.
- `./native/characters.ps1` captures the reference poses, mood and feature variations, plus the shadow and family tests.
- `./native/characters.ps1 -Wardrobe` exercises the native picker, examples, the color pages, tuft tool, export and randomizer.
- `./native/smoke.ps1 -Standalone -Bin ../Whatever/target/character-editor/debug` loads the baked assets in a renderer-only test game.

## Design references

The leg options separate heel placement and padded hock volume, as illustrated in [NeonSlushie's suit guide](https://www.neonslushie.com/fursuit-information) and [More Fur Less's examples](https://www.morefurless.com/products). The [Stripes turnaround](https://www.weasyl.com/~pulex/submissions/2313708/stripes-fursuit-ref) and [SquirrelCurls portfolio](https://www.squirrelcurls.com/portfolio/character-design) informed the division between large color zones and small stamps. The [Kemonokapi gallery](https://www.kemonokapi.com/gallery.html) and [Animagus Studios gallery](https://www.animagusstudios.com/gallery.html) informed the separation of ears, lids, brows and snouts. [Forest](https://www.chaoticreations.co.uk/forest-fallow-raptor) and [Nuke Creations](https://nukecreations.com/new-gallery) inspired the range of removable decorations.
