# Desktop scene profile, December 18, 2026

GTX 1660 Ti, DX12, 1920 × 1057, 4× MSAA, uncapped, VSync off. The [fixture](../../native/bench/profile.ts) runs offscreen in the native player. The profiler records a world submission and a separate copy to the display. A reused frame has only the copy. All figures are milliseconds. GPU, CPU and presentation work can overlap.

## Same-engine comparison

The reference was built from the older strand shader in a local test fixture, earlier instance counts and tessellation, original progressive order, and the scene cache disabled. It shares the current engine, pass-through camera effect, UI and 3.2× zoom orbit with the new version. This isolates the rendering changes better than comparing with an unrelated live profiler frame. Results vary with system load. The two captures were made separately.

| Workload | Instances | World GPU median / p95 | Render CPU median / p95 | Presented interval median / p95 |
|---|---:|---:|---:|---:|
| Studio orbit, reference | 81,920 | 5.241 / 5.535 | 2.092 / 2.402 | 5.328 / 5.763 |
| Studio orbit, current | 98,304 | 2.381 / 3.246 | 2.009 / 2.465 | 2.566 / 3.565 |
| Fine orbit, reference | 131,072 | 7.705 / 7.961 | 2.057 / 2.295 | 7.857 / 8.193 |
| Fine orbit, current | 262,144 | 4.609 / 5.618 | 2.566 / 2.998 | 4.796 / 5.670 |
| Studio settled, reference | 81,920 | 5.630 / 5.677 | 1.974 / 2.157 | 5.776 / 5.968 |
| Studio settled, current | cached | no submission | 0.463 / 0.712 | 0.551 / 0.998 |
| Fine hidden UI, current | cached | no submission | 0.328 / 0.529 | 0.406 / 0.826 |

All 308 settled frames were reused. Their median GPU presentation copy took 0.072 ms. All 186 Studio and 63 Fine orbit samples redrew the world. The median presented interval corresponds to about 390 FPS in Studio motion, 209 FPS in Fine motion and 1,815 presentations per second in settled Studio. Repeated images do not increase the simulation rate or supply new animation poses.

The previous run before the final CPU tile sort measured 2.227 ms and 4.415 ms in the two orbit tests. The final sort only orders 144 tiles and emits a linear selection of guide IDs. Fine still costs about 0.51 ms more render CPU time than the reference. Studio's CPU p95 also varies. At normal zoom, 29 lighting changes and 37 grooming ticks produced 29 and 37 fresh world renders, with median GPU times of 1.198 and 1.127 ms, including shadow updates. Their fresh CPU medians were 1.901 and 2.838 ms.

## Limits of the measurements

One earlier startup had world GPU spikes of 40.35 and 36.46 ms. They did not recur in the immediately repeated run. The initial pre-change capture also ran substantially slower than the later reference. The original 10.13 to 0.094 ms measurement was a test of the retained world resolve, before full-frame reuse. Do not apply that speedup to moving frames. No clock or foreground-workload controls were applied.

Studio goes from nine to eight close-up segments while increasing root count by 20%. Fine keeps thirteen segments and adds procedural companions. Light terms evaluated at curve samples can smooth very sharp highlights. Saved guides remain editable. No physics runs in this benchmark.

## Recheck

Run the [PowerShell profile](../../native/profile.ps1) against a complete native workspace build, followed by [the report](../../native/profile-report.ts) on the resulting capture. The local captures live under the ignored test directory. See [reference](../../.bench/split/comparison/reference/capture-1797619078640-27768/capture.json), [current](../../.bench/split/profile/tiles/capture-1797619152351-19736/capture.json) and [startup outliers](../../.bench/split/profile/releasecheck/capture-1797619033051-30904/capture.json).
