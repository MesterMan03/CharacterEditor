import { Engine } from "@whatever-engine/api";
import { createSwatch } from "../../mods/editor/scripts/model/swatch.ts";
import moonrise from "../../mods/editor/scripts/model/Moonrise.json";
import { tiledLayout } from "../../mods/editor/scripts/render/layout.ts";
import { createRenderer } from "../../mods/editor/scripts/render/renderer.ts";
import cases from "./suite.ts";

const layout = tiledLayout();
const lab = createSwatch(0, layout);
const gpu = createRenderer(lab, layout);
let next = 0,
  i = 0,
  replay: Iterator<unknown> | null = null;
Engine.on("tick", () => {
  const test = cases[next];
  const { kind, quality, crowd, warmup, frames } = test;
  if (!i) {
    if (kind === "moon") replay = lab.loadSteps(moonrise);
    else {
      lab.reset(0);
      Object.assign(lab.brush, {
        size: 12,
        strength: 68,
        hard: 40,
        mirrorX: false,
        mirrorY: false,
      });
      Object.assign(lab.palette, { coat: 0, pigment: "#fff1d1" });
      Object.assign(lab.camera, {
        yaw: 23,
        tilt: 43,
        x: 0,
        y: 0,
        zoom: kind === "close" ? 3.2 : kind === "far" ? 0.35 : 1,
      });
    }
  }
  if (replay) {
    if (replay.next().done) replay = null;
    else {
      i++;
      return;
    }
  }
  if (kind === "orbit" || kind === "far" || kind === "close") lab.camera.yaw += 0.9;
  if (kind === "light" || kind === "relight") lab.scene.az += 0.9;
  if (kind === "groom" || kind === "dye") {
    lab.beginStroke(kind === "groom" ? "Lift" : "Solid", (i - 33) / 100, 0);
    lab.endStroke();
  }
  const preview = kind === "restore" ? i % 2 === 0 : !!test.preview;
  gpu.refresh({
    width: 1024,
    height: 800,
    quality,
    crowd,
    time: i * 0.06,
    preview,
    reference: test.reference,
  });
  if (++i === warmup + frames) {
    ++next;
    i = 0;
  }
});
