# Character Editor browser reference

These are the original extraction notes for the browser kit. See the [native implementation and benchmark](native/README.md) for the current renderer, measurements and screenshots.

The expensive-looking detail comes from **one persistent record per hair and an analytic curve evaluated on the GPU**. A brush edits records on the CPU. The vertex shader reconstructs the curve for the current camera or light. The fragment shader reads dye along the shaft, then lights it using the curve tangent. There are no simulated joints, time integration, collisions, wind or gravity in this swatch. The moving-light control animates the illumination alone.

| Red fox · Studio | Moonrise · Studio, 27 editable strokes |
| --- | --- |
| ![Red fox swatch](fur-lab/Red-fox-Studio.png) | ![Moonrise swatch](fur-lab/Moonrise.png) |

These are WebGL readbacks from the original release. The extracted renderer matched both on the test machine. [Run the playground, tests or buffer exporter](../fur-lab/README.md).

## 1. Generate a coat once

[Preset generation](../fur-lab/src/presets.mjs) starts a wrapping 32-bit linear congruential generator at 38192741. Each draw uses `(1664525 × state + 1013904223) mod 2³²` divided by 2³². Preserve conditional draws, including the Red fox edge tests. A shared seed makes a preset repeatable, but different presets can consume different numbers of draws.

131,072 roots sit on a unit square in XZ with Y up. A root has a 42% chance of being underfur, 36% awn and 22% guard. The shader receives a zero-based layer. The UI reserves zero for all layers, so its targets range from 1 to 3. Global density and a stable random roll determine visibility. Hidden roots remain editable.

| Preset index | Name | Underfur / awn / guard nominal length in mm |
| --- | --- | --- |
| 0 | Red fox | 17 / 32 / 49 |
| 1 | Silver fox | 19 / 37 / 55 |
| 2 | Arctic white | 26 / 38 / 53 |
| 3 | Striped tabby | 9 / 17 / 26 |
| 4 | Faux plush | 14 / 20 / 23 |
| 5 | Undyed pile | 16 / 23 / 29 |

Several scales of interpolated hash noise control direction, length, tone and markings. Plush and undyed pile start more upright with stronger curls. To make locks, each root searches nine neighboring cells on a 27-cell-per-side jittered grid. It stores the offset to the nearest seed. Clumping can then gather neighboring tips without a neighbor search at draw time. Moonrise starts with preset 5 and replays its saved strokes.

### GPU input layout

Five consecutive `vec4<f32>` attributes take 80 bytes per instance. Original array index is strand identity. Reordering strands would also require preserving their original dye address and quality subset.

| Byte offset | Attribute | Values in order |
| --- | --- | --- |
| 0 | root | backing X, backing Z, nominal length in mm, zero-based layer |
| 16 | groom | slope X, slope Z, curl, frizz |
| 32 | lockData | clump strength, offset X, offset Z, phase in radians |
| 48 | material | tone variation, density multiplier, visibility roll, width multiplier |
| 64 | rng | direction jitter X, direction jitter Z, speckle roll, frequency roll |

The stream is 10 MiB. A separate 2048 × 2048 RGBA8 atlas is 16 MiB. Each row contains 64 hairs with 32 texels each. For root index `i` and normalized shaft position `t`, fetch texel `((i % 64) * 32 + floor(clamp(t,0,1)*31 + 0.5), floor(i/64))`. The atlas stores encoded RGB bytes. Exact integer lookup preserves sharp bands and prevents colors bleeding across hairs.

The CPU holds 26 MiB of current data, a 26 MiB original for local restore, and up to one more 26 MiB replay checkpoint. The resulting 52–78 MiB excludes JS objects, the spatial index, the stroke log, GPU resources and transient allocations.

## 2. Edit in backing space

[Swatch operations](../fur-lab/src/swatch.mjs) use a separate 48 × 48 grid of root indices. Orthographic picking intersects the backing. Leaning tips can extend beyond the brush outline. Sampling finds the nearest active root in the selected layer within 0.05 backing units and reads its unlit dye at the selected shaft position.

- A stroke freezes its parameters at press time. Comb, Flatten and Part wait for motion. Other painting tools stamp immediately. Move spacing is `clamp(0.0021 × size, 0.002, 0.025)`, capped at 80 interpolated stamps per event. Each point records X, Z, direction X, direction Z and pressure, rounded to five decimals. Pen pressure has a 0.04 floor in the UI.
- Radius is `size / 100`. Inside it, brush weight is strength times pressure times cubic smoothstep of `(1 − distance/radius) / max(0.001, 1 − hardness)`, with strength and hardness normalized. Mirroring reflects position and direction. The v1 key `mirrorY` means backing Z. Preserve stamp order and overlapping mirrored hits.
- Grooming interpolates selected floats toward targets. Reset restores just the editable groom channels. Cut and Grow compare nominal millimeters before the scene length multiplier. Thin and Thicken change the density multiplier, preserving each visibility roll.

| Tools | Effect |
| --- | --- |
| Comb, Lift, Flatten | Aim slopes along the stroke or bring them upright, retaining seeded jitter |
| Part, Whorl, Pinch | Split across the stroke, rotate around the brush or pull toward its center |
| Clump, Separate | Scale the precomputed lock offset |
| Curl, Frizz, Smooth | Change the two wave amplitudes or relax both waves and clumping |
| Cut, Grow | Shorten or extend affected strands toward the target length |
| Thin, Thicken | Change local participation in the visible coat |
| Reset | Restore original length, slopes, curl, frizz, clump and density |

Dye has seven writes and one read. **Ramp** samples 2–10 stops at 32 positions. A hard destination stop holds the preceding color until the first qualifying sample. **Solid** covers the shaft. **Roots**, **Tips** and **Band** use shaft masks with optional smooth fades. A sub-sample Band that would miss every slot affects the nearest midpoint slot. **Speckle** tests the stored random roll. **Restore** reads the original dye. **Sample** switches the UI to Solid without committing a stroke. Writes blend and round each RGB byte after each hit. Layer fill bypasses the spatial mask and honors strength.

[Recipe validation](../fur-lab/src/recipe.mjs) accepts `whatever-fur-swatch` v1. A save holds the preset index, scene, camera, brush, palette and ordered stroke log. Undo rebuilds from the closest available checkpoint or the original. A normal edit records a checkpoint every 16 commits and a long replay can refresh it six operations before the end. New commits discard redo. Scene and camera changes are outside stroke history. Quality, isolation and inspection are temporary. Keep the 12 MiB input cap, 2,000 strokes, 2,500 points per stroke, 50,000 total points and 72 million estimated touches.

## 3. Reconstruct the shaft in the vertex shader

[Strand vertex shader](../fur-lab/src/shaders/strand.vert.glsl) · [view and quality](../fur-lab/src/view.mjs) · [pass uniforms](../fur-lab/src/frame.mjs)

Each instance is a triangle strip. A shared sequence of 0 through 27 supplies the vertex index. Adjacent even and odd vertices span opposite sides at the same curve position. The shader rejects isolated-out layers and roots whose roll exceeds the clamped product of global and local density.

For a pair of vertices, `t = inspectionFraction × floor(vertexIndex/2) / segments`. Let `L = lengthMm × scene.length / (1000 × sideCm)`, with scene length expressed as a percentage. At the default 25 cm side and 100% length, 25 mm spans 0.1 backing units. Let `a = atan(length(slope))` and `d = slope / max(length(slope), 0.0001)`.

```text
bend = sin(a)
bow = 0.36 × bend
phase = storedPhase
p = phase + 3.14159 × (1.15 + 0.85 × frequencyRoll) × t
q = 3 × phase + 13 × t
curlWave = 0.212 × curl × (sin(p) − sin(phase), cos(p) − cos(phase))
frizzWave = 0.076 × frizz × t × (cos(q), sin(q))
lock = lockOffset × clump × min(1, 9 × L)
XZ = rootXZ + L × (d × bend × t × (0.69 + 0.31 × t) + curlWave + frizzWave) + lock × t²
Y = L × t × (cos(a) + bow × (1 − t))
```

All offsets vanish at the root. The shader differentiates this curve analytically and normalizes its tangent. It projects that tangent, then offsets each side along the screen-space perpendicular. Width uses the per-hair multiplier, physical scale, quality compensation and `1 − taper × t^2.1`, with a 0.62-pixel minimum. The light pass evaluates the same geometry in the light's basis.

| Quality | Submitted roots | Segments | Vertices per strand | Width multiplier | DPR cap |
| --- | ---: | ---: | ---: | ---: | ---: |
| Draft | 32,768 | 6 | 14 | 1.62 | 1 |
| Studio | 81,920 | 9 | 20 | 1.14 | 1.6 |
| Fine | 131,072 | 13 | 28 | 1 | 2 |

Each tier draws a prefix of the same stream. Fine also scales raster resolution by 1.34 after the DPR cap. The canvas budget is 4.1 million pixels on WebGL and 1.8 million in software. All roots and dye samples remain available when editing in Draft.

## 4. Shade and cache

[WebGL submission](../fur-lab/src/webgl.mjs) · [strand lighting](../fur-lab/src/shaders/strand.frag.glsl) · [backing](../fur-lab/src/shaders/backing.frag.glsl) · [floor](../fur-lab/src/shaders/floor.frag.glsl)

1. The light pass writes the nearest strand surfaces to a 1536 × 1536 depth24 texture. The camera pass draws a floor, the six faces of a thin woven backing and one instanced coat. Ribbons use opaque color, depth writes and a less-or-equal test. Multisampling handles edges when available.
2. The fragment shader projects its position into light space. Five nearest depth taps form a spiral with 2.39996 radians per step and radius increments of 0.00072 UV. Each contributes `exp(−128 × max(0, z − depth − 0.00089))`. The mean blends with full visibility by shadow strength. The floor uses two analytic contact terms.
3. Lighting uses the tangent for cylindrical diffuse response and two shifted specular lobes. It adds root darkening, per-strand tone variation, tinted key light, cool fill, a tip-weighted rim, backlight transmission and lateral edge darkening. The shader decodes dye with exponent 2.2, applies exposure and the curve `f × (1 + 0.16f) / (1 + 0.67f)`, then encodes with exponent 1/2.2. The backing and floor have their own color formulas.
4. [The software preview](../fur-lab/src/software.mjs) rasterizes line segments into a CPU color buffer and depth buffer. It approximates lighting and self-shadow. Use WebGL as the visual target.

The browser queues one animation frame for pending changes. Hovering can update just the brush overlay. Continuous redraw is needed for light sweep. The GPU retains the current stream, dye texture and last light-space depth map. The extraction tracks independent groom and dye revisions per renderer.

| Change | Upload | Rebuild strand depth | Total draws on redraw |
| --- | --- | --- | ---: |
| Initial coat | Both | Yes | 4 |
| Camera orbit, pan, zoom or key power | None | No | 3 |
| Key direction, projected strand geometry, quality, layer isolation or tip limit | None | Yes | 4 |
| Dye alone | 16 MiB atlas | No | 3 |
| Groom alone | 10 MiB stream | Yes | 4 |

An upload covers the entire affected resource even for a small brush. Multiple stamps before a frame share the upload. A mixed edit can require both. The light cache key includes azimuth, elevation, length scale, density, taper, width, segments, instance count, isolated layer and visible tip fraction.

## 5. Evidence and limits

The supplied kit passed 12 checks. Independent [expected values](../fur-lab/test/golden.json) were recorded from the hash-checked original release. The extracted model matched all 40 cases, including all six presets, 16 groomers, eight color tools, a layer fill, branching history, Moonrise replay and two CPU frames. Separate checks cover invalid imports, canceled edits, hard stops and 48 camera poses.

The [hardware run](fur-lab-webgl.json) compared 13 complete WebGL frames on a GeForce GTX 1660 Ti using headless Edge 159, ANGLE D3D11 and 4× MSAA. **Zero pixels differed across 11,301,184 pixels.** The comparison includes every preset, all three Red fox quality levels, Moonrise, a 61% guard-only side view and top-down plush edits. Both implementations passed the draw and upload checks. The browser smoke test also passed with synthetic pen input. Physical touch, pen devices and file picker dialogs were outside that test.

### Frame completion time in milliseconds

| Scenario | Original median | Extracted median | Original p95 | Extracted p95 |
| --- | ---: | ---: | ---: | ---: |
| Draft orbit | 2.75 | 2.75 | 4.0 | 3.5 |
| Studio orbit | 5.10 | 4.90 | 6.5 | 6.1 |
| Fine orbit | 10.20 | 10.00 | 12.1 | 12.2 |
| Studio light rotation | 6.30 | 5.95 | 7.1 | 6.8 |
| Studio Lift | 9.00 | 8.70 | 10.3 | 10.7 |
| Studio Solid dye | 14.25 | 14.35 | 15.6 | 15.5 |

The [benchmark](../fur-lab/test/gpu.mjs) alternates which implementation runs first. It uses Red fox, a 1024 × 800 viewport at DPR 1, six warmups and 60 measured frames per implementation per case. Fine rasterizes at 1372 × 1072. Orbit and light advance 0.9° per frame. Edit cases include one new 12% radius stamp per frame. A one-pixel blocking readback completes each measurement. The timing includes CPU work, command submission, GPU completion and readback. It excludes presentation, UI input handling and initialization. Small differences in one run can be noise. The [native report](native/README.md) measures the same workloads.

## 6. Original port plan

Start with the exported [Red fox](../fur-lab/dist/fixtures/Red-fox/manifest.json) and [Moonrise](../fur-lab/dist/fixtures/Moonrise/manifest.json) data. Draw one static square at Studio with the saved camera and light. Compare against the reference PNGs above before adding interactive editing. This separates mistakes in shader translation from differences in generation or replay.

| Existing Whatever path | Requirement for the swatch |
| --- | --- |
| [Mesh instancing](../../Whatever/engine/src/renderer/instancing.rs) streams 40-byte entity transforms. [The mesh pipeline](../../Whatever/engine/src/renderer/render.rs) uses a triangle list. | Submit a persistent 80-byte instance stream or an equivalent indexed buffer. Use a procedural triangle strip with vertex and instance IDs. Keep the whole coat in a single draw per pass. |
| [Texture loading](../../Whatever/engine/src/renderer/texture.rs) decodes ordinary VFS images as sRGB. Its raw upload helper supports unorm. | Keep an updatable RGBA8 unorm texture and use integer texel loads. Preserve the explicit dye decode. For the first comparison use an unorm output that receives the already encoded result, or compensate for automatic target encoding. |
| [Shadow vertex paths](../../Whatever/engine/src/renderer/shadow_depth.wgsl) project mesh positions with optional entity transforms. | Run the same procedural strand vertex math from the light and camera. Retain the single-sample depth texture across frames. Provide direct depth access for the five exponential taps. |
| [Standard materials](../../Whatever/docs/SHADER.md) use engine-owned camera, material and lighting bindings. | Supply the swatch projection, light basis, transfer parameters, atlas and private depth map. Keep the swatch, presets and brushes in project code. Expose reusable drawing and resource capabilities through the engine. |

For WGSL, convert WebGL clip depth from −1…1 to 0…1. The equivalent strand depth is `0.5 − 0.285 × dot(position, eye)`. Account for the framebuffer Y convention when sampling light depth and check the derivative normal on the backing. Compare tone, silhouettes, shadow edges and hard dye stops before tuning constants.

For the later editable slice, keep root indices stable and preserve double-precision generation with float32 writes and byte rounding. Send compact stroke commands across the scripting boundary. Measure CPU stamping, data transfer and drawing separately. Dye is the first place to profile updates. Spatially adjacent hairs can be far apart in the atlas, so measure changed ranges before introducing partial uploads. Avoid one entity per strand, rebuilding all ribbon vertices on the CPU, or sending both full arrays through scripts every frame.
