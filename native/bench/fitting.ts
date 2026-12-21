import { Graphics, Profiler } from "@whatever-engine/api";
import { app, info, run, type Step, idle, frameMs, shot } from "./driver.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { example, surprise } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { validatePair } from "../../mods/editor/scripts/playground/mount.ts";
import { P } from "../../mods/editor/scripts/playground/space.ts";
import type { Actor } from "../../mods/editor/scripts/playground/actor.ts";
run("fitting", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    c = s.cameras,
    first = s.subject!;
  g.clean = true;
  s.choose();
  s.prefs.values.instant = false;
  const initial = Graphics.memoryUsage();
  const family = "fursuit:fursuit";
  const presets = bodyTypes.get(family)!.examples!.filter((p) => p.id !== "opal");
  const jobs: number[] = [],
    rows: Actor[] = [first];
  let max = 0;
  for (let n = 0; n < 11; n++) {
    const source = n < 7 ? example(family, presets[n]) : surprise(74569 + n * 926);
    let error: unknown;
    const job = app.assets.build(
      source,
      (a) => {
        const actor = s.actor(a, [
          ((n % 4) - 1.5) * 1.95,
          a.costume.model.ground + 0.014,
          -(Math.floor(n / 4) + 1) * 1.76,
        ]);
        actor.motion.play(["dance", "cheer", "wave", "idle"][n % 4], 0.75 + n * 0.055);
        actor.name = source.name;
        rows.push(actor);
      },
      (e) => (error = e),
    );
    let more = true;
    while (more) {
      const start = Profiler.now();
      more = !job.next(10);
      if (error) throw error;
      max = Math.max(max, Profiler.now() - start);
      yield;
    }
    jobs.push(Math.round(job.elapsed));
  }
  info.bakes = jobs;
  info.step = Math.round(max);
  const position = (n: number) => {
    const a = rows[n];
    a.place([((n % 4) - 1.5) * 1.81, a.shape.ground + 0.007, -Math.floor(n / 4) * 1.98]);
  };
  rows.forEach((_, n) => position(n));
  c.free.pitch = -10;
  c.focus([0, 1.02, -1.8], 3.24);
  yield* idle(35);
  yield* shot("mixed");
  check(s.assets.size === 12, "Mixed appearances were not distinct");
  info.cast = Graphics.memoryUsage();
  let checked = 0;
  for (const a of rows)
    for (const r of rows)
      if (a !== r) {
        for (const preset of s.mod.shelf.mounts.values()) {
          validatePair(a.fit, r.fit, preset);
          checked++;
        }
      }
  info.pairs = checked;
  for (let n = 0; n < 4; n++) {
    s.issue({
      op: "mount",
      carrier: rows[n].id,
      rider: rows[n + 8].id,
      preset: "stunts:piggyback",
    });
    yield;
  }
  let worst = 0;
  for (let n = 0; n < 60; n++) {
    yield;
    worst = Math.max(worst, frameMs);
    for (const m of s.mounts.pairs.values())
      check(
        m.links.every((l) => Number.isFinite(l.distance)),
        "Bad lock",
      );
    for (const a of rows) check(Number.isFinite(P.length(a.fit.eye())), "Corrupt geometry");
  }
  info.worst = worst;
  yield* shot("piggy");
  for (const o of rows.slice(0, 4)) s.issue({ op: "unmount", id: o.id });
  rows.forEach((_, n) => position(n));
  const mirror = s.spawn("stunts:mirror", [0, 1.28, 3.8], [0, 180, 0]);
  c.free.at = [0, 1.3, 1.45];
  c.free.pitch = 0;
  c.free.yaw = 180;
  yield* idle(26);
  check(mirror.feed, "Missing mirror");
  check(
    mirror.reflected([0, 1.1, 0], 0.25) > 0 &&
      !mirror.reflected([7, 1.1, 0], 0.25) &&
      !mirror.reflected([0, 1.1, 6], 0.25),
    "Reflection outside mirror",
  );
  yield* shot("mirror");
  s.forget(mirror.id);
  for (const o of rows.slice(1)) s.forget(o.id);
  g.journal.destroy();
  first.place([0, first.shape.ground, 0]);
  g.frame(first);
  yield* idle(120);
  info.initial = initial;
  info.final = Graphics.memoryUsage();
  check(
    Number(s.assets.size) === 1 && Graphics.memoryUsage().bytes <= initial.bytes + 64,
    "Appearance resources leaked",
  );
  info.ok = true;
});
