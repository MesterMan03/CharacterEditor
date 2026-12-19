import { Scene, Engine, File, Graphics, Window } from "@whatever-engine/api";
import { launch } from "../../mods/editor/scripts/app.ts";
import { parseRecipe } from "../../mods/editor/scripts/model/recipe.ts";

const app = launch();
let ticks = 0;
let saved = false;
let done = false;
async function roundtrip() {
  const name = "swatches/desktop-test.json";
  const editor = app.editor;
  const recipe = editor.model.save();
  await editor.files("Save project");
  const dialog = editor.dialog;
  if (!dialog?.input || dialog.ext !== ".json") throw Error("Missing project save dialog");
  dialog.value = "desktop-test";
  await editor.save();
  const result = parseRecipe(await File.read(name));
  if (JSON.stringify(recipe) !== JSON.stringify(result)) throw Error("Recipe changed");
  editor.editShape({ closed: false });
  await editor.open("desktop-test.json");
  if (editor.dialog?.kind !== "Discard edits?" || !editor.dialog.action)
    throw Error("Open did not protect the unsaved sheet");
  editor.dialog.action();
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
    if (app.editor.dialog?.kind !== "New character") throw Error("Missing character chooser");
    app.editor.close();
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
    app.frame(1 / 60, 1280, 1, null, new Set());
    const editor = app.editor,
      lab = editor.model;
    if (!editor.anatomy || lab.surface.vertices.length !== 693)
      throw Error("Missing initial sheet");
    const zoom = lab.camera.zoom;
    app.frame(
      1 / 60,
      1280,
      1,
      { x: 380, y: 237, inside: true, pressed: true, down: true },
      new Set(),
    );
    if (lab.surface.shape.width < 250) throw Error("Dimension preview failed");
    app.frame(1 / 60, 1280, 1, null, new Set(["Escape"]));
    if (lab.surface.shape.width !== 100 || lab.strokeCount || lab.camera.zoom !== zoom)
      throw Error("Cancelled dimension drag changed the project");
    click(247, 326);
    if (Math.abs(lab.surface.shape.bend - 180) > 6) throw Error("Bend slider missed");
    click(245, 235);
    if (lab.surface.shape.width <= 150) throw Error("Width did not change");
    click(151, 419);
    const coat = scene.get("coat");
    if (
      !lab.surface.shape.closed ||
      !coat.hasComponent("core:mesh_renderer") ||
      coat.getComponent("core:mesh_renderer")?.geometry?.vertices.length !== 672
    )
      throw Error("Join did not replace the live mesh");
    const joined = lab.surface.shape;
    click(151, 419);
    if (lab.surface.shape.closed || lab.surface.shape.bend !== joined.bend)
      throw Error("Reopen failed to restore the bend");
    app.frame(1 / 60, 1280, 1, null, new Set(["ControlLeft", "KeyZ"]));
    if (!lab.surface.shape.closed) throw Error("Could not undo reopening");
    click(1110, 82);
    if (editor.display !== 1 || editor.view.instances) throw Error("Clay view drew fur");
    click(37, 323);
    if (editor.tab !== 3 || editor.display !== 1) throw Error("Lighting lost the clay surface");
    click(37, 87);
    click(1166, 82);
    if (Number(editor.display) !== 2) throw Error("Grid mode missed");
    click(184, 124);
    if (editor.section !== 1) throw Error("Cross section tab missed");
    const px = editor.view.CX,
      py = editor.view.CY + 52;
    app.frame(
      1 / 60,
      1280,
      1,
      { x: px, y: py, inside: true, pressed: true, down: true },
      new Set(),
    );
    app.frame(1 / 60, 1280, 1, { x: px + 36, y: py - 12, inside: true, down: true }, new Set());
    app.frame(1 / 60, 1280, 1, { x: px + 43, y: py - 15, inside: true, released: true }, new Set());
    if (lab.surface.shape.bands?.length !== 1 || !editor.band.x)
      throw Error("Profile dragging failed");
    editor.undo();
    if (lab.surface.shape.bands?.length) throw Error("Section gesture split");
    click(251, 124);
    editor.sculpt.size = 3;
    if (!editor.sculpting) throw Error("Sculpt tab missed");
    const cx = editor.view.CX,
      cy = editor.view.CY + 52;
    app.frame(
      1 / 60,
      1280,
      1,
      { x: cx, y: cy, inside: true, pressed: true, down: true },
      new Set(),
    );
    const firstStamp = Object.keys(lab.surface.shape.offsets).length;
    if (!firstStamp || lab.surface.vertices.length <= 672)
      throw Error("Press did not refine and stamp");
    app.frame(1 / 60, 1280, 1, { x: cx + 28, y: cy - 18, inside: true, down: true }, new Set());
    app.frame(1 / 60, 1280, 1, { x: cx + 35, y: cy - 22, inside: true, released: true }, new Set());
    if (Object.keys(lab.surface.shape.offsets).length <= firstStamp)
      throw Error("Moving sculpt brush missed");
    editor.undo();
    if (
      Object.keys(lab.surface.shape.offsets).length ||
      Number(lab.surface.vertices.length) !== 672
    )
      throw Error("Stroke history split");
    editor.redo();
    const doc = JSON.stringify(lab.save());
    if (
      !parseRecipe(doc).sheet?.closed ||
      !Object.keys(parseRecipe(doc).sheet?.levels ?? {}).length
    )
      throw Error("Loop lost in save");
    editor.undo();
    editor.undo();
    if (lab.surface.shape.closed) throw Error("Undo did not open seam");
    editor.undo();
    editor.undo();
    click(37, 146);
    if (!editor.editable) throw Error("Groom tab missed");
    click(68, 692);
    if (!app.editor.hiddenUI || app.editor.stage !== 1280 || app.editor.hits.length !== 1)
      throw Error("Hide UI left controls on the canvas");
    click(1230, 24);
    if (app.editor.hiddenUI || app.editor.hits.length < 10) throw Error("Show UI failed");
    app.frame(1 / 60, 1280, 1, null, new Set(["KeyH"]));
    if (!app.editor.hiddenUI) throw Error("Keyboard shortcut failed");
    app.frame(1 / 60, 1280, 1, null, new Set());
    app.frame(1 / 60, 1280, 1, null, new Set(["KeyH"]));
    const wheel = (delta: number, shift: string, x = 840) =>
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
    wheel(2, "ShiftRight", 210);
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
  if (ticks === 26 || ticks === 27) {
    const editor = app.editor;
    const size = ticks === 26 ? 30 : 300;
    editor.editShape({ width: size, length: size });
    editor.quality = 2;
    editor.maxCopies = 1;
    editor.model.camera.zoom = 3;
    editor.refresh();
    const expected = 131072 * (size / 100) ** 2;
    if (Math.abs(editor.view.instances / expected - 1) > 0.02)
      throw Error("Physical root count missed at " + size + " cm: " + editor.view.instances);
  }
  if (ticks === 28) {
    app.editor.quality = 1;
    app.editor.maxCopies = 8;
    app.editor.editShape({
      width: 184,
      length: 100,
      bend: 180,
      closed: true,
      levels: { 335: 3, 336: 2, 319: 2, 304: 1 },
      bands: [{ at: 0.68, radius: 24, width: 26, depth: 4, x: 4, y: 3 }],
      offsets: { 346: [0, 0.05, 0] },
    });
    app.editor.camera(18, 35);
  }
  if (ticks === 30) {
    app.editor.gpu.exportPng("swatches/desktop-test.png");
    roundtrip().catch((error) => console.error(String(error)));
  }
  if (!done && saved && !app.editor.job && Graphics.pngStatus() === "saved") {
    const { shape, vertices } = app.editor.model.surface;
    if (
      !shape.closed ||
      shape.width !== 184 ||
      vertices.length <= 672 ||
      !shape.bands?.length ||
      app.editor.model.strokeCount !== 1
    )
      throw Error("Opening the project failed to restore the live tube and coat");
    done = true;
    File.writeAtomic("smoke.txt", "ok").then(() => Window.close());
  }
  if (ticks === 600) Window.close();
});
