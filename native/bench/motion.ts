import { app, info, run, type Step, idle, click, shot, p, at } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { sheet, bakeSheet, insert } from "../../mods/editor/scripts/playground/keyframes.ts";
import {
  capturePose,
  restorePose,
  turned,
} from "../../mods/editor/scripts/playground/pose-data.ts";
import { distance, P } from "../../mods/editor/scripts/playground/space.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
run("motion", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    a = s.subject!,
    m = a.motion;
  b.open("Pose");
  b.arm("pin");
  yield* idle(4);
  const [x, y] = at(a.fit.point({ joint: "handR", fraction: 0.52 }));
  yield p(x, y, true, true);
  for (let n = 1; n < 14; n++) yield p(x + n, y - 5 * n, true);
  yield p(x + 13, y - 65, false, false, true);
  yield* idle(5);
  const pin = m.state.pins[0];
  check(pin && pin.anchor.joint === "handR", "No hand pin " + app.message);
  info.residual = distance(a.fit.point(pin.anchor), pin.at);
  check(Number(info.residual) < 0.09, "IK failed " + info.residual);
  yield* shot("pose");
  s.issue({ op: "pin", id: a.id, index: 0 });
  b.open("Motion");
  yield* shot("animation");
  s.issue(
    { op: "animate", id: a.id, clip: "walk", time: 0.2, speed: 1, fade: 0 },
    {
      op: "animate",
      id: a.id,
      clip: "wave",
      layer: true,
      weight: 0.7,
      region: "arms",
      time: 0.6,
      speed: 1.75,
      fade: 0,
    },
  );
  yield* idle(4);
  check(
    m.state.overlay?.weight === 0.7 && m.state.overlay.time > 0.6 && m.state.base.time > 0.2,
    "Layers failed",
  );
  yield* click(194, 171);
  yield* shot("layers");
  const v = sheet(),
    first = capturePose(a.fit);
  insert(v, 0, first, "Smooth");
  const other = turned(first);
  other.hips = P.plus(other.hips, [0, 0.12, 0]);
  insert(v, 1, other, "Linear");
  const pose = restorePose(a.fit, turned(turned(first)));
  check(distance(pose.hips.position, a.fit.local.hips.position) < 0.001, "Rest-space pose drift");
  v.markers.push({ time: 0.15, name: "launch" }, { time: 1.6, name: "down" });
  const clip = bakeSheet(v, "custom", "Test clip");
  m.custom.set(clip.id, clip);
  m.state.overlay = undefined;
  m.state.tail = 0;
  s.issue({ op: "animate", id: a.id, clip: clip.id, fade: 0 });
  yield* idle(16);
  check(m.lastMarker === "launch", "Missing marker " + m.lastMarker + " " + app.message);
  s.issue({ op: "animate", id: a.id, clip: clip.id, time: 1, speed: 0, fade: 0 });
  yield* idle(3);
  const restored = capturePose(a.fit);
  info.drift = distance(restored.hips, other.hips);
  check(Number(info.drift) < 0.0001, "Animation position drift");
  s.issue({ op: "animate", id: a.id, clip: clip.id, speed: -2, loop: false, fade: 0 });
  yield* idle(17);
  check(String(m.lastMarker) === "down", "Reverse marker");
  b.keyframes!();
  yield* shot("keys");
  yield* click(180, 342);
  yield* idle(10);
  yield* click(180, 342);
  yield* click(180, 455);
  yield* idle(8);
  yield* shot("compiled");
  check(m.custom.size >= 2, "Build and play did not create an editable clip " + app.message);
  const raw = JSON.stringify(packScene(s, "Motion"));
  readScene(raw, s.mod);
  info.bytes = raw.length;
  info.key = m.state.base.id;
  info.ok = true;
});
