import { app, info, run, type Step, idle, shot } from "./driver.ts";
import { example } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";

run("eyes", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    c = s.cameras;
  g.clean = true;
  s.paused = true;
  const a = s.subject!;
  const family = "fursuit:fursuit",
    chase = bodyTypes.get(family)!.examples!.find((e) => e.id === "chase")!;
  const ticket = s.beginEdit(a.id);
  const job = s.assets.build(
    example(family, chase),
    (asset) => s.commitEdit(ticket, asset, "Chase"),
    (e) => {
      throw e;
    },
  );
  while (!job.next(8)) yield;
  const o = s.actors.get(a.id)!;
  o.place([0, o.shape.ground + 0.02, 0], [0, 0, 0]);
  c.use();
  c.free.fov = 48;
  c.free.yaw = 180;
  c.free.pitch = 0;
  s.prefs.values.grid = false;
  s.prefs.values.quality = 1;
  check(o.asset.costume.pile, "Missing head pile");
  info.area = o.asset.costume.pile.area;
  info.model = o.name;

  yield* idle(4);
  const target = o.fit.eye();
  info.target = target;
  for (const [name, yaw, pitch, d] of [
    ["front", 0, 0, 0.61],
    ["side", 49, 2, 0.56],
    ["above", -34, -26, 0.49],
    ["below", 25, 28, 0.54],
    ["side2", 77, 0, 0.5],
    ["eye", 12, -8, 0.29],
  ] as const) {
    c.free.fov = 36;
    c.free.yaw = yaw;
    c.free.pitch = pitch;
    const a = (yaw * Math.PI) / 180,
      b = (pitch * Math.PI) / 180;
    c.free.at = [
      target[0] + Math.sin(a) * Math.cos(b) * d,
      target[1] - Math.sin(b) * d,
      target[2] + Math.cos(a) * Math.cos(b) * d,
    ];
    yield* shot(name);
  }
});
