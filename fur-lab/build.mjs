import * as Bun from "bun";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

// Bundle assets so the entire playground runs offline under file://.
export async function bundle(entry) {
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, entry)],
    target: "browser",
    format: "iife",
    loader: { ".glsl": "text" },
  });
  if (!build.success) throw new AggregateError(build.logs, "Fur Lab bundle failed");
  return build.outputs[0].text();
}
export async function playground() {
  const page = await Bun.file(join(import.meta.dir, "web/index.html")).text();
  const code = await bundle("web/main.mjs");
  return page.replace(
    '<script src="main.mjs" type="module"></script>',
    () => "<script>" + code + "</script>",
  );
}
if (import.meta.main) {
  const dir = join(import.meta.dir, "dist");
  await mkdir(dir, { recursive: true });
  await Bun.write(join(dir, "Fur-Lab.html"), await playground());
}
