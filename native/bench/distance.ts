import { pileLod } from "../../mods/editor/scripts/playground/pile-lod.ts";
import { pileLimit } from "../../mods/editor/scripts/playground/view-mesh.ts";
import { app, info, run, type Step, idle, shot } from "./driver.ts";
import { example } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { distance } from "../../mods/editor/scripts/playground/space.ts";

run("distance", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    c = s.cameras;
  g.tools.clean = true;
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
  const sizes: number[] = [];
  for (const z of [3, 6, 7.8, 8.4, 8.9, 9.3, 9.8, 10, 12, 16, 24, 40]) {
    c.free.at = [0, 1.56, -z];
    yield* idle(3);
    sizes.push((c.focal * c.fit * c.scale) / distance(c.active.at, o.center));
    yield* shot("back-" + Math.round(z * 10));
  }
  info.spans = sizes;
  const counts = sizes.map((span) => pileLod(span, 1, o.asset.costume.pile!.area, pileLimit));
  check(counts[8] > 2048 && counts[10] > 256, "Head fur vanished at mid distance");
  check(
    counts.slice(1).every((n, k) => n <= counts[k]),
    "Non-monotone pile budget",
  );
  info.counts = counts;
  c.free.at = [40, 8, -78];
  c.free.fov = 82;
  for (let n = 0; n < 16; n++) {
    c.free.yaw = 22.5 * n + 1.6;
    c.free.pitch = 52 + (n % 4) * 8;
    yield* shot("sky-" + n);
  }
  // Move, look through the former cube corners, and alternate wide and
  // narrow lenses while drawing. Keep the floor out of these sky captures.
  for (let n = 16; n < 48; n++) {
    c.free.fov = n % 2 === 0 ? 20 : 74;
    c.free.at = [100 + n * 3.1, 81 - n * 0.7, -102 + n * 6.2];
    c.free.yaw = n * 47.3;
    c.free.pitch = 48 + (n % 7) * 6;
    yield* shot("sky-" + n);
  }
  info.sky = 48;
});
