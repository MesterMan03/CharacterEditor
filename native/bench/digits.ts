import { app, info, run, type Step, idle, shot } from "./driver.ts";
import { check, checkAttachment } from "../../mods/editor/scripts/playground/rules.ts";
import { P, distance } from "../../mods/editor/scripts/playground/space.ts";
import { poseDigit, flexValues, gesture } from "../../mods/editor/scripts/playground/digits.ts";
import { type Rotations } from "../../mods/editor/scripts/playground/skeleton.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import { packScene, snapshot, restore } from "../../mods/editor/scripts/playground/scene.ts";
import { limbOf } from "../../mods/editor/scripts/playground/limbs.ts";
import { capturePose, checkPose } from "../../mods/editor/scripts/playground/pose-data.ts";
run("digits", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    a = s.subject!,
    f = a.fit;
  const hand = f.digits.paws.get("handR")!,
    feet = f.digits.paws.get("footL")!;
  check(hand.length >= 3 && feet.length >= 2 && f.list.length > 64, "Missing digits");
  info.names = hand.concat(feet).map((j) => j.name);
  info.bones = f.list.length;
  s.paused = true;
  b.open("Pose");
  b.arm("pose-digit");
  const at = (joint: string) => f.point({ joint: joint + ".2", fraction: 1 });
  yield* idle(4);
  const base = hand[0],
    toe = feet[0],
    next = hand[1],
    start = at(base.name),
    other = at(next.name),
    floor = at(toe.name);
  const loc = f.segment(base);
  s.cameras.focus(P.lerp(loc.start, loc.end, 0.5), 0.17, b.width);
  yield* shot("edit");
  const pose: Rotations = {};
  const change = { base: 36, tip: 29, spread: -13 };
  poseDigit(f, base, change, pose);
  poseDigit(f, toe, { base: -22, tip: -15, spread: 14 }, pose);
  s.issue({ op: "pose", id: a.id, rotations: pose });
  yield* idle(6);
  const d = distance(start, at(base.name)),
    t = distance(floor, at(toe.name)),
    n = distance(other, at(next.name));
  info.moved = [d, t, n];
  check(d > 0.006 && t > 0.006 && n < 0.00001, "Finger cross talk " + info.moved);
  const values = flexValues(f, base, pose);
  check(
    Math.abs(values.spread - change.spread) < 0.2 &&
      Math.abs(values.base - 36) < 0.2 &&
      Math.abs(values.tip - 29) < 0.2,
    "Axis coupling",
  );
  check(limbOf(base.name) === "armR" && limbOf(toe.name + ".2") === "thighL", "Bad limb branch");
  let blocked = false;
  try {
    checkAttachment({ joint: toe.name + ".2" }, true);
  } catch {
    blocked = true;
  }
  check(blocked, "Carrier toe mounted");
  checkAttachment({ joint: toe.name + ".2" });
  for (const l of hand) poseDigit(f, l, gesture(l.digit!, "Peace", hand.length - 1), pose);
  s.issue({ op: "pose", id: a.id, rotations: pose });
  b.clean = true;
  yield* shot("peace");
  for (const l of hand) poseDigit(f, l, gesture(l.digit!, "Fist", hand.length - 1), pose);
  s.issue({ op: "pose", id: a.id, rotations: pose });
  yield* shot("fist");
  checkPose(capturePose(f));
  s.cameras.focus(f.world[toe.name].position, 0.16, 0);
  yield* shot("toes");
  b.clean = false;
  a.freeze(true);
  readScene(JSON.stringify(packScene(s)), s.mod);
  const snap = snapshot(s);
  const saved = snap.scene.actors[0].local!;
  for (const k of Object.keys(saved)) if (f.bones.get(k)?.digit) delete saved[k];
  restore(s, snap);
  yield* idle(4);
  const copy = s.actors.get(a.id)!;
  check(copy.fit.local[base.name + ".2"], "Pre-digit scene lost compatibility");
  copy.freeze(false);
  s.paused = false;
  s.issue({ op: "limb", id: copy.id, joint: base.name, seconds: 0.65 });
  yield* idle(5);
  check(copy.limbs.has("handR") && !copy.limbs.has("footL"), "Digit did not disable just one arm");
  yield* idle(84);
  check(!copy.limbs.has("handR"), "Digit did not recover");
  info.recovered = true;
});
