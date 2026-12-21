import { app, info, run, type Step, idle, p, press, shot, click, at } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { P, distance, type Point3 } from "../../mods/editor/scripts/playground/space.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
run("resizing", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    j = g.journal,
    c = s.cameras;
  s.paused = true;
  const a = s.spawn("stunts:block", [1.5, 0.4, 0.7], undefined, {
    size: [0.8, 0.8, 0.8],
    fixed: true,
  });
  const other = s.spawn("stunts:block", [2.8, 0.4, 0.7], undefined, {
    size: [0.8, 0.8, 0.8],
    fixed: true,
  });
  const get = () => s.props.get(a.id)!,
    second = () => s.props.get(other.id)!;
  c.free.at = [0, 3.8, 7.9];
  c.free.pitch = -18;
  c.free.yaw = 0;
  c.free.fov = 52;
  yield* idle(3);
  b.arm("select");
  for (let n = 0; n < 10; n++) yield* click(...at(n % 2 === 0 ? a.position : other.position));
  check(Number(j.undoCount) === 0 && s.selected === other.id, "Selection changed history");
  s.choose(a.id, true);
  check(s.multi.size === 2, "Missing group");
  function* drag(x: number, y: number, dx: number, dy: number, n = 120): Generator<Step> {
    yield p(x, y, true, true);
    for (let i = 1; i <= n; i++) yield p(x + (dx * i) / n, y + (dy * i) / n, true);
    yield p(x + dx, y + dy, false, false, true);
    yield;
  }
  const act = (id: string) => b.arm(id, true);
  const undo = () => press("ControlLeft", "KeyZ");
  const redo = () => press("ControlLeft", "KeyY");
  act("move");
  yield* drag(...at(a.position), 62, 0);
  check(
    Number(j.undoCount) === 1 && distance(get().position, [1.5, 0.4, 0.7]) > 0.2,
    "Move created " + j.undoCount + " records",
  );
  yield* undo();
  check(
    Number(j.undoCount) === 0 &&
      distance(get().position, [1.5, 0.4, 0.7]) < 0.001 &&
      distance(second().position, [2.8, 0.4, 0.7]) < 0.001,
    "Move undo failed",
  );
  yield* redo();
  check(Number(j.undoCount) === 1, "Move redo");
  yield* undo();
  act("rotate");
  yield* drag(...at(get().position), 90, 0);
  check(
    Number(j.undoCount) === 1 && Math.abs(get().rotation[1]) > 0.2,
    "Rotate created " + j.undoCount + " records",
  );
  yield* undo();
  check(Number(j.undoCount) === 0 && Math.abs(get().rotation[1]) < 0.001, "Rotate undo");
  const l = s.joints.add({ kind: "weld", a: a.id, b: other.id, localA: [0.4, 0, 0] });
  yield* press("BracketRight");
  yield* press("Digit3");
  check(b.tool === "scale", "B3 missing");
  yield* shot("handles");
  yield* drag(...at(get().position), 88 * 0.78, -88 * 0.63);
  check(
    Number(j.undoCount) === 1 &&
      Math.abs(get().size[0] - 1.6) < 0.02 &&
      Math.abs(get().position[1] - 0.8) < 0.01 &&
      Math.abs(second().size[1] - 1.6) < 0.02 &&
      Math.abs(second().position[0] - get().position[0] - 2.6) < 0.03,
    "Bad uniform scale " + JSON.stringify(get().size) + " " + j.undoCount,
  );
  check((s.joints.all.get(l.id)!.spec.localA?.[0] ?? 0) > 0.79, "Anchor did not scale");
  yield* shot("large");
  yield* undo();
  check(
    Number(j.undoCount) === 0 && Math.abs(get().size[0] - 0.8) < 0.001,
    "Multiple scale records",
  );
  s.choose(a.id);
  act("scale");
  const [x, y] = at(get().position);
  yield* drag(x + 76, y, 88, 0);
  check(
    Math.abs(get().size[0] - 1.6) < 0.012 && get().size[1] === 0.8 && get().size[2] === 0.8,
    "Bad X scale " + JSON.stringify(get().size),
  );
  const inside = s.pick({ origin: [2.18, 0.4, 3], direction: [0, 0, -1] });
  check(inside.object === get(), "Collider still small");
  const stored = readScene(JSON.stringify(packScene(s, "Test")), s.mod);
  check(
    stored.scene.props.some((p) => p.id === a.id && p.options.size![0] > 1.59),
    "Dimensions lost",
  );
  yield* shot("wide");
  yield* undo();
  act("scale");
  yield* idle(2);
  check(Math.abs(get().size[0] - 0.8) < 0.001, "Axis undo failed");
  const rotated = get();
  const centre: Point3 = [1.54, 1.08, 0.7];
  rotated.place(centre, [0, 0, 38]);
  const dir = P.rotate(rotated.rotation, [1, 0, 0]);
  yield* idle(3);
  const [u, v] = at(rotated.position),
    [ex, ey] = at(P.plus(centre, dir, 0.3));
  const len = Math.hypot(ex - u, ey - v),
    dx = (ex - u) / len,
    dy = (ey - v) / len;
  act("rotate");
  const ring = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return at(
      P.plus(
        centre,
        P.rotate(
          [0, 0, Math.sin((19 * Math.PI) / 180), Math.cos((19 * Math.PI) / 180)],
          [Math.cos(a), Math.sin(a), 0],
        ),
        73 / c.project(centre)!.span,
      ),
    );
  };
  yield p(...ring(43));
  yield* shot("rings");
  const prior = j.undoCount;
  yield p(...ring(43), true, true);
  for (let n = 1; n <= 88; n++)
    yield { ...p(...ring(43 + n * 5), true), keys: new Set(["ControlLeft"]) };
  yield p(...ring(483), false, false, true);
  yield;
  const expected = P.rotate(P.euler(0, 0, 113), [1, 0, 0]);
  const actual = P.rotate(get().rotation, [1, 0, 0]);
  check(
    distance(actual, expected) < 0.01 && j.undoCount === prior + 1,
    "Snapped ring turn " + actual + " undo " + j.undoCount,
  );
  info.rotated = actual;
  yield* undo();
  check(distance(P.rotate(get().rotation, [1, 0, 0]), dir) < 0.001, "Ring undo");
  act("move");
  yield* shot("localmove");
  yield* drag(u + dx * 53, v + dy * 53, dx * 42, dy * 42, 35);
  const offset = P.minus(get().position, centre);
  check(
    P.dot(offset, dir) > 0.25 && P.length(P.cross(offset, dir)) < 0.001,
    "Move ignored pivot " + offset,
  );
  info.localMove = offset;
  yield* undo();
  act("scale");
  yield* shot("localscale");
  yield* drag(u + dx * 79, v + dy * 79, dx * 88, dy * 88, 35);
  check(
    Math.abs(get().size[0] - 1.6) < 0.01 && get().size[1] === 0.8 && get().size[2] === 0.8,
    "Rotated scale picked wrong axis " + get().size,
  );
  info.localSize = get().size;
  yield* undo();
  get().place([1.5, 0.4, 0.7], [0, 0, 0]);
  yield;
  const sphere = s.spawn("stunts:ball", [2, 2, -1], undefined, { fixed: true });
  s.issue({ op: "resize", id: sphere.id, size: [0.54, 1, 0.6] });
  check(
    sphere.size.every((n) => Math.abs(n - sphere.size[0]) < 1e-6),
    "Wrong round collider",
  );
  const m = s.spawn("stunts:mirror", [1.3, 1.1, -0.8], undefined, { fixed: true });
  s.issue({ op: "resize", id: m.id, size: [2.4, 2.1, 0.14] });
  yield* idle(4);
  check(m.feed, "Scaled mirror failed");
  const origins: Point3[] = [get().position, second().position];
  info.origins = origins;
  info.dragFrames = 550;
  info.undoCount = Number(j.undoCount);
  info.mirror = m.feed;
});
