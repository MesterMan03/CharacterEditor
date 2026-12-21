import { BuiltInComponents as C, Physics, Scene, type Entity } from "@whatever-engine/api";
import type { Placement, Stage } from "@mods/playground";
import { P, clamp, pose, zero, type Point3, type Ray, type JointPose } from "./space.ts";
import { Actor, propLayer } from "./actor.ts";
import { Thing, type Options, type PropView } from "./prop.ts";
import { Cameras, type Lens } from "./camera.ts";
import { Environment, Shadows, studio } from "./stage.ts";
import { type Closet, type Asset } from "./closet.ts";
import { Authority } from "./authority.ts";
import { type Content, type Entry } from "./content.ts";
import { check } from "./rules.ts";
import type { Preferences } from "./preferences.ts";
import type { Controls } from "./input.ts";
import type { Attachment } from "@mods/playground";

export type Object3D = Actor | Thing;
export type ReviewView = {
  props: Map<string, PropView>;
  actors: Set<string>;
  player?: string;
  limb?: string;
  arms?: JointPose;
  scope?: boolean;
};
export type Hit = {
  object?: Object3D;
  anchor?: Attachment;
  at: Point3;
  normal: Point3;
  distance: number;
  surface: boolean;
};
export const fallback = { ...studio, ref: "studio", provider: "" };
export type Services = { assets: Closet; prefs: Preferences; mod: Content };
export class Room {
  readonly authority = new Authority();
  readonly actors = new Map<string, Actor>();
  readonly props = new Map<string, Thing>();
  readonly objects = new Map<string, Object3D>();
  readonly world = Scene.createEntity().setComponent(new Physics.World({ substeps: 2 }));
  readonly physics = Physics.world(this.world);
  readonly cameras: Cameras;
  readonly env: Environment;
  private readonly shadows = new Shadows();
  readonly prefs: Preferences;
  readonly assets: Closet;
  readonly mod: Content;
  private ground: Entity;
  private scale = -1;
  private lastGravity = "";
  private ids = new Map<string, string>();
  private active = true;
  private loading = false;
  stage: Entry<Stage> = fallback;
  speed = 1;
  paused = false;
  step = false;
  gravity: Point3 = [0, -9.81, 0];
  seconds = 0;
  selected = "";
  possessed = "";
  alive = true;
  onscreen = true;
  get selection() {
    return this.objects.get(this.selected);
  }
  get player() {
    return this.actors.get(this.possessed);
  }
  get subject() {
    return this.actors.get(this.selected) ?? this.player ?? this.actors.values().next().value;
  }
  get dt() {
    return this.scale;
  }
  constructor(
    services: Services,
    readonly preview = false,
  ) {
    this.prefs = services.prefs;
    this.assets = services.assets;
    this.mod = services.mod;
    this.env = new Environment(this.prefs, preview);
    this.cameras = new Cameras(this.prefs);
    this.ground = Scene.createEntity().setComponent(new C.Transform({ position: [0, -0.2, 0] }));
    this.setStage(this.mod.shelf.stages.get("stunts:studio") ?? fallback, false);
    this.cameras.show(true);
  }
  setStage(stage: Entry<Stage>, add = true) {
    this.stage = stage;
    this.env.definition = stage;
    this.env.refresh();
    const m = (stage.size ?? 64) * 2;
    this.ground.setComponent(
      new Physics.Collider({
        world: this.world,
        body: null,
        shape: Physics.Shape.box({ size: [m, 0.4, m] }),
        friction: 0.73,
        rapier: { collisionGroups: { memberships: propLayer, filter: 0xffffffff } },
      }),
    );
    if (add) this.layout(stage.objects);
  }
  layout(rows?: Placement[]) {
    for (const p of rows ?? []) {
      if (this.mod.shelf.props.has(p.prop)) this.spawn(p.prop, p.at, p.angles, { fixed: p.fixed });
    }
  }
  resolve = (id: string, bone?: string): JointPose | undefined =>
    this.objects.get(id)?.socket(bone);
  register(o: Object3D, owner = this.authority.host) {
    this.objects.set(o.id, o);
    this.authority.claim(o.id, { owner, public: o.kind === "prop" });
    for (const e of o.entities()) this.ids.set(e.id, o.id);
    if (!this.onscreen) o.show(false);
  }
  protected exchange(previous: Actor, next: Actor) {
    for (const [id, v] of this.ids) if (v === previous.id) this.ids.delete(id);
    if (!this.onscreen) next.show(false);
    this.actors.set(previous.id, next);
    this.objects.set(previous.id, next);
    for (const e of next.entities()) this.ids.set(e.id, next.id);
    previous.destroy();
  }
  actor(
    a: Asset,
    at: Point3 = [0, a.costume.model.ground + 0.004, 0],
    id = this.authority.id("actor"),
    owner?: string,
  ) {
    check(!this.objects.has(id), "Duplicate object ID");
    const taken = new Set([...this.actors.values()].map((v) => v.layer));
    let layer = 2;
    while (taken.has(layer)) layer *= 2;
    check(layer < 1 << 28, "Too many active characters");
    const o = new Actor(this, id, a, at, layer);
    this.actors.set(id, o);
    this.register(o, owner);
    return o;
  }
  spawn(
    ref: string,
    at: Point3,
    rotation = zero(),
    options: Options = {},
    id = this.authority.id("prop"),
    owner?: string,
    savedDefinition?: Entry<import("@mods/playground").Prop>,
  ) {
    const definition = this.mod.shelf.props.get(ref) ?? savedDefinition;
    check(definition, "Missing prop " + ref);
    check(!this.objects.has(id), "Duplicate object ID");
    check(this.props.size < 1024, "Object limit reached");
    const o = new Thing(this, id, definition, at, rotation, options);
    this.props.set(id, o);
    this.register(o, owner);
    return o;
  }
  fromPhysics(id: string) {
    const key = this.ids.get(id);
    if (!key) {
      for (const actor of this.actors.values()) {
        if (actor.doll) for (const e of actor.doll.bodies.values()) if (e.id === id) return actor;
        if (actor.limbs.states.size)
          for (const e of actor.limbs.entities()) if (e.id === id) return actor;
      }
    }
    return key ? this.objects.get(key) : undefined;
  }
  forget(id: string) {
    const o = this.objects.get(id);
    if (!o) return;
    for (const [k, v] of this.ids) if (v === id) this.ids.delete(k);
    if (this.selected === id) this.selected = "";
    if (this.possessed === id) this.possessed = "";
    o.destroy();
    this.actors.delete(id);
    this.props.delete(id);
    this.objects.delete(id);
    this.authority.forget(id);
  }
  clear() {
    for (const o of this.objects.values()) this.forget(o.id);
  }
  show(on: boolean, simulate = on) {
    this.active = simulate;
    this.onscreen = on;
    this.cameras.show(on);
    this.env.show(on);
    if (!on) this.shadows.render();
    for (const o of this.objects.values()) o.show(on && o.visible);
    this.assets.flush();
    this.clock(0);
  }
  hold(paused: boolean) {
    if (this.loading === paused) return;
    this.loading = paused;
    this.clock(0);
  }
  clock(dt: number) {
    const speed = this.active && !this.loading ? (this.step ? 1 : this.paused ? 0 : this.speed) : 0;
    this.step = false;
    const gravity = this.gravity.join();
    if (this.scale !== speed || gravity !== this.lastGravity) {
      this.world.editComponent(Physics.World, (p) => {
        p.timeScale = speed;
        p.gravity = this.gravity;
      });
      this.scale = speed;
      this.lastGravity = gravity;
    }
    if (speed > 0 && dt > 0) {
      this.seconds += dt * speed;
      this.authority.tick++;
    }
    return dt * speed;
  }
  read() {
    for (const o of this.objects.values()) o.read();
  }
  animate(dt: number) {
    for (const a of this.actors.values()) {
      a.preview = undefined;
      const g = a.goal;
      const at =
        g?.mode === "look" ? (g.target ? this.objects.get(g.target)?.position : g.at) : undefined;
      a.motion.locomotion.active = a.motion.locomotion.active && !a.riding;
      a.animate(dt, at);
    }
  }
  pins(walking?: Set<string>) {
    for (const a of this.actors.values())
      if (!a.doll) a.motion.pins(this.resolve, walking?.has(a.id));
  }
  render(i: Controls, view?: Lens, own = false, review?: ReviewView) {
    this.env.refresh();
    const c = this.cameras;
    c.resize(i);
    c.update(i.dt, this.resolve, view);
    const feeds: Thing[] = [];
    for (const p of this.props.values()) {
      p.render(c, feeds.length < 4, review ? (review.props.get(p.id) ?? null) : undefined);
      if (p.feed) feeds.push(p);
    }
    // Share a scene-wide budget across visible suits. Background actors
    // and reflected-only characters use reduced and quantised strand counts.
    let count = 0;
    for (const a of this.actors.values())
      if (a.visible && c.visible(a.preview?.root.position ?? a.center, a.shape.height * 0.72))
        count++;
    const quality = this.prefs.values.quality * clamp(Math.sqrt(3 / Math.max(1, count)), 0.32, 1);
    for (const a of this.actors.values()) {
      let mirror = 0;
      for (const f of feeds)
        mirror = Math.max(
          mirror,
          f.reflected(a.preview?.root.position ?? a.center, a.shape.height * 0.83),
        );
      a.render(c, {
        visible: review ? review.actors.has(a.id) : a.visible,
        mirror,
        ownView: review ? review.player === a.id : own && this.player === a,
        limb: review?.limb,
        arms: review?.player === a.id ? review.arms : undefined,
        scope: review?.scope,
        quality,
      });
    }
    this.assets.flush();
    this.shadows.render(this.objects.values());
  }
  pick(ray: Ray, max = 170, ignore?: string): Hit {
    const hit = this.physics.castRay(ray.origin, ray.direction, {
      maxDistance: max,
      groups: { memberships: 0xffffffff, filter: propLayer },
    });
    const obj = hit && this.fromPhysics(hit.collider.id);
    let best: Hit =
      hit && (!obj || (obj.visible && obj.id !== ignore))
        ? {
            at: hit.point,
            distance: hit.distance,
            normal: hit.normal,
            object: obj ?? undefined,
            surface: true,
          }
        : {
            at: P.plus(ray.origin, ray.direction, Math.min(max, 3.8)),
            distance: max,
            normal: [0, 1, 0],
            surface: false,
          };
    for (const actor of this.actors.values()) {
      if (!actor.visible || actor.id === ignore) continue;
      const part = actor.fit.pick(ray, 1.34);
      if (part && part.distance < best.distance) best = { ...part, object: actor, surface: true };
    }
    return best;
  }
  point(o: Object3D) {
    return pose(o.position, o.rotation);
  }
  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.clear();
    this.ground.destroy();
    this.world.destroy();
    this.env.destroy();
    this.shadows.destroy();
    this.cameras.destroy();
  }
}
