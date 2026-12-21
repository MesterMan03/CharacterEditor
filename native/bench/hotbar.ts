import { app, info, run, type Step, idle, press, shot, click } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { hotbars, hotkeys, restoreSlots } from "../../mods/editor/scripts/playground/hotbar.ts";
import { Preferences } from "../../mods/editor/scripts/playground/preferences.ts";
run("hotbar", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    p = s.prefs,
    a = s.subject!;
  check(b.row === 0 && b.slots.length === 10 && !p.values.stacked, "Bad defaults");
  for (const row of hotbars) for (const t of row) check(b.tools.has(t), "Missing tool " + t);
  check(
    restoreSlots(["grab", null, undefined, "pick", {}, "invalid/name", "ragdoll"])[6] === "ragdoll",
    "Shifted assignments",
  );
  yield* shot("single");
  yield* press("Digit0");
  check(b.tool === "use", "0 isn't the tenth tool");
  yield* press("BracketRight");
  yield* press("Digit0");
  check(String(b.tool) === "unlink", "Wrong row for 0");
  yield* press("KeyU");
  yield* shot("all");
  check(p.values.stacked, "Did not expand");
  yield { p: { x: 570, y: 684, inside: true, scroll: -1 } };
  yield;
  check(Number(b.row) === 2, "Scroll failed");
  yield* press("Digit5");
  check(String(b.tool) === "limp", "Row C slot five");
  yield* press("ControlLeft", "Digit0");
  check(b.dialogs.visible, "Remap missing");
  yield* shot("assign");
  yield* press("Enter");
  check(b.slots[9] === "limp", "Bad remap " + b.slots[9]);
  yield* press("BracketRight");
  yield* press("Digit2");
  check(String(b.tool) === "gun-blasters:soda", "Mod tool missing");
  yield* press("KeyU");
  yield* idle(3);
  yield* click(379, 684);
  check(p.values.stacked, "Expand button");
  yield* click(422, 544);
  check(
    Number(b.row) === 0 && String(b.tool) === "select",
    "Click inactive row " + b.row + " " + b.tool,
  );
  yield { keys: new Set(["KeyZ"]) };
  for (let k = 0; k < 12; k++)
    yield { keys: new Set(["KeyZ"]), p: { x: 480, y: 225, inside: true, scroll: k === 2 ? 1 : 0 } };
  check(b.wheel && Number(b.row) === 3, "Radial scroll");
  yield { p: { x: 480, y: 225, inside: true } };
  check(!b.wheel && String(b.tool) === "gun-blasters:zip", "Wheel select " + b.tool);
  let ok = false;
  const q = new Preferences(s.mod);
  p.save()
    .then(() => q.read())
    .then(() => (ok = true));
  while (!ok) yield;
  check(q.slots[29] === "limp" && q.values.row === 3 && q.values.stacked, "Rows did not persist");
  b.showRow(2);
  b.resetRow();
  check(String(b.slots[9]) === "possess", "Row reset");
  g.play.take(a);
  yield* press("Digit2");
  check(s.weapons.get(a.id)?.ref === "blasters:soda", "FPS slot");
  yield* press("Digit0");
  check(!s.weapons.get(a.id) && Number(b.row) === 2, "FPS holster");
  info.slots = hotkeys.length * hotbars.length;
  info.saved = q.slots[29];
});
