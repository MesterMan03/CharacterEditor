import { watchCharacterLibrary } from "@mods/fur";
import { installPack } from "./character/library.ts";
import type { Pointer } from "./editor/controls.ts";
import { Engine, Window, Input, Display } from "@whatever-engine/api";
import { createSwatch } from "./model/swatch.ts";
import { createRenderer } from "./render/renderer.ts";
import { tiledLayout } from "./render/layout.ts";
import { Editor } from "./editor/Editor.ts";
import { TouchControls } from "./editor/touch.ts";
import { paint } from "./ui/paint.ts";
import { drawUI } from "./ui/workspace.ts";

export function workbench() {
  const layout = tiledLayout(),
    model = createSwatch(0, layout);
  const editor = new Editor(model, createRenderer(model, layout));
  const painter = paint();

  function frame(
    dt: number,
    width: number,
    scale: number,
    p: Pointer | null,
    keys: Set<string>,
    pressure?: number,
  ) {
    // Fit very narrow windows without stretching glyphs or clipping the toolbar.
    const fit = Math.min(1, Math.max(1, width) / 740);
    if (fit < 1 && p) p = { ...p, x: p.x / fit, y: (p.y - 360) / fit + 360 };
    width = Math.max(width, 740);
    scale *= fit;
    if (width !== editor.width || scale !== editor.scale || fit !== editor.fit)
      editor.resize(width, scale, fit);
    if (!editor.view) editor.refresh();
    try {
      editor.update(dt, p, keys, pressure);
      editor.qualityTick();
    } catch (e) {
      editor.pending = null;
      editor.end();
      editor.say(e instanceof Error ? e.message : e);
    }
    if (editor.dirty || editor.crowd) editor.refresh();
    else editor.gpu.sync();
    if (editor.dirty) {
      drawUI(editor, painter);
      editor.dirty = !!editor.reflow;
      editor.reflow = false;
    }
  }
  return { editor, frame };
}

export function launch() {
  // Package evaluation has a longer startup budget than an individual tick.
  const app = workbench();
  Engine.on("init", () => {
    watchCharacterLibrary((provider, pack) => {
      try {
        if (installPack(provider, pack)) app.editor.dirty = true;
      } catch (e) {
        app.editor.say("Could not load " + provider + " · " + String(e));
        throw e;
      }
    });
    app.editor.gpu.attach();
    app.editor.modal("New character");
    app.editor.refresh();
    Window.setTitle("Character Editor");
    app.editor.loadSettings();
    Window.setInputMode("pointer");
    Engine.setVsync(true);
  });
  const touch = new TouchControls();
  let scale = 1,
    width = Display.width;
  Engine.on("tick", ({ deltaSeconds }) => {
    const focused = Input.focused && !Input.consoleOpen;
    const p = focused ? Input.pointer : null;
    if (p?.pixelHeight) scale = p.pixelHeight / 720;
    width = p?.width || Display.width;
    if (!focused) touch.clear();
    const input =
      focused && Input.touches.length
        ? touch.update(app.editor, Input.touches)
        : { pointer: p, pressure: 1 };
    app.frame(
      deltaSeconds,
      width,
      scale,
      input.pointer,
      new Set(Input.keysPressed),
      input.pressure,
    );
  });
  return app;
}
