import { Scene, Engine, BuiltInComponents as C, Window, File } from "@whatever-engine/api";
import { attachBakedCoat, distantBatch, planCoats } from "@mods/fur";
import data from "./coat.json";
import tube from "./tube.json";
import actor from "./actor.json";
let mesh: ReturnType<typeof Scene.spawnMesh>;
let coat: ReturnType<typeof attachBakedCoat>;
let batch: ReturnType<typeof distantBatch>;
const matrices = new Float32Array(200 * 16);
let tick = 0;
Engine.on("init", () => {
  const camera = Scene.createEntity()
    .setComponent(
      new C.Transform({ position: [0, 1.4, 1.4], rotation: [-0.38268343, 0, 0, 0.92387953] }),
    )
    .setComponent(new C.Camera({ msaa: 4 }));
  Engine.setMainCamera(camera);
  Scene.addDirectionalLight([0, -1, 0], [1, 0.95, 0.8], 1);
  Scene.addAmbientLight([1, 1, 1], 0.3);
  mesh = Scene.spawnMesh("core://meshes/swatch.obj", "core://shaders/backing.wgsl", [0, 0, 0]);
  batch = distantBatch("game://coat.surface.bin", 200);
  const plan = planCoats(Array(200).fill(78));
  const mixed = planCoats(
    [0, 192, 204, 260, 1100, 1100],
    [false, false, true, false, false, false],
  );
  if (
    mixed[0].visible ||
    mixed[2].far ||
    mixed[4].far ||
    mixed.reduce((a, p) => a + p.n, 0) > 131072
  )
    throw Error("Crowd budget failed");
  for (let i = 0; i < plan.length; ++i) {
    if (!plan[i].far || plan[i].n) throw Error("Expected mesh");
    const p = 16 * i;
    matrices[p] = matrices[p + 5] = matrices[p + 10] = 0.062;
    matrices[p + 12] = ((i % 20) - 9.5) * 0.078;
    matrices[p + 14] = (Math.floor(i / 20) - 4.5) * 0.078;
    matrices[p + 15] = 1;
  }
  coat = attachBakedCoat(mesh, "game://coat", data);
});
Engine.on("tick", () => {
  if (tick < 10) {
    coat.update({ visible: false });
    for (let i = 0; i < 200; i++) matrices[16 * i + 13] = 0.05 + 0.02 * Math.sin(i + tick * 0.1);
    batch.update(matrices, data.material);
  } else if (tick >= 46) {
    coat.update({ span: tick < 54 ? 860 : 147, aggressive: true });
  } else if (tick >= 30) {
    // A shaped mesh must retain its own geometry even at the flat atlas cutoff.
    coat.update({ aggressive: true, span: tick < 37 ? 44 : 500 });
  } else if (tick >= 26) {
    coat.update({ n: data.count, copies: 16, steps: 13, span: 4000 });
  } else {
    batch.visible(false);
    coat.update({
      aggressive: true,
      span: tick < 20 ? 90 : 450,
      n: 32768,
      steps: 5,
      widthScale: 1.6,
    });
  }
  if (++tick === 30) {
    batch.destroy();
    coat.destroy();
    mesh.setComponent(
      new C.MeshRenderer({ mesh: "game://tube.mesh.json", shader: "core://shaders/backing.wgsl" }),
    );
    coat = attachBakedCoat(mesh, "game://tube", tube);
  } else if (tick === 46) {
    coat.destroy();
    mesh.setComponent(
      new C.MeshRenderer({
        mesh: "game://actor.mesh.json",
        shader: "fur://shaders/character.wgsl",
        castShadows: true,
      }),
    );
    coat = attachBakedCoat(mesh, "game://actor", actor);
  } else if (tick === 61) {
    coat.destroy();
    File.writeAtomic("standalone.txt", "ok").then(() => Window.close());
  }
});
