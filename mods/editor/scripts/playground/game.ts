import { Inventory } from "./inventory.ts";
import { multiplayerTools } from "./multiplayer-tools.ts";
import { Multiplayer } from "./multiplayer.ts";
import { invitations } from "./network-tools.ts";
import { hotkeys } from "./hotbar.ts";
import { Party } from "./party.ts";
import { Graphics, Window } from "@whatever-engine/api";
import { type Services } from "./room.ts";
import { Takes } from "./takes.ts";
import { Journal } from "./journal.ts";
import { Session } from "./session.ts";
import { Play, direct } from "./play.ts";
import { Grab } from "./grip.ts";
import { Toolbox } from "./toolbox.ts";
import { Guides } from "./guides.ts";
import { sidebar, firstPerson, stats, readouts, open, pauseMenu, save, step } from "./dock.ts";
import { playTools } from "./play-tools.ts";
import { cameraTools } from "./camera-tools.ts";
import { sceneTools } from "./scene-tools.ts";
import { mountTools } from "./mount-tools.ts";
import { poseTools } from "./pose-tools.ts";
import { motionTools } from "./motion-tools.ts";
import { takeTools } from "./take-tools.ts";
import { castTools } from "./cast-tools.ts";
import { physicsTools } from "./physics-tools.ts";
import { buildTools } from "./build-tools.ts";
import { wiringTools } from "./wiring-tools.ts";
import { Effects } from "./effects.ts";
import { type Extensions } from "./extensions.ts";
import { type Actor } from "./actor.ts";
import { type Asset } from "./closet.ts";
import { type Controls } from "./input.ts";
import { type UI } from "./ui.ts";
import { P, zero, type Point3 } from "./space.ts";

export type Navigation = {
  steam: import("./steam.ts").SteamAccess;
  home: () => void;
  add: () => void;
  settings: () => void;
  controls: () => void;
  gamepad: () => void;
  mods: () => void;
  editor: () => void;
  editActor: (id: string) => void;
  openScene: (file: string) => void;
  report: (message: string) => void;
};
export class Game {
  readonly room: Session;
  readonly play: Play;
  readonly inventory: Inventory;
  readonly party: Party;
  readonly net: Multiplayer;
  private blurred = false;
  readonly takes: Takes;
  get takingPhoto() {
    return this.photo;
  }
  readonly journal: Journal;
  readonly effects = new Effects();
  readonly grab: Grab;
  readonly tools: Toolbox;
  private photo = false;
  private photoSerial = 0;
  private reportPhoto = "";
  private rate = 0;
  private slow = 1;
  suppressUI = false;
  get clean() {
    return this.tools.clean;
  }
  set clean(v: boolean) {
    this.tools.clean = v;
  }
  get sidebar() {
    return this.tools.sidebar;
  }
  set sidebar(v: boolean) {
    this.tools.sidebar = v;
  }
  constructor(
    services: Services,
    readonly extensions: Extensions,
    readonly nav: Navigation,
  ) {
    this.room = new Session(services, extensions, nav.report);
    this.play = new Play(this.room);
    this.inventory = new Inventory(this.play.belt);
    this.party = new Party(this);
    this.net = new Multiplayer(this);
    this.takes = new Takes(this);
    this.grab = new Grab(this.room);
    this.journal = new Journal(this.room, () => {
      this.tools.reset();
      this.play.release();
      this.takes.exit(false);
      this.effects.hide();
    });
    const tools = (this.tools = new Toolbox(this));
    castTools(tools);
    physicsTools(tools);
    buildTools(tools);
    wiringTools(tools);
    cameraTools(tools);
    playTools(tools);
    multiplayerTools(tools);
    sceneTools(tools);
    mountTools(tools);
    poseTools(tools);
    motionTools(tools);
    takeTools(tools);
    tools.refresh();
  }
  add(asset: Asset, name: string, i: Controls) {
    const r = this.room,
      n = r.actors.size;
    const ground = asset.costume.model.ground + 0.014;
    const spot: Point3 = n ? this.nextTo(ground) : [0, ground, 0];
    let a: Actor;
    const insert = () => {
      a = r.actor(asset, spot);
      a.name = name;
      r.choose(a.id);
      r.cameras.resize(i);
      if (!n) this.frame(a);
    };
    if (n) this.room.edit("add character", insert);
    else insert();
    return a!;
  }
  nextTo(ground: number): Point3 {
    const r = this.room,
      p = r.selection?.position ?? zero();
    const around = [p[0], 0, p[2]] as Point3;
    for (let n = 0; n < 40; n++) {
      const d = (1 + Math.floor(n / 8)) * 1.36,
        k = (n * Math.PI) / 4;
      const at = P.plus(around, [Math.cos(k) * d, ground, Math.sin(k) * d]);
      if ([...r.actors.values()].every((o) => P.length(P.minus(at, o.position)) > 1.14)) return at;
    }
    return [p[0] + 1.4, ground, p[2]];
  }
  frame(o: Actor) {
    const c = this.room.cameras;
    c.free.pitch = -7;
    c.free.fov = this.room.prefs.values.flyFov;
    c.focus(o.position, o.shape.height * 0.55, this.tools.width);
  }
  show(on: boolean, editing = false, hosting = false) {
    if (this.net.show(on)) return;
    if (!on) {
      this.inventory.preview.clear();
      if (this.inventory.open) this.inventory.close(false);
      this.takes.exit(false);
      this.effects.hide();
      this.tools.interrupt();
      this.tools.dialogs.close();
      if (editing) this.play.suspend();
      else {
        this.play.release();
        if (!hosting) this.party.close();
      }
    }
    this.room.show(on, editing || hosting);
    if (!on) Window.setInputMode("pointer");
  }
  background(i: Controls, pumped = false) {
    if (!pumped && this.net.step(i)) return;
    const r = this.room;
    if (!r.shared) return;
    const dt = r.clock(i.dt);
    r.read();
    r.pre(dt);
    this.party.step(i, dt, true);
    direct(r, dt, r.possessed);
    r.post(dt);
    this.party.solve(dt);
    if (this.net.host) {
      r.weapons.pose(undefined, this.party.viewFor);
      this.net.host.push(i.dt);
    }
    if (!r.onscreen && !r.shared) r.show(false);
  }
  capture() {
    this.photo = true;
  }
  private input(i: Controls) {
    const t = this.tools,
      s = this.room,
      c = s.cameras,
      j = this.journal;
    if (t.wheel) return;
    const shortcut = this.play.active ? undefined : i.shortcut(t.flying);
    if (shortcut) {
      if (!i.tap(shortcut)) return;
      switch (shortcut) {
        case "undo":
          j.undo(i.shift);
          break;
        case "redo":
          j.undo(true);
          break;
        case "save":
          save(t, i.shift);
          break;
        case "open":
          open(t);
          break;
        case "duplicate":
          t.duplicateGroup?.();
          break;
        case "selectAll":
          s.multi.clear();
          for (const id of s.objects.keys()) s.multi.add(id);
          s.selected ||= s.multi.values().next().value ?? "";
          break;
        case "find":
          t.search();
          break;
      }
      return;
    }
    // Crouch and precision flight take precedence over scene and time controls.
    // Play.input still receives movement, jumping, interaction and weapon input.
    if (
      i.ctrl &&
      (this.play.active || t.flying || i.right || i.captured) &&
      !i.edge("Escape") &&
      !i.tap("tools")
    ) {
      if (!this.play.active && i.tap("reload") && t.tool.startsWith("gun-"))
        s.issue({ op: "reload" });
      return;
    }
    if (i.tap("record")) this.takes.record();
    if (i.tap("replay")) {
      this.takes.watch();
      return;
    }
    if (i.tap("photo")) this.capture();
    if (i.tap("hide")) this.clean = !this.clean;
    if (i.tap("edit") && (s.player || s.subject)) {
      this.nav.editActor((s.player ?? s.subject)!.id);
      return;
    }
    if (i.tap("pause")) s.paused = !s.paused;
    if (i.tap("step")) step(t);
    if (i.tap("slow")) {
      if (s.speed <= 0.25) s.speed = this.slow;
      else {
        this.slow = s.speed;
        s.speed = 0.2;
      }
    }
    if (this.play.active) {
      if (i.tap("tools") || i.edge("Escape") || i.tap("free") || i.tap("possess") || i.tap("fly")) {
        this.play.release();
        if (i.tap("free")) this.party.free();
        if (i.tap("tools")) {
          t.clean = false;
          t.sidebar = true;
        }
        if (i.tap("fly")) t.fly(true);
      }
      return;
    }
    if (i.edge("Escape")) {
      if (t.flying) t.fly(false);
      else if (t.clean) t.clean = false;
      else if (t.tool !== "select") t.arm("select");
      else pauseMenu(t);
      return;
    }
    if (i.tap("tools")) {
      if (t.flying) {
        t.fly(false);
        this.sidebar = true;
      } else this.sidebar = !this.sidebar;
      t.clean = false;
    }
    if (i.tap("possess") && s.subject) {
      t.interrupt();
      this.play.take(s.subject);
      return;
    }
    if (i.tap("fly")) t.fly(!t.flying);
    if (i.tap("free")) {
      t.fly(false);
      this.party.free();
      c.use();
    }
    if (i.tap("release") && s.subject && s.mounts.related(s.subject.id).length)
      s.issue({ op: "unmount", id: s.subject.id });
    if (i.tap("ragdoll") && s.subject)
      s.issue({ op: s.subject.doll ? "recover" : "ragdoll", id: s.subject.id });
    if (i.tap("focus")) t.frame();
    if (i.tap("camera")) {
      s.edit("add camera", () => c.add(s.authority.id("shot")));
      s.report("Placed " + c.shots.at(-1)!.name + "  ·  " + i.label("cycle") + " to switch");
    }
    if (i.tap("cycle")) {
      t.fly(false);
      c.cycle(i.shift ? -1 : 1);
    }
    if (i.tap("search")) {
      t.search();
      return;
    }
    if (i.tap("wheel")) {
      t.interrupt();
      t.wheel = true;
      return;
    }
    if (i.tap("remove")) t.remove();
    if (i.tap("reload") && t.tool.startsWith("gun-")) s.issue({ op: "reload" });
    t.rowKeys(i);
    for (let n = 0; n < hotkeys.length; n++)
      if (i.edge("Digit" + hotkeys[n])) {
        if (i.ctrl && !t.flying && !i.right && !i.captured) t.configure(n);
        else t.arm(t.slots[n]);
        break;
      }
  }
  update(ui: UI, locked = false) {
    const i = ui.input,
      s = this.room,
      c = s.cameras,
      b = this.tools;
    if (this.net.step(i, ui, locked)) {
      this.savePhoto();
      return;
    }
    c.resize(i);
    b.refresh();
    // Window focus controls pointer capture, never possession or the camera.
    // The single-player auto-pause option only affects the simulation clock.
    if (!i.focused && !this.blurred) {
      this.blurred = true;
      b.cancelInput();
      if (this.play.active || b.flying) Window.setInputMode("pointer");
    } else if (this.blurred && i.focused && !locked) {
      this.blurred = false;
      if (this.inventory.open) Window.setInputMode(this.inventory.typing ? "text" : "pointer");
      else if (this.play.active) this.play.resume();
      else if (b.flying) Window.setInputMode("game");
    }
    if (this.reportPhoto) {
      s.report(this.reportPhoto);
      this.reportPhoto = "";
    }
    const autofocus = !i.focused && s.prefs.values.autoPause && !s.shared;
    this.journal.frame(i.held, locked || autofocus ? 0 : i.dt, i.pressed, i.released);
    const dialogWasOpen = b.dialogs.visible;
    const wasReviewing = !!this.takes.review;
    const ready = !locked && !dialogWasOpen && i.focused && !wasReviewing;
    const usingInventory =
      ready && (this.play.active || this.inventory.open) && this.inventory.handle(i);
    if (ready && !usingInventory) this.input(i);
    if (this.takes.review) {
      this.inventory.preview.clear();
      try {
        this.takes.update(ui, locked || !wasReviewing);
        this.savePhoto();
      } catch (e) {
        this.takes.exit();
        throw e;
      }
      return;
    }
    const modal = b.dialogs.visible || b.wheel || this.inventory.open || usingInventory;
    const block = locked || modal || autofocus;
    const hold = block && !s.shared;
    s.hold(hold);
    const dt = s.clock(hold ? 0 : i.dt);
    s.read();
    s.pre(dt);
    this.suppressUI = this.photo || b.clean;
    const live = this.play.active;
    if (!live && !this.suppressUI) {
      ui.locked = block;
      b.overlay(new Guides(ui, c, b.width));
      sidebar(b, ui);
    }
    if (!block && !live && !this.photo) b.aim(ui, dt);
    else {
      b.active.idle?.();
      b.cursor = undefined;
    }
    this.play.input(i, dt, block);
    this.party.step(i, dt, locked || modal);
    direct(s, dt, s.possessed);
    const pane = !live ? b.panels.get(b.page) : undefined;
    s.post(dt, pane?.beforeSolve);
    pane?.afterSolve?.(dt);
    const view = this.play.view(dt);
    this.party.solve(dt);
    const group = this.party.overview(i.dt, view);
    const first = group ? undefined : view;
    const belt = this.play.belt;
    this.inventory.preview.show(
      s,
      live && !block && !this.photo ? belt.tool : undefined,
      this.play.contact?.aim,
      belt.options,
      false,
    );
    s.weapons.pose(first, this.party.viewFor);
    this.net.host?.push(i.dt);
    s.render(i, group ?? first, !!first);
    this.effects.render(s);
    this.takes.sample(dt, !!first);
    this.rate += (1 / Math.max(0.001, i.dt) - this.rate) * (this.rate ? 0.08 : 1);
    if (!this.suppressUI) {
      if (live && !group) firstPerson(this, ui);
      if (!block) {
        this.party.draw(ui, view);
        if (!this.party.pending) readouts(this, ui);
      }
      this.takes.badge(ui);
      if (s.prefs.values.fps) stats(b, ui, this.rate);
    }
    if (!this.photo) this.net.voice.badge(ui);
    if (!locked) {
      if (this.inventory.open) this.inventory.draw(ui);
      else if (b.wheel) b.dial(ui);
      if (dialogWasOpen) b.dialogs.draw(ui);
      else if (!this.photo && !b.wheel && !this.inventory.open) invitations(b, ui);
    }
    this.savePhoto();
  }
  private savePhoto() {
    if (this.photo) {
      this.photo = false;
      const name = "playground/photos/shot-" + Date.now() + "-" + ++this.photoSerial + ".png";
      Graphics.capturePng(name);
      this.reportPhoto = "Captured " + name;
    }
  }
  destroy() {
    this.inventory.preview.clear();
    this.net.destroy();
    this.takes.exit(false);
    this.party.close();
    this.tools.destroy();
    this.journal.destroy();
    this.effects.destroy();
    this.room.destroy();
  }
}
