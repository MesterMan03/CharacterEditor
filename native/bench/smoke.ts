import { Scene, Engine, File, Graphics, Window } from "@whatever-engine/api";
import { launch } from "../../mods/editor/scripts/app.ts";
import { parseRecipe } from "../../mods/editor/scripts/model/recipe.ts";

const app = launch();
let ticks = 0;
let saved = false;
let done = false;
async function roundtrip() {
  const name = "swatches/desktop-test.json";
  const recipe = app.editor.model.save();
  await File.writeAtomic(name, JSON.stringify(recipe));
  const result = parseRecipe(await File.read(name));
  if (JSON.stringify(recipe) !== JSON.stringify(result)) throw Error("Recipe changed");
  await File.writeAtomic(
    "settings.json",
    JSON.stringify({ reduceWhileEditing: true, vsync: false }),
  );
  await app.editor.loadSettings();
  if (!app.editor.adaptive || app.editor.vsync) throw Error("Setting was not loaded");
  app.editor.setAdaptive(false);
  if (JSON.parse(await File.read("settings.json")).reduceWhileEditing !== false)
    throw Error("Setting was not saved");
  saved = true;
}
Engine.on("tick", () => {
  ++ticks;
  if (ticks === 8) {
    const scene = Scene.initialScene()!;
    if (
      !scene.get("coat").getComponent("core:mesh_renderer") ||
      !scene.get("rim").getComponent("core:directional_light") ||
      scene.get("camera").getComponent("core:camera")?.msaa !== 4 ||
      Scene.query({ panel: "core:screen_panel" }).length < 20
    )
      throw Error("Missing scene patch or native panels");
    const click = (x: number, y: number) =>
      app.frame(
        1 / 60,
        1280,
        1,
        { x, y, inside: true, pressed: true, released: true, down: false },
        new Set(),
      );
    click(110, 706);
    if (!app.editor.hiddenUI || app.editor.stage !== 1280 || app.editor.hits.length !== 1)
      throw Error("Hide UI left controls on the canvas");
    click(1230, 24);
    if (app.editor.hiddenUI || app.editor.hits.length < 10) throw Error("Show UI failed");
    app.frame(1 / 60, 1280, 1, null, new Set(["KeyH"]));
    if (!app.editor.hiddenUI) throw Error("Keyboard shortcut failed");
    app.frame(1 / 60, 1280, 1, null, new Set());
    app.frame(1 / 60, 1280, 1, null, new Set(["KeyH"]));
    const wheel = (delta: number, shift: string, x = 360) =>
      app.frame(
        1 / 60,
        1280,
        1,
        { x, y: 310, inside: true, scroll: delta },
        new Set(shift ? [shift] : []),
      );
    const brush = app.editor.model.brush,
      size = brush.size,
      camera = app.editor.model.camera;
    const original = JSON.stringify(camera);
    wheel(1, "ShiftLeft");
    if (brush.size !== size + 1) throw Error("Shift wheel did not grow brush");
    wheel(-1, "ShiftRight");
    wheel(2, "ShiftRight", 1160);
    if (brush.size !== size || JSON.stringify(camera) !== original)
      throw Error("Shift wheel moved view or crossed inspector");
    wheel(99, "ShiftLeft");
    if (Number(brush.size) !== 45) throw Error("Brush maximum");
    wheel(-99, "ShiftLeft");
    if (Number(brush.size) !== 1) throw Error("Brush minimum");
    brush.size = size;
    wheel(1, "");
    if (JSON.stringify(camera) === original) throw Error("Wheel failed to zoom");
    app.editor.camera(23, 5);
    app.editor.refresh();
    app.editor.model.palette.groom = "Lift";
    const [x, y] = app.editor.view.project(0, 0.08, 0);
    const before = app.editor.model.groomRevision;
    app.frame(
      1 / 60,
      1280,
      1,
      { x, y: y + 52, pressed: true, released: true, inside: true, down: false },
      new Set(),
    );
    if (app.editor.model.groomRevision === before) throw Error("Side brush missed");
    app.editor.undo();
    app.editor.redo();
    if (app.editor.job || app.editor.model.strokeCount !== 1)
      throw Error("History queued a replay");
  }
  if (ticks === 15) {
    app.editor.aggressive = true;
    app.editor.camera(0, 90);
    app.editor.model.camera.zoom = 0.2;
    app.editor.refresh();
    if (app.editor.view.far || app.editor.view.meshMix <= 0 || !app.editor.view.instances)
      throw Error("Expected a gradual transition");
  }
  if (ticks === 18) {
    app.editor.model.camera.zoom = 0.02;
    app.editor.refresh();
    if (!app.editor.view.far || app.editor.view.instances) throw Error("Missing mesh LOD");
  }
  if (ticks === 20) {
    app.editor.crowd = 20;
    app.editor.refresh();
    if (!app.editor.view.far) throw Error("Missing instancing");
  }
  if (ticks === 25) {
    app.editor.crowd = 0;
    app.editor.model.camera.zoom = 1;
    app.editor.refresh();
    if (app.editor.view.far) throw Error("Missing strands");
  }
  if (ticks === 30) {
    app.editor.gpu.exportPng("swatches/desktop-test.png");
    roundtrip().catch((error) => console.error(String(error)));
  }
  if (!done && saved && Graphics.pngStatus() === "saved") {
    done = true;
    File.writeAtomic("smoke.txt", "ok").then(() => Window.close());
  }
  if (ticks === 600) Window.close();
});
