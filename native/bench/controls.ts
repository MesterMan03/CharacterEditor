import { File } from "@whatever-engine/api";
import { app, info, run, type Step, idle, press, click, shot, p } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { distance } from "../../mods/editor/scripts/playground/space.ts";

run("controls", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    a = s.subject!,
    prefs = app.preferences,
    i = app.i;
  let loaded = false;
  const path = "playground/settings.json";
  File.writeAtomic(
    path,
    JSON.stringify({
      keys: {
        ragdoll: "KeyR",
        reload: "KeyR",
        wheel: "KeyQ",
        kick: "KeyU",
        crouch: "ControlRight",
      },
    }),
  )
    .then(() => prefs.read())
    .then(() => (loaded = true));
  while (!loaded) yield;
  check(
    i.label("talk") === "N" &&
      i.label("ragdoll") === "L" &&
      i.label("reload") === "R" &&
      i.label("wheel") === "Z" &&
      i.label("kick") === "U" &&
      i.label("crouch") === "Ctrl",
    "Bad legacy migration",
  );
  info.repaired = prefs.repairs;
  yield* shot("mapped");
  yield* click(526, 24);
  check(app.overlay === "settings" && app.settings.tab === "Controls", "Missing Controls button");
  yield* shot("controls");
  yield* press("Escape");
  yield* press("KeyP");
  check(g.play.active && s.player === a, "Could not possess");
  // Blur while possessed with and without solo auto-pause. The first click
  // back into the window must not move the aim or fire the equipped gun.
  const mouse = {
    dx: 93,
    dy: -17,
    left: true,
    right: false,
    middle: false,
    pressed: true,
    alt: false,
  };
  yield* press("Digit2");
  const held = s.weapons.get(a.id)!;
  for (const pause of [true, false]) {
    prefs.values.autoPause = pause;
    const time = s.seconds,
      yaw = g.play.yaw,
      rounds = held.rounds;
    for (let n = 0; n < 6; n++) yield { focused: false, keys: new Set(["KeyP", "KeyW"]) };
    check(
      g.play.active &&
        s.player === a &&
        s.authority.claims.get(a.id)?.controller === s.authority.host,
      "Focus loss released the FPS seat",
    );
    check((s.seconds === time) === pause, "Solo pause preference ignored");
    yield { mouse };
    yield { mouse: { ...mouse, pressed: false } };
    check(
      g.play.active && g.play.yaw === yaw && held.rounds === rounds,
      "Refocus click fired or turned",
    );
    yield { mouse: { ...mouse, left: false, pressed: false } };
    check(g.play.yaw !== yaw, "Mouse look did not resume");
  }
  prefs.values.autoPause = true;
  yield* press("Escape");
  check(!s.player && !g.play.active, "Escape left a stale camera");
  yield* press("F4");
  check(b.dialogs.visible, "Toolbar still locked after blur");
  yield* press("Escape");
  yield* press("KeyP");
  yield* press("Digit0");
  info.focusRecovered = true;
  const start = a.position;
  for (let n = 0; n < 21; n++) yield { keys: new Set(["ControlLeft", "KeyS"]) };
  check(
    !b.dialogs.visible &&
      !g.journal.file &&
      a.crouched &&
      distance(start, a.position) > 0.08 &&
      g.play.active,
    "Crouch + back interrupted",
  );
  info.travel = distance(start, a.position);
  yield* press("ControlRight", "KeyD");
  yield* press("ControlLeft", "KeyA");
  yield* press("ControlLeft", "KeyO");
  yield* press("ControlLeft", "KeyZ");
  yield* press("ControlLeft", "KeyY");
  yield* press("ControlLeft", "KeyF");
  yield* press("Delete");
  check(
    s.speed === 1 && !b.dialogs.visible && !b.wheel && s.actors.size === 1 && s.player === a,
    "Scene commands leaked into FPS",
  );
  yield* press("Digit1");
  const gun = s.weapons.get(a.id)!;
  gun.rounds--;
  yield* press("KeyR");
  check(gun.loading > 0 && !a.doll, "R fired ragdoll or reload did not work");
  yield* shot("reload");
  yield* press("F6");
  check(
    g.play.active && app.overlay === "settings" && s.player === a,
    "Control panel lost possession",
  );
  yield { focused: false };
  yield;
  check(
    app.overlay === "settings" && g.play.active && s.player === a,
    "Blur through Settings dropped control",
  );
  yield { p: { ...p(450, 530).p, scroll: -8 } };
  yield* click(567, 436);
  check(app.settings.binding === "reload", "Clicked wrong binding " + String(app.settings.binding));
  yield* press("F3");
  check(
    !app.settings.swap && app.settings.binding === "reload" && i.label("reload") === "R",
    "Profiler key accepted",
  );
  yield* press("KeyL");
  check(!!app.settings.swap && !a.doll && i.label("reload") === "R", "Conflict not gated");
  yield* shot("swap");
  yield* press("Escape");
  check(
    app.overlay === "settings" && !app.settings.binding && i.label("ragdoll") === "L",
    "Cancel changed binding",
  );
  yield* click(567, 436);
  yield* press("KeyL");
  yield* click(616, 240);
  check(i.label("reload") === "L" && i.label("ragdoll") === "R", "Swap not atomic");
  yield* press("F6");
  check(!String(app.overlay) && g.play.active && s.player === a, "Did not resume FPS");
  yield* idle(72);
  gun.rounds--;
  yield* press("KeyL");
  check(gun.loading > 0 && !a.doll, "Updated reload failed");
  yield* press("KeyR");
  check(!!a.doll && g.play.active, "New ragdoll key inactive");
  yield* idle(12);
  yield* press("KeyR");
  yield* idle(10);
  yield* press("Escape");
  check(!g.play.active, "Escape did not leave FPS");
  yield* press("KeyV");
  const before = s.cameras.free.yaw;
  yield { focused: false };
  yield { mouse };
  check(b.flying && s.cameras.free.yaw === before, "Focus change dropped or turned free flight");
  const pos = s.cameras.free.at;
  for (let n = 0; n < 12; n++) yield { keys: new Set(["ControlRight", "KeyS"]) };
  check(
    !b.dialogs.visible && b.flying && distance(pos, s.cameras.free.at) > 0.05,
    "Save during precision flight",
  );
  yield* press("KeyV");
  yield { keys: new Set(["ControlLeft", "KeyS"]), p: { ...p(700, 300).p, secondary: true } };
  check(!b.dialogs.visible, "Save during mouse look");
  yield;
  yield* press("ControlLeft", "KeyS");
  check(b.dialogs.visible, "Pointer save shortcut missing");
  yield* press("Escape");
  yield* press("F4");
  check(b.dialogs.visible, "Search missing");
  yield* press("Escape");
  loaded = false;
  prefs
    .save()
    .then(() => File.read(path))
    .then((raw) => {
      const saved = JSON.parse(raw);
      info.saved = saved.keys;
      loaded = true;
    });
  while (!loaded) yield;
  check((info.saved as typeof prefs.keys).reload === "KeyL", "Rebind not saved");
  info.ok = true;
});
