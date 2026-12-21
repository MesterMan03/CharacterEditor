import { Graphics } from "@whatever-engine/api";
import {
  app,
  info,
  run,
  type Step,
  idle,
  p,
  press,
  click,
  type as enterText,
  shot,
  at,
  tick,
} from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import { captureAssembly, stamp } from "../../mods/editor/scripts/playground/assembly.ts";
import { pageNames } from "../../mods/editor/scripts/playground/toolbox.ts";
import { distance, type Point3 } from "../../mods/editor/scripts/playground/space.ts";

run("workshop", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    c = s.cameras,
    b = g.tools,
    j = g.journal;

  yield* shot("toolbar");
  yield* click(24, 118);
  check(String(b.page) === "Play", "Play page missing");
  yield* click(24, 161);
  check(String(b.page) === "Multiplayer", "Multiplayer page missing");
  yield* click(24, 209);
  check(b.page === "Physics", "Rail failed");
  yield* click(114, 132);
  check(b.tool === "grab", "Grab button failed");
  yield* shot("physics");
  yield* press("Tab");
  check(!g.sidebar, "Tab did not hide");
  yield* click(33, 81);
  check(g.sidebar, "Restore sidebar button failed");
  yield* press("F4");
  check(b.dialogs.visible, "No picker");
  yield* enterText("standing mirror");
  yield* shot("catalog");
  yield* press("Enter");
  check(String(b.active.id) === "prop-stunts:mirror", "Search did not select a mirror");
  s.paused = true;
  c.free.at = [0, 3.8, 7.9];
  c.free.pitch = -18;
  c.free.yaw = 0;
  c.free.fov = 52;
  yield* idle(3);
  yield p(...at([2, 0, -1]));
  yield* shot("build");
  const old = s.props.size;
  yield* click(...at([2, 0, -1]));
  check(s.props.size === old + 1, "Could not place prop " + app.message);
  const mirror = s.props.get(s.selected)!;
  check(mirror?.device === "mirror" && mirror.feed, "No reflection after placing");
  yield* press("Escape");
  const go = (id: string) => b.arm(id, true);
  go("prop-stunts:block");
  yield* click(...at([0.96, 0, 1.3]));
  const a = s.props.get(s.selected)!;
  yield* click(...at([2.4, 0, 1.3]));
  const d = s.props.get(s.selected)!;
  check(d !== a && a.type === "stunts:block", "No blocks");
  go("move");
  const [x, y] = at(d.position),
    origin = [...d.position] as Point3;
  yield p(x, y, true, true);
  yield p(x + 30, y, true);
  yield p(x + 58, y, true);
  yield p(x + 58, y, false, false, true);
  yield;
  check(distance(d.position, origin) > 0.1, "Draggable transform failed");
  go("link");
  yield* click(...at(a.position));
  yield* click(...at(d.position));
  check(s.joints.all.size === 1, "No joint " + app.message);
  go("wire");
  yield* click(...at(a.position));
  yield* click(...at(d.position));
  check(s.circuit.wires.size === 1, "No signal");
  yield* shot("wiring");
  s.choose(a.id);
  s.choose(d.id, true);
  yield* press("ControlLeft", "KeyD");
  check(
    s.selectionGroup().length === 2 &&
      Number(s.joints.all.size) === 2 &&
      Number(s.circuit.wires.size) === 2,
    "Duplicate didn't preserve group",
  );
  const stampData = captureAssembly(s);
  stamp(s, stampData, [2, 2, -1], 90);
  check(
    Number(s.joints.all.size) === 3 && Number(s.circuit.wires.size) === 3,
    "Assembly lost links",
  );
  yield* press("ControlLeft", "KeyZ");
  check(Number(s.joints.all.size) === 2, "Undo assembly");
  yield* press("KeyB");
  yield* press("KeyB");
  check(c.shots.length === 2, "Could not place cameras");
  yield* press("KeyC");
  check(c.current === c.shots[0].id, "Could not switch camera");
  yield* press("KeyG");
  check(!c.current, "Could not leave camera");
  yield* press("KeyZ");
  yield { ...p(c.center, 224), keys: new Set(["KeyZ"]) };
  yield* idle(2);
  check(String(b.active.id) === "select", "Wheel did not select");
  yield* press("F9");
  yield* idle(5);
  check(Graphics.pngStatus() === "saved", "Photo failed");
  yield* press("ControlLeft", "KeyS");
  yield* enterText("Workshop");
  check(b.dialogs.text === "Workshop", "Text input failed");
  yield* shot("save");
  yield* press("Enter");
  while (j.saving) yield;
  check(j.file === "Workshop.json", "Scene save failed " + app.message);
  const file = packScene(s);
  readScene(JSON.stringify(file), s.mod);
  yield* press("Escape");
  check(b.dialogs.visible, "Pause menu did not open");
  yield* press("Escape");
  check(!b.dialogs.visible, "Pause menu did not close");
  yield* press("Digit2");
  check(String(b.active.id) === "grab", "Hotbar binding");
  const saved = s.props.get(a.id)!;
  const prev = [...saved.position] as Point3;
  const [gx, gy] = at(prev);
  yield p(gx, gy, true, true);
  yield p(gx, gy - 40, true);
  check(g.grab.current, "Grab did not start");
  yield { ...p(gx, gy - 62, true), keys: new Set(["Space"]) };
  yield;
  check(!g.grab.current, "Grab did not release");
  info.tools = b.tools.size;
  info.frames = tick;
  info.links = s.joints.all.size;
  info.usage = Graphics.memoryUsage();
  info.shots = c.shots.length;
  info.pages = pageNames.filter((k) => b.panels.has(k));
  for (const k of pageNames)
    if (b.panels.has(k)) {
      b.open(k);
      yield* shot("page-" + k);
    }
});
