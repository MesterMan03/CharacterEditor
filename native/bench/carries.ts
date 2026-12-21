import { app, idle, info, run, shot, p, type Step } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import {
  P,
  distance,
  pose,
  worldPoint,
  type Point3,
} from "../../mods/editor/scripts/playground/space.ts";
import { rings, ringAt } from "../../mods/editor/scripts/playground/rotation-rings.ts";

run(
  "carries",
  function* (): Generator<Step> {
    const game = app.game!,
      s = game.room,
      b = game.tools,
      c = s.cameras,
      d = b.mount!;
    const a = s.subject!,
      r = game.add(a.asset, "Friend", app.i);
    s.paused = true;
    a.place([0, a.shape.ground, 0], [0, 0, 0]);
    r.place([1.3, a.shape.ground, 0], [0, 0, 0]);
    s.choose(a.id);
    b.open("Mount");
    d.choose(a.id, r.id);
    yield* idle(4);
    const results: Record<string, unknown> = {};
    info.links = results;
    const presets = [...s.mod.shelf.mounts.values()].filter((q) => q.provider === "stunts");
    game.clean = true;
    for (const preset of presets) {
      if (preset.id === "custom") continue;
      d.stage(preset, preset.name, preset.ref);
      yield* idle(3);
      check(d.preview && a.preview && r.preview, "Missing " + preset.id);
      results[preset.id] = d.solved!.links.map((l) => Math.round(l.distance * 1000));
      const center = P.lerp(a.preview.root.position, r.preview.root.position, 0.5);
      center[1] += 0.18;
      c.free.pitch = -6;
      c.free.yaw = 32;
      c.focus(center, 1.4);
      yield* shot(preset.id);
      c.free.yaw = 98;
      c.focus(center, 1.4);
      yield* shot(preset.id + "-side");
    }
    game.clean = false;
    d.stage({ offset: [0.14, 0.36, -0.33], angles: [0, 34, 0], locks: [] }, "Custom");
    b.arm("mount-drag");
    c.free.pitch = -11;
    c.free.yaw = 12;
    d.frame(b.width);
    yield* idle(6);
    yield* shot("move");
    const rig = d.rig("rider"),
      t = pose(rig.root.position, rig.root.rotation);
    const base = c.project(t.position)!;
    const tip = c.project(worldPoint(t, [0, 68 / base.span, 0]))!;
    const original = [...d.mount.offset] as Point3;
    yield p(tip.x, tip.y, true, true);
    for (let i = 1; i <= 28; i++) yield p(tip.x, tip.y - i * 2, true);
    yield p(tip.x, tip.y - 56, false, false, true);
    yield* idle(4);
    check(
      d.mount.offset[1] > original[1] + 0.05 && Math.abs(d.mount.offset[0] - original[0]) < 0.001,
      "Arrow failed " + JSON.stringify([tip, base, d.mount.offset]),
    );
    info.translate = d.mount.offset;
    d.undo();
    check(distance(original, d.mount.offset) < 0.00001, "Drag undo did not coalesce");
    b.arm("mount-turn");
    yield* idle(4);
    yield* shot("rotate");
    const q = d.rig("rider").root;
    const arcs = rings(c, pose(q.position, q.rotation), 80 / c.project(q.position)!.span);
    const arc = arcs.find((v) => v.axis === 2)!;
    const index = arc.points.findIndex((v, i) => i > 4 && i < 70 && ringAt(arcs, v)?.axis === 2);
    check(index >= 0, "No ring");
    let v = arc.points[index];
    yield p(v.x, v.y, true, true);
    for (let n = 1; n <= 12; n++) {
      v = arc.points[index + n];
      yield p(v.x, v.y, true);
    }
    yield p(v.x, v.y, false, false, true);
    yield* idle(4);
    check(Math.abs(d.mount.angles![2]) > 30, "Ring failed " + JSON.stringify(d.mount));
    info.rotation = d.mount.angles;
    d.undo();
    check(Math.abs(d.mount.angles![2]) < 0.01, "Rotation undo");
    check(s.mounts.pairs.size === 0 && !r.riding, "Preview committed live");
    d.stage(
      presets.find((v) => v.id === "piggyback")!,
      "Piggyback",
    );
    b.arm("mount-offset");
    yield* idle(5);
    yield* shot("contact");
    const l = d.solved!.links[d.slot],
      screen = c.project(l.goal)!;
    yield p(screen.x, screen.y, true, true);
    yield p(screen.x + 29, screen.y - 23, true);
    yield p(screen.x + 29, screen.y - 23, false, false, true);
    yield* idle(4);
    check(d.lock.position && P.length(d.lock.position) > 0.025, "No contact offset");
    info.offset = d.lock.position;
  },
  3500,
);
