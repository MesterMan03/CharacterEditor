import { Graphics } from "@whatever-engine/api";
import { app, idle, info, run, shot, type Step } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { P } from "../../mods/editor/scripts/playground/space.ts";
import { rotateView } from "../../mods/editor/scripts/playground/camera.ts";
run("grips", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!;
  g.play.take(a);
  g.clean = true;
  g.play.yaw = 0;
  const mirror = s.spawn("stunts:mirror", [0, 1.3, 1.65], [0, 180, 0], {
    fixed: true,
    size: [4, 2.6, 0.1],
  });
  info.rest = a.fit.model.links.filter((l) => /^(arm|forearm|hand|finger|thumb).*L/.test(l.name));
  const guns = [...s.mod.shelf.weapons.values()];
  const grips: unknown[] = [];
  info.grips = grips;
  for (const gun of guns) {
    s.weapons.equip(a.id, gun.ref);
    yield* idle(20);
    yield* shot(gun.id);
    const shotAt = s.weapons.get(a.id)!.display!;
    grips.push({
      id: gun.id,
      position: shotAt.position,
      hands: ["handL", "handR"].map((joint) =>
        P.rotate(
          P.inverse(shotAt.rotation),
          P.minus(a.fit.point({ joint, fraction: 0.65 }), shotAt.position),
        ),
      ),
    });
    check(s.weapons.get(a.id)?.display && mirror.feed, "Missing held weapon or reflection");
  }
  s.forget(mirror.id);
  s.weapons.equip(a.id, "blasters:soda");
  yield* idle(15);
  const local: number[][] = [];
  for (let n = 0; n < 100; n++) {
    yield {
      mouse: {
        dx: 42,
        dy: 0,
        left: false,
        right: false,
        pressed: false,
        alt: false,
        middle: false,
      },
    };
    const v = s.cameras.active,
      gun = s.weapons.get(a.id)!.display!;
    const inv = P.inverse(rotateView(v));
    local.push([
      v.yaw,
      ...P.rotate(inv, P.minus(gun.position, v.at)),
      ...P.rotate(inv, P.minus(a.fit.world.handR.position, v.at)),
    ]);
    if (n % 14 === 7 && Graphics.pngStatus() !== "pending")
      Graphics.capturePng("turn" + n + ".png");
  }
  info.turn = local;
  yield* idle(8);
  g.play.pitch = -45;
  yield* shot("down");
  g.play.pitch = 0;
  for (let k = 0; k < 28; k++)
    yield {
      mouse: { dx: 0, dy: 0, left: false, right: true, pressed: false, alt: false, middle: false },
    };
  Graphics.capturePng("aim.png");
  yield* idle(18);
});
