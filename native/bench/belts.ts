import { app, info, run, idle, type Step } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { P, turn, type Point3 } from "../../mods/editor/scripts/playground/space.ts";

run("belts", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!;
  const other = s.actor(a.asset),
    guest = s.actor(a.asset);
  const actors = [other, a, guest];
  const belt = s.spawn("stunts:belt", [0, 0.1, 0], undefined, {
    size: [7, 0.2, 36],
    fixed: true,
    on: true,
    power: 5,
  });
  const height = a.shape.ground + 0.211;
  const place = (yaw: number) => {
    belt.place([0, 0.1, 0], [0, yaw, 0]);
    actors.forEach((v, i) => v.place(P.rotate(turn(yaw), [(i - 1) * 2, height, -7]), [0, yaw, 0]));
  };
  place(0);
  g.play.take(a);
  g.party.invite("peer", guest);
  for (const yaw of [0, 53]) {
    place(yaw);
    g.play.yaw = yaw;
    yield* idle(86);
    const dir = P.rotate(turn(yaw), [0, 0, 1] as Point3);
    const travel = actors.map((t) => P.dot(dir, t.position) + 7);
    const speeds = actors.map((t) => P.dot(dir, t.velocity));
    info["travel" + yaw] = travel;
    info["speeds" + yaw] = speeds;
    check(
      Math.min(...travel) > 0.8 && Math.max(...travel) - Math.min(...travel) < 0.04,
      "Unequal belt travel " + JSON.stringify(info),
    );
    check(
      Math.min(...speeds) > 1 && Math.max(...speeds) - Math.min(...speeds) < 0.045,
      "Unequal belt speed " + JSON.stringify(info),
    );
    for (let i = 0; i < 42; i++) yield { keys: new Set(["KeyW"]) };
    check(P.dot(P.minus(a.position, other.position), dir) > 0.2, "Cannot walk with belt");
    for (let i = 0; i < 52; i++) yield { keys: new Set(["KeyS"]) };
    check(P.dot(P.minus(a.velocity, other.velocity), dir) < -0.8, "Cannot walk against belt");
  }
  belt.on = false;
  yield* idle(3);
  check(!a.conveyor && !guest.conveyor, "Disabled belt still steers");
  g.party.leave("peer");
});
