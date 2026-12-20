import { Engine, File, Graphics, Window, Scene } from "@whatever-engine/api";
import { launch } from "../../mods/editor/scripts/app.ts";
import { families, bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { parseRecipe } from "../../mods/editor/scripts/model/recipe.ts";
const app = launch(),
  e = app.editor;
let tick = 0,
  step = 0;
const click = (x: number, y: number) =>
  app.frame(
    1 / 60,
    1280,
    1,
    { x, y, inside: true, pressed: true, released: true, down: false },
    new Set(),
  );
function requireState(v: unknown, message: string) {
  if (!v) throw Error(message + " (" + e.notice + ")");
}
Engine.on("tick", () => {
  if (++tick > 900) {
    Window.close();
    return;
  }
  if (tick < 10 || e.job || tick % 3) return;
  app.frame(1 / 60, 1280, 1, null, new Set());
  const c = e.characters,
    model = e.model;
  if (step === 0) {
    if (!families.includes("fursuit:fursuit")) return;
    requireState(e.dialog?.kind === "New character", "Missing picker");
    click(348, 552);
  } else if (step === 1) {
    requireState(e.body?.family === "fursuit:fursuit", "Example did not open");
    requireState(
      e.view.instances > 0 && Scene.query({ box: "core:spot_light" }).length >= 2,
      "No coat or lights",
    );
    e.section = 1;
    c.face({ expression: 3 });
  } else if (step === 2) {
    requireState(e.body?.face.expression === 3, "Expression change failed");
    e.setTab(1);
  } else if (step === 3) {
    click(e.panelX + (e.panel - e.panelX - 22) * 0.5, 133);
    requireState(c.coatPage === 1 && model.palette.pattern, "Mask gallery failed");
  } else if (step === 4) {
    click(e.panel - 58, 133);
    requireState(c.coatPage === 2, "Missing coat page");
    c.edit({ marking: 2 });
  } else if (step === 5) {
    e.setTab(0);
    e.setTool("Tuft");
  } else if (step === 6) {
    requireState(e.tool === "Tuft", "Tuft unavailable");
    const preset = bodyTypes.get("fursuit:fursuit")!.examples![1];
    e.saved = JSON.stringify(model.save());
    c.create("fursuit:fursuit", preset);
  } else if (step === 7) {
    requireState(e.body?.face.eyes === 5, "Second example failed");
    requireState(
      parseRecipe(JSON.stringify(model.save())).sheet?.body?.face.eyes === 5,
      "Save changed face",
    );
    e.gpu.exportPng("wardrobe.png");
  } else if (step === 8) {
    if (Graphics.pngStatus() !== "saved") return;
    c.shuffle(24680);
  } else if (step === 9) {
    requireState(e.body?.seed === 24680, "Randomizer did not run");
    File.writeAtomic(
      "wardrobe.json",
      JSON.stringify({ seed: e.body!.seed, memory: Graphics.memoryUsage() }),
    ).then(() => Window.close());
  }
  Engine.log("info", "Wardrobe check " + step + " " + e.notice);
  step++;
});
