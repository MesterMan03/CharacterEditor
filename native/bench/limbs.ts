import { app, info, run, type Step, idle, press, shot } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
run("limbs", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!,
    v = s.prefs.values;
  const { sections: b } = a.asset.costume;
  info.ranges = b;
  check(v.limbs === 0, "Always should be the default");
  for (const k of ["armL", "armR", "legL", "legR"]) {
    check(
      b.mesh[k][1] > 0 && b.coat[k][1] > 0 && b.basic[k][1] + b.detail[k][1] > 0,
      "Missing fibers on " + k,
    );
  }
  g.play.take(a);
  yield* idle(12);
  s.weapons.equip(a.id, "blasters:soda");
  yield* idle(12);
  yield* shot("gloves");
  s.weapons.drop(a.id);
  g.play.pitch = -81;
  yield* idle(18);
  yield* shot("feet");
  g.play.pitch = -86;
  yield* shot("down");
  g.play.pitch = -61;
  yield* shot("low");
  g.play.pitch = -81;
  v.limbs = 1;
  yield* shot("actions");
  g.play.pitch = -16;
  yield* press("KeyJ");
  yield* idle(5);
  yield* shot("punch");
  yield* idle(30);
  g.play.pitch = -33;
  yield* press("KeyK");
  yield* idle(8);
  yield* shot("kick");
  yield* idle(38);
  g.play.pitch = 0;
  const mirror = s.spawn("stunts:mirror", [0, 1.31, 1.65], [0, 180, 0]);
  v.limbs = 2;
  s.weapons.equip(a.id, "blasters:soda");
  yield* idle(12);
  check(mirror.feed, "Missing mirror");
  yield* shot("hidden");
  v.limbs = 0;
  yield* shot("mirror");
  info.player = a.name;
});
