import { Engine } from "@whatever-engine/api";
import { watchCharacterLibrary } from "@mods/fur";
import { installPack } from "../../mods/editor/scripts/character/library.ts";
import { families, newBody } from "../../mods/editor/scripts/character/catalog.ts";
import { workbench } from "../../mods/editor/scripts/app.ts";
import { uiCases } from "./ui-suite.ts";

const { frame, editor: e } = workbench();
let next = 0,
  i = 0;
Engine.on("init", () => {
  watchCharacterLibrary((id, pack) => installPack(id, pack));
});
Engine.on("tick", () => {
  if (!families.length) return;
  if (!e.body) {
    e.model.character(newBody("fursuit:fursuit"));
    e.characters.reset();
    e.camera(0, 0);
  }
  const { name, frames, warmup, height } = uiCases[next];
  let p: import("../../mods/editor/scripts/editor/controls.ts").Pointer = {
      x: 200,
      y: 40,
      inside: false,
    },
    keys = new Set<string>();
  const click = (x: number, y: number) => ({
    x,
    y,
    inside: true,
    down: false,
    pressed: true,
    released: true,
  });
  if (name === "Groom" && !i) e.setTab(0);
  if (name === "Settings" && !i) p = click(37, 615);
  if (name === "Enable" && !i) p = click(480, 327);
  if (name === "Done" && !i) p = click(765, 437);
  if (name === "Preview")
    p = { x: 740 + i * 3, y: 352 + Math.sin(i / 15) * 42, inside: true, down: true, pressed: !i };
  if (name === "Settled") p = { x: 936, y: 310, inside: true };
  if (name === "Color" && !i) p = click(37, 205);
  if (name === "Light" && !i) p = click(37, 323);
  if (name === "Fibers" && !i) p = click(37, 264);
  if (name === "Fine" && !i) p = click(1229, 83);
  if (name === "Export" && !i) {
    e.gpu.exportPng("swatches/graphics-test.png");
  }
  frame(1 / 120, 1280, height / 720, p, keys, 1);
  if (name === "Preview" && !e.preview) throw Error("Editing did not enter preview");
  // The release tick carries the last brush motion. 20 more ticks at 120 Hz cross 160 ms.
  const shouldPreview = i < 20;
  if (name === "Settled" && e.preview !== shouldPreview) throw Error("Incorrect preview timeout");
  if (name === "Groom" && e.adaptive) throw Error("Unexpected default quality reduction");
  if (++i === frames + warmup) {
    next++;
    i = 0;
  }
});
