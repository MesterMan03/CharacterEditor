import { Engine, File, Profiler, Window } from "@whatever-engine/api";
import { watchCharacterLibrary } from "@mods/fur";
import { workbench } from "../../mods/editor/scripts/app.ts";
import {
  families,
  bodyTypes,
  newBody,
  profile,
} from "../../mods/editor/scripts/character/catalog.ts";
import { installPack } from "../../mods/editor/scripts/character/library.ts";
import type { Pointer } from "../../mods/editor/scripts/editor/controls.ts";

// Drive the same editor, panels, simulation and scene submissions as a real
// drag, without reading or injecting OS input. Measure the first hit and the
// steady-state work separately. The latter determines drag responsiveness.
const app = workbench(),
  e = app.editor,
  c = e.characters;
// Match the editor's cold load. The first timed frame below still
// includes hit testing and the actual brush stroke or slider edit.
function* fitStarter() {
  const f = "fursuit:fursuit";
  yield* e.model.characterSteps(newBody(f, bodyTypes.get(f)!.examples![0]), false, e.guideBatch);
  yield;
  yield* e.gpu.prepareCharacter(e.guideBatch);
}
const starter = fitStarter();
const cases = [
  "grid-sculpt",
  "grid-width",
  "grid-length",
  "fur-sculpt",
  "fur-width",
  "fur-length",
  "fur-muzzle",
  "fur-dye",
  "grid-head-sculpt",
  "fur-head-sculpt",
  "fur-head-dye",
  "fur-head-comb",
];
const frames = 20;
let tick = 0,
  test = 0,
  i = -2,
  last = 0,
  idle = 0;
const now = Profiler.now;
const run = (p: Pointer | null) => app.frame(1 / 60, 1280, 1, p, new Set());
const report: Record<string, number[]> = {};
let timings: number[] = [],
  wall: number[] = [],
  start = 0;
function ms(x: number) {
  return Math.round(x * 100) / 100;
}
function percentile(a: number[], q: number) {
  const sorted = a.slice().sort((a, b) => a - b);
  return ms(sorted[Math.floor((sorted.length - 1) * q)]);
}
Engine.on("init", () => {
  watchCharacterLibrary((name, pack) => installPack(name, pack));
  e.gpu.attach();
});
Engine.on("tick", () => {
  if (++tick > 1500) {
    Window.close();
    return;
  }
  if (tick < 6 || !families.includes("fursuit:fursuit") || test >= cases.length) return;
  const name = cases[test],
    sculpt = name.endsWith("sculpt"),
    dye = name.endsWith("dye"),
    comb = name.endsWith("comb"),
    head = name.includes("head");
  if (i === -2) {
    if (!test) {
      if (!starter.next().done) return;
      c.reset();
      e.camera(0, 0);
      run(null);
    }
    e.setTab(dye ? 1 : comb ? 0 : 4);
    if (head) {
      e.model.brush.size = 3;
      e.model.palette.dye = "Solid";
    }
    e.section = sculpt ? 2 : name.endsWith("muzzle") ? 1 : 0;
    c.part = "chest";
    e.setMeshView(name.startsWith("grid") ? 2 : 0);
    e.sculpt.size = 5;
    const base = profile(e.body!, "chest");
    start = name.endsWith("length") ? base.pile : base.width;
    if (head) c.focus(0, 0);
    else e.frameMesh();
    run(null);
    i++;
    return;
  }
  if (i === -1) {
    if (!sculpt && !dye && !comb)
      e.active = {
        visual: true,
        control: (x) => {
          const t = (x - 760) / 80;
          if (name.endsWith("muzzle")) c.face({ muzzleDepth: t * 22 });
          else if (name.endsWith("length")) c.update({ pile: start + t * 11 });
          else c.update({ width: start * (1 + 0.12 * t) });
        },
      };
    // Allow normal cursor-idle preparation before pressing the brush.
    if ((sculpt || dye || comb) && idle++ < 3) {
      run(null);
      return;
    }
    idle = 0;
    timings = [];
    wall = [];
    i++;
    return;
  }
  const h = e.model.surface.body!.cage.head;
  const [hx, hy] = e.view.project(
    h.width * 0.32 + (i - 10) * 0.005,
    h.chin + h.height * 0.335,
    h.z + h.depth * 0.41,
  );
  const x = head
    ? hx
    : sculpt || dye
      ? e.view.CX + (i - 10) * e.view.K * 0.009
      : 760 + Math.sin((i + 1) * 0.3) * 80;
  const y = 52 + (head ? hy : e.view.CY - e.view.K * 0.333);
  const t = now();
  run({ x, y, inside: true, pressed: i === 0, down: i < frames, released: i === frames });
  const elapsed = now() - t;
  if (i > 0) wall.push(t - last);
  last = t;
  if (i++ < frames) {
    if (!e.active) throw Error("Missed drag in " + name + " " + e.notice);
    timings.push(elapsed);
    return;
  }
  if (head && !e.model.surface.shape.headEdits) throw Error("Missed head stroke " + name);
  const steady = timings.slice(2);
  const stats = [
    ms(timings[0]),
    percentile(steady, 0.5),
    percentile(steady, 0.95),
    ms(elapsed),
    percentile(wall.slice(2), 0.5),
  ];
  report[name] = stats;
  Engine.log(
    "info",
    name + " first / median / p95 / release / tick interval ms " + stats.join(", "),
  );
  for (const _ of e.model.undoSteps()) {
  }
  e.dirty = true;
  run(null);
  i = -2;
  if (++test === cases.length)
    File.writeAtomic(
      "interaction.json",
      JSON.stringify({
        columns: ["pressMs", "medianMs", "p95Ms", "releaseMs", "tickIntervalMedianMs"],
        samples: frames,
        report,
      }),
    ).then(() => Window.close());
});
