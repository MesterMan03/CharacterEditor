import { Engine, Scene, type Point3 } from "@whatever-engine/api";
import { modelProp, registerPack } from "@mods/playground";

const samples = [
  modelProp({
    id: "circuit",
    name: "Circuit gate",
    mesh: "models/Circuit.glb",
    scene: "Circuit",
    size: [3.84, 3.42, 0.62],
    mass: 65,
    fixed: true,
    description:
      "Drive through the arch. Unfreeze it to turn the whole gate into a solid obstacle.",
  }),
  modelProp({
    id: "orbit",
    name: "Orbit top",
    mesh: "models/Orbit.glb",
    shape: "cylinder",
    size: [1, 0.815, 1],
    mass: 2,
    bounce: 0.23,
    friction: 0.25,
    description: "Use Spin for a balancing act, or the physics gun for a very short flight.",
  }),
];
// Stable local IDs keep saved assemblies independent of directory order. Never
// publish file paths or send model data to another machine over the network.
function localId(path: string) {
  let n = 2166136261;
  for (let i = 0; i < path.length; i++) n = Math.imul(n ^ path.charCodeAt(i), 16777619);
  return "local-" + (n >>> 0).toString(36);
}
const prefix = "modelbox://imports/";
function imports() {
  const paths = Scene.listMeshes(prefix).filter(
    (p) => /\.(glb|gltf|obj)$/i.test(p) && p.length <= 384,
  );
  const files = new Map(paths.map((p) => [p.toLowerCase(), p]));
  const props: ReturnType<typeof modelProp>[] = [];
  const used = new Set<string>();
  for (const mesh of paths) {
    if (/\.collider\.[^.]+$/i.test(mesh)) continue;
    if (props.length >= 128) {
      Engine.log(
        "warn",
        "Model Box loaded its first 128 models. Move unused files outside the Models folder.",
      );
      break;
    }
    const file = mesh.slice(prefix.length),
      stem = file.replace(/\.[^.]+$/, "");
    if (!stem.trim()) continue;
    try {
      const id = localId(file);
      if (used.has(id)) throw Error("Duplicate model ID. Rename this asset.");
      const { min, max } = Scene.inspectMesh(mesh);
      const extent = max.map((v, k) => v - min[k]);
      const longest = Math.max(...extent);
      const factor = Math.max(0.15, Math.min(12, longest)) / longest;
      const size = extent.map((v) => Math.max(0.02, v * factor)) as Point3;
      const base = mesh.replace(/\.[^.]+$/, "").toLowerCase();
      const collider =
        files.get(base + ".collider.glb") ??
        files.get(base + ".collider.obj") ??
        files.get(base + ".collider.gltf");
      const name = stem
        .split("/")
        .pop()!
        .replace(/\.loose$/i, "")
        .replace(/[_-]+/g, " ")
        .trim()
        .slice(0, 90);
      props.push(
        modelProp({
          id,
          name: name || id,
          size,
          mesh,
          collider,
          fixed: !stem.toLowerCase().endsWith(".loose"),
          description: file + (collider ? " · Custom collision model" : ""),
        }),
      );
      used.add(id);
    } catch (e) {
      Engine.log("warn", "Model Box skipped " + file + " · " + String(e));
    }
  }
  return props;
}
Engine.on("init", () => {
  let props = samples;
  try {
    const files = imports();
    if (files.length)
      Engine.log(
        "info",
        "Model Box registered " + files.length + " drop-in model" + (files.length === 1 ? "" : "s"),
      );
    props = samples.concat(files);
  } catch (e) {
    Engine.log("warn", "Model Box · " + String(e));
  }
  registerPack({ props });
});
