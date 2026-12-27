import type { Stagger } from "./stagger.ts";
import { fallLimit } from "./rules.ts";
import {
  BuiltInComponents as C,
  Physics,
  Scene,
  type Entity,
  type AnimationPose,
} from "@whatever-engine/api";
import type { Content } from "./content.ts";
import { Fitted } from "./skeleton.ts";
import { Performer } from "./motion.ts";
import { Limbs } from "./limbs.ts";
import { Contact } from "./stage.ts";
import {
  P,
  clamp,
  pose,
  turn,
  zero,
  distance,
  forward,
  yawOf,
  type JointPose,
  type Point3,
} from "./space.ts";
import { type Asset, type Closet } from "./closet.ts";
import type { Cameras } from "./camera.ts";
import type { Preferences } from "./preferences.ts";

export type Director = {
  mode: "look" | "follow" | "walk" | "patrol";
  target?: string;
  at?: Point3;
  points?: Point3[];
  step?: number;
  distance?: number;
  run?: boolean;
};
export type Appearance = {
  visible: boolean;
  mirror: number;
  ownView: boolean;
  arms?: JointPose;
  limb?: string;
  scope?: boolean;
  quality: number;
};
export type Doll = ReturnType<Fitted["rig"]["ragdoll"]>;
export type ActorSpace = {
  world: Entity;
  mod: Content;
  assets: Closet;
  prefs: Preferences;
};
export const propLayer = 1;
export class Actor {
  readonly kind = "actor";
  readonly fit: Fitted;
  // A local preview redirects the existing skin without touching the
  // collision bodies, authoritative IK, or the document history.
  preview?: Fitted;
  readonly motion: Performer;
  readonly limbs = new Limbs(this);
  readonly skin;
  readonly contact: Contact;
  readonly capsule: Entity;
  readonly size: Point3;
  readonly asset: Asset;
  readonly shape;
  readonly world: Physics.WorldHandle;
  velocity = zero();
  conveyor?: { direction: Point3; grip: number };
  root: JointPose;
  yaw = 0;
  mass = 72;
  name: string;
  behavior?: string;
  nextThink = 0;
  goal?: Director;
  lastGoal?: Point3;
  doll?: Doll;
  frozen = false;
  flying = false;
  onFloor = true;
  crouched = false;
  visible = true;
  riding = false;
  stagger?: Stagger;
  quality = 1;
  heldLimb = "";
  scoped = false;
  lastHit = "";
  private paused?: AnimationPose;
  private clipped = false;
  private recovery?: { local: AnimationPose; time: number };
  speech = 0;
  private lastBones?: AnimationPose;
  private lastLocal?: AnimationPose;
  constructor(
    readonly space: ActorSpace,
    readonly id: string,
    asset: Asset,
    at: Point3,
    readonly layer: number,
  ) {
    const c = asset.costume;
    this.shape = c.model;
    this.name = c.name;
    this.fit = new Fitted(this.shape);
    this.motion = new Performer(this.fit, space.mod);
    this.root = pose(at);
    this.fit.begin(this.fit.local, this.root);
    const r = this.shape.radius;
    this.size = [r * 2, this.shape.height, r * 2];
    this.skin = space.assets.skin(asset);
    this.contact = new Contact();
    this.world = Physics.world(space.world);
    this.capsule = Scene.createEntity();
    try {
      this.capsule
        .setComponent(new C.Transform(this.root))
        .setComponent(
          Physics.RigidBody.dynamic({
            world: space.world,
            ccd: true,
            linearDamping: 0.28,
            angularDamping: 1.9,
            lockedAxes: ["rotationX", "rotationY", "rotationZ"],
          }),
        )
        .setComponent(this.collider(false));
      this.asset = space.assets.retain(asset);
    } catch (e) {
      this.capsule.destroy();
      this.skin.destroy();
      throw e;
    }
  }
  private collider(low: boolean) {
    const radius = this.shape.radius;
    const height = Math.max(2 * radius + 0.01, this.shape.height * (low ? 0.62 : 0.94));
    return new Physics.Collider({
      shape: Physics.Shape.capsule({ height, radius }),
      position: [0, height * 0.5 - this.shape.ground, 0],
      mass: this.mass,
      friction: 0.5,
      restitution: 0,
      rapier: { collisionGroups: { memberships: this.layer, filter: ~this.layer >>> 0 } },
      events: ["collision", "contactForce"],
    });
  }
  setCrouch(on: boolean) {
    if (this.crouched === on || this.riding || this.doll) return;
    const c = this.collider(on);
    if (
      !on &&
      this.world.intersectShape(
        P.plus(this.root.position, P.plus(c.position, [0, 0.025, 0])),
        c.shape,
        { excludeBody: this.capsule },
      )
    )
      return;
    this.capsule.setComponent(c);
    this.crouched = on;
  }
  setMass(mass: number) {
    this.mass = mass;
    this.capsule.setComponent(this.collider(this.crouched));
  }
  get center() {
    return this.doll ? this.fit.world.hips.position : this.root.position;
  }
  get position() {
    return this.center;
  }
  get rotation() {
    return this.doll ? this.fit.world.hips.rotation : this.root.rotation;
  }
  get status() {
    return this.doll
      ? "Ragdoll"
      : this.riding
        ? "Riding"
        : this.frozen
          ? "Frozen"
          : this.motion.locomotion.active
            ? "Moving"
            : this.motion.state.base.id;
  }
  get type() {
    return this.asset.costume.recipe.sheet?.body?.family ?? "actor";
  }
  socket(joint = "") {
    return this.fit.world[joint] ?? (this.doll ? this.fit.world.hips : this.root);
  }
  physical(joint = "hips") {
    if (this.doll)
      return (
        this.doll.bodies.get(this.fit.bones.get(joint)?.owner ?? "hips") ??
        this.doll.bodies.get("hips")!
      );
    return this.limbs.body(joint) ?? this.capsule;
  }
  entities() {
    return this.doll ? [...this.doll.bodies.values()] : [this.capsule];
  }
  mount(on: boolean) {
    if (this.riding === on) return;
    if (on && this.doll) this.recover();
    this.riding = on;
    this.capsule.setEnabled(!on);
    if (!on) {
      const yaw = yawOf(P.rotate(this.root.rotation, forward));
      this.place(this.root.position, [0, yaw, 0]);
    }
  }
  follow(root: JointPose) {
    this.root = root;
    this.yaw = yawOf(P.rotate(root.rotation, forward));
    this.fit.begin(this.fit.local, root);
  }
  place(at: Point3, rotation: Point3 = [0, this.yaw, 0], keepVelocity = false) {
    if (this.doll) this.recover(at);
    this.root = pose(at, P.euler(...rotation));
    this.yaw = yawOf(P.rotate(this.root.rotation, forward));
    if (!this.riding) {
      const handle = Physics.body(this.capsule).teleport(at, { rotation: this.root.rotation });
      if (!keepVelocity) {
        this.velocity = zero();
        if (!this.frozen && !this.flying) handle.setLinearVelocity(zero());
      }
    }
    this.fit.begin(this.fit.local, this.root);
  }
  freeze(on: boolean) {
    if (on === this.frozen) return;
    if (on) this.paused = this.fit.rig.skeleton.pose(this.fit.local);
    else this.paused = undefined;
    this.frozen = on;
    for (const e of [...this.entities(), ...this.limbs.entities()])
      e.editComponent(Physics.RigidBody, (t) => {
        t.type = on ? "fixed" : "dynamic";
      });
  }
  limp() {
    if (this.doll || this.riding) return;
    if (this.frozen) this.freeze(false);
    this.motion.locomotion.active = false;
    const pose = this.fit.rig.skeleton.pose(this.fit.local);
    for (const row of Object.values(pose)) row.scale = [1, 1, 1];
    this.capsule.setEnabled(false);
    try {
      const groups = { memberships: this.layer, filter: ~this.layer >>> 0 };
      this.doll = this.fit.rig.ragdoll(pose, {
        world: this.space.world,
        transform: this.root,
        groups,
        massKg: this.mass,
      });
      this.limbs.clear();
      this.stagger = undefined;
      if (P.length(this.velocity) > 0.01) {
        for (const e of this.doll.bodies.values()) Physics.body(e).setLinearVelocity(this.velocity);
      }
    } catch (e) {
      this.capsule.setEnabled(true);
      this.doll?.destroy();
      this.doll = undefined;
      throw e;
    }
  }
  recover(at?: Point3, keepPose = false) {
    if (!this.doll) return;
    const current = this.fit.rig.skeleton.pose(this.fit.local);
    const hips = this.fit.world.hips;
    let foot = at;
    if (!foot) {
      const surface = this.world.castRay(P.plus(hips.position, [0, 0.27, 0]), [0, -1, 0], {
        groups: { memberships: 0xffffffff, filter: propLayer },
        maxDistance: 10,
      });
      const y = surface?.point[1] ?? 0;
      foot = [hips.position[0], y + this.shape.ground + 0.017, hips.position[2]];
    }
    const root = this.fit.rig.skeleton.rest.hips;
    current.hips.position = [...root.position];
    current.hips.rotation = P.combine(P.inverse(turn(this.yaw)), hips.rotation);
    this.doll.destroy();
    this.doll = undefined;
    this.stagger = undefined;
    this.frozen = false;
    this.paused = undefined;
    this.capsule.setEnabled(true);
    this.motion.state.hold = keepPose ? current : undefined;
    if (!keepPose) this.recovery = { local: current, time: 0 };
    this.place(foot, [0, this.yaw, 0]);
  }
  read() {
    if (this.riding) return;
    if (this.doll) {
      this.fit.begin(this.doll.read(), this.root);
      return;
    }
    const state = Physics.body(this.capsule).state();
    this.velocity = state.linearVelocity;
    if (!this.frozen && !this.flying) this.root.position = state.position;
    if (this.root.position[1] < fallLimit) this.place([0, this.shape.ground + 0.1, 0]);
  }
  grounded() {
    if (this.doll || this.riding) return false;
    const at = this.root.position;
    const test = (x: number, z: number) =>
      this.world.castRay(P.plus(at, [x, -this.shape.ground + 0.32, z]), [0, -1, 0], {
        maxDistance: 0.393,
        excludeBody: this.capsule,
        flags: Physics.QueryFilterFlag.EXCLUDE_SENSORS,
      });
    const radius = this.shape.radius * 0.68;
    const hit =
      test(0, 0) ?? test(radius, 0) ?? test(-radius, 0) ?? test(0, radius) ?? test(0, -radius);
    this.onFloor = !!hit && hit.normal[1] > 0.38 && this.velocity[1] < 1.1;
    return this.onFloor;
  }
  animate(dt: number, look?: Point3) {
    if (this.doll) return;
    if (this.paused) {
      this.fit.begin(this.fit.rig.skeleton.pose(this.paused), this.root);
      return;
    }
    this.motion.animate(dt, this.root, look);
    const f = this.recovery;
    if (f) {
      f.time += dt;
      const b = clamp(f.time / 0.38, 0, 1);
      const local = this.fit.local;
      for (const name of this.fit.list)
        local[name] = P.mix(f.local[name], local[name], b * b * (3 - 2 * b));
      this.fit.begin(local, this.root);
      if (b >= 1) this.recovery = undefined;
    }
  }
  impulse(v: Point3, at?: Point3, joint?: string) {
    if (this.frozen || this.riding) return;
    Physics.body(this.physical(joint)).applyImpulse(v, { point: at });
  }
  show(on: boolean) {
    if (!on) {
      this.contact.show(false);
      this.hideSkin();
    }
  }
  private hideSkin() {
    if (this.clipped) return;
    this.skin.present(this.fit.local, this.root, 0, 1);
    this.clipped = true;
  }
  render(c: Cameras, view: Appearance) {
    const fit = this.preview ?? this.fit;
    const p = (this.doll ? this.preview?.world.hips : this.preview?.root)?.position ?? this.center;
    const prefs = this.space.prefs.values;
    if (!view.visible) {
      this.hideSkin();
      this.contact.show(false);
      return;
    }
    const size = this.shape.height * 0.72;
    const visible = c.visible(p, size);
    const limb = !view.ownView
      ? undefined
      : (view.scope ?? this.scoped) || prefs.limbs === 2
        ? ""
        : prefs.limbs === 0
          ? "limbs"
          : (view.limb ?? (this.motion.limb() || this.heldLimb));
    if (prefs.shadows && !this.riding && (visible || view.mirror)) {
      const radius = this.shape.radius;
      const clearance = p[1] - (this.doll ? 0.15 : this.shape.ground);
      this.contact.under(p, radius * (this.doll ? 4 : 2.6), radius * 1.72, this.yaw, clearance);
    } else this.contact.show(false);
    if ((!visible && !view.mirror && !limb) || (view.ownView && !limb && !view.mirror)) {
      this.hideSkin();
      return;
    }
    const k = c.focal * c.fit * c.scale;
    const span = visible ? k / Math.max(0.36, distance(c.active.at, p)) : 0;
    const q = view.quality * this.quality;
    const fallback = Math.max(
      view.ownView ? (limb ? clamp(k / 0.53, 650, 1280) : 0) : span,
      view.mirror,
    );
    if (!this.lastBones || this.lastLocal !== fit.local || !this.frozen) {
      this.lastBones = fit.evaluate();
      this.lastLocal = fit.local;
    }
    // The lower skull carries the jaw. Rotate just its skin transform
    // around the crown joint, leaving IK, the camera and saved poses intact.
    let bones = this.lastBones;
    const jaw = bones.head,
      crown = bones["head.2"];
    if (jaw && crown && this.speech > 0.01) {
      const turn = P.euler(9 * this.speech, 0, 0);
      const delta = P.combine(P.combine(jaw.rotation, turn), P.inverse(jaw.rotation));
      bones = {
        ...bones,
        head: {
          ...jaw,
          rotation: P.combine(jaw.rotation, turn),
          position: P.plus(crown.position, P.rotate(delta, P.minus(jaw.position, crown.position))),
        },
      };
    }
    this.skin.present(
      bones,
      fit.root,
      fallback,
      q,
      visible || view.ownView ? limb : "",
      !!view.mirror,
      view.arms,
    );
    this.clipped = false;
  }
  destroy() {
    this.limbs.clear();
    this.doll?.destroy();
    this.capsule.destroy();
    this.skin.destroy();
    this.space.assets.release(this.asset);
  }
}
