# Editable head checkpoint

The matching Whatever commit is 8c657ec. Release and target/character-editor/debug were built locally. The old build3 archive predates this work. No new package yet.

The visible suit head now has section-local edits in sheet.headEdits. The same mesh feeds the brush, grid, pile, attachments, print and bake. Sculpting locks onto the frontmost shell or body at press time. Local edge splits add detail. Dye and groom use the existing stroke kernel. Sections are keyed by style, role, side and topology. Switching back to a matching section restores its edits.

## Evidence

- Run `bun native/head-check.ts` and `bun native/character-check.ts`. Both passed during development. The first exercises both examples, refinement, paint, cut, tuft, curl, colored tips, undo, redo, cancellation, ear replacement, resizing and save/reload.
- Run `native/characters.ps1 -Variations -Bin ../Whatever/target/release` in PowerShell. The 122 captures include the Wedge swap for seed 4132572498, three purple candidates, 48 more rolls from three families and both examples before edits, in Grid, edited and reloaded. Inspect rolls 002, 013, 043, 059, 112 through 121. Latest visual run before final gasket and pile changes is under .bench/split/variations/40d00380-dd88-4963-a335-a27a8f1b3976.
- Run the same script with `-Interaction`. Median editor work per tick in ms went from 123 to 7.0 for Grid sculpt, 126 to 16.2 for Grid width, 151 to 18.6 for fur sculpt, 182 to 16.2 for fur width, and 203 to 12 for fur length. Head sculpt p95 was 29 ms. First press can take 56 ms. Brush spacing skips some ticks, so use p95 for head tests. Release refreshes exact strand distribution.
- Engine typed geometry atomicity test, runtime, guest, native debug and release builds passed.

## Resume here

1. Recheck the full test suite, variation renders, standalone bake and Windows package after the final procedural eye gasket, pile scaling, rigid paw reuse and mount offset changes.
2. Stress extreme randomized dimensions, mixed face styles, and shaved heads. Common muzzle deformation and the new eye and ear backing improved the examples. Separate panels can still diverge with extreme edits. Add numerical seam and accessory checks, including anchors across topology changes.
3. Profile brush press and active head dabs. Review layer filtering on the single head pile, close-range color bands and guide interpolation during subdivision. Check clear sculpt, restore and attachment persistence. The renderer keeps a 16,000 split budget for head edits.
4. Revisit the modding guide's old fixed-head description and document the new saved fields after testing. No desktop input automation.
