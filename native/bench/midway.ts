import { matchesBehavior } from "../../mods/editor/scripts/playground/behaviors.ts";
import { wrapText, measure } from "../../mods/editor/scripts/playground/ui.ts";
import { app, info, run, type Step, idle, shot, press, type as typeText } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { captureAssembly, stamp } from "../../mods/editor/scripts/playground/assembly.ts";
import { preparePlan, exportPlan } from "../../mods/editor/scripts/playground/blueprint.ts";
import { P, distance } from "../../mods/editor/scripts/playground/space.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import type { Event } from "@mods/playground";
function deny(f: () => unknown) {
  try {
    f();
  } catch {
    return;
  }
  throw Error("Invalid plan accepted");
}
run("midway", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    c = s.cameras,
    mod = s.mod;
  check(mod.shelf.blueprints.size >= 6 && mod.shelf.tools.has("midway:trail"), "Pack not received");
  const actor = s.subject!;
  actor.place([-4, actor.shape.ground, 0]);
  const events: Event[] = [];
  s.observe = (e) => {
    if (e.kind === "built") events.push(e);
  };
  yield* press("F4");
  yield* typeText("tin can alley");
  yield* press("Enter");
  check(b.page === "Build" && b.tool === "stamp", "Plan not searchable");
  yield* shot("plans");
  b.arm("select");
  b.sidebar = false;
  s.issue({ op: "build", plan: "midway:gallery", at: [0, 0, 0] });
  c.free.pitch = -8;
  c.focus([0, 1.25, 0], 2.08);
  yield* idle(12);
  check(
    s.circuit.wires.size === 2 && Number(s.state.midway?.score) === 0,
    "Plan missing signals or score",
  );
  const gallery = events[0];
  check(gallery?.kind === "built", "No build event");
  const left = s.props.get(gallery.parts["light-0"])!,
    target = s.props.get(gallery.parts["target-2"])!;
  const on = left.on;
  const clip = captureAssembly(s);
  const pack = exportPlan(clip, "My Gallery");
  const saved = JSON.stringify(pack);
  check(!saved.includes(target.id), "Leaked scene ID");
  const copy = preparePlan(s, pack.blueprints![0], "example");
  const ids = stamp(s, copy, [18, 0, 0], -90);
  check(
    ids.size === clip.props.length && Number(s.circuit.wires.size) === 4,
    "Copy lost connections",
  );
  const duplicate = s.props.get(ids.get("part-6")!)!;
  check(Math.abs(duplicate.position[0] - 18) < 0.05, "Plan rotation");
  yield* shot("gallery");
  const weapon = [...mod.shelf.weapons.keys()][0];
  s.issue({ op: "equip", weapon });
  const from = c.active.at;
  s.issue({ op: "fire", origin: from, direction: P.unit(P.minus(target.position, from)) });
  yield* idle(8);
  check(Number(s.state.midway.score) === 1, "Failed to score across mods: " + app.message);
  yield* shot("score");
  yield* idle(21);
  check(left.on !== on, "Timer failed to switch lamp");
  info.score = s.state.midway.score;
  s.issue({ op: "build", plan: "midway:sweeper", at: [0, 0, 9] });
  c.focus([0, 0.6, 9], 3.02);
  const arm = [...s.props.values()].find((o) => o.type === "midway:boom")!;
  const rot = arm.rotation.slice();
  yield* idle(46);
  check(
    Math.abs(arm.rotation[1] - rot[1]) > 0.08 && distance(arm.position, [0, 0.63, 9]) < 0.17,
    "Motor or axle not working",
  );
  info.rotation = arm.rotation;
  yield* shot("sweeper");
  s.issue({ op: "build", plan: "midway:bungee", at: [-5, 0, -6] });
  const buddy = [...s.props.values()].find((o) => o.type === "midway:buddy")!;
  const initial = distance(actor.position, buddy.position);
  yield* idle(68);
  info.buddy = initial - distance(actor.position, buddy.position);
  check(Number(info.buddy) > 0.75, "Behavior never moved");
  s.issue(
    { op: "build", plan: "midway:vortex", at: [12, 0, 9] },
    { op: "build", plan: "midway:swing", at: [23, 0, 9] },
  );
  const tool = mod.shelf.tools.get("midway:trail")!;
  const count = s.props.size;
  app.ext.use(tool, { at: [36, 0, 0], normal: [0, 1, 0], direction: [0, -0.8, 0.6] });
  yield* idle(10);
  check(s.props.size === count + 22 && s.fields.size === 2, "Dynamic mod plan failed");
  const bad = {
    ...copy,
    joints: [
      {
        id: "bad",
        spec: { kind: "ball" as const, a: copy.props[0].id, b: actor.id },
        enabled: true,
      },
    ],
  };
  const n = s.props.size;
  deny(() => stamp(s, bad, [0, 0, 0]));
  check(s.props.size === n, "Partial invalid placement");
  const file = packScene(s);
  const read = readScene(JSON.stringify(file), s.mod);
  check(read.scene.props.length === n, "Plans did not persist");
  const script = mod.shelf.behaviors.get("midway:fetch")!;
  check(
    !matchesBehavior(script, actor) && matchesBehavior(script, buddy),
    "Incorrect behavior targets",
  );
  buddy.freeze(true);
  check(!matchesBehavior(script, buddy), "Frozen props should suspend Fetch");
  buddy.freeze(false);
  const wrapped = wrapText(script.description!, 189, 12);
  check(
    wrapped.join(" ") === script.description && wrapped.every((row) => measure(row, 12) < 190),
    "Clipped instructions",
  );
  s.choose(buddy.id);
  b.sidebar = true;
  b.open("Mods");
  yield* idle(2);
  app.ui.scroll(b.scroll(app.ui), 360);
  yield* shot("behaviors");
  info.parts = s.props.size;
  info.ok = true;
});
