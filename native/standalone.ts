import { cp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { bake } from "./bake.ts";

const root = resolve(import.meta.dir, "..");
const out = join(root, ".bench", "split", "standalone");
const game = join(out, "mods/game");
await mkdir(game, { recursive: true });
await cp(join(root, "mods/fur"), join(out, "mods/fur"), { recursive: true });
await cp(join(root, "mods/core/assets"), join(out, "mods/core/assets"), { recursive: true });
await Bun.write(
  join(out, "mods/core/mod.toml"),
  '[mod]\nid="core"\nname="Game base"\nversion="1.0.0"\n',
);
await Bun.write(
  join(out, "whatever.wproject"),
  (await Bun.file(join(root, "whatever.wproject")).text()).replace("mods/editor", "mods/game"),
);
await Bun.write(
  join(game, "mod.toml"),
  `[mod]
id = "game"
name = "Renderer consumer"
version = "1.0.0"
sides = ["client"]
[dependencies]
core = "*"
fur = "^0.1.0"
[assets]
root = "assets"
[script]
client = "scripts/game.ts"
`,
);
await bake(
  join(root, "mods/editor/scripts/model/Moonrise.json"),
  join(game, "assets/coat"),
  join(game, "scripts/coat.json"),
);
await cp(join(import.meta.dir, "game.ts"), join(game, "scripts/game.ts"));
