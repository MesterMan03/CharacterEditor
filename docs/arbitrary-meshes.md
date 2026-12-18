# Fur on character meshes

This roadmap was written for CharacterEditor `8c1baef` and Whatever `95044e4`. The editor now supports [one editable sheet and a welded seam](../README.md#make-a-hollow-tube). Its guide attachments use the triangles of a locally subdivided surface with a stable UV domain. General mesh import and the character workflows below remain future work.

**First playable result** — Load a static GLB head in the editor, leave the eyes and nose bare, comb around one ear, paint a stripe across a UV seam, undo it, save, reopen and bake. Spawn two copies in a game with different transforms and scene lights, without the editor installed. Orbit from a close-up to a distant view. The stripe stays on the same cheek and the ears retain their silhouette.

**Core decision** — Anchor each guide to an indexed triangle with two barycentric coordinates. A guide remembers *where* it grows independently of its direction, length, dye, render order and current pose. UVs are optional. Whatever owns geometry and deformation. The fur mod owns everything that turns a surface into a coat.

## What we can reuse

| Existing path | Keep | Replace for mesh coats |
| --- | --- | --- |
| Whatever mesh and model import | VFS resolution, selected glTF scene, transformed vertices, primitive ranges and materials | Expose a versioned rest surface and an identity check for the live drawable |
| Editor model and history | Tool semantics, dye bands, changed-record undo and redo | XZ coordinates, planar symmetry and rectangular brush cells |
| Editor renderer | Dirty uploads, projected selection and native UI | Fixed camera target, swatch bounds, planar PNG projection and shadow fit |
| Fur SDK and coat shader | Scene depth and lighting, strand ribbons, procedural children and stable density fades | Local +Y growth, XZ clumps, array-offset neighbours and single-axis scale |
| Distant shader and bake | Filtered colour, coverage, normal detail and progressive handoff | The rectangular grid and skirt |
| Standalone game | Game-owned data, mod dependencies and teardown | Add a versioned mesh descriptor and validate it before drawing |

Keep the existing swatch and v1 bake as a reference path. Run the same flat two-triangle mesh through v2 to catch unit, orientation, selection and lighting regressions. Reuse shared shading and tool math where the flat and mesh versions agree.

## 1. Make the engine and editor agree on a triangle

**Whatever** — Factor a small, read-only rest-surface export out of the existing `load_mesh_scene` path. Use it both in a proposed `wmod` asset command for offline baking and in an explicit editor request for typed arrays. A game only needs to check the surface identity at attach time. Avoid a second OBJ or glTF parser in TypeScript.

- Start with triangle geometry already accepted by Whatever, including OBJ, engine mesh JSON and self-contained GLB/glTF. Respect the selected scene. Use the importer's canonical mesh-local positions, normals, optional UVs, indices, primitive ranges, material slots and node mapping. glTF node transforms are already applied. Apply the entity transform once.
- Preserve flags for missing attributes before the loader fills default values. For example, mesh JSON can supply a default +Z normal and glTF can supply zero UVs. Use face normals or reconstructed smooth normals within a compatible region when source normals are absent. Show a normal preview and a per-region flip control for inward-facing surfaces.
- Compute a versioned fingerprint over the canonical surface streams and primitive layout. Include the scene selection and import convention. Keep the asset URI as a locator, allowing a baked mesh to move from the editor namespace to the game. Keep texture-only changes independent. Export the same bytes and fingerprint from both entry points.
- Validate ownership and dependency visibility through the VFS. Bound allocations and reject invalid indices, non-finite data and empty selections. Skip zero-area triangles in sampling while preserving their original numbering. Return counts and diagnostics. Never expose writable engine resources.
- Test a UV-less mesh, a mirrored and non-uniformly scaled node, multi-material GLB, a mesh instanced twice, split normals and a degenerate face. Compare primitive IDs, positions and index bytes with the render import. Document the runtime API and update SDK bindings in the same engine change.

**CharacterEditor** — Give the editor a mesh picker for project assets, scene and primitive selection, real-world scale, density and a seed. Put the first character fixture in a mod that owns it. Attach it through the editor's scene patch or a spawned entity. Keep core dependency-free. Use a deliberately asymmetric test head with a folded ear, separate eyes, a muzzle, an unwelded UV seam and bare patches. Add small generated fixtures for exact numerical tests.

**Exit test** — Display the ordinary engine mesh and overlay sampled surface points and normal ticks. Under translation, rotation, reflection and non-uniform scale, verify points land on the rendered triangles. Fail a deliberately mismatched bake before allocating a coat.

## 2. Grow a static coat

**Author once.** Compute triangle weights from rest area in calibrated units times the eligible region and density mask. Sample deterministically with a seeded area distribution and uniform barycentrics within each face. Stratify by surface region and coat layer, then assign stable progressive ranks so a sparse prefix still covers both ears. Start with the existing 131,072-guide ceiling. Changing the camera, render quality or draw order must never reseed the coat.

Keep four data sets separate.

| Data | Lifetime and contents |
| --- | --- |
| Surface | Shared immutable geometry, adjacency, region labels and fingerprint |
| Anchors | Immutable stable guide ID, triangle address, barycentrics, rest orientation, layer and rank. IDs can be implicit in canonical storage order |
| Groom | Mutable tangent-space direction, lift, length, curl, width, clump and dye. History records only edited ranges |
| Render cache | Derived root positions, local frames, patch bounds and visible draw order. Rebuild only invalidated data and omit from editable history |

For a triangle with corners A, B and C, reconstruct the root as `(1-u-v)A + uB + vC`. Interpolate the corner normals and fall back to a geometric normal if needed. Choose a stable rest tangent by projecting an edge into the tangent plane. Store the rest orientation relative to the triangle so a posed triangle can carry it forward. Re-orthogonalize and retain handedness under reflection. Transform normals with the inverse transpose. Define fibre length in calibrated model units and apply the full object transform to the curve. Reject singular transforms cleanly.

**Render once per change.** For static meshes cache the mesh-local frames at bake or attach time. Moving an entity changes its transform and bounds only. Introduce a surface-frame function shared by main ribbons, self-shadow depth, opacity and capture. Evaluate bend, curl and clumping in that frame. Fit shadow extents, orbit target, pan, clipping planes and PNG framing to bounds expanded by groom reach. Keep the ordinary mesh as the depth-writing base, with its original bare materials.

**Exit test** — A UV-less sphere grows outward on every side. A head turned upside down keeps its parting. No strands detach at the silhouette. Validate the flat control, a hard edge, an open sheet and mirrored instances. Compare a static frame with a moving camera to confirm zero full-coat uploads.

## 3. Groom the visible side

Build a CPU triangle BVH for ray hits and occlusion, plus connected patches for local guide queries and contiguous dirty ranges. Reconstruct adjacency across duplicated UV vertices only for unambiguous matching edges on the same surface. Stop at disconnected shells, ambiguous non-manifold edges, marked boundaries and incompatible normals. Allow explicit seam joins and exclusions. Never weld two touching body parts by proximity alone.

1. Use the active camera, actual viewport and physical pixel scale for both the brush outline and query. Find the nearest eligible triangle, with bare geometry still acting as an occluder.
2. Query nearby visible patches. Test projected curve segments against the brush disk and depth-test the candidate shaft samples against the mesh. Retain a coarse strand depth layer for the pile. Permit visible tips outside the base silhouette to seed a stroke. Freeze selection inputs for a drag as the current editor does.
3. Limit spread by connected surface distance. Project the drag into the local tangent plane and transport it across adjacent faces. Handle grazing views with a bounded fallback. Make through-painting explicit. Mirror with a validated rest-surface correspondence and skip unmatched points on asymmetric models.
4. Restrict comb, smooth, clump and generated children to compatible neighbours. Build a small same-layer neighbour table along the surface. Walk child offsets across adjacent triangles, clamping at boundaries. Interpolate groom vectors in a common frame. A clump may bend toward its neighbours but its root stays attached.
5. Keep coverage edits separate from resampling. Hiding fur on a nose preserves the underlying groom and guide IDs. Make a density rebuild an explicit operation with a preview of transferred and unmatched guides.

**Exit test** — Paint across a UV seam, along a grazing cheek and over a folded ear with a second surface immediately behind it. Verify selected guide IDs, untouched hidden faces, mirrored results, undo/redo and repeatable save/load. Re-run the existing shallow-angle tests and thousands of small history operations. Instrument touched patches, bytes uploaded and brush latency.

## 4. Ship one asset without the editor

Add a v2 work format with the surface fingerprint, import selection, units, sampler version, seed, layer masks, anchors and groom state. Treat saved anchors and final edits as authoritative, independent of camera replay or future sampling changes. Store dense arrays as versioned binary chunks. Keep undo stacks, acceleration structures and visibility caches session-local. Preserve existing v1 swatch files unchanged.

Extend the offline bake and standalone fixture together. Generate a compact descriptor and exact-sized binary streams for the fur SDK. Validate version, fingerprint, counts, lengths, guide references, finite values and barycentric ranges before creating graphics resources. Share immutable buffers by mesh and coat identity, with separate transforms and pose state per instance. Test partial failures, destruction and recreation. No editor imports, brush logic or UI in the game.

On a changed surface, show a mismatch with the old and new asset identity. Offer an explicit transfer onto a new rest mesh using closest compatible triangles, distance, normal and region checks. Report rejected guides and preserve the original until the transfer is accepted. Never silently reuse reordered triangle IDs. Automatic retopology transfer can follow the first release.

**First release gate** — Complete the static head walkthrough at the top of this plan. The two game instances must match the authored coat under different lights and transforms. Until the mesh-specific distant bake lands, keep sparse real strands over the character at distance and disable the rectangular fallback for v2.

## 5. Make it move with the same skin

Whatever already records mesh uploads and skinning before `graphics.encode` in the world renderer. Its GPU skinning path writes a 48-byte vertex stream, and small or unsupported meshes can use a CPU path. The current mod Graphics API lacks a read-only binding to that live geometry. Solve this once in Whatever as a generic drawable input.

- Resolve an entity-scoped, read-only vertex view for the same frame and drawable generation. Specify space and layout explicitly. Normalize CPU, GPU and instanced paths to a documented contract. Never apply a world transform twice. Use a compatible view when possible and a measured copy or conversion only when necessary. Keep access bounded to authorized geometry.
- Invalidate dependents on pose, transform, mesh replacement, visibility changes and resource destruction. A visible coat can extend beyond a culled body, so register its demand before the skin upload decision. Avoid stale bindings after reload, entity ID reuse and frame caching.
- Run a fur compute pass after the final skin update and before coat shadow and main draws. Gather the three **posed** corners per anchor and reconstruct position and frame. Blending skin weights at the root would slide on triangles spanning several joints. Guard collapsed triangles with a safe frame or fade. Share the result across passes. No GPU-to-CPU round trip, per-tick JS vertex traversal or separate skeleton.
- Author in rest pose first. Add a pose preview with a two-bone elbow and moving ears. For posed editing, freeze a matching pose snapshot at stroke start, refit the picking BVH and convert edits to rest frames. Keep posed editing disabled until the picker matches the drawn pose.

**Exit test** — Compare attachment points against a CPU reference on mixed-weight triangles through joint bends, quick direction reversals, pause/resume and re-entry from off-screen. Exercise both skinning paths and two differently posed instances sharing one asset. Require same-frame agreement within a scale-relative tolerance and no pose dispatch while unchanged.

## 6. Keep the silhouette and fit the GTX 1660 Ti

Replace the unit-square distance heuristic with projected patch area, strand length in pixels, curvature and silhouette importance. Reuse stable thinning, fractional child counts, continuous segment reduction and the shared crowd budget. Keep extra detail on ears, cheeks and tails while thinning broad interiors. Quantize submission work separately from visible density. Group patches into a bounded number of draws. Avoid one draw per triangle or patch.

Bake colour, coverage, height and tangent-space normal detail on the actual surface. Use a dedicated non-overlapping bake atlas with padded charts and filtered mips for overlapping or missing UVs. Preserve a mapping back to source triangle corners for deformation. Start with a per-vertex fallback on sufficiently dense meshes. Blend the baked coat into the body material on covered regions, preserving bare skin and eye materials. Avoid a second coplanar depth-writing shell. Only introduce a simplified skinned proxy after measuring silhouette error.

Crossfade the contribution of the baked layer as strand coverage drops. Keep the same seed and neighbours through the transition. Check brightness, normals, holes, view reversal and silhouette stability during slow zooms and hard cuts. Calibrate new thresholds from captures of real characters. The swatch thresholds are only a starting point.

**Proposed measurement gates** — Use the same isolated 1920 × 1057, 4× MSAA setup as the existing distance measurements. Count fresh submissions separately from reused frames. Start with the following targets and record actual results before tuning.

- Re-run the v1 swatch controls and investigate repeatable CPU or GPU regressions above 5%. Capture median and p95 across repeated runs. The [historical swatch run](native/distance.md) measured 2.371 ms median world GPU during Studio orbit. Establish a separate character baseline.
- Compare bare character, static fur and animated fur at equal projected sizes. Aim for under 1 ms extra GPU time for root deformation at 131,072 guides and under 0.5 ms extra CPU per moving hero for coat bookkeeping. Measure them independently from strand shading and body skinning.
- Profile 1, 20 and 200 actors with distinct poses, including a close hero, partial occlusion and distance sweeps. Target a 16.7 ms total frame at 60 Hz for the specified crowd scene. Report the bare-body cost first. Cap submitted work by projected coverage and measured cost. Share static data, reserve full pose buffers and shadow maps for near actors and skip guide work entirely on mesh-only actors.
- Budget memory before implementation. Existing full guide streams cost 26.5 MiB. At 131,072 guides, proposed 16-byte anchors, 32-byte working frames and 16-byte neighbour records add 8 MiB total. Account separately for geometry, atlas, shadows and scratch buffers. Respect the current 128 MiB mod budget, 32 MiB per buffer, eight storage bindings per pipeline, 64 passes and 512 resources per mod. Measure peak live bytes during reload as well as steady state.

The crowd test needs shared passes and packed instance data from the start. Two hundred individual pass sets exceed the mod limits. Group distant actors by compatible mesh and material, use the body's ordinary skinning for their baked surface, and pool near-character workspaces. Test both repeated characters and distinct coat assets. Track allocation failures and resource counts alongside frame time.

## Suggested commit order

1. **Whatever** — Canonical surface export, runtime snapshot, fingerprint, docs and importer tests.
2. **CharacterEditor** — Mesh selection, diagnostic fixtures, stable area sampling and anchor tests.
3. **CharacterEditor** — Static frame evaluation, coat and shadow rendering, camera and capture.
4. **CharacterEditor** — Surface-aware grooming, visibility, procedural children and history.
5. **CharacterEditor** — v2 persistence, bake and editor-free game. Tag the first static character milestone here.
6. **Whatever** — Read-only posed geometry, lifetime and scheduling tests for CPU and GPU deformation.
7. **CharacterEditor** — Animated frame reconstruction, pose preview and attachment tests.
8. **CharacterEditor** — Mesh bake, patch LOD, shared crowd resources and hardware captures.

Keep a working swatch after every change. Use headless tests and off-screen captures throughout. Leave wetness, dynamics, collision simulation, ray tracing and new model formats outside this sequence. The same anchors can drive simulated strands later.
