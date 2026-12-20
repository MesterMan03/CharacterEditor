import {
  Physics,
  PoseMath,
  Scene,
  Engine,
  BuiltInComponents as C,
  Window,
  File,
} from "@whatever-engine/api";
import {
  createCharacterRig,
  type CharacterRig,
  attachBakedCoat,
  distantBatch,
  planCoats,
} from "@mods/fur";
import data from "./coat.json";
import tube from "./tube.json";
import actor from "./actor.json";
import rigData from "./actor.rig.ts";
const rig = createCharacterRig(rigData as CharacterRig, {
  test: {
    duration: 1,
    tracks: {
      armL: [{ time: 0 }, { time: 1, rotation: PoseMath.euler(-31, 0, 8) }],
      "waist.2": [{ time: 0 }, { time: 1, rotation: PoseMath.euler(6, 0, 0) }],
      "tail.5": [{ time: 0 }, { time: 1, rotation: PoseMath.euler(12, 5, 0) }],
      forearmL: [{ time: 0 }, { time: 1, rotation: PoseMath.euler(-20, 0, 0) }],
    },
  },
});
let doll: ReturnType<typeof rig.ragdoll> | undefined;
let fallen = 0;
let skinAtRest: Float32Array;
const placement = new C.Transform({
  position: [0.12, 0, -0.08],
  rotation: PoseMath.euler(0, 27, 0),
});
function testRig() {
  if (tick === 46) {
    mesh.setComponent(placement);
    skinAtRest = rig.skin(rig.skeleton.rest).vertices.slice();
    rig.animation.play("test");
  }
  if (tick <= 50) {
    const pose = rig.animation.update(0.2);
    const frame = rig.skin(pose);
    if (
      !frame.vertices.every(Number.isFinite) ||
      !frame.anchors.every(Number.isFinite) ||
      !frame.pile?.every(Number.isFinite)
    )
      throw Error("Nonfinite skin");
    coat.deform(frame);
    if (tick === 50) {
      const old = rig.skeleton.socket(rig.skeleton.rest, "handL").position;
      const moved = rig.skeleton.socket(pose, "handL").position;
      if (PoseMath.length(PoseMath.minus(old, moved)) < 0.04) throw Error("Unbound hand");
      Scene.createEntity()
        .setComponent(new C.Transform({ position: [0, -1.45, 0] }))
        .setComponent(Physics.RigidBody.fixed())
        .setComponent(new Physics.Collider({ shape: Physics.Shape.box({ size: [12, 0.1, 12] }) }));
      let movedVertices = 0;
      for (let i = 0; i < frame.vertices.length; i += 8) {
        if (Math.abs(frame.vertices[i + 2] - skinAtRest[i + 2]) > 0.01) movedVertices++;
        if (i / 8 < -frame.anchors[3] && frame.anchors[6 + i * 1.5] !== frame.vertices[i + 2])
          throw Error("Fur anchor drift");
      }
      if (movedVertices < 100) throw Error("Unbound render mesh");
      doll = rig.ragdoll(pose, { transform: placement });
      if (doll.bodies.size !== 31) throw Error("Unexpected body count");
      Physics.body(doll.bodies.get("handL")!).applyImpulse([0.08, 0, 0.1]);
    }
  } else if (doll && tick >= 52) {
    for (const [name, e] of doll.bodies) {
      const state = e.getComponent("core:physics_status");
      if (
        !state?.body?.active ||
        !state.collider?.active ||
        (name !== "hips" && !state.joint?.active)
      )
        throw Error("Inactive physics " + name + " " + JSON.stringify(state));
    }
    const pose = doll.read();
    fallen = rig.skeleton.rest.hips.position[1] - pose.hips.position[1];
    const frame = rig.skin(pose);
    if (!frame.vertices.every(Number.isFinite) || Math.abs(fallen) > 2.5)
      throw Error("Unstable ragdoll");
    coat.deform(frame);
  }
}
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
  if (tick >= 155) return;
  if (tick < 10) {
    coat.update({ visible: false });
    for (let i = 0; i < 200; i++) matrices[16 * i + 13] = 0.05 + 0.02 * Math.sin(i + tick * 0.1);
    batch.update(matrices, data.material);
  } else if (tick >= 46) {
    testRig();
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
  } else if (tick === 155) {
    if (!doll || !(fallen > 0.001)) throw Error("Ragdoll did not fall");
    Engine.log(
      "info",
      "Rig test " +
        rig.skeleton.joints.length +
        " animation links, " +
        doll.bodies.size +
        " bodies, root dropped " +
        fallen +
        " m",
    );
    doll.destroy();
    if (doll.bodies.size) throw Error("Physics cleanup failed");
    coat.destroy();
    File.writeAtomic("standalone.txt", "ok").then(() => Window.close());
  }
});
