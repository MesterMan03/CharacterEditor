import { Scene, Engine, File, Graphics, Window } from "@whatever-engine/api";
import { watchCharacterLibrary } from "@mods/fur";
import { installPack } from "../../mods/editor/scripts/character/library.ts";
import { workbench } from "../../mods/editor/scripts/app.ts";
import { parseRecipe } from "../../mods/editor/scripts/model/recipe.ts";
import { handles } from "../../mods/editor/scripts/ui/proportions.ts";
import { headMesh } from "../../mods/editor/scripts/character/head.ts";
import { faceRegion } from "../../mods/editor/scripts/character/geometry.ts";
import { families } from "../../mods/editor/scripts/character/catalog.ts";
import type { Pointer } from "../../mods/editor/scripts/editor/controls.ts";

const app = workbench(false),
  editor = app.editor,
  lab = editor.model;
const frame = (p: Pointer | null = null, keys: string[] = []) =>
  app.frame(1 / 60, 1280, 1, p, new Set(keys));
const click = (x: number, y: number) =>
  frame({ x, y, inside: true, pressed: true, released: true, down: false });
const wheel = (scroll: number, x = 840) =>
  frame({ x, y: 310, inside: true, scroll }, ["ShiftLeft"]);
const check = (v: unknown, why: string) => {
  if (!v) throw Error(why + " · " + editor.notice);
};
const drag = (x: number, y: number, dx: number, dy: number) => {
  frame({ x, y, inside: true, pressed: true, down: true });
  frame({ x: x + dx, y: y + dy, inside: true, down: true });
  frame({ x: x + dx, y: y + dy, inside: true, released: true });
};
const tab = (i: number) => {
  click(editor.panelX + ((editor.panel - editor.panelX - 22) * (i + 0.5)) / 5, 124);
  frame();
};
let tick = 0,
  step = 0,
  saved = false;
let expected = "";
async function roundtrip() {
  const name = "swatches/desktop-test.json";
  expected = JSON.stringify(lab.save());
  await editor.files("Save project");
  const dialog = editor.dialog;
  if (!dialog?.input || dialog.ext !== ".json") throw Error("Missing project save dialog");
  dialog.value = "desktop-test";
  await editor.save();
  check(JSON.stringify(parseRecipe(await File.read(name))) === expected, "Recipe changed");
  editor.characters.face({ iris: "#123456" });
  await editor.open("desktop-test.json");
  if (editor.dialog?.kind !== "Discard edits?" || !editor.dialog.action)
    throw Error("Open did not protect unsaved edits");
  editor.dialog.action();
  await File.writeAtomic(
    "settings.json",
    JSON.stringify({ reduceWhileEditing: true, vsync: false }),
  );
  await editor.loadSettings();
  check(editor.adaptive && !editor.vsync, "Setting was not loaded");
  editor.setAdaptive(false);
  check(
    JSON.parse(await File.read("settings.json")).reduceWhileEditing === false,
    "Setting was not saved",
  );
  saved = true;
}

// A viewport can finish auto-framing between two gestures. It is not
// part of an undo record. Compare every saved property except the camera.
const content = () => JSON.stringify({ ...lab.save(), camera: undefined });

// Run one gesture per tick. The player also redraws the application
// between these steps, as it would for real pointer input.
function* shapeControls() {
  frame();
  const c = editor.characters;
  tab(1);
  check(editor.section === 4, "Shape tab missed");
  const arm = handles(editor).find((h) => h.bone.id === "armL")!;
  click(arm.mid[0], arm.mid[1]);
  frame();
  check(c.part === "arm" && c.side === 1, "Upper arm selection failed");
  const active = handles(editor).find((h) => h.selected)!;
  const start = c.profile;
  drag(active.grip[0], active.grip[1], active.nx * 8, active.ny * 8);
  check(c.profile.width > start.width && c.profile.depth > start.depth, "Girth handle failed");
  yield;
  frame();
  const h = handles(editor).find((h) => h.selected)!,
    tip = h.path.at(-1)!;
  drag(tip[0], tip[1], h.ux * 10, h.uy * 10);
  check(c.profile.length > start.length && lab.strokeCount === 2, "Length handle failed");
  yield;
  editor.undo();
  editor.undo();
  check(
    c.profile.length === start.length && c.profile.width === start.width,
    "Handle history split",
  );
  yield;
  frame();
  const h0 = handles(editor).find((h) => h.selected)!;
  click(h0.mid[0], h0.mid[1]);
  frame();
  check(c.shapePage === 2, "Section selection");
  const selected = handles(editor).find((h) => h.selected)!;
  const dial = selected.dials[0];
  const initial = content();
  const geometry = lab.surface.vertices;
  // Grab the painted arc outside of the center knob.
  drag(
    selected.mid[0] + selected.ring * Math.cos(dial.theta + 0.3),
    selected.mid[1] + selected.ring * Math.sin(dial.theta + 0.3),
    -Math.sin(dial.theta) * 38,
    Math.cos(dial.theta) * 38,
  );
  check(
    lab.surface.vertices.some((p, i) => Math.abs(p[2] - geometry[i][2]) > 0.01),
    "Section changed only the guide",
  );
  check(c.selection.links?.[c.sectionIndex]?.bend && lab.strokeCount === 1, "Section dial failed");
  check(editor.body!.parts.armR.links?.[c.sectionIndex]?.bend, "Mirrored bend missing");
  editor.undo();
  check(content() === initial, "Undo failed to restore chain");
  frame();
  yield;
  const grab = handles(editor).find((h) => h.selected)!;
  drag(grab.mid[0], grab.mid[1], -12, 3);
  check(c.selection.links?.[c.sectionIndex]?.sway, "Direct grab did not bend the link");
  editor.undo();
  check(content() === initial, "Undo failed to restore grab");
}
function* sculpt() {
  frame();
  const cx = editor.view.CX,
    cy = editor.view.CY + 52;
  const first = lab.strokeCount;
  yield;
  frame({ x: cx, y: cy, inside: true, pressed: true, down: true });
  yield;
  frame({ x: cx + 16, y: cy - 12, inside: true, down: true });
  yield;
  frame({ x: cx + 20, y: cy - 16, inside: true, released: true });
  check(
    lab.strokeCount === first + 1 && Object.keys(lab.surface.shape.offsets).length,
    "Sculpt missed",
  );
}
const sculptInput = sculpt();
// Undo and redo each rebuild the sculpted mesh. Dispatch them on successive
// input ticks, with the same redraw in between as two real shortcuts.
function* sculptHistory() {
  editor.undo();
  check(!Object.keys(lab.surface.shape.offsets).length, "Stroke history split");
  yield;
  editor.redo();
  check(Object.keys(lab.surface.shape.offsets).length > 0, "Sculpt redo failed");
}
const historyInput = sculptHistory();
function* cut() {
  editor.setTool("Cut");
  frame();
  const cx = editor.view.CX,
    cy = editor.view.CY + 52 - editor.view.K * 0.31;
  const before = lab.strokeCount;
  yield;
  frame({ x: cx, y: cy, inside: true, pressed: true, down: true });
  const first = lab.fiber.slice();
  for (let i = 0; i < 6; i++) {
    yield;
    frame({ x: cx, y: cy, inside: true, down: true });
  }
  yield;
  frame({ x: cx, y: cy, inside: true, released: true });
  check(
    lab.strokeCount === before + 1 && first.some((v, k) => lab.fiber[k] < v),
    "Held scissors did not trim",
  );
  yield;
  editor.undo();
  editor.redo();
  check(!editor.job && lab.strokeCount === before + 1, "History queued a replay");
}
const cutInput = cut();
const controls = shapeControls();
Engine.on("init", () => {
  watchCharacterLibrary(installPack);
  editor.gpu.attach();
  editor.modal("New character");
  editor.loadSettings();
  Window.setInputMode("pointer");
});

Engine.on("tick", () => {
  if (++tick > 900) return Window.close();
  // Deliver one input frame per tick for long strokes, without an
  // intervening idle pointer that would release the brush mid-drag.
  if (tick < 8 || editor.job || (tick % 3 && step !== 5 && step !== 8)) {
    frame();
    return;
  }
  if (step === 0) {
    if (!families.length) return;
    check(families.join() === "fursuit:fursuit", "Extra collection");
    check(editor.dialog?.kind === "New character", "Missing character chooser");
    const scene = Scene.initialScene()!;
    check(
      scene.get("coat").getComponent("core:mesh_renderer") &&
        scene.get("rim").getComponent("core:directional_light") &&
        scene.get("camera").getComponent("core:camera")?.msaa === 4 &&
        Scene.query({ panel: "core:screen_panel" }).length >= 20,
      "Missing native panels",
    );
    frame(null, ["Escape"]);
    frame();
    check(
      editor.dialog?.kind === "New character" && !editor.body,
      "Esc exposed an empty workspace",
    );
    click(212, 320);
  } else if (step === 1) {
    frame();
    check(editor.body && editor.anatomy && editor.view.instances, "Missing fursuit");
    const c = editor.characters;
    const before = JSON.stringify(lab.save());
    editor.active = {
      initialZoom: lab.camera.zoom,
      control: () => c.update({ width: c.profile.width * 1.1 }),
      visual: true,
    };
    frame({ x: 380, y: 237, inside: true, down: true });
    check(JSON.stringify(lab.save()) !== before, "Dimension preview failed");
    frame(null, ["Escape"]);
    check(JSON.stringify(lab.save()) === before && !lab.strokeCount, "Cancel changed the project");
  } else if (step === 2) {
    if (!controls.next().done) return;
  } else if (step === 3) {
    frame();
    const c = editor.characters;
    tab(2);
    check(editor.section === 1, "Face tab missed");
    const mesh = headMesh(lab.surface)!;
    const nose = mesh.vertices
      .filter((p) => faceRegion.get(p) === "nose")
      .sort((a, b) => b[2] - a[2])[0];
    const [nx, ny] = editor.view.project(nose[0], nose[1], nose[2]);
    const initial = content();
    const height = editor.body!.face.fit?.nose?.y ?? 0;
    drag(nx, ny + 52, 7, -12);
    check(
      c.feature === "nose" && (editor.body!.face.fit?.nose?.y ?? 0) !== height,
      "Face selection failed " + c.feature,
    );
    editor.undo();
    check(content() === initial, "Face history split");
    tab(0);
  } else if (step === 4) {
    frame();
    click(1110, 82);
    check(
      editor.display === 1 && !editor.view.instances,
      "Clay view drew fur " + editor.display + " at " + editor.width,
    );
    click(1166, 82);
    check(editor.display === 2, "Grid mode missed");
    editor.setSection(2);
    editor.sculpt.size = 3;
    // Keep view changes, sculpting, and history in separate engine ticks.
    // These are independent user gestures and each updates the grid.
  } else if (step === 5) {
    if (!sculptInput.next().done) return;
  } else if (step === 6) {
    if (!historyInput.next().done) return;
  } else if (step === 7) {
    frame();
    click(37, 146);
    check(editor.editable, "Groom tab missed");
    click(68, 692);
    check(editor.hiddenUI && editor.stage === 1280 && editor.hits.length === 1, "Hide UI failed");
    click(1230, 24);
    check(!editor.hiddenUI && editor.hits.length > 10, "Show UI failed");
    const b = lab.brush,
      camera = JSON.stringify(lab.camera);
    wheel(99);
    check(b.size === 15, "Brush maximum");
    wheel(-99);
    check(b.size === 0.1, "Brush minimum");
    wheel(1);
    check(b.size === 0.15, "Fine wheel spacing");
    frame(null, ["BracketRight"]);
    check(b.size === 0.2 && JSON.stringify(lab.camera) === camera, "Bracket or camera moved");
    wheel(2, 210);
    check(b.size === 0.2, "Scroll crossed inspector");
    b.size = 4;
    editor.camera(0, 0);
  } else if (step === 8) {
    if (!cutInput.next().done) return;
  } else if (step === 9) {
    editor.gpu.exportPng("swatches/desktop-test.png");
    roundtrip().catch((e) => {
      throw e;
    });
  } else if (step === 10) {
    if (!saved || Graphics.pngStatus() !== "saved") return;
    check(
      JSON.stringify(lab.save()) === expected && !lab.strokeCount,
      "Open failed to restore character",
    );
    File.writeAtomic("smoke.txt", "ok").then(() => Window.close());
  }
  Engine.log("info", "Character smoke " + step);
  step++;
});
