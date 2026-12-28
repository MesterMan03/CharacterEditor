import { watchCharacterLibrary } from "@mods/fur";
import { installPack } from "./character/library.ts";
import type { Pointer } from "./editor/controls.ts";
import { Engine, Window, Input, Display, Platform } from "@whatever-engine/api";
import { createSwatch } from "./model/swatch.ts";
import { prepareSculpt } from "./model/sculpt.ts";
import { createRenderer } from "./render/renderer.ts";
import { tiledLayout } from "./render/layout.ts";
import { Editor } from "./editor/Editor.ts";
import { TouchControls } from "./editor/touch.ts";
import { paint } from "./ui/paint.ts";
import { drawUI } from "./ui/workspace.ts";
import { hideGallery, disposeGallery } from "./ui/gallery.ts";
import { hidePreviews, disposePreviews, advancePreviews } from "./ui/previews.ts";

export function workbench(initialize = true, painter = paint()) {
  const layout = tiledLayout(),
    model = createSwatch(0, layout, initialize);
  const editor = new Editor(model, createRenderer(model, layout));
  let presentJob: "refresh" | "paint" | undefined;
  let brushReady = false;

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
    const web = Platform.runtime === "web";
    if (!editor.body && !editor.job && !editor.dialog) editor.modal("New character");
    if (editor.body && (presentJob === "refresh" || (!editor.view && !editor.job))) {
      editor.refresh();
      if (presentJob === "refresh") presentJob = "paint";
      if (web) {
        presentJob = "paint";
        return;
      }
    }
    const hadJob = !!editor.job;
    try {
      if (!presentJob) editor.update(dt, p, keys, pressure);
      if (!editor.job) editor.qualityTick();
    } catch (e) {
      editor.pending = null;
      editor.end();
      editor.say(e instanceof Error ? e.message : e);
    }
    if (hadJob && (web || !editor.view)) {
      if (!editor.job) presentJob = "refresh";
      return;
    }
    if (editor.body && !editor.job && presentJob !== "paint") {
      if (editor.dirty || editor.crowd) editor.refresh();
      else editor.gpu.sync();
    }
    presentJob = undefined;
    if (editor.dirty) {
      brushReady = false;
      drawUI(editor, painter);
      editor.dirty = !!editor.reflow;
      editor.reflow = false;
    } else if (
      editor.body &&
      !brushReady &&
      !editor.moving &&
      !editor.active &&
      !editor.dialog &&
      !editor.hiddenUI &&
      !editor.job
    ) {
      if (editor.sculpting) {
        prepareSculpt(model.surface, editor.view);
        brushReady = true;
      } else if (editor.editable && !editor.mode) {
        brushReady = model.prepareBrush(editor.tool, editor.projection);
      }
    }
    advancePreviews(editor);
  }
  function show(visible: boolean) {
    if (!visible) {
      hideGallery(editor);
      hidePreviews(editor);
      editor.end();
      editor.close();
    }
    editor.gpu.show(visible);
    editor.dirty = true;
    editor.hits = [];
  }
  function destroy() {
    disposeGallery(editor);
    disposePreviews(editor);
    editor.gpu.destroy();
  }
  return { editor, frame, show, destroy };
}

export function launch() {
  const app = workbench(false);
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
    const editor = app.editor;
    editor.modal("New character");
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
    if (!focused || app.editor.job) touch.clear();
    const input =
      focused && !app.editor.job && Input.touches.length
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
