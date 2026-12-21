import { Graphics, Profiler } from "@whatever-engine/api";
import { app, info, run, type Step, idle, frameMs, shot } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { P } from "../../mods/editor/scripts/playground/space.ts";
const percentile = (v: number[], n: number) =>
  Number(v.sort((a, b) => a - b)[Math.floor(v.length * n)].toFixed(3));
function* measure(name: string): Generator<Step> {
  yield* idle(25);
  const a: number[] = [],
    b: number[] = [];
  for (let n = 0; n < 100; n++) {
    const t = Profiler.now();
    yield;
    a.push(frameMs);
    b.push(Profiler.now() - t);
  }
  info[name] = {
    median: percentile(a, 0.5),
    p95: percentile(a, 0.95),
    tick: percentile(b, 0.5),
    ...Graphics.memoryUsage(),
  };
}
run("crowd", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    c = s.cameras,
    first = s.subject!;
  g.clean = true;
  s.choose();
  s.prefs.values.instant = false;
  first.place([0, first.shape.ground, 0]);
  first.motion.play("dance");
  c.free.pitch = -6;
  c.focus(first.position, 1.1);
  yield* measure("solo");
  const count = 16;
  for (let n = 1; n < count; n++) {
    const a = s.actor(first.asset, [
      ((n % 4) - 1.5) * 1.62,
      first.shape.ground + 0.009,
      -Math.floor(n / 4) * 1.69,
    ]);
    a.motion.play(["dance", "cheer", "wave", "idle"][n % 4], 0.7 + n * 0.027);
    if (n % 4 === 0) yield;
  }
  first.place([-2.43, first.shape.ground, 0]);
  c.free.pitch = -11;
  c.focus([0, first.shape.ground, -2.5], 3.72);
  yield* measure("near");
  yield* shot("near");
  c.free.at = [0, 5, 16];
  c.free.pitch = -12;
  yield* measure("far");
  yield* shot("far");
  c.free.pitch = 0;
  c.free.yaw = 180;
  yield* measure("hidden");
  const glass = s.spawn("stunts:glass", [0, 1.6, 4], [0, 180, 0]);
  c.free.at = [0, 1.5, 1.4];
  yield* measure("mirror");
  check(glass.feed, "Mirror not enabled");
  yield* shot("mirror");
  check(s.assets.size === 1 && s.actors.size === count, "Lost shared appearances");
  for (const a of s.actors.values()) check(Number.isFinite(P.length(a.position)), "Nonfinite pose");
  s.forget(glass.id);
  for (let n = count; n < 27; n++) {
    const a = s.actor(first.asset, [
      ((n % 4) - 1.5) * 1.62,
      first.shape.ground + 0.009,
      -Math.floor(n / 4) * 1.69,
    ]);
    a.motion.play("dance");
    if (n % 4 === 0) yield;
  }
  c.free.at = [0, 5, 4.4];
  c.free.pitch = -26;
  c.free.yaw = 0;
  yield* measure("full");
  check(Number(s.actors.size) === 27, "Full cast failed");
  yield* shot("full");
  for (const a of s.actors.values()) if (a !== first) s.forget(a.id);
  c.free.yaw = 0;
  first.place([0, first.shape.ground, 0]);
  c.focus(first.position, 1.1);
  yield* idle(10);
  info.final = Graphics.memoryUsage();
  check(
    Graphics.memoryUsage().bytes <= (info.solo as { bytes: number }).bytes + 32,
    "Crowd resource leak",
  );
  info.ok = true;
});
