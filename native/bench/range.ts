import { Display, Engine, File, Graphics, Physics, Window } from "@whatever-engine/api";
import { StudioApp } from "../../mods/editor/scripts/playground/app.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { example } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { P, distance, type Point3 } from "../../mods/editor/scripts/playground/space.ts";
import { limbOf } from "../../mods/editor/scripts/playground/limbs.ts";
import type { Frame } from "../../mods/editor/scripts/playground/input.ts";

const app = new StudioApp();
const info: Record<string, unknown> = {};
let phase = "init",
  ticks = 0,
  frames = 0;
function step(value: string) {
  phase = value;
  ticks = 0;
  Engine.log("info", "Range · " + value);
}
const saved = () => ticks > 5 && Graphics.pngStatus() === "saved";
const shot = (name: string) => Graphics.capturePng(name + ".png");
let target = "",
  shooter = "",
  before: Point3 = [0, 0, 0],
  other: Point3 = [0, 0, 0],
  pickJoint = "handR";
Engine.on("init", () => {
  app.init();
  Engine.setVsync(false);
});
Engine.on("tick", () => {
  ++ticks;
  if (++frames > 2300 || ticks > 600) throw Error("Stalled " + phase + " " + app.message);
  const input: Frame = {
    width: Display.width,
    scale: Display.pixelRatio,
    p: null,
    focused: true,
    seconds: 1 / 60,
    keys: new Set(),
  };
  if (phase === "trigger") {
    input.mouse = {
      dx: 0,
      dy: 0,
      left: true,
      right: false,
      middle: false,
      pressed: ticks === 1,
      alt: false,
    };
    if (ticks === 1) input.keys.add("Digit2");
  }
  if (phase === "scope") {
    input.mouse = {
      dx: 0,
      dy: 0,
      left: false,
      right: true,
      middle: false,
      pressed: false,
      alt: ticks === 1,
    };
    if (ticks === 1) input.keys.add("Digit4");
  }
  app.frame(input);
  const r = app.game?.room;
  if (phase === "init") {
    if (!bodyTypes.size || !app.ext.catalog.shelf.weapons.size) return;
    const def = bodyTypes.get("fursuit:fursuit")!;
    if (app.demo) app.demo.job = undefined;
    app.ext.catalog.values.blasters.volume = 0;
    app.join(
      example(
        "fursuit:fursuit",
        def.examples!.find((e) => e.id === "opal")!,
      ),
    );
    step("prepare");
  } else if (phase === "prepare" && r) {
    const a = r.subject!;
    info.weapons = [...r.mod.shelf.weapons.keys()];
    if (r.mod.shelf.weapons.size < 6) throw Error("Missing weapons");
    target = a.id;
    a.motion.play("wave", 0, true, false, 0).time = 0.71;
    app.game!.sidebar = false;
    app.game!.frame(a);
    r.issue({ op: "equip", weapon: "blasters:zip" });
    step("target");
  }
  if (!r || !target) return;
  const a = r.actors.get(target)!;
  function aimAt(joint: string) {
    const at = a.fit.point({ joint, fraction: 0.4 });
    const origin = P.plus(at, [0, 0, 3.8]);
    return { origin, direction: [0, 0, -1] as Point3 };
  }
  if (phase === "target" && ticks === 18) {
    for (const k of ["handR", "forearmR", "armR", "handL", "forearmL"]) {
      const h = r.pick(aimAt(k));
      if (h.anchor && limbOf(h.anchor.joint) === "armR") {
        pickJoint = k;
        break;
      }
    }
    const hit = r.pick(aimAt(pickJoint));
    if (!hit.anchor || limbOf(hit.anchor.joint) !== "armR")
      throw Error("Bad hit " + hit.anchor?.joint);
    info.anchor = hit.anchor;
    before = a.fit.point({ joint: "handR" });
    other = a.fit.point({ joint: "handL" });
    shot("initial");
    step("wait-ready");
  } else if (phase === "wait-ready" && saved()) {
    step("shoot");
  } else if (phase === "shoot" && [12, 31, 50].includes(ticks)) {
    r.issue({ op: "fire", ...aimAt(pickJoint) });
    if (ticks < 50 && (a.doll || a.limbs.has("armR"))) throw Error("Disabled too early");
    if (ticks === 50) {
      if (a.doll || !a.limbs.has("armR") || a.limbs.has("armL"))
        throw Error("Partial hit failed " + JSON.stringify(a.limbs.save()));
      if (!a.limbs.body("forearmR")) throw Error("Missing dynamic forearm");
      info.damage = a.limbs.save();
      step("disabled");
    }
  } else if (phase === "disabled" && ticks === 5) {
    shot("hit");
  } else if (phase === "disabled" && ticks > 38 && saved()) {
    const now = a.fit.point({ joint: "handR" });
    const delta = distance(now, before),
      stable = distance(other, a.fit.point({ joint: "handL" }));
    if (!(delta > 0.03 && stable < 0.065))
      throw Error("Bad branch simulation " + delta + " " + stable);
    info.delta = delta;
    info.stable = stable;
    info.bodies = Array.from(a.limbs.entities()).length;
    shot("limp");
    a.motion.play("dance");
    a.motion.state.pins = [{ anchor: { joint: "handL" }, at: other, weight: 1 }];
    step("move");
  } else if (phase === "move" && ticks > 25 && saved()) {
    r.issue({ op: "limb", id: a.id, joint: "shinL", seconds: 1.75, vector: [0.4, 1, -1.7] });
    a.goal = { mode: "walk", at: [1.65, a.shape.ground, 0] };
    step("walk");
  } else if (phase === "walk" && ticks === 45) {
    if (
      !a.limbs.has("footL") ||
      a.doll ||
      !a.limbs.has("handR") ||
      a.position[0] < 0.16 ||
      !a.motion.locomotion.active
    )
      throw Error("Movement lost " + JSON.stringify(a.position));
    info.walk = a.position;
    shot("walk");
  } else if (phase === "walk" && ticks === 117) {
    if (a.limbs.has("thighL") || !a.limbs.has("armR")) throw Error("Limb timers crossed");
  } else if (phase === "walk" && ticks > 230 && saved()) {
    if (a.limbs.states.size || a.doll || a.fit.passive.size) throw Error("Recovery leak");
    a.motion.state.pins = [];
    a.goal = undefined;
    a.place([0, a.shape.ground + 0.014, 0], [0, 0, 0]);
    a.motion.play("wave", 0, true, false, 0).time = 0.71;
    step("restore");
  } else if (phase === "restore" && ticks === 25) {
    info.recovered = distance(before, a.fit.point({ joint: "handR" }));
    if (Number(info.recovered) > 0.08)
      throw Error("Pose failed to recover " + String(info.recovered));
    shot("healthy");
    step("player");
  } else if (phase === "player" && saved()) {
    const b = r.actor(a.asset, [0, a.shape.ground + 0.014, 3]);
    b.place(b.position, [0, 180, 0]);
    shooter = b.id;
    app.game!.play.take(b);
    step("equip");
  } else if (phase === "equip" && ticks === 14) {
    step("trigger");
  } else if (phase === "trigger" && ticks === 24) {
    const slot = r.weapons.get(shooter);
    if (slot?.ref !== "blasters:soda" || slot.shots < 3 || slot.shots > 6)
      throw Error("Bad fire rate " + slot?.shots + " " + app.message);
    info.sprayer = slot.shots;
    shot("sprayer");
    step("scope");
  } else if (phase === "scope" && ticks > 30 && saved()) {
    if (r.cameras.active.fov > 23) throw Error("No zoom");
    shot("scope");
    step("clip");
  } else if (phase === "clip" && saved()) {
    app.game!.play.release();
    r.issue({ op: "equip", weapon: "blasters:confetti" });
    const barrel = aimAt("handR");
    r.issue({ op: "fire", ...barrel });
    if (a.limbs.has("handR")) throw Error("One discharge triggered multiple hits");
    r.spawn("stunts:ball", [1.5, 2, 0.75]);
    r.issue({ op: "equip", weapon: "blasters:hoover" });
    step("reverse");
  } else if (phase === "reverse" && ticks === 4) {
    const x = [...r.props.values()].at(-1)!;
    r.issue({ op: "fire", origin: P.plus(x.position, [0, 0, 2]), direction: [0, 0, -1] });
    step("prop");
  } else if (phase === "prop" && ticks === 4) {
    const x = [...r.props.values()].at(-1)!;
    info.pull = Physics.body(x.body).state().linearVelocity;
    if ((info.pull as Point3)[2] <= 0) throw Error("No pull");
    r.issue({ op: "limb", id: a.id, joint: "armR", seconds: 5 }, { op: "ragdoll", id: a.id });
    if (a.limbs.states.size || !a.doll) throw Error("Ragdoll did not take over");
    info.frames = frames;
    step("done");
    File.writeAtomic("range.json", JSON.stringify(info)).then(() => Window.close());
  }
});
