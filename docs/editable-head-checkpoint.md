# Editable heads and interaction checks

The fursuit shell is shared by the brush, grid, rendered pile, accessory picker and standalone bake. Start a sculpt stroke on the visible shell or body to edit that surface. The stroke keeps its initial target until release. A small brush adds local detail automatically. The head accepts independent Underfur, Awn and Guard edits, or All for a shared change. Compare the [five saved grooms](studies/README.md#one-face-five-grooms). See [the modding guide](character-mods.md) for the saved data.

## Repeatable checks

From the CharacterEditor root with the sibling Whatever checkout and the SDK installed, run the following.

```powershell
bun ../Whatever/node_modules/typescript/bin/tsc --noEmit
foreach ($test in 'check','mesh-check','character-check','head-check','seam-check') {
  bun "native/$test.ts"
  if ($LASTEXITCODE) { throw $test }
}
$bin = (Resolve-Path ../Whatever/target/release).Path
./native/characters.ps1 -Bin $bin -Variations
./native/characters.ps1 -Bin $bin -Interaction
./native/characters.ps1 -Bin $bin -Wardrobe
./native/characters.ps1 -Bin $bin
./native/smoke.ps1 -Bin $bin
./native/smoke.ps1 -Bin $bin -Standalone
```

- The character check validates welded body topology for 32 seeds per family and both leg stances. It compares a partial pile update against a full reload, including the tangent frames at the seams.
- The head check exercises both example suits, successive local refinements, mounted accessories before and after subdivision, layer filtering, tufting, physical cuts, tip dye, undo, redo, cancellation, clearing sculpt, component changes, save/load and malformed saves.
- The seam check compares corresponding corners across 64 fitted heads using randomized parts, extreme dimensions, expression changes and zero pile. In the December run, all 32,678 comparisons agreed within 0.001 mm. The lip can open deliberately. This check covers known shared corners, not arbitrary panel intersections.
- The variation fixture writes 194 renders and seed metadata under `.bench/split/variations`. Rolls 000–015 revisit the reported configurations, including seed 4132572498 with a Wedge head and three candidates for the truncated purple seed. Rolls 016–111 cover 48 more randomized characters. Rolls 112–121 show both example suits before edits, in Grid, with edited cheeks and after reload. The two edited PNGs matched their reloaded copies byte for byte. Rolls 122–193 show 24 extreme fits from three angles.
- The standalone smoke test bakes a character with dyed tips and validates detailed strand data before running the consumer without the editor.

## Earlier Windows interaction measurements

The native release player runs the actual editor frame and submits the scene with synthetic pointer samples. The benchmark gives brushes three idle ticks to prepare picking data, then measures each 20-sample drag. Press and release are reported separately. These times measure editor work on the simulation thread. They exclude GPU completion and display latency.

| Gesture | Earlier median (ms) | Updated median (ms) | Updated p95 (ms) |
| --- | ---: | ---: | ---: |
| Grid body sculpt | 123.09 | 6.36 | 7.48 |
| Grid width | 125.83 | 9.88 | 13.52 |
| Grid pile length | 159.17 | 9.95 | 12.27 |
| Fur body sculpt | 150.89 | 10.09 | 11.30 |
| Fur width | 182.22 | 14.67 | 18.01 |
| Fur pile length | 203.16 | 13.39 | 23.89 |
| Fur muzzle | 75.50 | 22.22 | 25.91 |

The spacing between brush samples means some head ticks do very little. Use p95 for head sculpting, which measured 19.81 ms in Grid and 29.02 ms in Fur. Initial presses can still hitch. The slowest press in this run was body dye at 88 ms. Exact strand distribution refreshes on release. The head subdivision budget is 16,000 new midpoints. Arbitrary large displacements can still make panels intersect.
