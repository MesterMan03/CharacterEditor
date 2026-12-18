import * as Bun from "bun";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { bundle } from "../build.mjs";
import { originalFactory } from "./original.mjs";
const dir = join(import.meta.dir, "../dist");
await mkdir(dir, { recursive: true });
const script = await bundle("test/gpu.mjs");
await Bun.write(
  join(dir, "compare.html"),
  '<!doctype html><meta charset="utf-8"><title>Fur Lab WebGL comparison</title><body><script>window.original=' +
    originalFactory() +
    ";\n" +
    script +
    "</script></body>",
);
