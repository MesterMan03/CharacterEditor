import { Engine, Physics } from "@whatever-engine/api";
import type { Scenario } from "@mods/playground";
import { bodyTypes } from "../character/catalog.ts";
import { rad, turn, worldPoint, type Point3 } from "./space.ts";
import { Room, type Services, fallback } from "./room.ts";
import type { Asset, Build } from "./closet.ts";
import type { Actor } from "./actor.ts";
import { surprise, type Source } from "./wardrobe.ts";
import type { Controls } from "./input.ts";
import { lens } from "./camera.ts";

export const menuWidth = (width: number) => Math.round(Math.max(352, Math.min(width * 0.414, 525)));
const defaultScene: Scenario = { id: "wave", name: "Hello there", action: "wave" };
export class Showcase {
  room: Room;
  actor?: Actor;
  scenario = defaultScene;
  job?: Build;
  age = 0;
  count = 0;
  playing = true;
  failed = "";
  private retry = 0;
  private event = 0;
  private hold = false;
  constructor(readonly service: Services) {
    this.room = new Room(service, true);
  }
  get source(): Source | undefined {
    const a = this.actor;
    if (a) return { name: a.name, file: a.asset.costume.recipe };
  }
  roll(source?: Source, scene?: Scenario) {
    if (!bodyTypes.size || this.job) return;
    const { mod, assets } = this.service;
    const all = [...mod.shelf.scenarios.values()];
    const choices = all.filter((s) => s.id !== this.scenario.id);
    const next =
      scene ??
      (!this.count ? all.find((s) => s.action === "wave") : undefined) ??
      choices[Math.floor(Math.random() * choices.length)] ??
      all[0] ??
      defaultScene;
    try {
      this.failed = "";
      const suit = source ?? surprise();
      this.job = assets.build(
        suit,
        (a) => this.cast(a, next),
        (e) => this.error(e),
      );
    } catch (e) {
      this.error(e);
    }
  }
  private error(e: unknown) {
    this.failed = String(e);
    this.retry = 4;
    Engine.log("warn", "Showcase skipped a scene: " + String(e));
  }
  private cast(asset: Asset, scenario: Scenario) {
    const r = this.room;
    const a = r.actor(asset);
    for (const o of r.objects.values()) if (o !== a) r.forget(o.id);
    this.actor = a;
    this.scenario = scenario;
    const stage = r.mod.shelf.stages.get(scenario.stage ?? "stunts:studio") ?? fallback;
    r.setStage(stage, !!scenario.stage);
    r.layout(scenario.props);
    this.age = this.event = 0;
    this.count++;
    r.gravity = scenario.action === "float" ? [0, 0.13, 0] : [0, -9.81, 0];
    const m = scenario.action;
    const clip =
      scenario.animation && r.mod.shelf.animations.has(scenario.animation)
        ? scenario.animation
        : m === "parade"
          ? "walk"
          : m === "jump" || m === "orbit" || m === "turn" || m === "fall"
            ? "idle"
            : m;
    a.motion.play(clip, 1, true);
    if (m === "float") {
      a.capsule.editComponent(Physics.RigidBody, (b) => {
        b.gravityScale = 0;
      });
      for (const p of r.props.values()) {
        Physics.body(p.body).setAngularVelocity([0.31, 0.53, 0.18]);
      }
    }
    a.root.rotation = turn(-16);
    a.yaw = -16;
    this.hold = false;
  }
  private perform(a: Actor, dt: number) {
    const event = this.scenario.action;
    const time = (this.age += dt);
    const r = this.room;
    const yaw =
      event === "turn"
        ? time * 35
        : event === "orbit"
          ? -36 + time * 8
          : -15 + Math.sin(time * 0.67) * 5;
    if (!a.doll) {
      a.root.rotation = turn(yaw);
      a.yaw = yaw;
    }
    if (event === "fall") {
      if (!this.event && time > 1.3) {
        this.event = 1;
        a.limp();
        a.impulse(
          [3.8, 4.7, 3],
          "head" in a.fit.world ? a.fit.world.head.position : undefined,
          "head",
        );
      } else if (this.event === 1 && time > 4.8) {
        a.recover([0, a.shape.ground + 0.04, 0]);
        a.motion.play("cheer");
        this.event++;
      }
    } else if (event === "jump" && time > this.event * 1.65 + 0.54) {
      this.event++;
      Physics.body(a.capsule).setLinearVelocity([0, 4.3, 0]);
      a.motion.locomotion.active = true;
    } else if (event === "kick") {
      const ball = r.props.values().next().value;
      if (ball && time > this.event * 0.83 + 0.31) {
        this.event++;
        if (this.event % 4 === 1) ball.impulse([2.31, 4.6, 3.8]);
        if (this.event % 4 === 0)
          ball.place(worldPoint(a.root, [-0.14, -a.shape.ground + ball.size[1] / 2, 0.69]));
      }
    }
    if (event === "jump") a.motion.move(dt, [0, 0, 1], 0, false, false, a.grounded());
  }
  update(i: Controls, fixed = false) {
    const { prefs } = this.service,
      r = this.room;
    const p = prefs.values;
    this.retry -= i.dt;
    if (!this.actor && !this.job && this.retry <= 0 && bodyTypes.size) this.roll();
    if (this.job?.next(this.actor ? 3.5 : 9)) this.job = undefined;
    const a = this.actor;
    const playing = !!a && this.playing && p.menu && !p.reduced && i.focused && !fixed;
    r.paused = !playing;
    const dt = r.clock(i.dt);
    r.read();
    if (a) {
      if (playing) this.perform(a, dt);
      if (playing || !this.hold) {
        if (!playing && this.age === 0) a.motion.state.base.time = 0.37;
        r.animate(dt);
        this.hold = true;
      }
      const limit = this.scenario.duration ?? p.menuDelay;
      if (playing && this.age >= (limit * p.menuDelay) / 12 && !this.job && this.retry <= 0)
        this.roll();
    }
    const height = a?.shape.height ?? 2.3;
    const fov = 36,
      focus = 360 / Math.tan(fov * rad * 0.5);
    const offset = Math.min(menuWidth(i.width) * 0.46, i.width * 0.222);
    const extra = this.scenario.action === "float" ? 0.25 : 0;
    const dist = ((height + extra) * focus) / 498;
    const x = -offset / (focus / i.fit / dist);
    const target = height * 0.46 + extra + (this.scenario.action === "jump" ? 0.15 : 0);
    const eye: Point3 = [x, target + 0.16, dist];
    r.render(i, lens(eye, 0, -Math.atan(0.16 / dist) / rad, fov));
  }
  destroy() {
    if (this.job) this.job.cancelled = true;
    this.room.destroy();
  }
}
