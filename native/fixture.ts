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
  skin: "skin",
  playground: "playground",
  range: "range",
  inventory: "inventory",
  arcade: "arcade",
  eyes: "eyes",
  carries: "carries",
  grips: "grips",
  bandwidth: "bandwidth",
  rockets: "rockets",
  sandbox: "sandbox",
  damage: "damage",
  belts: "belts",
  multiplayer: "multiplayer",
  resizing: "resizing",
  models: "models",
  distance: "distance",
  digits: "digits",
  hotbar: "hotbar",
  limbs: "limbs",
  fitting: "fitting",
  crowd: "crowd",
  midway: "midway",
  party: "party",
  takes: "takes",
  motion: "motion",
  controls: "controls",
  mounting: "mounting",
  workshop: "workshop",
  profile: "profile",
  optics: "optics",
  characters: "characters",
  showcase: "showcase",
  wardrobe: "wardrobe",
  interaction: "interaction",
  variations: "variations",
}[mode];
if (!fixture) throw Error("Unknown benchmark " + mode);
const out = join(root, ".local", "split", mode);
const editor = "mods/editor";
await mkdir(out, { recursive: true });
for (const name of [
  "core",
  "fur",
  "fursuit",
  "playground",
  "stunts",
  "mischief",
  "blasters",
  "midway",
  "modelbox",
  "popcorn",
  "dodge",
  "disco",
  "editor",
])
  await cp(join(root, "mods", name), join(out, "mods", name), { recursive: true });
if (mode === "models") {
  const assets = join(out, "mods/modelbox");
  await cp(join(assets, "assets/models/Circuit.glb"), join(assets, "Models/Toys/Tunnel.glb"));
  await cp(
    join(assets, "assets/models/Circuit.glb"),
    join(assets, "Models/Toys/Tunnel.collider.glb"),
  );
  await Bun.write(join(assets, "Models/Plain.loose.obj"), "v -1 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n");
  // Model Box supports a loose glTF with separately replaceable data and paint.
  const part = join(assets, "Models/Toys");
  await Bun.write(
    join(part, "shade.bin"),
    new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1]),
  );
  await cp(join(out, "mods/fursuit/assets/previews/chase.png"), join(part, "Shade color.png"));
  await Bun.write(
    join(part, "Shade.gltf"),
    JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ uri: "shade.bin", byteLength: 60 }],
      bufferViews: [
        { buffer: 0, byteLength: 36 },
        { buffer: 0, byteOffset: 36, byteLength: 24 },
      ],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          type: "VEC3",
          count: 3,
          min: [0, 0, 0],
          max: [1, 1, 0],
        },
        { bufferView: 1, componentType: 5126, type: "VEC2", count: 3 },
      ],
      images: [{ uri: "Shade%20color.png" }],
      textures: [{ source: 0 }],
      materials: [{ name: "fabric", pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
      nodes: [{ mesh: 0 }],
      scenes: [{ nodes: [0] }],
    }),
  );
  await Bun.write(join(assets, "Models/Invalid.glb"), "invalid glb");
}
// Keep test-only scripts out of the shipped game. Their imports must stay
// inside the mod sandbox when staged alongside the real client entry.
const suites = [
  "inventory",
  "arcade",
  "eyes",
  "carries",
  "grips",
  "bandwidth",
  "rockets",
  "damage",
  "belts",
  "multiplayer",
  "resizing",
  "models",
  "distance",
  "digits",
  "hotbar",
  "limbs",
  "fitting",
  "crowd",
  "midway",
  "party",
  "controls",
  "workshop",
  "mounting",
  "motion",
  "takes",
  "playtest",
].includes(mode)
  ? ["driver"]
  : mode === "bench"
    ? ["suite"]
    : mode === "ui"
      ? ["ui-suite"]
      : [];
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
