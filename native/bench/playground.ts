import { Display, Engine, File, Graphics, Window } from "@whatever-engine/api";
import { StudioApp } from "../../mods/editor/scripts/playground/app.ts";
import { bodyTypes } from "../../mods/editor/scripts/character/catalog.ts";
import { example } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { type Frame } from "../../mods/editor/scripts/playground/input.ts";

const app = new StudioApp();
const info: Record<string, unknown> = {};
let revisionId = "",
  sessionId = "",
  draftBefore = "",
  revisionBytes = 0;
let phase = "init",
  ticks = 0,
  frame = 0;
Engine.on("init", () => {
  Engine.log("info", "Playground integration test");
  app.init();
  Engine.setVsync(false);
});
function change(name: string) {
  phase = name;
  ticks = 0;
  Engine.log("info", "Test phase " + name);
}
function shot(name: string) {
  Graphics.capturePng(name + ".png");
}
const saved = () => ticks > 4 && Graphics.pngStatus() === "saved";
Engine.on("tick", () => {
  ticks++;
  frame++;
  if (ticks > 1100 || frame > 6000)
    throw Error("Playground test timeout at " + phase + " " + app.message);
  const input: Frame = {
    width: Display.width,
    scale: Display.pixelRatio,
    p: null,
    focused: true,
    seconds: 1 / 60,
    keys: new Set(),
  };
  if (phase === "open") input.keys.add("KeyP");
  if (phase === "drag") {
    const pressed = ticks === 1,
      released = ticks === 7;
    input.p = {
      x: input.width / 2 - 195 + ticks * 52,
      y: ticks < 5 ? 206 : 286,
      inside: true,
      pressed,
      down: ticks < 7,
      released,
    };
  }
  if (phase === "send-editor" || phase === "live" || phase === "commit") input.keys.add("F5");
  if (phase === "punch" && ticks === 1) input.keys.add("KeyJ");
  if (phase === "kick" && ticks === 1) input.keys.add("KeyK");
  if (phase === "move") {
    input.keys.add("KeyW");
    input.keys.add("ShiftLeft");
    if (ticks === 5) input.keys.add("Space");
  }
  app.frame(input);
  const demo = app.demo,
    game = app.game,
    r = game?.room;
  if (phase === "init") {
    if (!bodyTypes.size || !app.ext.catalog.shelf.props.size) return;
    const def = bodyTypes.get("fursuit:fursuit")!;
    const opal = def.examples!.find((e) => e.id === "opal")!;
    if (demo?.job) demo.job = undefined;
    demo?.roll(example("fursuit:fursuit", opal));
    change("preview");
  } else if (phase === "preview") {
    if (!demo?.actor) return;
    info.menu = Graphics.memoryUsage();
    info.mods = [...app.ext.catalog.packs.keys()];
    change("home");
  } else if (phase === "home" && ticks === 32) {
    shot("home");
    change("capture");
  } else if (phase === "capture" && saved()) {
    app.overlay = "settings";
    app.settings.tab = "Camera";
    change("drag");
  } else if (phase === "drag" && ticks === 1) {
    info.firstValue = app.preferences.values.sensitivity;
  } else if (phase === "drag" && ticks === 6) {
    const current = app.preferences.values.sensitivity;
    info.draggedValue = current;
    if (current <= Number(info.firstValue) + 0.15)
      throw Error("Settings slider did not follow held pointer");
  } else if (phase === "drag" && ticks === 11) {
    shot("settings");
    change("close-settings");
  } else if (phase === "close-settings" && saved()) {
    app.preferences.values.sensitivity = 0.17;
    app.overlay = "";
    change("open");
  } else if (phase === "open" && app.page === "picker") {
    change("picker");
  } else if (phase === "picker" && ticks === 10) {
    shot("picker");
    change("send");
  } else if (phase === "send" && saved()) {
    app.picker.stage = "stunts:rehearsal";
    app.join(demo!.source!);
    change("loading");
  } else if (phase === "loading" && game && r) {
    info.actors = r.actors.size;
    info.props = r.props.size;
    if (r.actors.size !== 1 || r.props.size !== 3) throw Error("Did not enter the mirror room");
    if (app.assets.size !== 1) throw Error("Failed to reuse preview costume");
    change("mirror");
  } else if (phase === "mirror" && ticks === 30) {
    r!.subject!.motion.play("wave");
    shot("mirror");
    change("dance");
  } else if (phase === "dance" && saved() && ticks > 32) {
    if (![...r!.props.values()].some((p) => p.feed)) throw Error("Missing mirror view");
    shot("wave");
    change("control");
  } else if (phase === "control" && saved()) {
    const a = r!.subject!;
    a.motion.play("idle");
    a.place([0, a.shape.ground + 0.012, 0], [0, 180, 0]);
    game!.play.take(a);
    change("fps");
  } else if (phase === "fps" && ticks === 32) {
    if (!r!.player || !game!.play.active) throw Error("Possession failed");
    shot("fps");
    change("idle");
  } else if (phase === "idle" && saved()) {
    change("punch");
  } else if (phase === "punch" && ticks === 15) {
    if (!r!.player?.motion.limb()) throw Error("Punch did not animate");
    shot("punch");
    change("rest");
  } else if (phase === "rest" && ticks > 28 && saved()) {
    change("kick");
  } else if (phase === "kick" && ticks === 22) {
    if (!r!.player?.motion.limb()) throw Error("Kick did not animate");
    shot("kick");
    change("land");
  } else if (phase === "land" && ticks > 35 && saved()) {
    change("move");
  } else if (phase === "move" && ticks === 22) {
    const a = r!.player!;
    info.runningJump = a.position;
    if (a.position[1] < a.shape.ground + 0.09 || a.position[2] > -0.21)
      throw Error("Bad movement " + a.position);
    game!.play.release();
    a.place([0, a.shape.ground + 0.015, 0], [0, 0, 0]);
    shot("jump");
    change("collapse");
  } else if (phase === "collapse" && saved()) {
    r!.subject!.limp();
    change("ragdoll");
  } else if (phase === "ragdoll" && ticks === 50) {
    shot("doll");
    change("stand");
  } else if (phase === "stand" && saved()) {
    r!.subject!.recover();
    change("duplicate");
  } else if (phase === "duplicate" && ticks > 35) {
    game!.add(r!.subject!.asset, "Co-star", app.i);
    info.duo = Graphics.memoryUsage();
    change("duo");
  } else if (phase === "duo" && ticks === 12) {
    shot("cast");
    change("mount");
  } else if (phase === "mount" && saved()) {
    const [carrier, rider] = [...r!.actors.values()];
    r!.issue({ op: "mount", carrier: carrier.id, rider: rider.id, preset: "stunts:piggyback" });
    r!.cameras.free.yaw = 63;
    r!.cameras.focus([0, 1.26, 0], 1.53, 316);
    change("piggy");
  } else if (phase === "piggy" && ticks === 30) {
    info.piggy = [...r!.mounts.pairs.values()][0].links.map((l) => l.distance);
    shot("piggy");
    change("shoulders");
  } else if (phase === "shoulders" && saved()) {
    const [carrier, rider] = [...r!.actors.values()];
    r!.issue(
      { op: "unmount", id: rider.id },
      { op: "mount", carrier: carrier.id, rider: rider.id, preset: "stunts:shoulders" },
    );
    r!.cameras.free.yaw = 25;
    r!.cameras.focus([0, 1.47, 0], 1.62, 316);
    change("ride");
  } else if (phase === "ride" && ticks === 30) {
    info.shoulders = [...r!.mounts.pairs.values()][0].links.map((l) => l.distance);
    shot("shoulders");
    change("tools");
  } else if (phase === "tools" && saved()) {
    const tool = app.ext.catalog.shelf.tools.get("mischief:meteor");
    if (!tool) throw Error("Missing add-on");
    app.ext.use(tool, { at: [0, 0, 1], normal: [0, 1, 0], direction: [0, -1, 0] });
    change("meteor");
  } else if (phase === "meteor" && ticks === 28) {
    const comets = [...r!.props.values()].filter((p) => p.type === "mischief:comet");
    if (comets.length !== 6) throw Error("Add-on did not spawn six comets. Got " + comets.length);
    info.comets = comets.length;
    shot("meteor");
    change("editor");
  } else if (phase === "editor" && saved()) {
    app.edit();
    change("gallery");
  } else if (phase === "gallery" && ticks === 9) {
    shot("editor");
    change("finish");
  } else if (phase === "finish" && saved()) {
    app.resume();
    change("return");
  } else if (phase === "return" && ticks === 15) {
    if (!r || r.actors.size !== 2) throw Error("Lost cast on resume");
    if ([...r.actors.values()].some((a) => !a.visible)) throw Error("Resume hid the cast");
    shot("resume");
    change("fit-editor");
  } else if (phase === "fit-editor" && saved()) {
    app.edit();
    const def = bodyTypes.get("fursuit:fursuit")!;
    app.bench!.editor.characters.create(
      "fursuit:fursuit",
      def.examples!.find((e) => e.id === "opal")!,
    );
    change("wait-editor");
  } else if (phase === "wait-editor" && !app.bench!.editor.job && ticks > 17) {
    if (!app.bench!.editor.body) throw Error("Missing editor body");
    shot("workspace");
    change("to-game");
  } else if (phase === "to-game" && saved()) {
    change("send-editor");
  } else if (phase === "send-editor" && app.page !== "editor") {
    change("wait-game");
  } else if (phase === "wait-game" && app.page === "game" && ticks > 20) {
    if (r!.actors.size !== 3) throw Error("Editor handoff failed");
    info.draft = app.bench!.editor.name;
    shot("handoff");
    change("request-live");
  } else if (phase === "request-live" && saved()) {
    const pair = [...r!.mounts.pairs.values()][0];
    const a = r!.actors.get(pair.rider)!;
    revisionId = a.id;
    sessionId = r!.authority.session;
    draftBefore = JSON.stringify(app.bench!.editor.model.save());
    revisionBytes = Graphics.memoryUsage().bytes;
    r!.choose(a.id);
    game!.play.take(a);
    change("live");
  } else if (phase === "live" && app.page === "editor") {
    change("editing");
  } else if (phase === "editing" && !app.editing?.draft.editor.job && ticks > 17) {
    if (!app.editing || r!.onscreen) throw Error("Session draft did not hide the scene");
    const e = app.editing.draft.editor;
    if (!e.body) throw Error("Could not edit character");
    e.characters.face({ visor: 1 });
    e.customName = "Opal Live";
    change("custom");
  } else if (phase === "custom" && ticks === 16) {
    shot("live");
    change("apply");
  } else if (phase === "apply" && saved()) {
    change("commit");
  } else if (phase === "commit" && app.busy) {
    change("rebake");
  } else if (phase === "rebake" && !app.busy && ticks > 12) {
    if (app.page !== "game" || app.editing) throw Error("Failed to finish draft " + app.message);
    const a = r!.actors.get(revisionId)!;
    if (
      r!.authority.session !== sessionId ||
      !r!.onscreen ||
      r!.actors.size !== 3 ||
      !r!.mounts.find(revisionId) ||
      r!.player !== a ||
      !game!.play.active ||
      a.name !== "Opal Live" ||
      a.asset.costume.recipe.sheet?.body?.face.visor !== 1 ||
      r!.authority.claims.get(a.id)?.revision !== 1
    )
      throw Error("Live edit lost actor state");
    if (JSON.stringify(app.bench!.editor.model.save()) !== draftBefore)
      throw Error("Live editor replaced the original draft");
    info.firstRevision = {
      id: a.id,
      revision: r!.authority.claims.get(a.id)?.revision,
      deltaBytes: Graphics.memoryUsage().bytes - revisionBytes,
    };
    game!.play.release();
    change("revised");
  } else if (phase === "revised" && ticks === 24) {
    shot("revised");
    change("cancel-live");
  } else if (phase === "cancel-live" && saved()) {
    revisionBytes = Graphics.memoryUsage().bytes;
    app.editActor(revisionId);
    change("cancel");
  } else if (phase === "cancel" && !app.editing?.draft.editor.job && ticks > 17) {
    app.editing!.draft.editor.navigation!.home();
    change("cancelled");
  } else if (phase === "cancelled" && ticks === 11) {
    if (app.page !== "game" || app.editing || r!.authority.snapshot().editing.length)
      throw Error("Cancel failed");
    if (Graphics.memoryUsage().bytes !== revisionBytes) throw Error("Session editor resource leak");
    change("write");
  } else if (phase === "write" && saved()) {
    info.frames = frame;
    info.resume = Graphics.memoryUsage();
    change("done");
    File.writeAtomic("playground.json", JSON.stringify(info)).then(() => Window.close());
  }
});
