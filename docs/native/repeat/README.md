# Character Editor repeat before tiled undo checkpoints

NVIDIA GeForce GTX 1660 Ti · Windows x64 · Whatever 0.17.0 · Dx12 · JavaScriptCore · ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Ti (0x00002182) Direct3D11 vs_5_0 ps_5_0, D3D11)

Each cell gives **median / 95th percentile in milliseconds**. Lower is faster. Speedup divides the original browser median by the matched native median.

| Workload | Original WebGL | Matched native | Editor default | Optional preview | Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| Draft orbit | 2.50 / 3.40 | 1.53 / 2.27 | 1.61 / 6.69 | — | 1.64× |
| Studio orbit | 4.50 / 5.60 | 2.48 / 3.63 | 2.52 / 7.17 | 11.20 / 26.93 | 1.82× |
| Fine orbit | 9.15 / 11.10 | 4.28 / 5.89 | 4.45 / 5.88 | — | 2.14× |
| Studio light | 5.70 / 6.70 | 2.65 / 3.65 | 2.75 / 6.68 | 2.37 / 11.98 | 2.15× |
| Studio groom | 8.50 / 9.70 | 5.07 / 8.56 | 5.58 / 9.91 | 5.27 / 13.97 | 1.68× |
| Studio dye | 13.75 / 14.90 | 7.67 / 10.38 | 7.92 / 11.25 | 13.33 / 25.83 | 1.79× |

Slower median or p95 in this run — Default Draft-orbit, Default Studio-orbit, Default Studio-groom

Slowest matched samples in table order were 2.81, 4.07, 6.87, 4.45, 9.92, 17.84 ms. A fast median does not guarantee a frame deadline. These runs measure end-to-end rendering latency in the harness, not displayed FPS.

## What ran

- Red fox at 1024 × 800, device scale 1, 4× MSAA. Fine uses a 1372 × 1072 render target. Each case warms up for six frames and measures 60. The original and extracted WebGL tests alternate in Edge. The native test runs separately.
- Matched uses the original strand and segment counts in both color and shadow passes. Draft uses 32,768 × 6, Studio uses 81,920 × 9 and Fine uses 131,072 × 13. The native shader and upload paths differ. The editor uses projected size to simplify distant coats. Reduced quality during interaction is disabled by default.
- Orbit and light advance by 0.9 degrees per frame. Groom and dye add one Lift or Solid stroke per frame with a 12% radius and 68% strength. A synchronous one-pixel readback waits for the GPU. Native samples include simulation, upload, scene and resolve work. Both exclude startup, presentation and UI event handling.
- The separate UI test drives a brush through the editor, toggles Settings and checks the 160 ms delay. Its drag median / p95 is 11.33 / 15.83 ms. Thirty forced restores cost 2.67 / 15.49 ms. The restored image and static Studio PNG were byte-identical. An idle frame still composites the cached texture.

## Distance and reuse

| Native workload | Median / p95 (ms) | Max (ms) |
| --- | ---: | ---: |
| Red-fox-Studio | 0.43 / 0.72 | 4.06 |
| Close | 3.80 / 13.97 | 43.69 |
| Distant | 0.78 / 1.18 | 1.72 |
| Crowd-100 | 0.71 / 1.01 | 1.38 |
| Crowd-400 | 0.64 / 1.05 | 1.46 |
| Crowd-400-relit | 1.30 / 13.11 | 25.03 |

Close and Distant orbit a single swatch at 3.2× and 0.35× zoom. Crowd uses a single 256 × 256 coat texture drawn on a grid of animated and tinted instances. It submits one main draw and 48 uniform bytes per frame. Relighting rebuilds that shared texture each frame. These results do not predict the cost of hundreds of individually simulated, skinned characters.

## Reproduce

Run `pwsh -File native/benchmark.ps1` from the project root with the sibling Whatever checkout built, Bun, Rust and Edge installed. The script compares the original kit with the native renderer, checks workloads, and fails on a slower native median or p95. Machine load and GPU clocks affect results.

[Original samples](browser.json) · [Native samples](samples.json) · [UI samples](ui.json) · [Native cases](../../../native/bench/suite.ts) · [Browser cases](../../../fur-lab/test/gpu.mjs)

[Current results and images](../README.md)
