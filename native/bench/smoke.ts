import { Engine, File, Graphics, Window } from "@whatever-engine/api";
import { launch } from "../../mods/core/scripts/app.ts";
import { parseRecipe } from "../../mods/core/scripts/model/recipe.ts";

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
  await File.writeAtomic("settings.json", JSON.stringify({ reduceWhileEditing: true }));
  await app.editor.loadSettings();
  if (!app.editor.adaptive) throw Error("Setting was not loaded");
  app.editor.setAdaptive(false);
  if (JSON.parse(await File.read("settings.json")).reduceWhileEditing !== false)
    throw Error("Setting was not saved");
  saved = true;
}
Engine.on("tick", () => {
  ++ticks;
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
