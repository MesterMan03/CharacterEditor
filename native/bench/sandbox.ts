import { Display, Engine, File, Graphics, Window } from "@whatever-engine/api";
import { StudioApp } from "../../mods/editor/scripts/playground/app.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { example } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { connections, check } from "../../mods/editor/scripts/playground/rules.ts";
import { packScene } from "../../mods/editor/scripts/playground/scene.ts";
import { readScene } from "../../mods/editor/scripts/playground/scene-format.ts";
import { distance } from "../../mods/editor/scripts/playground/space.ts";
import type { Frame } from "../../mods/editor/scripts/playground/input.ts";

const app = new StudioApp();
const info: Record<string, unknown> = {};
let phase = "init",
  ticks = 0,
  frames = 0;
function step(value: string) {
  phase = value;
  ticks = 0;
  Engine.log("info", "Sandbox · " + value);
}
const saved = () => ticks > 5 && Graphics.pngStatus() === "saved";
const shot = (name: string) => Graphics.capturePng(name + ".png");
let carrier = "",
  rider = "",
  session = "",
  light = "",
  ball = "",
  field = "",
  current = "",
  count = 0,
  readError = "";
Engine.on("init", () => {
  app.init();
  Engine.setVsync(false);
});
Engine.on("tick", () => {
  ++ticks;
  if (++frames > 3800 || ticks > 900 || readError)
    throw Error(readError || "Stalled " + phase + " " + app.message);
  const input: Frame = {
    width: Display.width,
    scale: Display.pixelRatio,
    p: null,
    focused: true,
    seconds: 1 / 60,
    keys: new Set(),
  };
  if (phase === "undo" && ticks === 1) {
    input.keys.add("ControlLeft");
    input.keys.add("KeyZ");
  }
  if (phase === "redo" && ticks === 1) {
    input.keys.add("ControlLeft");
    input.keys.add("KeyY");
  }
  if (phase === "cancel" && ticks === 1) input.keys.add("Escape");
  app.frame(input);
  const g = app.game,
    r = g?.room;
  if (phase === "init") {
    if (!bodyTypes.size || !app.ext.catalog.shelf.weapons.size) return;
    const def = bodyTypes.get("fursuit:fursuit")!;
    if (app.demo) app.demo.job = undefined;
    app.join(
      example(
        "fursuit:fursuit",
        def.examples!.find((e) => e.id === "opal")!,
      ),
    );
    step("prepare");
  } else if (phase === "prepare" && r) {
    session = r.authority.session;
    const a = r.subject!;
    carrier = a.id;
    r.issue({ op: "clone", id: carrier });
    rider = r.selected;
    r.issue({ op: "mount", carrier, rider, preset: "stunts:shoulders" });
    r.cameras.focus([0, 1.66, 0], 1.7);
    g!.sidebar = false;
    step("join");
  }
  if (!r || !g || !carrier) return;
  if (phase === "join" && ticks === 16) {
    for (const [i, kind] of connections.entries()) {
      const x = (i - 4) * 1.8,
        z = -4.5;
      const a = r.spawn("stunts:crate", [x, 2.4, z], undefined, { fixed: true });
      const b = r.spawn("stunts:ball", [x, 1.44, z]);
      r.joints.add({ kind, a: a.id, b: b.id, speed: kind === "winch" ? 0.1 : 3, length: 1.04 });
    }
    const l = r.spawn("stunts:pink", [1.37, 1.45, -1], undefined, { fixed: true, on: false });
    light = l.id;
    const p = r.spawn("stunts:plate", [1.8, 0.047, 0.5]);
    const b = r.spawn("stunts:ball", [-1.42, 0.51, 0]);
    ball = b.id;
    r.circuit.connect({
      source: p.id,
      target: l.id,
      action: "activate",
      delay: 0.22,
      event: "press",
    });
    r.activate(p);
    field = r.authority.id("field");
    r.fields.set(field, {
      id: field,
      at: b.position,
      mode: "lift",
      strength: 28,
      radius: 0.73,
      axis: [0, 1, 0],
      enabled: true,
      falloff: false,
    });
    const camera = r.cameras.add(r.authority.id("shot"));
    camera.name = "Main pair";
    camera.track = rider;
    r.cameras.add(r.authority.id("shot")).name = "Wide";
    r.cameras.use(camera.id);
    current = camera.id;
    r.state.mischief = { test: true };
    r.issue({ op: "equip", shooter: carrier, weapon: "blasters:zip" });
    r.choose(carrier);
    step("physics");
  } else if (phase === "physics" && ticks === 7) {
    check(!r.props.get(light)?.on, "Relay fired too soon");
  } else if (phase === "physics" && ticks === 38) {
    check(r.props.get(light)?.on, "No delayed output");
    check(r.props.get(ball)!.position[1] > 0.58, "Field did not lift");
    const joints = [];
    for (const { joint, spec } of r.joints.all.values()) {
      const status = joint.getComponent("core:physics_status")?.joint;
      if (!status?.active) throw Error(spec.kind + " " + JSON.stringify(status));
      const d = distance(r.props.get(spec.a)!.position, r.props.get(spec.b)!.position);
      joints.push([spec.kind, d]);
      if (!Number.isFinite(d) || d > 4) throw Error("Unstable joint " + spec.kind + " " + d);
    }
    info.joints = joints;
    shot("active");
    count = r.props.size;
    step("add");
  } else if (phase === "add" && saved()) {
    r.issue(
      { op: "spawn", prop: "stunts:ball", at: [1, 3.8, 1] },
      { op: "spawn", prop: "stunts:crate", at: [1, 4.7, 1] },
    );
    check(r.props.size === count + 2, "Bad spawn");
    step("undo");
  } else if (phase === "undo" && ticks === 9) {
    check(
      r.props.size === count &&
        r.mounts.pairs.size === 1 &&
        r.actors.size === 2 &&
        r.joints.all.size === 9,
      "Bad undo " + app.message,
    );
    step("redo");
  } else if (phase === "redo" && ticks === 11) {
    check(r.props.size === count + 2 && r.authority.session === session, "Bad redo " + app.message);
    let ok = false;
    try {
      r.issue(
        { op: "spawn", prop: "stunts:ball", at: [1, 6, 1] },
        { op: "spawn", prop: "missing:box", at: [1, 7, 1] },
      );
    } catch {
      ok = true;
    }
    check(ok && r.props.size === count + 2, "Failed compound action wasn't rolled back");
    g.journal.checkpoint();
    r.issue({ op: "unmount", id: rider }, { op: "remove", id: rider });
    step("rewind");
  } else if (phase === "rewind" && ticks === 16) {
    check(!r.actors.has(rider), "Remove failed");
    g.journal.rewind();
    check(r.mounts.find(rider) && r.props.get(light)?.on, "Checkpoint lost mount or light");
    r.actors.get(rider)!.motion.play("wave", 0.55, true, true);
    r.actors.get(carrier)!.motion.custom.set("mine", {
      name: "Demo",
      id: "mine",
      duration: 1,
      tracks: { head: [{ time: 0, rotation: [0, 0, 0, 1] }] },
    });
    info.bytes = g.journal.bytes;
    step("pack");
  } else if (phase === "pack" && ticks === 15) {
    const data = packScene(r, "Workshop");
    check(data.costumes.length === 1, "Costume stored more than once");
    const encoded = JSON.stringify(data);
    info.sceneSize = encoded.length;
    readScene(encoded, r.mod);
    for (const mutate of [
      () => (data.scene.actors[0].costume = 12),
      () => (data.scene.mounts[0].carrier = rider),
      () => (data.scene.props[0].options.mass = -2),
      () => (data.scene.actors[0].motion.base.speed = NaN),
      () => (data.scene.joints[0].spec.a = "invalid"),
      () => (data.scene.cameras.free.fov = 1),
    ]) {
      mutate();
      let rejected = false;
      try {
        readScene(JSON.stringify(data), r.mod);
      } catch {
        rejected = true;
      }
      check(rejected, "Invalid scene accepted");
      data.scene = JSON.parse(encoded).scene;
    }
    // Save between spawning and the next tick to reproduce an older scene
    // with an escaped prop beyond the file's normal transform range.
    const lost = r.spawn("stunts:crate", [112, -112163, 32]);
    r.circuit.connect({ source: light, target: lost.id, action: "activate" });
    step("saving");
    g.journal
      .save("Workshop")
      .then(async () => {
        if (g.journal.file !== "Workshop.json") throw Error("Save failed " + app.message);
        await File.writeAtomic("playground/scenes/Bad.json", '{"format":"wrong"}');
        app.choose();
        app.openScene("Bad.json", true);
        step("bad");
      })
      .catch((e) => {
        readError = String(e);
      });
  } else if (phase === "bad" && ticks > 6 && !app.busy) {
    check(
      r.authority.session === session && r.actors.size === 2 && app.page === "picker",
      "Failed load destroyed scene",
    );
    app.openScene("Workshop.json", true);
    step("cancel");
  } else if (phase === "cancel" && ticks === 3) {
    check(
      !app.busy && !app.game?.room.onscreen && r.authority.session === session,
      "Cancel destroyed scene",
    );
    app.openScene("Workshop.json", true);
    step("loading");
  } else if (phase === "loading" && !app.busy && ticks > 12) {
    check(
      app.page === "game" && r.authority.session !== session,
      "Could not reopen " + app.message,
    );
    check(
      r.actors.get(rider)?.motion.state.overlay?.id === "wave" &&
        r.actors.get(carrier)?.motion.custom.has("mine"),
      "Animation not restored",
    );
    check(
      r.actors.size === 2 &&
        r.props.size === count + 2 &&
        r.mounts.find(rider)?.carrier === carrier,
      "Lost entities or mount",
    );
    check(
      r.joints.all.size === 9 && r.circuit.wires.size === 1 && r.fields.has(field),
      "Lost contraption",
    );
    check(
      r.cameras.shots.length === 2 && r.cameras.current === current && r.state.mischief.test,
      "Lost cameras or pack data",
    );
    check(r.weapons.get(carrier)?.ref === "blasters:zip", "Weapon lost");
    check(
      !r.authority.snapshot().editing.length && r.authority.session !== session && !r.possessed,
      "Stale network state",
    );
    info.actors = r.actors.size;
    info.props = r.props.size;
    const fresh = r.cameras.add(r.authority.id("shot"));
    check(r.cameras.shots.filter((c) => c.id === fresh.id).length === 1, "Duplicate restored ID");
    step("load");
  } else if (phase === "load" && ticks === 34) {
    shot("loaded");
    step("finish");
  } else if (phase === "finish" && saved()) {
    info.frames = frames;
    info.usage = Graphics.memoryUsage();
    step("done");
    File.writeAtomic("sandbox.json", JSON.stringify(info)).then(() => Window.close());
  }
});
