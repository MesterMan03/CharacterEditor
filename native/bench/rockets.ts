import type { Event } from "@mods/playground";
import { app, idle, info, run, press, shot, type Step } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { distance, P, type Point3 } from "../../mods/editor/scripts/playground/space.ts";
import { blank, capture } from "../../mods/editor/scripts/playground/tape.ts";
import { storeTake, readTake } from "../../mods/editor/scripts/playground/tape-file.ts";

const trigger = {
  mouse: { dx: 0, dy: 0, left: true, right: false, middle: false, pressed: true, alt: false },
};
run("rockets", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!,
    guns = s.weapons;
  s.mod.values.blasters.volume = 0;
  const pops: Extract<Event, { kind: "detonate" }>[] = [];
  s.observe = (e) => {
    if (e.kind === "detonate") pops.push(e);
  };
  g.play.take(a);
  g.play.yaw = 0;
  const backstop = s.spawn("stunts:block", [0, 1.51, 11.5], undefined, {
    fixed: true,
    size: [5.5, 3, 0.07],
  });
  const fixed: Point3 = [...backstop.position];
  const toy = s.spawn("stunts:ball", [1.45, 0.32, 10.43], undefined, { size: [0.6, 0.6, 0.6] });
  const other = s.actor(a.asset, [-1.3, a.shape.ground + 0.01, 10.4]);
  const start = [...a.position] as Point3;
  yield* press("Digit7");
  yield* idle(16);
  check(guns.get(a.id)?.ref === "blasters:rocket", "Wrong launcher slot");
  yield* shot("launcher");
  yield trigger;
  yield* idle(3);
  check(guns.flights.length === 1 && !pops.length, "Projectile skipped travel");
  check(a.velocity[2] < -5, "Missing recoil " + a.velocity);
  info.kick = -a.velocity[2];
  const take = blank(60);
  capture(take, s, 0, true);
  yield* shot("firing");
  check(!pops.length && toy.position[0] < 1.46, "Early impact");
  for (let i = 0; i < 100 && !pops.length; i++) yield;
  check(
    pops.length === 1 && pops[0].hit?.id === backstop.id && !guns.flights.length,
    "Missed a thin wall " + JSON.stringify(pops),
  );
  info.contact = pops[0].at;
  yield* idle(2);
  capture(take, s, 0.5, true);
  const review = readTake(JSON.parse(JSON.stringify(storeTake(take))));
  check(
    review.frames[0].tracers.some((t) => t.projectile === "blasters:rocket") &&
      review.frames[1].flashes.some((f) => f.shock),
    "Lost projectile in recording",
  );
  info.propSpeed = P.length(toy.velocity);
  info.actorSpeed = P.length(other.velocity);
  check(
    Number(info.propSpeed) > 5 && Number(info.actorSpeed) > 5,
    "Weak splash " + JSON.stringify(info),
  );
  check(distance(fixed, backstop.position) < 0.001, "Moved fixed wall");
  yield* shot("splash");
  yield* idle(22);
  check(distance(a.position, start) > 0.9, "Shooter did not move backwards");
  a.place([0, a.shape.ground + 0.01, -8]);
  g.play.pitch = -86;
  yield* idle(32);
  const base = a.position[1];
  yield trigger;
  let peak = base;
  for (let i = 0; i < 150; i++) {
    yield;
    peak = Math.max(a.position[1], peak);
    if (i === 21) yield* shot("jump");
  }
  info.height = peak - base;
  check(
    peak > base + 4.5 && !a.doll && !a.limbs.states.size,
    "Rocket jump failed " + JSON.stringify(info),
  );
  check(pops[1]?.shooter === a.id && Math.abs(pops[1].at[1]) < 0.05, "Ground shot missed");
  yield* idle(70);
  a.place([0, a.shape.ground + 0.01, -15]);
  g.play.pitch = 0;
  yield* idle(12);
  yield trigger;
  yield* idle(5);
  check(guns.get(a.id)?.loading && !guns.get(a.id)?.rounds, "Did not auto-reload");
  yield* press("Digit0");
  check(!guns.get(a.id) && guns.flights.length, "Holster removed a live rocket");
  yield* idle(100);
  check(!guns.flights.length && Number(pops.length) === 3, "More than one explosion per shot");
  g.play.release();
  g.sidebar = false;
  g.clean = true;
  s.cameras.free.at = [-3.1, 1.6, 2.1];
  s.cameras.free.yaw = -90;
  s.cameras.free.pitch = 0;
  guns.equip("", "blasters:rocket");
  const ray = { origin: [0, 1.6, -4] as Point3, direction: [0, 0, 1] as Point3 };
  guns.fire(undefined, ray);
  yield* idle(12);
  yield* shot("flight");
  yield* idle(45);
  guns.damage = false;
  other.place([0, a.shape.ground + 0.01, 5]);
  yield* idle(10);
  const p = other.fit.world.head.position;
  const downFor = () => other.stagger?.remaining;
  const direct = () =>
    guns.fire(undefined, { origin: P.plus(p, [0, 0, -1], 3), direction: [0, 0, 1] });
  direct();
  yield* idle(11);
  check(
    pops.at(-1)?.hit?.id === other.id && !other.doll && !other.stagger && !other.limbs.states.size,
    "Direct hit ignored damage settings",
  );
  yield* idle(45);
  other.place([0, a.shape.ground + 0.01, 5]);
  yield* idle(10);
  guns.damage = true;
  direct();
  yield* idle(12);
  check(other.doll && downFor(), "Direct head hit did not ragdoll");
  info.pops = pops.length;
  yield* idle(178);
  check(!other.doll, "No recovery after launcher hit");
});
