# Character Editor performance check

NVIDIA GeForce GTX 1660 Ti · Windows x64 · Whatever 0.17.0 · Dx12 · JavaScriptCore · ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Ti (0x00002182) Direct3D11 vs_5_0 ps_5_0, D3D11)

Each cell gives **median / 95th percentile in milliseconds**. Lower is faster. Speedup divides the original browser median by the matched native median.

| Workload | Original WebGL | Matched native | Editor default | Optional preview | Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| Draft orbit | 2.75 / 11.30 | 1.69 / 6.97 | 1.63 / 3.37 | — | 1.62× |
| Studio orbit | 5.90 / 13.40 | 2.47 / 8.83 | 2.72 / 6.33 | 1.72 / 9.40 | 2.39× |
| Fine orbit | 10.10 / 11.80 | 4.28 / 5.76 | 4.54 / 11.49 | — | 2.36× |
| Studio light | 6.90 / 7.50 | 2.81 / 3.77 | 2.43 / 3.13 | 1.56 / 2.28 | 2.46× |
| Studio groom | 9.70 / 11.50 | 5.10 / 11.14 | 5.37 / 8.11 | 3.60 / 4.79 | 1.90× |
| Studio dye | 23.70 / 26.60 | 8.58 / 13.75 | 12.88 / 13.86 | 11.97 / 14.11 | 2.76× |

Both native configurations beat the browser median and p95 in all six runs on this GPU.

Slowest matched samples in table order were 7.89, 9.17, 5.95, 3.94, 12.15, 15.78 ms. These timings include GPU completion in the harness. Presentation and display refresh are excluded.

An [earlier repeat](repeat/README.md) exceeded the prior browser p95 in three default cases. A preview frame took 53.54 ms with 0.38 ms in the script tick. A separate spike coincided with the first undo checkpoint. History now copies only changed tiles. A [fresh comparison after that change](untimed/README.md) beat all six medians but missed three default p95 targets. Frame deadlines remain unproven.

## Where the frame time goes

GPU median / p95 covers the timed render passes in each workload. The last four columns describe the single slowest wall-clock frame in that row. Tick, submit and completion are cumulative elapsed times from frame start in milliseconds. GPU work can overlap CPU work. GPU timestamps exclude uploads, queue waits before the first pass and the final readback. A dash means timing was unavailable.

| Workload | GPU median / p95 | Tick | Submit | GPU passes | Completion |
| --- | ---: | ---: | ---: | ---: | ---: |
| Draft-orbit | 0.75 / 1.02 | 0.38 | 1.00 | 0.69 | 4.22 |
| Studio-orbit | 1.78 / 3.21 | 0.21 | 0.75 | 3.32 | 7.35 |
| Fine-orbit | 3.65 / 8.11 | 0.21 | 0.81 | 9.61 | 12.44 |
| Studio-light | 1.64 / 2.25 | 0.15 | 0.73 | 2.34 | 3.29 |
| Studio-groom | 2.00 / 3.26 | 0.93 | 2.01 | 3.08 | 8.49 |
| Studio-dye | 2.37 / 7.11 | 4.03 | 5.09 | 1.94 | 14.37 |
| Preview-orbit | 0.82 / 8.35 | 0.10 | 0.63 | 8.95 | 9.94 |
| Crowd-400 | 0.15 / 0.15 | 0.15 | 0.64 | 0.15 | 1.29 |

## What ran

- Red fox at 1024 × 800, device scale 1, 4× MSAA. Fine uses a 1372 × 1072 render target. Each case warms up for six frames and measures 60. The original and extracted WebGL tests alternate in Edge. The native test runs separately.
- Matched uses the original strand and segment counts in both color and shadow passes. Draft uses 32,768 × 6, Studio uses 81,920 × 9 and Fine uses 131,072 × 13. The native shader and upload paths differ. The editor uses projected size to simplify distant coats. Reduced quality during interaction is disabled by default.
- Orbit and light advance by 0.9 degrees per frame. Groom and dye add one Lift or Solid stroke per frame with a 12% radius and 68% strength. A synchronous one-pixel readback waits for the GPU. Native samples include simulation, upload, scene and resolve work. Both exclude startup, presentation and UI event handling.
- The separate UI test drives a brush through the editor, toggles Settings and checks the 160 ms delay. Its drag median / p95 is 2.99 / 8.11 ms. Thirty forced restores cost 2.75 / 3.49 ms. The restored image and static Studio PNG were byte-identical. An idle frame still composites the cached texture.

## Distance and reuse

| Native workload | Median / p95 (ms) | Max (ms) |
| --- | ---: | ---: |
| Red-fox-Studio | 0.45 / 0.80 | 1.02 |
| Close | 3.48 / 4.30 | 4.85 |
| Distant | 0.98 / 8.54 | 8.69 |
| Crowd-100 | 0.63 / 0.95 | 1.25 |
| Crowd-400 | 0.71 / 0.96 | 1.29 |
| Crowd-400-relit | 1.33 / 2.05 | 2.73 |

Close and Distant orbit a single swatch at 3.2× and 0.35× zoom. Crowd uses a single 256 × 256 coat texture drawn on a grid of animated and tinted instances. It submits one main draw and 48 uniform bytes per frame. Relighting rebuilds that shared texture each frame. These results do not predict the cost of hundreds of individually simulated, skinned characters.

## Reproduce

Run `pwsh -File native/benchmark.ps1` from the project root with the sibling Whatever checkout built, Bun, Rust and Edge installed. The script compares the original kit with the native renderer, checks workloads, and fails on a slower native median or p95. Machine load and GPU clocks affect results.

[Original samples](browser.json) · [Native samples](samples.json) · [UI samples](ui.json) · [Native cases](../../native/bench/suite.ts) · [Browser cases](../../fur-lab/test/gpu.mjs)

[Settings](Settings.png) · [Color](Color.png) · [4K UI](Large.png) · [Close](Close.png) · [Moonrise](Moonrise.png) · [400 shared swatches](Crowd-400.png)

![Native Character Editor](Groom.png)
