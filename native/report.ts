import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import cases from "./bench/suite.ts";
import { uiCases } from "./bench/ui-suite.ts";

type Frame = {
  ms: number;
  tick: number;
  submitted: number;
  gpu: number | null;
  offscreen: number;
  main: number;
  bytes: number;
};
type Run = {
  adapter: string;
  backend: string;
  cases: { name: string; width: number; height: number; samples: Frame[] }[];
};
const dir = resolve(import.meta.dir, "../.bench/split");
const out = resolve(import.meta.dir, "../docs/native");
const read = (path: string) => Bun.file(join(dir, path)).json();
const browser = await read("../browser.json");
const native: Run = await read("bench/samples.json"),
  ui: Run = await read("ui/samples.json");
assert(browser.renderer.includes(native.adapter) && native.adapter === ui.adapter, "GPU mismatch");
assert.equal(browser.samples, 4);
for (const [run, plan] of [
  [native, cases],
  [ui, uiCases],
] as const) {
  assert.equal(run.cases.length, plan.length);
  for (const [i, t] of plan.entries()) {
    const c = run.cases[i];
    assert.deepEqual(
      [c.name, c.width, c.height, c.samples.length],
      [t.name, t.width, t.height, t.frames],
    );
    assert(c.samples.every((f) => f.main > 0 && f.ms > 0));
  }
}
const get = (name: string, run = native) => run.cases.find((c) => c.name === name)!.samples;
function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b),
    n = s.length;
  const med = (s[Math.floor((n - 1) / 2)] + s[Math.floor(n / 2)]) / 2;
  const p95 = s[Math.ceil(n * 0.95) - 1];
  return { med, p95, text: med.toFixed(2) + " / " + p95.toFixed(2), max: s[n - 1].toFixed(2) };
}
const times = (samples: Frame[]) => stats(samples.map((f) => f.ms));
const report: string[] = [],
  failures: string[] = [];
for (const test of cases.slice(0, 6)) {
  const name = test.name,
    label = name.replace("-", " ");
  const source = browser.timings[label].original.samplesMs;
  assert.equal(source.length, 60);
  const web = stats(source);
  const results = [get("Matched-" + name), get(name)].map((s, i) => {
    assert(
      s.every((f) => f.bytes > 0 && f.offscreen >= 3),
      name + " missing updates",
    );
    const summary = times(s);
    if (summary.med > web.med || summary.p95 > web.p95)
      failures.push((i ? "Default " : "Matched ") + name);
    return summary;
  });
  const [matched, normal] = results;
  const preview = name.startsWith("Studio-") ? times(get("Preview-" + test.kind)).text : "—";
  report.push(
    "| " +
      [
        label,
        web.text,
        matched.text,
        normal.text,
        preview,
        (web.med / matched.med).toFixed(2) + "×",
      ].join(" | ") +
      " |",
  );
}
assert(get("Red-fox-Studio").every((f) => !f.offscreen && !f.bytes));
assert(get("Crowd-400").every((f) => f.main === 1 && !f.offscreen && f.bytes === 48));
assert(get("Crowd-400-relit").every((f) => f.offscreen === 3));
assert(get("Settled", ui).filter((f) => f.offscreen).length === 1);
const png = (name: string) => readFile(join(dir, "bench", name + ".png"));
assert(
  (await png("Red-fox-Studio")).equals(await png("Preview-restore")),
  "Restore changed the coat",
);
const restore = times(get("Preview-restore").filter((_, i) => i % 2 === 1));
const extra = [
  "Red-fox-Studio",
  "Close",
  "Distant",
  "Crowd-100",
  "Crowd-400",
  "Crowd-400-relit",
].map((name) => {
  const s = times(get(name));
  return "| " + name + " | " + s.text + " | " + s.max + " |";
});
const peaks = cases.slice(0, 6).map((t) => times(get("Matched-" + t.name)).max);
const breakdown = [...cases.slice(0, 6).map((t) => t.name), "Preview-orbit", "Crowd-400"].map(
  (name) => {
    const frames = get(name);
    const gpu = frames.map((f) => f.gpu).filter((v): v is number => typeof v === "number");
    const slow = frames.reduce((prev, f) => (prev.ms > f.ms ? prev : f));
    return (
      "| " +
      [
        name,
        gpu.length === frames.length ? stats(gpu).text : "—",
        slow.tick.toFixed(2),
        slow.submitted.toFixed(2),
        slow.gpu?.toFixed(2) ?? "—",
        slow.ms.toFixed(2),
      ].join(" | ") +
      " |"
    );
  },
);
await mkdir(out, { recursive: true });
for (const p of [
  "../browser.json",
  "bench/samples.json",
  "ui/samples.json",
  "ui/Groom.png",
  "ui/Settings.png",
  "ui/Large.png",
  "ui/Color.png",
  "bench/Close.png",
  "bench/Moonrise.png",
  "bench/Crowd-400.png",
]) {
  await copyFile(join(dir, p), join(out, p.replace("ui/samples", "ui").split("/").at(-1)!));
}
const lines = [
  "# Character Editor performance check",
  "",
  native.adapter +
    " · Windows x64 · Whatever 0.17.0 · " +
    native.backend +
    " · JavaScriptCore · " +
    browser.renderer,
  "",
  "Each cell gives **median / 95th percentile in milliseconds**. Lower is faster. Speedup divides the original browser median by the matched native median.",
  "",
  "| Workload | Original WebGL | Matched native | Editor default | Optional preview | Speedup |",
  "| --- | ---: | ---: | ---: | ---: | ---: |",
  ...report,
  "",
  failures.length
    ? "Slower median or p95 in this run — " + failures.join(", ")
    : "Both native configurations beat the browser median and p95 in all six runs on this GPU.",
  "",
  "Slowest matched samples in table order were " +
    peaks.join(", ") +
    " ms. These timings include GPU completion in the harness. Presentation and display refresh are excluded.",
  "",
  "An [earlier repeat](repeat/README.md) exceeded the prior browser p95 in three default cases. A preview frame took 53.54 ms with 0.38 ms in the script tick. A separate spike coincided with the first undo checkpoint. History now copies only changed tiles. A [fresh comparison after that change](untimed/README.md) beat all six medians but missed three default p95 targets. Frame deadlines remain unproven.",
  "",
  "## Where the frame time goes",
  "",
  "GPU median / p95 covers the timed render passes in each workload. The last four columns describe the single slowest wall-clock frame in that row. Tick, submit and completion are cumulative elapsed times from frame start in milliseconds. GPU work can overlap CPU work. GPU timestamps exclude uploads, queue waits before the first pass and the final readback. A dash means timing was unavailable.",
  "",
  "| Workload | GPU median / p95 | Tick | Submit | GPU passes | Completion |",
  "| --- | ---: | ---: | ---: | ---: | ---: |",
  ...breakdown,
  "",
  "## What ran",
  "",
  "- Red fox at 1024 × 800, device scale 1, 4× MSAA. Fine uses a 1372 × 1072 render target. Each case warms up for six frames and measures 60. The original and extracted WebGL tests alternate in Edge. The native test runs separately.",
  "- Matched uses the original strand and segment counts in both color and shadow passes. Draft uses 32,768 × 6, Studio uses 81,920 × 9 and Fine uses 131,072 × 13. The native shader and upload paths differ. The editor uses projected size to simplify distant coats. Reduced quality during interaction is disabled by default.",
  "- Orbit and light advance by 0.9 degrees per frame. Groom and dye add one Lift or Solid stroke per frame with a 12% radius and 68% strength. A synchronous one-pixel readback waits for the GPU. Native samples include simulation, upload, scene and resolve work. Both exclude startup, presentation and UI event handling.",
  "- The separate UI test drives a brush through the editor, toggles Settings and checks the 160 ms delay. Its drag median / p95 is " +
    times(get("Preview", ui)).text +
    " ms. Thirty forced restores cost " +
    restore.text +
    " ms. The restored image and static Studio PNG were byte-identical. An idle frame still composites the cached texture.",
  "",
  "## Distance and reuse",
  "",
  "| Native workload | Median / p95 (ms) | Max (ms) |",
  "| --- | ---: | ---: |",
  ...extra,
  "",
  "Close and Distant orbit a single swatch at 3.2× and 0.35× zoom. Crowd uses a single 256 × 256 coat texture drawn on a grid of animated and tinted instances. It submits one main draw and 48 uniform bytes per frame. Relighting rebuilds that shared texture each frame. These results do not predict the cost of hundreds of individually simulated, skinned characters.",
  "",
  "## Reproduce",
  "",
  "Run `pwsh -File native/benchmark.ps1` from the project root with the sibling Whatever checkout built, Bun, Rust and Edge installed. The script compares the original kit with the native renderer, checks workloads, and fails on a slower native median or p95. Machine load and GPU clocks affect results.",
  "",
  "[Original samples](browser.json) · [Native samples](samples.json) · [UI samples](ui.json) · [Native cases](../../native/bench/suite.ts) · [Browser cases](../../fur-lab/test/gpu.mjs)",
  "",
  "[Settings](Settings.png) · [Color](Color.png) · [4K UI](Large.png) · [Close](Close.png) · [Moonrise](Moonrise.png) · [400 shared swatches](Crowd-400.png)",
  "",
  "![Native Character Editor](Groom.png)",
  "",
];
await writeFile(join(out, "README.md"), lines.join("\n"));
console.log(report.join("\n"), extra.join("\n"));
assert.deepEqual(failures, [], "Slower than browser");
