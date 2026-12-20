import { Engine, Graphics, Window, File } from "@whatever-engine/api";
import { watchCharacterLibrary } from "@mods/fur";
import { createSwatch } from "../../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../../mods/editor/scripts/render/layout.ts";
import { createRenderer } from "../../mods/editor/scripts/render/renderer.ts";
import {
  families,
  bodyTypes,
  newBody,
  models,
  textures,
  setStance,
} from "../../mods/editor/scripts/character/catalog.ts";
import { moods } from "../../mods/editor/scripts/character/catalog.ts";
import { installPack } from "../../mods/editor/scripts/character/library.ts";
const layout = tiledLayout(),
  model = createSwatch(0, layout),
  gpu = createRenderer(model, layout, true);
const cases = [
  ["fox", -18, 3, false],
  ["portrait", -27, 3, true],
  ["side", 82, 1, true],
  ["front", 0, 0, true],
  ["smile", 20, 2, true],
  ["happy", -25, 4, true],
  ["wink", -13, 1, true],
  ["sad", 6, 1, true],
  ["chase", -16, 3, false],
  ["chase-close", 30, 0, true],
  ["chase-body", 0, 0, false],
  ["chase-front", 0, 0, true],
  ["chase-side", 68, 3, true],
  ["chase-rear", 142, 0, true],
  ["chase-profile", 90, 0, true],
  ["shadow-off", 24, 5, true],
  ["shadow-left", 24, 5, true],
  ["shadow-right", 24, 5, true],
  ["apex", -18, 4, false],
  ["apex-close", 30, 0, true],
  ["apex-body", 0, 0, false],
  ["apex-front", 0, 0, true],
  ["apex-profile", 90, 0, true],
  ["apex-rear", 142, 0, true],
  ["digi", 75, 0, false],
  ["planti", 75, 0, false],
  ...["chase", "apex"].flatMap((id) =>
    [
      "happy",
      "serious",
      "sad",
      "wink",
      "dreamy",
      "curious",
      "eyes",
      "nose",
      "ears",
      "cheeks",
      "muzzle",
      "fringe",
    ].map((variation, j) => [id + "-test-" + variation, j > 5 ? 18 : 6, 0, true] as const),
  ),
] as const;
let tick = 0,
  i = 0,
  waiting = false,
  phase = 0;
const seen: string[] = [];
Engine.on("init", () => {
  watchCharacterLibrary((name, pack) => {
    installPack(name, pack);
    seen.push(name);
  });
  gpu.attach();
});
Engine.on("tick", () => {
  if (++tick > 2600) {
    Window.close();
    return;
  }
  if (tick < 6 || i >= cases.length) return;
  if (!families.includes("fursuit:fursuit")) {
    if (tick === 180) throw Error("No body packs: " + seen.join());
    return;
  }
  if (waiting) {
    if (Graphics.pngStatus() !== "saved") return;
    waiting = false;
    if (++i === cases.length) {
      File.writeAtomic(
        "characters.json",
        JSON.stringify({
          seen,
          families,
          models: models.size,
          textures: textures.size,
          graphics: Graphics.memoryUsage(),
        }),
      ).then(() => Window.close());
      return;
    }
  }
  const [name, yaw, tilt, head] = cases[i];
  if (phase === 2) {
    gpu.exportPng(name + ".png");
    waiting = true;
    phase = 0;
    return;
  }
  const family = "fursuit:fursuit";
  const example = bodyTypes
    .get(family)
    ?.examples?.find(
      (item) => name.startsWith(item.id) || (name.startsWith("shadow-") && item.id === "chase"),
    );
  const body = newBody(family, example);
  const face = body.face;
  const variation = name.split("-test-")[1];
  if (variation) {
    const expression = ["happy", "serious", "sad", "wink", "dreamy", "curious"].indexOf(variation);
    if (expression >= 0) {
      face.expression = expression;
      face.mouth = moods[expression].mouth;
    } else if (variation === "eyes") face.eyes = 1;
    else if (variation === "nose") face.nose = 1;
    else if (variation === "ears") face.ears = 2;
    else if (variation === "cheeks") face.cheeks = 0;
    else if (variation === "muzzle") face.muzzle = 1;
    else if (variation === "fringe") face.fringe = 1;
    if (!phase) {
      if (body.parts.head.style !== model.surface.shape.body?.parts.head.style)
        model.character(body);
      else {
        model.shape({ body });
        model.finishShape();
      }
      phase = 1;
      return;
    }
  }
  if (!example) {
    face.expression =
      name === "wink" ? 3 : name === "sad" ? 2 : name === "smile" || name === "happy" ? 0 : 1;
    face.mouth = [name === "happy" ? 1 : 0, 2, 3, 4][face.expression];
  }
  if (
    !phase &&
    ((example && name === example.id) ||
      (!example &&
        (i === 0 ||
          body.family !== model.surface.shape.body?.family ||
          name === "digi" ||
          name === "planti" ||
          (head && i >= 4))))
  ) {
    model.character(
      name === "planti"
        ? setStance(body, "plantigrade")
        : name === "digi"
          ? setStance(body, "digitigrade")
          : body,
    );
    phase = 1;
    return;
  }
  if (name.startsWith("shadow-")) {
    Object.assign(model.scene, {
      shadow: name === "shadow-off" ? 0 : 85,
      az: name === "shadow-right" ? 53 : -53,
      alt: 46,
      power: 143,
      fill: 21,
      rim: 62,
    });
  }
  // Use the same ground plane, field of view and turntable origin for each
  // pair. Aligned views make it possible to measure a silhouette in cm.
  const { head: h, floor } = model.surface.body!.cage;
  const full = name.endsWith("-body");
  const [width, height] = full ? [800, 1200] : [960, 990];
  const k = head ? height / 0.65 : full ? height / 2.26 : width * 0.68 * 0.607;
  const zoom = k / Math.min(0.68 * width, 0.76 * height);
  const target = head
    ? example
      ? floor + (example.id === "apex" ? 1.77 : 1.817)
      : h.chin + h.height * 0.58
    : full
      ? floor + 1.04
      : 0.065;
  const z = head ? 0.043 : 0;
  Object.assign(model.camera, {
    yaw,
    tilt,
    zoom,
    x: (z * Math.sin((yaw * Math.PI) / 180) * k) / width,
    y: 0.01 + (target * k) / height,
  });
  const view = gpu.refresh({ width, height, quality: 2, maxCopies: 4, free: true, scale: 1 });
  Engine.log("info", "Rendering " + name + " " + view.instances);
  phase = 2;
});
