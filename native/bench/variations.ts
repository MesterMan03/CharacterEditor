import { Engine, File, Graphics, Window } from "@whatever-engine/api";
import { watchCharacterLibrary } from "@mods/fur";
import { createSwatch } from "../../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../../mods/editor/scripts/render/layout.ts";
import { createRenderer } from "../../mods/editor/scripts/render/renderer.ts";
import { headMesh, isFabric } from "../../mods/editor/scripts/character/head.ts";
import { surfacePicker, startSculpt } from "../../mods/editor/scripts/model/sculpt.ts";
import { makeView } from "../../mods/editor/scripts/render/view.ts";
import {
  families,
  replacePart,
  bodyTypes,
  newBody,
  option,
} from "../../mods/editor/scripts/character/catalog.ts";
import { randomBody } from "../../mods/editor/scripts/character/random.ts";
import { installPack } from "../../mods/editor/scripts/character/library.ts";

const layout = tiledLayout(),
  model = createSwatch(0, layout),
  gpu = createRenderer(model, layout);
const cases: {
  seed: number;
  family: string;
  swap?: string;
  yaw: number;
  tilt: number;
  head: boolean;
  zoom?: number;
  example?: number;
  edit?: number;
  stress?: number;
}[] = [];
const suit = "fursuit:fursuit";
for (const seed of [4132572498, 1180354185, 1180354281, 1180354562]) {
  const swap = seed === 4132572498 ? "fursuit:head-wedge" : undefined;
  for (const [yaw, tilt] of [
    [17, 0],
    [83, 0],
    [66, -36],
    [154, 30],
  ])
    cases.push({ seed, family: suit, swap, yaw, tilt, head: true, zoom: 1.36 });
}
for (let i = 0; i < 48; i++) {
  const seed = Math.imul(5017, i + 1) >>> 0;
  const family = suit;
  cases.push({ seed, family, yaw: i % 2 ? -15 : 24, tilt: 3, head: i < 32 });
  cases.push({
    seed,
    family,
    yaw: [76, 114, 166, -52][i % 4],
    tilt: [-22, 7, 18, -8][i % 4],
    head: i < 24,
  });
}
for (let example = 0; example < 2; example++)
  for (let edit = 0; edit < 5; edit++)
    cases.push({
      family: suit,
      seed: example,
      example,
      edit,
      yaw: 20,
      tilt: 0,
      head: true,
      zoom: 1.1,
    });

// Pair a shaved and a long-pile extreme with opposing dimensions. Keep
// the earlier screenshot numbers stable for side-by-side comparisons.
for (let stress = 0; stress < 24; stress++) {
  for (const [yaw, tilt] of [
    [22, 0],
    [83, -16],
    [142, 27],
  ])
    cases.push({ family: suit, seed: 7019 * (1 + stress), stress, yaw, tilt, head: true });
}
function editHead() {
  const head = headMesh(model.surface)!;
  const view = makeView({ yaw: 0, tilt: 0, x: 0, y: 0, zoom: 1 }, 1280, 640, { free: true });
  const pick = surfacePicker(head, view);
  const cheek = head.sections.find((v) => v.id.includes("/1cheek/"))!;
  const options = head.vertices.slice(cheek.start, cheek.end).filter((p) => {
    if (!isFabric(p) || p[7] < 0.65) return false;
    const [x, y] = view.project(p[0], p[1], p[2]);
    const z = pick.hit(...view.screen(x, y))?.[2] ?? -100;
    return Math.abs(z - p[2]) < 0.00001;
  });
  const p = options[Math.floor(options.length / 2)];
  const [mx, my] = view.project(p[0], p[1], p[2]);
  const [x, y] = view.screen(mx, my);
  const dab = startSculpt(
    model.surface,
    view,
    { tool: "Grab", size: 5, mirror: true, strength: 90 },
    mx,
    my,
  )!;
  model.shape(dab(mx + view.K * 0.032, my - view.K * 0.021));
  model.finishShape();
  const proj = () => ({
    ...view.projection(0.001, 1),
    sheet: model.surface.shape,
    areaDensity: true,
  });
  Object.assign(model.brush, { size: 5, strength: 100, hard: 55, mirrorX: true });
  Object.assign(model.palette, { pigment: "#235683", tuftLength: 50, bandA: 19 });
  model.beginStroke("Solid", x + 0.018, y + 0.011, 1, proj());
  model.endStroke();
  model.beginStroke("Tuft", x + 0.018, y + 0.011, 1, proj());
  for (const _ of model.dragSteps(x + 0.071, y + 0.038)) {
  }
  model.endStroke();
  model.brush.strength = 26;
  model.beginStroke("Curl", x + 0.018, y + 0.011, 1, proj());
  model.endStroke();
  model.brush.strength = 95;
  model.palette.pigment = "#50eacb";
  model.beginStroke("Tips", x + 0.018, y + 0.011, 1, proj());
  model.endStroke();
}
let tick = 0,
  index = 0,
  phase = 0;
const metadata: string[] = [];
let fitting: Generator | undefined;
const batch = 32768;
Engine.on("init", () => {
  watchCharacterLibrary((name, pack) => installPack(name, pack));
  gpu.attach();
});
Engine.on("tick", () => {
  if (++tick > 16000) {
    Window.close();
    return;
  }
  if (tick < 6 || !families.includes("fursuit:fursuit") || index >= cases.length) return;
  if (phase === 2) {
    if (Graphics.pngStatus() !== "saved") return;
    phase = 0;
    if (++index === cases.length) {
      File.writeAtomic("variations.json", JSON.stringify({ cases, metadata })).then(() =>
        Window.close(),
      );
      return;
    }
  }
  if (phase === 1) {
    gpu.exportPng("roll-" + String(index).padStart(3, "0") + ".png");
    phase = 2;
    return;
  }
  // Match the gallery load path. Keep heavy fitting and density updates
  // off the tick that also renders and uploads the finished surface.
  fitting ??= fitCase();
  if (!fitting.next().done) return;
  fitting = undefined;
  const { seed, yaw, tilt, head, zoom, edit } = cases[index];
  show(seed, yaw, tilt, head, zoom, edit);
  phase = 1;
});
function* fitCase() {
  const { family, seed, swap, example, edit, stress } = cases[index];
  if (example !== undefined) {
    if (edit === 0)
      yield* model.characterSteps(
        newBody(family, bodyTypes.get(family)!.examples![example]),
        false,
        batch,
      );
    if (edit === 2) editHead();
    if (edit === 4) yield* model.loadSteps(model.save(), batch);
  } else if (!index || seed !== cases[index - 1].seed || swap !== cases[index - 1].swap) {
    let b = randomBody(family, seed);
    if (swap) b = replacePart(b, "head", 0, false, { style: swap });
    if (stress !== undefined) {
      const style = stress % 2 ? "fursuit:head-apple" : "fursuit:head-wedge";
      const base = option("head", style);
      const n = stress >> 1;
      b = replacePart(b, "head", 0, false, {
        style,
        width: base.width * (n % 2 ? 0.65 : 1.4),
        length: base.length * (n % 2 ? 1.4 : 0.65),
        pile: n % 3 ? 0 : 34,
      });
      Object.assign(b.face, {
        ears: (stress + 2) % 6,
        muzzle: n % 6,
        nose: stress % 3,
        cheeks: stress % 5,
        mouth: (stress + 1) % 6,
        cheekDepth: n % 2 ? 35 : -35,
        muzzleDepth: n % 4 < 2 ? 35 : -35,
        muzzleWidth: n % 2 ? -35 : 35,
      });
    }
    yield* model.characterSteps(b, false, batch);
  } else return;
  yield;
  yield* gpu.prepareCharacter(batch);
  yield;
}
function show(
  seed: number,
  yaw: number,
  tilt: number,
  head?: boolean,
  zoom?: number,
  edit?: number,
) {
  const b = model.surface.shape.body!;
  const { head: h } = model.surface.body!.cage;
  const width = zoom ? 768 : 512,
    height = zoom ? 768 : head ? 512 : 672;
  const k = head
    ? ((zoom ?? 1) * height) / (h.height * (b.face.ears === 3 && !zoom ? 2.3 : 1.85))
    : height / 2.6;
  const target = head ? h.chin + h.height * (zoom ? 0.45 : 0.65) : 0;
  const z = head ? h.z + h.depth * (zoom ? 0.38 : 0.13) : 0;
  Object.assign(model.camera, {
    yaw,
    tilt,
    zoom: k / Math.min(0.68 * width, 0.76 * height),
    x: (z * Math.sin((yaw * Math.PI) / 180) * k) / width,
    y:
      0.01 +
      ((target * Math.cos((tilt * Math.PI) / 180) -
        z * Math.sin((tilt * Math.PI) / 180) * Math.cos((yaw * Math.PI) / 180)) *
        k) /
        height,
  });
  gpu.refresh({
    width,
    height,
    quality: 1,
    free: true,
    scale: 1,
    display: edit === 1 || edit === 2 ? 2 : 0,
  });
  const label = b.parts.head.style + " " + Object.values(b.face).join("/");
  metadata.push(label);
  Engine.log("info", index + " " + seed + " " + label);
}
