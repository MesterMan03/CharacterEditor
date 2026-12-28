import { readyPreviews } from "../../mods/editor/scripts/ui/previews.ts";
import { Engine, File, Graphics, Window, Scene } from "@whatever-engine/api";
import { launch } from "../../mods/editor/scripts/app.ts";
import { families, bodyTypes, choices } from "../../mods/editor/scripts/character/catalog.ts";
import { parseRecipe } from "../../mods/editor/scripts/model/recipe.ts";
const app = launch(),
  e = app.editor;
let partPage = 0,
  eyePage = 0;
let tick = 0,
  step = 0;
let captured = "",
  waiting = 0,
  saved = "";
function snapshot(name: string) {
  if (captured !== name) {
    captured = name;
    waiting = 3;
    return false;
  }
  return Graphics.pngStatus() === "saved";
}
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
  // Give the real window a frame to recover from simulated 1280-wide clicks.
  if (waiting) {
    if (!--waiting) Graphics.capturePng(captured + ".png");
    return;
  }
  if (tick < 10 || e.job || tick % 3 || Graphics.pngStatus() === "pending") return;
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
    e.saved = JSON.stringify(model.save());
    c.create("fursuit:fursuit");
  } else if (step === 10) {
    if (readyPreviews(e) < 6) return;
    if (!snapshot("chest")) return;
    saved = JSON.stringify(model.save());
    click(397, 308);
  } else if (step === 11) {
    requireState(c.part === "tail", "Tail tab missed");
    const styles = choices(e.body!.family, "tail");
    partPage = Math.floor(styles.indexOf(c.selection.style) / 6);
    requireState(c.group === partPage, "Selected cut on the wrong page");
    click(partPage ? 378 : 443, 359);
    partPage += partPage ? -1 : 1;
  } else if (step === 12) {
    if (readyPreviews(e) < Math.min(6, choices(e.body!.family, "tail").length - partPage * 6))
      return;
    if (!snapshot("tail")) return;
    requireState(JSON.stringify(model.save()) === saved, "Browsing modified the project");
    requireState(c.group === partPage, "Part pager missed");
    click(153, 413);
  } else if (step === 13) {
    requireState(
      c.selection.style === choices(e.body!.family, "tail")[partPage * 6],
      "Part photo selected the wrong cut",
    );
    click(276, 124);
  } else if (step === 14) {
    requireState(e.section === 1 && c.feature === "eyes", "Face tab missed");
    click(279, 385);
  } else if (step === 15) {
    eyePage = Math.floor(e.body!.face.eyes / 6);
    requireState(c.faceStyles && c.faceGroup === eyePage, "Eye gallery missed");
    click(eyePage ? 104 : 163, 385);
    eyePage += eyePage ? -1 : 1;
  } else if (step === 16) {
    if (readyPreviews(e) < 6) return;
    if (!snapshot("eyes")) return;
    requireState(c.faceGroup === eyePage, "Eye pager missed");
    c.edit({
      colors: ["#63458d", "#c0ebff", "#2e183c", "#bea1ff", "#99c9e5"],
      face: { ...e.body!.face, iris: "#f69b3a" },
    });
  } else if (step === 17) {
    if (readyPreviews(e) < 6 || !snapshot("violet")) return;
    click(276, 447);
  } else if (step === 18) {
    requireState(
      !c.faceStyles && e.body!.face.eyes === eyePage * 6 + 1,
      "Eye photo selected the wrong style",
    );
    click(420, 124);
  } else if (step === 19) {
    if (readyPreviews(e) < 9) return;
    if (!snapshot("extras")) return;
    requireState(e.section === 3 && !c.placing, "Extras tab missed");
    click(153, 278);
  } else if (step === 20) {
    requireState(c.placing === "fursuit:beads", "Accessory photo did not arm placement");
    click(153, 278);
  } else if (step === 21) {
    requireState(!c.placing, "Accessory photo did not cancel placement");
    const before = Graphics.memoryUsage();
    e.setTab(1);
    app.frame(1 / 60, 1280, 1, null, new Set());
    const after = Graphics.memoryUsage();
    requireState(
      readyPreviews(e) === 0 && after.bytes < before.bytes,
      "Preview resources retained",
    );
    File.writeAtomic(
      "wardrobe.json",
      JSON.stringify({
        seed: 24680,
        previews: true,
        memory: before,
        released: before.bytes - after.bytes,
      }),
    ).then(() => Window.close());
  }
  Engine.log("info", "Wardrobe check " + step + " " + e.notice);
  step++;
});
