import { app, idle, info, run, click, p, press, shot, type, type Step } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { propAt } from "../../mods/editor/scripts/playground/fps-placement.ts";
import { distance, P } from "../../mods/editor/scripts/playground/space.ts";
import { Preferences } from "../../mods/editor/scripts/playground/preferences.ts";
import { Belt } from "../../mods/editor/scripts/playground/fps-items.ts";

const mouse = (alt = false) => ({
  mouse: { dx: 0, dy: 0, left: !alt, right: alt, pressed: !alt, alt, middle: false },
});
run("inventory", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!,
    bar = g.play.belt,
    bag = g.inventory,
    center = app.i.width / 2;
  g.play.take(a);
  g.play.yaw = 0;
  check(
    bar.slots.length === 9 && bar.at(8)?.op === "gravity" && bar.at(7)?.ref === "blasters:rocket",
    "Bad defaults " + bar.slots,
  );
  info.defaults = bar.slots.slice();
  yield* press("Digit7");
  yield* shot("bar");
  yield* press("KeyI");
  check(bag.open && g.play.active, "Inventory failed to open");
  yield* shot("items");
  yield* press("Digit9");
  yield* click(center - 202, 74);
  yield* type("rubber ball");
  check(bag.typing && bag.query === "rubber ball", "Search failed " + bag.query);
  yield* click(center - 385, 178);
  check(bar.at(9)?.ref === "stunts:ball", "Click to assign failed " + bar.slots);
  bar.options.fixed = "Fixed";
  bar.options.scale = 1.5;
  bar.options.paint = true;
  bar.options.color = "#92e9ff";
  yield* shot("place");
  yield* press("KeyI");
  check(!bag.open && g.play.active && !s.weapons.get(a.id), "Failed to put away previous item");
  g.play.pitch = -30;
  yield* idle(12);
  check(bag.preview.visible === 1 && !s.props.size, "No preview or early placement");
  yield mouse(true);
  yield;
  check(bar.options.yaw === s.prefs.values.snapAngle, "Right click rotation");
  yield* shot("ghost");
  const expected = propAt(
    s.mod.shelf.props.get("stunts:ball")!,
    g.play.contact!.aim,
    bar.options,
    false,
  );
  yield mouse();
  yield;
  const toy = [...s.props.values()][0];
  check(
    toy?.frozen &&
      toy.color === bar.options.color &&
      distance(expected.at, toy.position) < 0.001 &&
      distance(expected.options.size!, toy.size) < 0.001,
    "Preview mismatch " + app.message,
  );
  info.position = toy.position;
  yield* press("Digit0");
  check(!bag.preview.visible, "Ghost leaked into empty hands");
  s.forget(toy.id);
  g.play.pitch = 0;
  yield* idle(12);
  const at = P.plus(s.cameras.active.at, s.cameras.direction, 2);
  const box = s.spawn("stunts:block", at, undefined, { gravity: 0, fixed: false });
  yield* idle(10);
  yield* press("KeyE");
  check(!g.play.grab.current, "E still grabs props");
  yield* press("Digit8");
  yield* idle(14);
  yield mouse();
  yield;
  check(g.play.grab.current, "Gravity Gun missed " + app.message);
  yield* shot("lift");
  yield mouse(true);
  yield;
  check(!g.play.grab.current, "Drop failed");
  box.place(at);
  yield* idle(14);
  yield mouse();
  yield* idle(14);
  yield mouse();
  yield* idle(4);
  check(!g.play.grab.current && P.length(box.velocity) > 4, "Launch failed");
  info.launch = P.length(box.velocity);
  s.forget(box.id);
  const lamp = s.spawn("stunts:light", at, undefined, { fixed: true });
  const was = lamp.on;
  yield* idle(5);
  yield* press("KeyE");
  check(lamp.on !== was && !g.play.grab.current, "Interaction failed");
  s.forget(lamp.id);
  bar.assign(2, "mod/mischief:pop");
  yield* idle(5);
  yield* shot("mod-item");
  const plan = [...bar.items.values()].find((x) => x.op === "build")!;
  bar.assign(3, plan.id);
  yield* idle(8);
  const parts = s.mod.shelf.blueprints.get(plan.ref!)!.parts.length;
  check(Number(bag.preview.visible) === parts && parts > 0, "Incomplete plan");
  info.parts = parts;
  yield* shot("plan");
  yield* press("Digit1");
  bar.assign(1, "weapon/blasters:rocket");
  yield* idle(4);
  check(
    s.weapons.get(a.id)?.ref === "blasters:rocket" && bar.at(7)?.ref === "blasters:zip",
    "Remapped weapon missing",
  );
  let done = false;
  const fresh = new Preferences(s.mod);
  s.prefs
    .save()
    .then(() => fresh.read())
    .then(() => (done = true));
  while (!done) yield;
  check(new Belt(fresh).slots.join() === bar.slots.join(), "Hotbar did not persist");
  info.saved = bar.slots;
  yield* press("Escape");
  check(!g.play.active && !bag.open && !bag.preview.visible, "Stale FPS state");
  s.paused = true;
  s.cameras.free.yaw = 0;
  s.cameras.free.pitch = -26;
  s.cameras.focus([0, 0.2, 0], 4, g.tools.width);
  g.tools.arm("field", true);
  yield* idle(5);
  const x = center + 210;
  yield p(x, 398);
  for (let n = 0; n < 6; n++) yield p(x, 398);
  yield* shot("field-guide");
  yield* click(x, 398);
  yield* idle(4);
  const field = [...s.fields.values()][0];
  check(field?.mode === "vortex" && field.radius === 3.5, "Field not created");
  s.spawn("stunts:ball", P.plus(field.at, [1, 0.45, 0]));
  yield* idle(3);
  yield* shot("vortex");
  app.settings.tab = "Display";
  g.nav.settings();
  yield* idle(3);
  yield* shot("display");
  yield* click(app.i.width / 2 + 131, 218);
  yield* idle(14);
  check(s.prefs.values.borderless, "Failed to go borderless");
  info.borderlessWidth = app.i.width;
  yield* click(app.i.width / 2 - 131, 218);
  yield* idle(14);
  check(!s.prefs.values.borderless, "Failed to return to window");
  yield* press("Escape");
});
