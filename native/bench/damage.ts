import { app, idle, info, run, shot, type Step } from "./driver.ts";
import { P, type Point3 } from "../../mods/editor/scripts/playground/space.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { limbOf } from "../../mods/editor/scripts/playground/limbs.ts";
import { group } from "../../mods/editor/scripts/playground/skeleton.ts";
import { clearDamage } from "../../mods/editor/scripts/playground/stagger.ts";

run("damage", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!,
    guns = s.weapons;
  s.mod.values.blasters.volume = 0;
  guns.endless = true;
  s.issue({ op: "equip", weapon: "blasters:zip" });
  const down = () => !!a.doll;
  const events: string[] = [];
  s.observe = (e) => {
    if (e.kind === "knockdown") events.push(e.zone);
  };
  function* fire(part: string): Generator<Step> {
    while (!guns.ready()) yield;
    for (const joint of a.fit.list.filter((k) => group(k) === part || limbOf(k) === part)) {
      const at = a.fit.point({ joint, fraction: 0.43 });
      for (const direction of [
        [0, 0, -1],
        [0, 0, 1],
        [1, 0, 0],
        [-1, 0, 0],
        [0, -1, 0],
      ] as Point3[]) {
        const ray = { origin: P.plus(at, direction, -3.3), direction };
        const hit = s.pick(ray);
        const j = hit.anchor?.joint;
        if (hit.object !== a || !j || (group(j) !== part && limbOf(j) !== part)) continue;
        s.issue({ op: "fire", ...ray });
        return;
      }
    }
    throw Error("No shot on " + part);
  }
  g.frame(a);
  yield* fire("head");
  check(!down() && a.stagger?.damage === 0.5, "Head threshold");
  yield* fire("head");
  check(down() && guns.feedback?.down && a.stagger?.remaining, "No head knockdown");
  const saved = packScene(s);
  check(
    readScene(JSON.stringify(saved), s.mod).scene.actors[0].stagger?.remaining,
    "Lost countdown",
  );
  const clock = a.stagger.remaining;
  s.paused = true;
  yield* idle(18);
  check(a.stagger.remaining === clock, "Paused timer advanced");
  s.paused = false;
  yield* idle(25);
  yield* shot("head");
  yield* idle(250);
  check(!down() && !a.stagger, "No automatic recovery");
  yield* idle(32);
  for (let i = 0; i < 3; i++) {
    yield* fire("chest");
    check(down() === (i === 2), "Wrong torso threshold");
  }
  clearDamage(s);
  check(!down(), "Reset did not stand up");
  guns.damage = false;
  for (let i = 0; i < 3; i++) {
    yield* fire("head");
    yield* fire("thighL");
  }
  check(!down() && !a.stagger && !a.limbs.states.size, "Damage switch ignored");
  const legacy = packScene(s);
  Reflect.deleteProperty(legacy.scene.effects, "damage");
  check(readScene(JSON.stringify(legacy), s.mod).scene.effects.damage, "Broken older scene");
  guns.damage = true;
  g.play.take(a);
  for (let i = 0; i < 3; i++) yield* fire("thighL");
  check(!down() && a.limbs.has("thighL"), "Lost single limb physics");
  for (let i = 0; i < 3; i++) yield* fire("thighR");
  check(down() && !a.limbs.states.size, "Floating on two limp legs");
  const before = [...a.root.position] as Point3;
  for (let i = 0; i < 70; i++) yield { keys: new Set(["KeyW", "Space", "KeyL"]) };
  check(
    down() && !a.motion.locomotion.active && P.length(P.minus(a.root.position, before)) < 0.01,
    "Moved disabled capsule",
  );
  yield* shot("player");
  yield* idle(210);
  check(!down() && s.player === a, "Recovery lost player");
  s.ragdoll(a);
  yield* idle(300);
  check(down(), "Manual ragdoll auto-recovered");
  s.recover(a);
  check(events.join() === "Head,Torso,Legs", "Unexpected knockdowns " + events);
  info.zones = events;
  info.shots = guns.get()?.shots;
  info.recovered = a.status;
});
