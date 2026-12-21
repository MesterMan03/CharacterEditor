import {
  BuiltInComponents as C,
  Engine,
  File,
  Graphics,
  Scene,
  Window,
  PoseMath as P,
} from "@whatever-engine/api";
import { createCharacterSkeleton, watchCharacterLibrary } from "@mods/fur";
import { installPack } from "../../mods/editor/scripts/character/library.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { prepareSuit, example } from "../../mods/editor/scripts/playground/wardrobe.ts";
import {
  actorPipelines,
  uploadSuit,
  skinInstance,
} from "../../mods/editor/scripts/playground/skin.ts";

const id = "fursuit:fursuit";
let tick = 0;
Engine.on("init", () => {
  Engine.log("info", "Skin test init");
  watchCharacterLibrary(installPack);
  const scene = Scene.initialScene()!;
  scene.get("floor").setEnabled(false);
  scene.get("coat").setEnabled(false);
  const eye = scene.get("camera");
  eye
    .setComponent(new C.Transform({ position: [0, 1.14, 3.8] }))
    .setComponent(new C.Camera({ fovyDegrees: 38, msaa: 4 }));
  Engine.setMainCamera(eye);
});
let phase = 0,
  start = 0,
  metrics = "",
  i = 0;
let build: ReturnType<typeof prepareSuit> | undefined;
let progress = "";
const actors: ReturnType<typeof skinInstance>[] = [];
let pipeline: ReturnType<typeof actorPipelines>,
  suit: ReturnType<typeof uploadSuit>,
  rig: ReturnType<typeof createCharacterSkeleton>;
Engine.on("tick", () => {
  if (++tick > 900) return Window.close();
  if (!bodyTypes.has(id) || phase === 99) return;
  if (phase === 0) {
    start = Graphics.memoryUsage().bytes;
    const preset = bodyTypes.get(id)!.examples!.find((p) => p.id === "opal")!;
    build ??= prepareSuit(example(id, preset));
    let next = build.next();
    if (!next.done) {
      if (progress !== next.value) Engine.log("info", (progress = next.value));
      return;
    }
    Engine.log("info", "Compiling actor pipelines");
    pipeline = actorPipelines();
    Engine.log("info", "Uploading joint bindings");
    suit = uploadSuit(pipeline, next.value);
    build = undefined;
    Engine.log("info", "Creating skeleton");
    rig = createCharacterSkeleton(suit.model.links);
    for (let n = 0; n < 3; n++) actors.push(skinInstance(pipeline, suit));
    metrics = JSON.stringify({
      ...Graphics.memoryUsage(),
      eye: suit.model.eye,
      ground: suit.model.ground,
      roots: suit.count,
    });
    Engine.log("info", "Actors ready " + metrics);
    phase = 1;
  }
  for (const [j, actor] of actors.entries()) {
    const pose = rig.skeleton.pose();
    pose.armL.rotation = P.euler(0, 0, (j - 1) * 35);
    pose["chest.2"].rotation = P.euler(0, 12 * Math.sin(i / 15), 0);
    actor.present(
      rig.skeleton.evaluate(pose),
      {
        position: [(j - 1) * 1.5, suit.model.ground, 0],
        rotation: P.euler(0, (j - 1) * -37, 0),
        scale: [1, 1, 1],
      },
      340,
      1,
    );
  }
  pipeline.draws.flush();
  if (++i === 30) Graphics.capturePng("actors.png");
  if (i >= 55 && Graphics.pngStatus() === "saved") {
    for (const actor of actors) actor.destroy();
    suit.destroy();
    pipeline.destroy();
    if (Graphics.memoryUsage().bytes !== start) throw Error("Leaked actor resources");
    phase = 99;
    File.writeAtomic("skin.json", metrics).then(() => Window.close());
  }
});
