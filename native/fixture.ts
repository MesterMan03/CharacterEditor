// Isolate each test from the running game. Whatever loads these modules directly.
import { cp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import cases from "./bench/suite.ts";
import { uiCases } from "./bench/ui-suite.ts";

const root = resolve(import.meta.dir, "..");
const mode = process.argv[2] ?? "bench";
const fixture = {
  bench: "benchmark",
  ui: "ui-test",
  play: "smoke",
  profile: "profile",
  optics: "optics",
  characters: "characters",
  wardrobe: "wardrobe",
  interaction: "interaction",
  variations: "variations",
}[mode];
if (!fixture) throw Error("Unknown benchmark " + mode);
const out = join(root, ".bench", "split", mode);
const editor = "mods/editor";
await mkdir(out, { recursive: true });
await cp(join(root, "mods/core"), join(out, "mods/core"), { recursive: true });
await cp(join(root, "mods/fur"), join(out, "mods/fur"), { recursive: true });
for (const name of ["human", "furry", "fursuit"])
  await cp(join(root, "mods", name), join(out, "mods", name), { recursive: true });
await cp(join(root, editor), join(out, editor), { recursive: true });
// Keep test-only scripts out of the shipped game. Their imports must stay
// inside the mod sandbox when staged alongside the real client entry.
const suites = mode === "bench" ? ["suite"] : mode === "ui" ? ["ui-suite"] : [];
for (const name of [fixture, ...suites]) {
  const text = await Bun.file(join(import.meta.dir, "bench", name + ".ts")).text();
  await Bun.write(
    join(out, editor, "scripts/bench", name + ".ts"),
    text.replaceAll("../../mods/editor/scripts/", "../"),
  );
}
await cp(join(root, "whatever.wproject"), join(out, "whatever.wproject"));
const manifest = await Bun.file(join(root, editor, "mod.toml")).text();
await Bun.write(
  join(out, editor, "mod.toml"),
  manifest.replace("scripts/client.ts", "scripts/bench/" + fixture + ".ts"),
);
await Bun.write(join(out, "cases.json"), JSON.stringify(mode === "ui" ? uiCases : cases, null, 2));
