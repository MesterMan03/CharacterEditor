import { Engine, Window } from "@whatever-engine/api";
import { families } from "../../mods/editor/scripts/character/catalog.ts";
import { launch } from "../../mods/editor/scripts/app.ts";

const { editor } = launch();
let tick = 0;
Engine.on("init", () => {
  editor.setTab(0);
  Window.setSize(1920, 1057);
  Engine.setFpsCap(null);
  Engine.setVsync(false);
});
Engine.on("tick", () => {
  if (editor.job) return;
  if (!editor.body) {
    if (families.length) editor.characters.create("fursuit:fursuit");
    return;
  }
  ++tick;
  if (tick === 10) {
    editor.resize((1920 * 720) / 1057, 1057 / 720);
    editor.model.camera.zoom = 3.2;
    editor.dirty = true;
  }
  if (tick >= 65 && tick < 135) {
    editor.model.camera.yaw += 0.65;
    editor.dirty = true;
  }
  if (tick === 175) {
    editor.quality = 2;
    editor.dirty = true;
  }
  if (tick >= 225 && tick < 270) {
    editor.interact();
    editor.model.camera.yaw -= 0.65;
    editor.dirty = true;
  }
  if (tick === 275) editor.toggleUI();
  if (tick === 310) {
    editor.toggleUI();
    editor.quality = 1;
    editor.model.camera.zoom = 1;
    editor.dirty = true;
  }
  if (tick >= 330 && tick < 365) {
    editor.model.scene.az += 1;
    editor.dirty = true;
  }
  if (tick >= 375 && tick < 420) {
    editor.model.palette.groom = "Lift";
    editor.model.beginStroke("Lift", (tick - 397) / 80, 0, 1, editor.projection);
    editor.model.endStroke();
    editor.dirty = true;
  }
  if (tick === 448) {
    editor.quality = 2;
    editor.maxCopies = 16;
    editor.model.camera.zoom = 6;
  }
  if (tick >= 448 && tick < 480) {
    editor.model.camera.x += 0.001;
    editor.dirty = true;
  }
  if (tick === 490) {
    editor.aggressive = true;
    editor.model.camera.zoom = 0.012;
    editor.quality = 1;
  }
  if (tick >= 490 && tick < 530) {
    editor.model.camera.yaw += 0.7;
    editor.dirty = true;
  }
  if (tick === 530) editor.characters.focus(25, 4);
  if (tick === 570) editor.setSection(2);
  if (tick === 620) editor.camera(0, 0);
  if (tick >= 620 && tick < 750) {
    const t = Math.abs(tick - 685) / 65;
    editor.model.camera.zoom = (16 + 230 * t) / (492 * editor.scale);
    editor.dirty = true;
  }
  if (tick === 750) Window.close();
});
