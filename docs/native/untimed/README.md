# Character Editor run before adding GPU timestamps

NVIDIA GeForce GTX 1660 Ti · Windows x64 · Whatever 0.17.0 · Dx12 · JavaScriptCore · ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Ti (0x00002182) Direct3D11 vs_5_0 ps_5_0, D3D11)

Each cell gives **median / 95th percentile in milliseconds**. Lower is faster. Speedup divides the original browser median by the matched native median.

| Workload | Original WebGL | Matched native | Editor default | Optional preview | Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| Draft orbit | 2.90 / 3.90 | 1.60 / 2.63 | 1.73 / 10.88 | — | 1.81× |
| Studio orbit | 5.15 / 7.20 | 3.16 / 12.26 | 2.58 / 10.99 | 1.75 / 2.78 | 1.63× |
| Fine orbit | 13.40 / 16.90 | 4.34 / 6.64 | 5.09 / 13.46 | — | 3.09× |
| Studio light | 6.85 / 12.00 | 2.66 / 13.00 | 2.55 / 3.80 | 1.88 / 3.20 | 2.58× |
| Studio groom | 9.30 / 12.30 | 5.50 / 15.31 | 5.97 / 14.06 | 4.36 / 5.40 | 1.69× |
| Studio dye | 18.25 / 30.40 | 8.67 / 18.34 | 8.00 / 10.05 | 6.86 / 9.50 | 2.10× |

Slower median or p95 in this run — Default Draft-orbit, Matched Studio-orbit, Default Studio-orbit, Matched Studio-light, Matched Studio-groom, Default Studio-groom

Slowest matched samples in table order were 3.08, 12.90, 7.65, 13.35, 17.12, 18.98 ms. These timings include GPU completion in the harness. Presentation and display refresh are excluded.

An [earlier repeat](../repeat/README.md) exceeded the prior browser p95 in three default cases. A preview frame took 53.54 ms with 0.38 ms in the script tick. A separate spike coincided with the first undo checkpoint. History now copies only changed tiles. The longer stalls outside the tick remain unattributed, so these results do not guarantee a frame deadline.

## What ran

- Red fox at 1024 × 800, device scale 1, 4× MSAA. Fine uses a 1372 × 1072 render target. Each case warms up for six frames and measures 60. The original and extracted WebGL tests alternate in Edge. The native test runs separately.
- Matched uses the original strand and segment counts in both color and shadow passes. Draft uses 32,768 × 6, Studio uses 81,920 × 9 and Fine uses 131,072 × 13. The native shader and upload paths differ. The editor uses projected size to simplify distant coats. Reduced quality during interaction is disabled by default.
- Orbit and light advance by 0.9 degrees per frame. Groom and dye add one Lift or Solid stroke per frame with a 12% radius and 68% strength. A synchronous one-pixel readback waits for the GPU. Native samples include simulation, upload, scene and resolve work. Both exclude startup, presentation and UI event handling.
- The separate UI test drives a brush through the editor, toggles Settings and checks the 160 ms delay. Its drag median / p95 is 1.31 / 5.53 ms. Thirty forced restores cost 2.67 / 3.79 ms. The restored image and static Studio PNG were byte-identical. An idle frame still composites the cached texture.

## Distance and reuse

| Native workload | Median / p95 (ms) | Max (ms) |
| --- | ---: | ---: |
| Red-fox-Studio | 0.39 / 0.68 | 1.32 |
| Close | 3.59 / 4.86 | 5.23 |
| Distant | 0.81 / 1.36 | 2.18 |
| Crowd-100 | 0.69 / 1.11 | 1.45 |
| Crowd-400 | 0.61 / 1.25 | 1.48 |
| Crowd-400-relit | 1.19 / 1.98 | 2.30 |

Close and Distant orbit a single swatch at 3.2× and 0.35× zoom. Crowd uses a single 256 × 256 coat texture drawn on a grid of animated and tinted instances. It submits one main draw and 48 uniform bytes per frame. Relighting rebuilds that shared texture each frame. These results do not predict the cost of hundreds of individually simulated, skinned characters.

## Reproduce

Run `pwsh -File native/benchmark.ps1` from the project root with the sibling Whatever checkout built, Bun, Rust and Edge installed. The script compares the original kit with the native renderer, checks workloads, and fails on a slower native median or p95. Machine load and GPU clocks affect results.

[Original samples](browser.json) · [Native samples](samples.json) · [UI samples](ui.json) · [Native cases](../../../native/bench/suite.ts) · [Browser cases](../../../fur-lab/test/gpu.mjs)

[Current results and images](../README.md)
