import type { GamepadSnapshot } from "@whatever-engine/api";
import { Profiler, Display, Engine, File, Graphics, Window } from "@whatever-engine/api";
import { StudioApp } from "../../mods/editor/scripts/playground/app.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { example } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { type Point3 } from "../../mods/editor/scripts/playground/space.ts";
import type { Frame } from "../../mods/editor/scripts/playground/input.ts";

let pads: readonly GamepadSnapshot[] = [];
export const setPads = (v: readonly GamepadSnapshot[]) => (pads = v);
export const app = new StudioApp();
export const info: Record<string, unknown> = {};
export let frameMs = 0;
export let tick = 0,
  last = "",
  problem = "";
export type Step = Partial<Frame> | undefined;
export function* idle(n = 2): Generator<Step> {
  for (let k = 0; k < n; k++) yield;
}
export const p = (x: number, y: number, down = false, pressed = false, released = false) => ({
  p: { x, y, inside: true, down, pressed, released },
});
export function* press(...keys: string[]): Generator<Step> {
  yield { keys: new Set(keys) };
  yield;
}
export function* click(x: number, y: number): Generator<Step> {
  yield p(x, y, true, true);
  yield p(x, y, false, false, true);
  yield;
}
export function* type(text: string): Generator<Step> {
  yield { p: { x: 0, y: 0, inside: true, text } };
  yield;
}
export function* shot(name: string, pointer?: Step): Generator<Step> {
  last = name;
  Engine.log("info", "Check · " + name);
  for (let n = 0; n < 3; n++) yield pointer;
  Graphics.capturePng(name + ".png");
  for (let n = 0; n < 5; n++) yield pointer;
  while (Graphics.pngStatus() !== "saved") yield;
}
export function run(name: string, exercise: () => Generator<Step>, maxTicks = 2300) {
  function* scenario(): Generator<Step> {
    while (!bodyTypes.size || !app.ext.catalog.shelf.weapons.size) yield;
    const def = bodyTypes.get("fursuit:fursuit")!;
    if (app.demo) app.demo.job = undefined;
    app.join(
      example(
        "fursuit:fursuit",
        def.examples!.find((e) => e.id === "opal")!,
      ),
    );
    while (!app.game) yield;

    yield* idle(12);
    yield* exercise();
    File.writeAtomic(name + ".json", JSON.stringify(info)).then(
      () => Window.close(),
      (e) => (problem = String(e)),
    );
  }
  const test = scenario();
  Engine.on("init", () => {
    app.init();
    Engine.setVsync(false);
  });
  Engine.on("tick", () => {
    if (++tick > maxTicks || problem)
      throw Error(problem || "Stalled " + last + "  " + app.message);
    const state = test.next();
    const start = Profiler.now();
    app.frame({
      width: Display.width,
      scale: Display.pixelRatio,
      p: null,
      focused: true,
      seconds: 1 / 60,
      keys: new Set<string>(),
      pads,
      ...state.value,
    });
    frameMs = Profiler.now() - start;
  });
}
export const at = (v: Point3) => {
  const a = app.game!.room.cameras.project(v)!;
  check(a && a.x > app.game!.tools.width && a.y > 55 && a.y < 647, "Projection outside viewport");
  return [a.x, a.y] as const;
};
