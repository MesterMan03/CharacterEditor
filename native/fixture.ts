// Isolate each test from the running game. Whatever loads these modules directly.
import { cp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import cases from "./bench/suite.ts";
import { uiCases } from "./bench/ui-suite.ts";

const root = resolve(import.meta.dir, "..");
const mode = process.argv[2] ?? "bench";
const fixture = { bench: "benchmark", ui: "ui-test", play: "smoke" }[mode];
if (!fixture) throw Error("Expected bench, ui or play");
const out = join(root, ".bench", mode);
const core = "mods/core";
await mkdir(out, { recursive: true });
await cp(join(root, core), join(out, core), { recursive: true });
// Keep test-only scripts out of the shipped game. Their imports must stay
// inside the mod sandbox when staged alongside the real client entry.
for (const name of [fixture, ...(mode === "play" ? [] : [mode === "ui" ? "ui-suite" : "suite"])]) {
  const text = await Bun.file(join(import.meta.dir, "bench", name + ".ts")).text();
  await Bun.write(
    join(out, core, "scripts/bench", name + ".ts"),
    text.replaceAll("../../mods/core/scripts/", "../"),
  );
}
await cp(join(root, "whatever.wproject"), join(out, "whatever.wproject"));
const manifest = await Bun.file(join(root, core, "mod.toml")).text();
await Bun.write(
  join(out, core, "mod.toml"),
  manifest.replace("scripts/client.ts", "scripts/bench/" + fixture + ".ts"),
);
await Bun.write(join(out, "cases.json"), JSON.stringify(mode === "ui" ? uiCases : cases, null, 2));
