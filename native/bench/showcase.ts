// Render saved, editable projects through the same GPU path as Export PNG.
// Inputs live in isolated player storage and never become shipped assets.
import { Engine, Graphics, Window, File } from "@whatever-engine/api";
import { watchCharacterLibrary } from "@mods/fur";
import { createSwatch } from "../../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../../mods/editor/scripts/render/layout.ts";
import { createRenderer } from "../../mods/editor/scripts/render/renderer.ts";
import { families } from "../../mods/editor/scripts/character/catalog.ts";
import { installPack } from "../../mods/editor/scripts/character/library.ts";
import { detailParts, placedItems } from "../../mods/editor/scripts/character/appearance.ts";
import { axes } from "../../mods/editor/scripts/math.ts";
import { dot } from "../../mods/editor/scripts/model/sheet.ts";
import type { Recipe } from "../../mods/editor/scripts/model/recipe.ts";

type Shot = { id: string; pose: string; yaw: number; tilt: number; size: number };
const layout = tiledLayout(),
  lab = createSwatch(0, layout),
  gpu = createRenderer(lab, layout, true);
let queue: Shot[] | undefined;
let loaded = "",
  busy = false,
  waiting = false,
  ready = false;
let frames = 0,
  index = 0;
let loading: Generator | undefined;
const counts: number[] = [];
Engine.on("init", () => {
  watchCharacterLibrary(installPack);
  gpu.attach();
  File.read("batch.json").then((data) => {
    queue = JSON.parse(data);
  });
});
function fit(shot: Shot) {
  const { yaw, tilt, pose, size } = shot;
  const head = pose === "head" || pose === "profile";
  const paw = pose.startsWith("paw");
  const width = head || paw ? size : Math.round(size * 0.794),
    height = size;
  const { r, u } = axes(yaw, tilt);
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  function include(points: number[][]) {
    for (const p of points) {
      const x = dot(p, r),
        y = dot(p, u);
      x0 = Math.min(x, x0);
      x1 = Math.max(x, x1);
      y0 = Math.min(y, y0);
      y1 = Math.max(y, y1);
    }
  }
  const h = lab.surface.body!.cage.head;
  const detail = detailParts(lab);
  if (paw) {
    const tip = lab.surface.body!.cage.sockets.hands[0];
    include(
      detail.paw.vertices.filter(
        (v) => Math.hypot(v[0] - tip[0], v[1] - tip[1], v[2] - tip[2]) < 0.31,
      ),
    );
  } else if (!head) {
    include(lab.surface.vertices);
    include(detail.paw.vertices);
  } else include(lab.surface.vertices.filter((v) => v[1] >= h.chin - h.height * 0.18));
  if (!paw) {
    include(detail.head.vertices);
    const { mesh, ends, anchors } = placedItems(lab);
    if (head) {
      for (let i = 0; i < ends.length; i++) {
        if (anchors[i][1] < h.chin - h.height * 0.1) continue;
        include(mesh.indices.slice(ends[i - 1] ?? 0, ends[i]).map((k) => mesh.vertices[k]));
      }
    } else include(mesh.vertices);
  }
  const pad = paw ? 0.088 : head ? 0.132 : 0.19;
  const k = Math.min(width / (x1 - x0 + pad), height / (y1 - y0 + pad));
  Object.assign(lab.camera, {
    yaw,
    tilt,
    zoom: k / Math.min(0.68 * width, 0.76 * height),
    x: (-(x0 + x1) * 0.5 * k) / width,
    y: 0.01 + ((y0 + y1) * 0.5 * k) / height,
  });
  return { width, height };
}
Engine.on("tick", () => {
  if (++frames > 30000) throw Error("Showcase timeout");
  if (!queue || busy || !families.length) return;
  if (families.join() !== "fursuit:fursuit")
    throw Error("Run the showcase with the fursuit collection alone.");
  if (waiting) {
    if (Graphics.pngStatus() !== "saved") return;
    waiting = false;
    index++;
  }
  if (index === queue.length) {
    busy = true;
    File.writeAtomic(
      "showcase.json",
      JSON.stringify({ families, queue, counts, graphics: Graphics.memoryUsage() }),
    ).then(() => Window.close());
    return;
  }
  const shot = queue[index];
  if (loaded !== shot.id) {
    busy = true;
    File.read("input/" + shot.id + ".json").then((data) => {
      const recipe: Recipe = JSON.parse(data);
      if (recipe.format !== "whatever-character") throw Error("Expected character");
      loading = lab.loadSteps(recipe);
      loaded = shot.id;
      busy = false;
    });
    return;
  }
  if (loading) {
    if (loading.next().done) loading = undefined;
    return;
  }
  if (!ready) {
    const { width, height } = fit(shot);
    const v = gpu.refresh({ width, height, quality: 2, maxCopies: 4, free: true, scale: 1 });
    counts.push(v.instances);
    ready = true;
    return;
  }
  const name = shot.id + "-" + shot.pose + ".png";
  Engine.log("info", "Exporting " + name);
  gpu.exportPng(name);
  ready = false;
  waiting = true;
});
