import { aperture, reflection, type Aperture } from "./reflect.ts";
import { BuiltInComponents as C, Physics, Scene, type Entity } from "@whatever-engine/api";
import type { Prop, PropOptions, ModelCollision } from "@mods/playground";
import {
  P,
  clamp,
  linear,
  pose,
  place,
  zero,
  angles,
  forward,
  worldPoint,
  type Point3,
  type Rotation4,
  type JointPose,
} from "./space.ts";
import { type ActorSpace, propLayer } from "./actor.ts";
import type { Entry } from "./content.ts";
import type { Cameras } from "./camera.ts";
import { Contact } from "./stage.ts";
import { propEntity, collision, equip, mirror } from "./shapes.ts";

export type Options = PropOptions;
export function propSettings(source: Prop, options: Options = {}) {
  return {
    on: options.on ?? (source.device !== "thruster" && source.device !== "magnet"),
    color: options.color,
    shine: options.shine ?? 0,
    fixed: options.fixed ?? source.fixed ?? false,
    mass: options.mass ?? source.mass ?? 6,
    bounce: options.bounce ?? source.bounce ?? 0.08,
    friction: options.friction ?? source.friction ?? 0.68,
    gravity: options.gravity ?? 1,
    collide: options.collide ?? true,
    collision: source.model ? (options.collision ?? source.model.collision ?? "auto") : undefined,
    power: options.power ?? source.power ?? 1,
    radius: options.radius ?? (source.device === "magnet" ? 5 : 3.3),
    size: [...(options.size ?? source.size)] as Point3,
  };
}
export type PropView = { root: JointPose; visible: boolean; on: boolean };
export class Thing {
  private playback?: Entity;
  readonly kind = "prop";
  readonly body: Entity;
  readonly mesh: Entity;
  readonly contact: Contact;
  name: string;
  root: JointPose;
  velocity = zero();
  angular = zero();
  behavior?: string;
  nextThink = 0;
  frozen: boolean;
  on: boolean;
  size: Point3;
  mass: number;
  friction: number;
  bounce: number;
  gravity: number;
  power: number;
  radius: number;
  shine: number;
  color?: string;
  collide: boolean;
  collision?: ModelCollision;
  sleeping = false;
  visible = true;
  cooldown = 0;
  lamp?: Entity;
  mirror?: ReturnType<typeof mirror>;
  feed = false;
  private aperture?: { eye: Aperture; plane: Point3; inverse: Rotation4 };
  reflected(at: Point3, r: number) {
    const a = this.aperture;
    if (!this.feed || !a) return 0;
    return reflection(a.eye, P.rotate(a.inverse, P.minus(at, a.plane)), r);
  }
  private showing = true;
  private shining = false;
  constructor(
    readonly space: ActorSpace,
    readonly id: string,
    readonly source: Entry<Prop>,
    at: Point3,
    rotation = zero(),
    options: Options = {},
  ) {
    this.root = pose(at, P.euler(...rotation));
    this.name = source.name;
    const config = propSettings(source, options);
    this.on = config.on;
    this.color = config.color;
    this.shine = config.shine;
    this.frozen = config.fixed;
    this.mass = config.mass;
    this.bounce = config.bounce;
    this.friction = config.friction;
    this.gravity = config.gravity;
    this.collide = config.collide;
    this.collision = config.collision;
    this.power = config.power;
    this.radius = config.radius;
    this.size = config.size;
    this.body = Scene.createEntity().setComponent(new C.Transform(this.root));
    this.mesh = propEntity().setParent(this.body);
    this.contact = new Contact();
    try {
      this.body.setComponent(
        new Physics.RigidBody({
          world: space.world,
          type: this.mode(),
          linearDamping: 0.06,
          angularDamping: 0.21,
          gravityScale: this.gravity,
          ccd: true,
        }),
      );
      this.updateCollider();
      this.repaint();
    } catch (e) {
      this.destroy();
      throw e;
    }
  }
  get position() {
    return this.root.position;
  }
  get center() {
    return this.position;
  }
  get rotation() {
    return this.root.rotation;
  }
  get type() {
    return this.source.ref;
  }
  get device() {
    return this.source.device;
  }
  get status() {
    return this.device
      ? this.on
        ? "On"
        : "Off"
      : this.frozen
        ? "Fixed"
        : this.sleeping
          ? "At rest"
          : "Dynamic";
  }
  physical(_joint?: string) {
    return this.body;
  }
  entities() {
    return [this.body];
  }
  socket(_joint?: string) {
    return this.root;
  }
  options(): Options {
    const {
      size,
      mass,
      friction,
      bounce,
      power,
      radius,
      shine,
      color,
      on,
      gravity,
      collide,
      frozen: fixed,
    } = this;
    return {
      size: [...size],
      mass,
      friction,
      bounce,
      power,
      radius,
      shine,
      color,
      on,
      gravity,
      collide,
      fixed,
      collision: this.collision,
    };
  }
  private mode() {
    return this.frozen
      ? this.device === "motor" && this.on
        ? "kinematicPosition"
        : "fixed"
      : "dynamic";
  }
  resize(size: Point3, at?: Point3) {
    // Radially symmetric primitives retain circular sections to match their
    // native colliders. Compound props keep the authored aspect ratio.
    const next = [...size] as Point3;
    const k = next.findIndex((v, i) => Math.abs(v - this.size[i]) > 1e-8);
    if (k >= 0) {
      const shape = this.source.shape;
      if (shape === "ball" || (this.source.boundsOnly && this.source.parts?.length)) {
        const ratio = size[k] / this.size[k];
        const f = clamp(ratio, 0.005 / Math.min(...this.size), 100 / Math.max(...this.size));
        for (let i = 0; i < 3; i++) next[i] = clamp(this.size[i] * f, 0.005, 100);
      } else if (shape === "cylinder" || shape === "capsule" || shape === "ring") {
        next[0] = next[2] = k === 2 ? size[2] : size[0];
        if (shape === "capsule") next[1] = Math.max(next[1], next[0]);
      }
      this.size = next;
      this.updateCollider();
      this.repaint();
      if (!this.frozen) Physics.body(this.body).wake();
    }
    if (at) this.place(at);
  }
  updateCollider() {
    this.body.setComponent(
      new Physics.Collider({
        shape: collision(this.source, this.size, this.mode() === "fixed", this.collision),
        mass: this.mass,
        friction: this.friction,
        restitution: this.bounce,
        sensor: !this.collide,
        rapier: {
          collisionGroups: { memberships: propLayer, filter: 0xffffffff },
          contactForceEventThreshold: 34,
        },
        events: ["collision", "contactForce"],
      }),
    );
  }
  repaint() {
    const { size, shine, color } = this;
    equip(this.mesh, this.source, { size, shine, color, on: this.device === "lamp" && this.on });
    if (this.device === "mirror") {
      this.mirror?.destroy();
      this.feed = false;
      const m = (this.mirror = mirror(size, this.space.prefs.values.mirror));
      m.eye.move(m.offset).setParent(this.body).setEnabled(false);
      m.glass.move(m.offset).setParent(this.body).setEnabled(false);
    }
    if (this.device === "lamp") {
      this.lamp ??= Scene.createEntity().setComponent(new C.Transform()).setParent(this.body);
      this.lamp.setComponent(
        new C.PointLight({
          range: this.radius,
          intensity: Math.max(0, this.power),
          color: linear(color ?? this.source.color),
        }),
      );
      this.shining = this.showing && this.visible && this.on;
      this.lamp.setEnabled(this.shining);
    }
  }
  freeze(on: boolean) {
    if (on === this.frozen) return;
    this.frozen = on;
    this.body.editComponent(Physics.RigidBody, (b) => {
      b.type = this.mode();
    });
    if (this.source.model) this.updateCollider();
    if (on) {
      this.velocity = zero();
      this.angular = zero();
    }
  }
  activate(on = !this.on) {
    if (on === this.on) return;
    this.on = on;
    if (this.device === "motor")
      this.body.editComponent(Physics.RigidBody, (b) => {
        b.type = this.mode();
      });
    if (this.device === "motor" && this.source.model) this.updateCollider();
    if (this.device === "lamp") this.repaint();
    if (on && !this.frozen) Physics.body(this.body).wake();
  }
  place(at: Point3, rot = angles(this.rotation), keep = false) {
    this.root = pose(at, P.euler(...rot));
    const b = Physics.body(this.body).teleport(at, { rotation: this.rotation });
    if (!this.frozen && !keep) {
      b.setLinearVelocity(zero()).setAngularVelocity(zero());
      this.angular = zero();
      this.velocity = zero();
    }
  }
  read() {
    if (this.mode() === "fixed") return;
    const s = Physics.body(this.body).state();
    this.root.position = s.position;
    this.root.rotation = s.rotation;
    this.velocity = s.linearVelocity;
    this.angular = s.angularVelocity;
    this.sleeping = s.sleeping;
  }
  impulse(v: Point3, at?: Point3) {
    if (!this.frozen) Physics.body(this.body).applyImpulse(v, { point: at });
  }
  private mirrorOn(on: boolean) {
    if (!this.mirror || this.feed === on) return;
    this.mirror.eye.setEnabled(on);
    this.mirror.glass.setEnabled(on);
    this.feed = on;
  }
  show(on: boolean, powered = this.on) {
    if (!on) {
      this.contact.show(false);
      this.mirrorOn(false);
    }
    if (on !== this.showing) {
      this.showing = on;
      this.mesh.setEnabled(on);
    }
    const shine = powered && on;
    if (this.lamp && shine !== this.shining) {
      this.shining = shine;
      this.lamp.setEnabled(shine);
    }
  }
  // Move the graphics hierarchy only. Solver poses, contacts and joint
  // anchors stay live and can be changed independently by a session host.
  private parentVisuals(parent: Entity) {
    this.mesh.setParent(parent);
    this.lamp?.setParent(parent);
    this.mirror?.eye.setParent(parent);
    this.mirror?.glass.setParent(parent);
  }
  endReview() {
    if (!this.playback) return;
    this.parentVisuals(this.body);
    this.playback.destroy();
    this.playback = undefined;
  }
  render(c: Cameras, allowMirror = true, display?: PropView | null) {
    const visible = display === undefined ? this.visible : !!display?.visible;
    const power = display?.on ?? this.on;
    this.show(visible, power);
    if (!display) this.endReview();
    if (!visible) return;
    const root = display?.root ?? this.root;
    if (this.mirror && this.mirror.pixels !== this.space.prefs.values.mirror) {
      this.repaint();
      if (this.playback) this.parentVisuals(this.playback);
    }
    if (display) {
      if (!this.playback) {
        this.playback = Scene.createEntity().setComponent(new C.Transform());
        this.parentVisuals(this.playback);
      }
      place(this.playback, root);
    }
    const [x, y, z] = this.size;
    const see = c.visible(root.position, Math.hypot(x, y, z) * 0.51);
    if (this.mirror) {
      const f = P.rotate(root.rotation, forward);
      const plane = worldPoint(root, this.mirror.offset);
      this.mirrorOn(allowMirror && power && see && P.dot(f, P.minus(c.active.at, plane)) > 0.013);
      if (this.feed) {
        const inverse = P.inverse(root.rotation);
        this.aperture = {
          plane,
          inverse,
          eye: aperture(
            P.rotate(inverse, P.minus(c.active.at, plane)),
            this.size,
            this.mirror.pixels,
          ),
        };
      } else this.aperture = undefined;
    }
    if (this.space.prefs.values.shadows && see && root.position[1] > -0.09) {
      const upright = P.rotate(root.rotation, [0, 1, 0]);
      const radius =
        0.5 * (Math.abs(upright[1]) * y + Math.hypot(upright[0], upright[2]) * Math.min(x, z));
      this.contact.under(
        root.position,
        clamp(x * 0.75, 0.11, 3.8),
        clamp(z * 0.75, 0.11, 3.8),
        angles(root.rotation)[1],
        root.position[1] - radius,
      );
    } else this.contact.show(false);
  }
  destroy() {
    this.endReview();
    this.mirror?.destroy();
    this.lamp?.destroy();
    this.mesh.destroy();
    this.body.destroy();
  }
}
