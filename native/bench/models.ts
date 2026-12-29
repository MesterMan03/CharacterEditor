import { Physics, Profiler, Scene } from "@whatever-engine/api";
import { app, info, run, type Step, idle, p, shot, at, frameMs } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import { modelLabel } from "../../mods/editor/scripts/playground/models.ts";
import { type Thing } from "../../mods/editor/scripts/playground/prop.ts";
import { captureAssembly, stamp } from "../../mods/editor/scripts/playground/assembly.ts";
run("models", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    c = s.cameras;
  const defs = [...s.mod.shelf.props.values()].filter((d) => d.model);
  const own = defs.filter((d) => d.provider === "modelbox");
  info.models = own.map((d) => d.name);
  check(own.length === 5, "Missing drop-ins " + JSON.stringify(info.models));
  const shade = own.find((d) => d.name === "Shade");
  check(shade?.model && Scene.inspectMesh(shade.model.mesh).triangleCount === 1, "Split glTF");
  const tunnel = own.find((d) => d.name === "Tunnel")!;
  check(
    tunnel.model?.collider?.endsWith("Tunnel.collider.glb") && tunnel.fixed,
    "No collision proxy",
  );
  const plain = own.find((d) => d.name === "Plain")!;
  check(plain && !plain.fixed && plain.size[2] === 0.02, "Flat OBJ sizing");
  const data = Scene.inspectMesh(tunnel.model!.mesh, { collision: true });
  check(data.geometry && data.hull && data.materialCount >= 4, "Missing gate geometry");
  info.geometry = [data.triangleCount, data.geometry.vertices.length, data.hull.length];
  const kind = (o: Thing) => o.body.copyComponent(Physics.Collider)?.shape?.type;
  s.paused = true;
  const start = Profiler.now();
  const gate = s.spawn("modelbox:circuit", [1.65, 1.71, 0]);
  const top = s.spawn("modelbox:orbit", [3.05, 0.44, 1.7]);
  const proxy = s.spawn(tunnel.ref, [8, 1.71, 0]);
  const flat = s.spawn(plain.ref, [13, 1, 1]);
  info.setupMs = Profiler.now() - start;
  const ray = (x: number) => s.pick({ origin: [x, 1, 3], direction: [0, 0, -1] }, 5).object;
  c.free.at = [0.28, 2.4, 6.65];
  c.free.pitch = -8;
  c.free.yaw = 0;
  c.free.fov = 52;
  yield* idle(4);
  info.kinds = [gate, top, proxy, flat].map(kind);
  check(
    kind(gate) === "triMesh" && kind(proxy) === "triMesh",
    "Expected triangle meshes " + JSON.stringify(info.kinds),
  );
  check(
    kind(top) === "convexHull" && kind(flat) === "box",
    "Moving collider fallback " + JSON.stringify(info.kinds),
  );
  check(
    ray(1.65) !== gate && ray(3.36) === gate && ray(8) !== proxy && ray(9.71) === proxy,
    "Hollow gate faces or opening misaligned",
  );
  b.arm("prop-modelbox:orbit", true);
  yield p(...at([1.13, 0.1, 1.6]));
  yield* shot("gate");
  b.arm("prop-stunts:ball");
  yield p(...at([1.5, 0.1, 1.6]));
  b.arm("prop-modelbox:circuit");
  yield p(...at([1.5, 0.1, 1.6]));
  b.arm("select");
  gate.freeze(false);
  yield* idle(3);
  check(kind(gate) === "convexHull" && ray(1.65) === gate, "Loose gate did not use a solid hull");
  gate.freeze(true);
  gate.resize([5.76, 3.42, 0.62]);
  gate.color = "#df9cff";
  gate.shine = 0.7;
  gate.repaint();
  yield* idle(3);
  check(
    kind(gate) === "triMesh" && ray(1.65) !== gate && ray(4.21) === gate,
    "Resized gate collider did not move",
  );
  s.choose(gate.id);
  b.arm("move", true);
  yield* shot("paint");
  gate.collision = "primitive";
  gate.updateCollider();
  yield* idle(2);
  check(kind(gate) === "box" && ray(1.65) === gate, "Primitive override");
  const file = readScene(JSON.stringify(packScene(s, "Test")), s.mod);
  check(
    file.scene.props.find((row) => row.id === gate.id)?.options.collision === "primitive",
    "Saved mode lost",
  );
  gate.collision = "auto";
  gate.updateCollider();
  info.label = modelLabel(gate.source, true);
  const count = s.props.size;
  const assembly = captureAssembly(s, [gate]);
  stamp(s, assembly, [-7, 1.71, 0], 0);
  check(s.props.size === count + 1, "Assembly lost model");
  const ball = s.spawn("stunts:ball", [1.65, 1.15, 2]);
  b.arm("select");
  s.paused = false;
  Physics.body(ball.body).setLinearVelocity([0, 0, -9]);
  Physics.body(top.body).setAngularVelocity([0, 30, 0]);
  const samples: number[] = [];
  for (let i = 0; i < 34; i++) {
    yield;
    samples.push(frameMs);
  }
  check(
    ball.position[2] < -0.4,
    "Ball failed to pass through real opening " + ball.position.join(),
  );
  check(top.position[1] > 0.19 && top.angular.every(Number.isFinite), "Top fell through ground");
  info.ball = ball.position;
  info.spin = top.angular;
  info.medianMs = samples.sort((a, b) => a - b)[17];
  yield* shot("clear");
});
