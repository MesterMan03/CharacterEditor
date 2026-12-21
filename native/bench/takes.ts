import { app, info, run, type Step, idle, press, shot, p, click } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { duration, span, sampleAt } from "../../mods/editor/scripts/playground/tape.ts";
import { storeTake, readTake } from "../../mods/editor/scripts/playground/tape-file.ts";
import { distance } from "../../mods/editor/scripts/playground/space.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { Physics } from "@whatever-engine/api";

run("takes", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    t = g.takes,
    a = s.subject!;
  const prop = s.spawn("stunts:block", [1.4, 1.8, 0.4]);
  const mirror = s.spawn("stunts:mirror", [-1.85, 1.15, -1.8]);
  s.cameras.free.at = [0, 2.4, 6.6];
  s.cameras.free.pitch = -12;
  s.cameras.free.yaw = 0;
  s.cameras.add(s.authority.id("shot"));
  s.cameras.use();
  b.open("Takes");
  yield* shot("takes");
  yield* press("F7");
  check(!!t.recording, "Cannot record " + app.message);
  s.issue({ op: "animate", id: a.id, clip: "dance" });
  yield* idle(25);
  prop.impulse([3, 18, 0]);
  t.mark("Launch");
  yield* idle(23);
  yield* press("KeyP");
  yield* press("Digit1");
  yield* idle(15);
  for (let n = 0; n < 21; n++)
    yield {
      keys: new Set(["KeyW"]),
      mouse: {
        left: n === 5,
        pressed: n === 5,
        alt: false,
        right: false,
        middle: false,
        dx: 0.1,
        dy: 0,
      },
    };
  yield* idle(7);
  yield* press("F7");
  check(!!t.saved && !t.recording && g.play.active, "Could not stop capture");
  const raw = JSON.stringify(storeTake(t.saved));
  info.bytes = raw.length;
  const data = readTake(JSON.parse(raw));
  t.select(data, "Stunt");
  check(
    duration(data) > 1 &&
      data.frames.some((f) => f.player === a.id && f.gear.length > 0) &&
      data.frames.some((f) => f.tracers.length > 0),
    "Empty take",
  );
  const bad = JSON.parse(raw);
  bad.frames[0].rows[0][1][4] = 999999999;
  let rejected = false;
  try {
    readTake(bad);
  } catch {
    rejected = true;
  }
  check(rejected, "Accepted corrupt rotation");
  const before = [...a.position] as typeof a.position;
  yield* press("F8");
  const r = t.review!;
  check(r && !g.play.active && s.player === a, "Review took ownership");
  r.seek(0.35);
  yield* idle(3);
  const frozen = s.seconds,
    was = Physics.body(prop.body).state().position;
  check(!!a.preview && mirror.feed && a.preview !== a.fit, "Scene replica missing " + app.message);
  const frame = sampleAt(data.channels.get(a.id)!, span(data, r.time))!;
  check(distance(a.preview.root.position, frame.root.position) < 0.001, "Wrong preview pose");
  yield* shot("review");
  r.seek(duration(data) - 0.15);
  yield* shot("replayFPS");
  yield* press("KeyC");
  yield* press("KeyC");
  yield* idle(4);
  check(r.camera === s.cameras.shots[0].id, "Cannot inspect camera");
  yield* shot("alternate");
  yield* click(262, 668);
  yield p(450, 623, true, true);
  yield p(560, 623, true, false);
  yield p(560, 623, false, false, true);
  check(!r.playing && r.time > duration(data) * 0.55, "Replay scrub failed");
  check(
    distance(Physics.body(prop.body).state().position, was) < 0.00001 &&
      distance(before, a.position) < 0.02 &&
      s.seconds === frozen,
    "Review mutated solver",
  );
  yield* press("Escape");
  check(!t.review && g.play.active && s.player === a && !a.preview, "Lost FPS control");
  yield* press("Escape");
  const dest = g.add(a.asset, "Recast", app.i);
  t.cursor = 0.33;
  t.apply(dest);
  check(!!dest.motion.state.hold, "No pose");
  const id = t.clip(dest);
  yield* idle(6);
  check(dest.motion.state.base.id === id && !dest.motion.state.hold, "Clip did not play");
  const scene = JSON.stringify(packScene(s, "Takes"));
  readScene(scene, s.mod);
  info.scene = scene.length;
  yield* idle(35);
  t.instant();
  check(t.saved.channels.size >= 3, "No instant replay");
  t.watch();
  yield* idle(9);
  yield* press("F8");
  check(!t.review, "Could not return");
  info.samples = data.frames.length;
  info.cues = data.cues;
  info.ok = true;
});
