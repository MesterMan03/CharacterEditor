import { Graphics } from "@whatever-engine/api";
import {
  app,
  info,
  run,
  type Step,
  idle,
  press,
  click,
  type as enterText,
  shot,
  at,
  tick,
} from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { duplicate, distance, P, type Point3 } from "../../mods/editor/scripts/playground/space.ts";
import { mirrorMount } from "../../mods/editor/scripts/playground/mount-draft.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
function deny(f: () => unknown) {
  let rejected = false;
  try {
    f();
  } catch {
    rejected = true;
  }
  check(rejected, "Accepted invalid mount");
}
run("mounting", function* (): Generator<Step> {
  const game = app.game!,
    s = game.room,
    b = game.tools,
    c = s.cameras,
    d = b.mount!;
  const a = s.subject!,
    r = game.add(a.asset, "Passenger", app.i);
  s.choose(a.id);
  s.paused = true;
  yield* idle(3);
  const original = JSON.stringify(packScene(s).scene);
  const live = [...r.position] as Point3;
  yield* press("F4");
  yield* enterText("shoulder ride");
  yield* press("Enter");
  check(
    b.page === "Mount" && d.preview && d.mount.locks.length === 4,
    "Shoulder preset unavailable",
  );
  yield* shot("preview");
  check(a.preview && r.preview && distance(r.preview.root.position, live) > 0.5, "Preview missing");
  const now = packScene(s).scene,
    prior = JSON.parse(original);
  check(
    JSON.stringify(now.actors) === JSON.stringify(prior.actors) &&
      !s.mounts.pairs.size &&
      distance(live, r.position) < 0.001,
    "Preview changed scene",
  );
  check(
    d.solved?.links.every((l) => l.distance < 0.004),
    "Preview did not converge",
  );
  const before = duplicate(d.mount);
  d.setLock("clamp", {
    axes: [true, false, true],
    slack: 0.06,
    rotationAxes: [false, true, false],
    rotation: d.bindRotation(),
    position: d.bindPosition(),
    damping: 0.54,
    priority: 44,
    carrierPole: [-0.43, 0.12, -0.57],
  });
  yield* idle(3);
  check(d.canUndo && d.lock.priority === 44, "Lock edit failed");
  d.undo();
  check(JSON.stringify(d.mount) === JSON.stringify(before), "Undo draft failed");
  d.undo(true);
  check(d.lock.priority === 44, "Redo draft failed");
  d.undo();
  check(
    JSON.stringify(mirrorMount(mirrorMount(d.mount))) === JSON.stringify(before),
    "Double mirror must be stable",
  );
  deny(() => d.setLock("leg", { carrier: { joint: "shinL.1" } }));
  deny(() => d.change("bad", (m) => (m.carrierRoot = { joint: "footR" })));
  deny(() => d.change("bad", (m) => (m.carrierPose = { footL: [1, 2, 3] })));
  deny(() => d.change("bad aim", (m) => (m.carrierAim = { thighR: [1, 0, 0] })));
  deny(() => d.setLock("bad grip", { riderGrip: { along: [0, 0, 0], palm: [1, 0, 0] } }));
  yield* click(106, 165);
  yield* idle(3);
  const pair = s.mounts.find(r.id)!;
  check(
    pair && pair.preset === "stunts:shoulders" && !d.preview && r.riding,
    "Mount did not apply " + app.message,
  );
  info.locks = pair.links.map((v) => v.distance);
  const top = c.project(r.fit.eye());
  check(top && top.y > 65 && top.y < 560, "Applying mount cropped the rider");
  yield* shot("pair");
  yield* click(225, 201);
  yield* shot("locks");
  const rel = d.baseline!;
  d.setLock("anchor", { rider: { joint: "footL", fraction: 0.3 }, strength: 0.79 });
  d.apply();
  yield* idle(3);
  check(
    s.mounts.find(r.id)?.id === pair.id && s.mounts.find(r.id)?.revision === 1,
    "Replaced original pair incorrectly",
  );
  deny(() =>
    s.issue({ op: "mount", carrier: a.id, rider: r.id, preset: "stunts:cradle", replace: rel }),
  );
  check(s.mounts.find(r.id)?.revision === 1, "Stale command wrote");
  d.detach();
  yield* idle(3);
  check(!r.riding, "Dismount failed");
  c.free.yaw = 0;
  c.free.pitch = -6;
  c.focus(P.lerp(a.position, r.position, 0.5), 1.26, b.width);
  b.arm("mount-pick");
  yield* idle(4);
  const left = at(a.fit.point({ joint: "handR", fraction: 0.5 }));
  const right = at(r.fit.point({ joint: "handL", fraction: 0.55 }));
  yield* click(...left);
  yield* shot("second");
  yield* click(...right);
  check(Number(d.mount.locks.length) === 5 && d.preview, "Two-point tool failed " + app.message);
  info.picked = d.lock;
  d.stage(s.mod.shelf.mounts.get("stunts:piggyback")!, "Piggy", "stunts:piggyback");
  d.apply();
  b.arm("select");
  const third = game.add(a.asset, "Third", app.i),
    fourth = game.add(a.asset, "Fourth", app.i);
  s.issue(
    { op: "mount", carrier: r.id, rider: third.id, preset: "stunts:shoulders" },
    { op: "mount", carrier: third.id, rider: fourth.id, preset: "stunts:cradle" },
  );
  deny(() => s.issue({ op: "mount", carrier: fourth.id, rider: a.id, preset: "stunts:pack" }));
  check(s.mounts.root(fourth.id) === a, "Chain did not resolve");
  c.free.yaw = 20;
  c.focus([0, 2, 0], 2.42, b.width);
  s.paused = false;
  a.motion.play("dance");
  yield* idle(44);
  yield* shot("chain");
  const upper = s.mounts.find(third.id)!;
  s.issue({ op: "unmount", id: third.id, pair: upper.id });
  check(
    Number(s.mounts.pairs.size) === 2 && !!s.mounts.find(r.id) && !!s.mounts.find(fourth.id),
    "Selective release broke another mount",
  );
  const json = JSON.stringify(packScene(s));
  readScene(json, s.mod);
  info.frames = tick;
  info.revision = rel.revision + 1;
  info.remaining = s.mounts.pairs.size;
  info.usage = Graphics.memoryUsage();
});
