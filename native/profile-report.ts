// bun native/profile-report.ts <path to capture.json> ...
type Pass = {
  submission: string;
  partial: boolean;
  totalMs: number | null;
  spans: {
    stage: string;
    parent: number | null;
    ms: number;
    work: { instances: number; triangles: number };
  }[];
};
type Frame = {
  tick: number;
  timing: { cpu_ms: number; frame_ms: number };
  spans: { name: string }[];
  gpu: Pass[];
};

function ms(values: number[]) {
  const sorted = values.sort((a, b) => a - b);
  return [0.5, 0.95].map((q) => sorted[Math.floor(sorted.length * q)]?.toFixed(3) ?? "-").join("/");
}

for (const path of process.argv.slice(2)) {
  const { frames }: { frames: Frame[] } = await Bun.file(path).json();
  console.log(path);
  for (const [name, start, end] of [
    ["Studio still", 24, 61],
    ["Studio orbit", 72, 131],
    ["Settled", 149, 171],
    ["Fine still", 191, 221],
    ["Fine orbit", 231, 267],
    ["Hidden UI", 287, 305],
    ["Relighting", 334, 362],
    ["Grooming", 380, 416],
    ["After grooming", 430, 444],
    ["Fine 16x pan", 452, 479],
    ["Baked mesh", 498, 527],
    ["100 meshes", 537, 565],
    ["400 meshes", 578, 615],
    ["LOD sweep", 622, 747],
  ] as const) {
    const samples = frames.filter((f) => f.tick >= start && f.tick <= end);
    if (!samples.length) continue;
    const fresh = samples.filter((f) => !f.spans.some((s) => s.name === "Reuse queued frame"));
    const gpu = samples.flatMap((f) => f.gpu.filter((g) => !g.partial && g.totalMs != null));
    const times = (kind: string) =>
      ms(gpu.filter((g) => g.submission === kind).map((g) => g.totalMs!));
    const main = gpu
      .filter((g) => g.submission === "world")
      .map((g) => g.spans.filter((s) => s.stage === "graphics" && s.parent != null));
    console.log(
      name,
      samples.length,
      "frames,",
      samples.length - fresh.length,
      "reused. Median/p95 in ms.",
      "Copy",
      times("copy"),
      "world GPU",
      times("world"),
      "CPU",
      ms(samples.map((f) => f.timing.cpu_ms)),
      "fresh CPU",
      ms(fresh.map((f) => f.timing.cpu_ms)),
      "frame",
      ms(samples.map((f) => f.timing.frame_ms)),
      "main graphics",
      ms(main.map((s) => s.reduce((t, p) => t + p.ms, 0))),
      main.at(-1)?.reduce((n, p) => n + p.work.instances, 0) ?? "-",
      "instances",
    );
  }
}
export {};
