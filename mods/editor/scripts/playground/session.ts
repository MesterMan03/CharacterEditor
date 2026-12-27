import { matchesBehavior } from "./behaviors.ts";
import { tickDamage, support } from "./stagger.ts";
import { preparePlan } from "./blueprint.ts";
import { stamp } from "./assembly.ts";
import { Physics, type JsonValue } from "@whatever-engine/api";
import type { Command, Event, Response, View, WeaponCue } from "@mods/playground";
import { Room, type Object3D, type Services } from "./room.ts";
import { type Actor } from "./actor.ts";
import { type Origin, type Request, type EditTicket } from "./authority.ts";
import type { Asset } from "./closet.ts";
import { prepareReplacement } from "./refit.ts";
import { type Extensions, type Receiver } from "./extensions.ts";
import { angles, clamp, distance, duplicate, P, up, type Point3 } from "./space.ts";
import { Mounts } from "./mount.ts";
import { Joints } from "./joints.ts";
import { Circuit, mechanisms, type Field } from "./logic.ts";
import { check, qualified, leg, fallLimit, vector } from "./rules.ts";
import { motions, type TrackState } from "./motion.ts";
import { lens } from "./camera.ts";
import { Armory } from "./weapons.ts";
import { defaults } from "./play.ts";

export type Operation = (label: string, action: () => void) => void;
export type Flash = { at: Point3; radius: number; age: number; color: string; shock?: boolean };
export class Session extends Room implements Receiver {
  readonly mounts: Mounts;
  readonly joints: Joints;
  readonly circuit: Circuit;
  readonly fields = new Map<string, Field>();
  readonly weapons = new Armory(this);
  private soundSerial = 0;
  readonly sounds: { serial: number; expires: number; cue: WeaponCue }[] = [];
  readonly tuning = defaults();
  readonly multi = new Set<string>();
  readonly flashes: Flash[] = [];
  state: Receiver["state"] = Object.create(null);
  requestMount?: (carrier: string, rider: string, commit: () => void) => void;
  edit: Operation = (_, fn) => fn();
  staging = false;
  title = "Untitled";
  private unsubscribe: () => void;
  private activeEvents = false;
  private impacts = new Map<string, { a: string; b: string; force: number }>();
  private nextUpdate = 0;
  private previousCamera = "";
  private lastHit = 0;
  constructor(
    services: Services,
    readonly extensions: Extensions,
    readonly report: (text: string) => void,
  ) {
    super(services);
    this.mounts = new Mounts(this.actors, report);
    this.joints = new Joints(this, report);
    this.circuit = new Circuit(this);
    this.unsubscribe = Physics.onEvent((e) => {
      if (!this.activeEvents || e.world.id !== this.world.id || !this.alive || this.staging) return;
      const a = this.fromPhysics(e.colliderA.id),
        b = this.fromPhysics(e.colliderB.id);
      if ((!a && !b) || a === b) return;
      if (e.kind === "started") {
        if (a) this.circuit.pulse(a.id, "touch");
        if (b) this.circuit.pulse(b.id, "touch");
      } else if (e.kind === "contactForce" && this.impacts.size < 512) {
        const id = a?.id ?? "floor",
          other = b?.id ?? "floor",
          key = id + "/" + other;
        const force = e.maxForceMagnitude;
        if (force > (this.impacts.get(key)?.force ?? 0))
          this.impacts.set(key, { a: id, b: other, force });
      }
    });
  }
  get shared() {
    return [...this.authority.claims.values()].some(
      (c) =>
        c.owner !== this.authority.host || (!!c.controller && c.controller !== this.authority.host),
    );
  }
  show(on: boolean, editing = false) {
    super.show(on, on || (editing && this.shared));
    this.joints.show(on);
    this.weapons.show(on);
    if (on) {
      this.activeEvents = true;
      this.extensions.select(this);
    } else if (this.activeEvents && !editing) {
      this.extensions.select();
      this.activeEvents = false;
    }
  }
  beginEdit(id: string, peer = this.authority.host) {
    check(this.actors.has(id), "Select a character to edit");
    return this.authority.beginEdit(peer, id);
  }
  disconnect(peer: string) {
    check(peer !== this.authority.host, "Cannot disconnect the host");
    const released = this.authority.disconnect(peer);
    for (const id of released) {
      for (const row of this.mounts.related(id)) {
        this.mounts.detach(row.id);
        this.event({ kind: "unmount", id });
      }
      const actor = this.actors.get(id);
      if (!actor) continue;
      actor.motion.locomotion.active = false;
      actor.heldLimb = "";
      const gun = this.weapons.get(id);
      if (gun) gun.aim = false;
    }
    return released;
  }
  commitEdit(t: EditTicket, asset: Asset, name: string, peer = this.authority.host) {
    const old = this.actors.get(t.id);
    check(old, "This character has left the scene");
    const receipt = this.authority.commitEdit(peer, t, () => {
      this.edit("Change character", () => {
        const next = prepareReplacement(this, old, asset, name);
        this.exchange(old, next);
      });
    });
    this.event({ kind: "appearance", id: t.id, revision: receipt.nextRevision });
    return receipt;
  }
  observe?: (event: Event) => void;
  event(e: Event) {
    this.observe?.(e);
    if (!this.activeEvents || this.staging) return;
    if (e.kind === "shot" || e.kind === "detonate" || e.kind === "reload") {
      const cue = { kind: e.kind, weapon: e.weapon, shooter: e.shooter };
      this.extensions.cue(cue);
      if (this.shared) {
        this.sounds.push({ serial: ++this.soundSerial, expires: this.seconds + 0.22, cue });
        if (this.sounds.length > 12) this.sounds.shift();
      }
    }
    this.extensions.emit(e);
  }
  view(): View {
    const a = this.authority;
    return {
      session: a.session,
      tick: a.tick,
      seconds: this.seconds,
      player: a.host,
      possessed: this.possessed || undefined,
      selected: this.selected || undefined,
      mounts: [...this.mounts.pairs.values()].map(
        ({ id, carrier, rider, revision, preset, links }) => ({
          id,
          carrier,
          rider,
          revision: revision ?? 0,
          preset,
          broken: links.flatMap((l, n) => (l.broken ? [n] : [])),
        }),
      ),
      objects: [...this.objects.values()].map((o) => ({
        id: o.id,
        name: o.name,
        kind: o.kind,
        at: [...o.position],
        rotation: [...o.rotation],
        owner: a.claims.get(o.id)?.owner ?? a.host,
        velocity: [...o.velocity],
        mass: o.mass,
        fixed: o.frozen,
        powered: o.kind === "prop" ? o.on : undefined,
        size: o.kind === "prop" ? [...o.size] : undefined,
        behavior: o.behavior,
        controller: a.claims.get(o.id)?.controller,
        pins: o.kind === "actor" ? o.motion.state.pins.length : undefined,
        revision: o.kind === "actor" ? (a.claims.get(o.id)?.revision ?? 0) : undefined,
        type: o.type,
        state: o.status,
        stagger: o.kind === "actor" ? o.stagger : undefined,
        disabled:
          o.kind === "actor" && o.limbs.states.size
            ? o.limbs
                .save()
                .filter((d) => d.remaining > 0)
                .map(({ limb, remaining }) => ({ limb, remaining }))
            : undefined,
        weapon: this.weapons.get(o.id)?.ref,
      })),
    };
  }
  respond = (provider: string, res: Response) => {
    const origin = { peer: this.authority.host, mod: provider };
    this.submit(origin, { ...res, serial: this.authority.next(origin) }, res.simulation === true);
  };
  issue(...commands: Command[]) {
    const a = this.authority,
      origin = { peer: a.host };
    this.submit(origin, { session: a.session, tick: a.tick, serial: a.next(origin), commands });
  }
  submit(origin: Origin, packet: Request, simulation = false) {
    // Name resolution is scoped to the sender's registered pack. A physical
    // action always carries its simulation tick, even for this local host.
    this.authority.submit(origin, packet, (commands) => {
      const edited = commands.some(
        (c) =>
          !(
            simulation &&
            origin.mod &&
            (c.op === "move" || c.op === "paint" || c.op === "freeze")
          ) &&
          ![
            "impulse",
            "say",
            "set",
            "count",
            "blast",
            "clock",
            "limb",
            "fire",
            "equip",
            "reload",
          ].includes(c.op),
      );
      const tag = origin.mod ?? commands[0].op;
      const run = () => {
        for (const c of commands) this.apply(origin, c);
      };
      if (edited) this.edit(tag, run);
      else run();
    });
  }
  register(o: Object3D, owner = this.authority.host) {
    super.register(o, owner);
    this.event({ kind: "spawn", id: o.id });
  }
  forget(id: string) {
    if (!this.objects.has(id)) return;
    this.joints.drop(id);
    this.weapons.drop(id);
    this.mounts.release(id);
    this.circuit.drop(id);
    this.multi.delete(id);
    for (const f of this.fields.values()) if (f.attach === id) this.fields.delete(f.id);
    for (const a of this.actors.values()) {
      if (a.goal?.target === id) a.goal = undefined;
      a.motion.state.pins = a.motion.state.pins.filter((p) => p.follow !== id);
    }
    if (this.cameras.follow?.id === id) this.cameras.detach();
    for (const s of this.cameras.shots) {
      if (s.attached === id) this.cameras.attach(s, this.resolve);
      if (s.track === id) s.track = undefined;
    }
    super.forget(id);
    this.event({ kind: "remove", id });
  }
  choose(id = "", multi = false) {
    if (!multi) this.multi.clear();
    if (id && this.objects.has(id)) {
      if (multi && this.multi.has(id)) {
        this.multi.delete(id);
        this.selected = [...this.multi].at(-1) ?? "";
        return;
      }
      this.multi.add(id);
      this.selected = id;
    } else this.selected = "";
  }
  selectionGroup() {
    if (!this.multi.has(this.selected)) return this.selection ? [this.selection] : [];
    return [...this.multi].map((k) => this.objects.get(k)).filter((o): o is Object3D => !!o);
  }
  ragdoll(a: Actor) {
    if (a.doll) return;
    this.mounts.release(a.id);
    a.limp();
    this.event({ kind: "ragdoll", id: a.id });
  }
  recover(a: Actor, keepPose = false) {
    if (!a.doll) return;
    a.recover(undefined, keepPose);
    this.event({ kind: "recover", id: a.id });
  }
  activate(o: Object3D) {
    if (o.kind === "prop") o.activate();
    this.circuit.pulse(o.id);
    this.event({ kind: "activate", id: o.id });
  }
  clone(o: Object3D, offset: Point3 = [0.95, 0.08, 0], owner = this.authority.host) {
    const at = P.plus(o.position, offset);
    let next: Object3D;
    if (o.kind === "actor") {
      const a = this.actor(o.asset, at, undefined, owner);
      a.place(at, angles(o.rotation));
      a.motion.state = duplicate(o.motion.state) as TrackState;
      a.motion.custom = new Map(o.motion.custom);
      a.motion.state.pins = a.motion.state.pins.map((p) =>
        p.follow ? p : { ...p, at: P.plus(p.at, offset) },
      );
      a.mass = o.mass;
      a.quality = o.quality;
      if (o.frozen) a.freeze(true);
      next = a;
    } else next = this.spawn(o.type, at, angles(o.rotation), o.options(), undefined, owner);
    next.name = o.name + " copy";
    next.behavior = o.behavior;
    return next;
  }
  blast(
    at: Point3,
    power: number,
    radius: number,
    projectile?: { shooter?: string; self: number; color: string },
  ) {
    this.flash(at, radius, projectile?.color ?? (power < 0 ? "#85c5ff" : "#ffc984"), !!projectile);
    for (const o of this.objects.values()) {
      if (o.frozen || (o.kind === "actor" && o.riding)) continue;
      if (projectile && o.kind === "actor" && !this.weapons.affectActors) continue;
      const d = distance(at, o.position);
      if (d > radius) continue;
      const u = P.unit(P.minus(o.position, at), up);
      const dir = P.unit(P.plus(u, up, power >= 0 ? 0.46 : 0), up);
      const share = projectile?.shooter === o.id ? projectile.self : 1;
      const v = P.scale(dir, clamp(power * share * (1 - d / radius), -72, 72));
      if (o.kind === "actor" && o.doll) {
        for (const e of o.entities()) {
          const b = Physics.body(e);
          b.applyImpulse(P.scale(v, b.state().mass));
        }
      } else o.impulse(P.scale(v, o.mass));
    }
  }
  flash(at: Point3, radius: number, color: string, shock?: boolean) {
    this.flashes.push({ at: [...at], radius, age: 0, color, shock });
    if (this.flashes.length > 36) this.flashes.shift();
  }
  private apply(origin: Origin, c: Command) {
    const sender = origin.mod;
    const resolve = (id: string) => (sender ? qualified(sender, id) : id);
    const object = "id" in c ? this.objects.get(c.id) : undefined;
    if ("id" in c && !object) throw Error("Object no longer exists");
    const o = object!;
    const actor = () => {
      check(o.kind === "actor", "Select a character");
      return o;
    };
    switch (c.op) {
      case "limb": {
        const a = actor();
        const result = a.limbs.strike(c.joint, 1, c.seconds, c.vector, c.at);
        if (result) {
          this.event({ kind: "limb", id: a.id, limb: result.limb, remaining: result.remaining });
          support(this, a);
        }
        break;
      }
      case "equip":
        this.weapons.equip(c.shooter, c.weapon === undefined ? undefined : resolve(c.weapon));
        break;
      case "reload":
        this.weapons.reload(c.shooter);
        break;
      case "fire":
        this.weapons.fire(c.shooter, { origin: c.origin, direction: c.direction }, c.aim);
        break;
      case "build": {
        const ref = typeof c.plan === "string" ? resolve(c.plan) : undefined;
        const plan = typeof c.plan === "string" ? this.mod.shelf.blueprints.get(ref!) : c.plan;
        check(plan, "Missing plan " + ref);
        const data = preparePlan(this, plan, ref?.split(":")[0] ?? sender ?? "");
        const ids = stamp(
          this,
          data,
          c.at,
          c.yaw,
          origin.peer,
          !sender && origin.peer === this.authority.host,
        );
        this.event({
          kind: "built",
          provider: sender,
          tag: c.tag,
          plan: ref,
          parts: Object.fromEntries(ids),
        });
        break;
      }
      case "spawn": {
        const behavior = c.behavior && resolve(c.behavior);
        if (behavior) check(this.mod.shelf.behaviors.has(behavior), "Missing behavior " + behavior);
        const p = this.spawn(
          resolve(c.prop),
          c.at,
          c.angles,
          { ...c.options, fixed: c.fixed ?? c.options?.fixed },
          undefined,
          origin.peer,
        );
        p.behavior = behavior;
        if (c.velocity && !p.frozen) Physics.body(p.body).setLinearVelocity(c.velocity);
        if (!sender && origin.peer === this.authority.host) this.choose(p.id);
        break;
      }
      case "clone": {
        const n = this.clone(o, undefined, origin.peer);
        if (!sender && origin.peer === this.authority.host) this.choose(n.id);
        break;
      }
      case "remove":
        this.forget(o.id);
        break;
      case "recover":
        this.recover(actor());
        break;
      case "unmount":
        if (c.pair) {
          const current = this.mounts.pairs.get(c.pair);
          check(
            current && (current.carrier === o.id || current.rider === o.id),
            "Not a participant in this mount",
          );
          this.mounts.detach(c.pair);
        } else this.mounts.release(o.id);
        this.event({ kind: "unmount", id: o.id });
        break;
      case "activate":
        this.activate(o);
        break;
      case "ragdoll":
        this.ragdoll(actor());
        break;
      case "freeze":
        o.freeze(c.enabled);
        break;
      case "paint":
        check(o.kind === "prop", "Paint works on props");
        o.color = c.color;
        o.repaint();
        break;
      case "resize":
        check(o.kind === "prop", "Scale works on props");
        o.resize(c.size, c.at);
        break;
      case "move":
        o.place(c.at, c.angles);
        break;
      case "impulse":
        if (o.kind === "actor") o.impulse(c.vector, c.at, c.joint);
        else o.impulse(c.vector, c.at);
        break;
      case "pose": {
        const a = actor();
        for (const name of Object.keys(c.rotations))
          check(a.fit.bones.has(name), "Missing pose joint " + name);
        a.motion.state.pose = duplicate(c.rotations);
        a.motion.state.poseWeight = c.weight ?? 1;
        break;
      }
      case "pin": {
        const a = actor(),
          pins = a.motion.state.pins,
          p = c.pin;
        if (c.index !== undefined) check(c.index < pins.length, "That pin no longer exists");
        if (!p) {
          pins.splice(c.index!, 1);
          break;
        }
        check(a.fit.bones.has(p.anchor.joint), "Missing pin joint");
        check(
          !leg(p.anchor.joint) || !this.mounts.related(a.id).some((m) => m.carrier === a.id),
          "Carrier legs are reserved for walking",
        );
        if (p.follow) {
          const target = this.objects.get(p.follow);
          check(target && target !== a, "Choose another object to follow");
          if (p.socket) {
            check(
              target.kind === "actor" && target.fit.bones.has(p.socket),
              "Missing target socket",
            );
            check(
              !leg(p.socket) ||
                !this.mounts.related(target.id).some((m) => m.carrier === target.id),
              "Carrier legs are reserved for walking",
            );
          }
        }
        if (c.index === undefined) {
          check(pins.length < 128, "Too many pose pins");
          pins.push(duplicate(p));
        } else pins[c.index] = duplicate(p);
        break;
      }
      case "animate": {
        const id = motions.some((m) => m === c.clip) ? c.clip : resolve(c.clip);
        const a = actor();
        if (a.doll) this.recover(a);
        const t = a.motion.play(id, c.speed, c.loop, c.layer, c.fade ?? (this.paused ? 0 : 0.19));
        t.weight = c.weight ?? 1;
        t.region = c.region ?? t.region;
        t.playing = c.playing ?? true;
        if (c.time !== undefined) t.time = Math.min(a.motion.duration(id), c.time);
        break;
      }
      case "direct": {
        const a = actor();
        a.goal = c.mode === "stop" ? undefined : { mode: c.mode, target: c.target, at: c.at };
        break;
      }
      case "mount": {
        const preset = typeof c.preset === "string" ? resolve(c.preset) : "custom";
        const mount = typeof c.preset === "string" ? this.mod.shelf.mounts.get(preset) : c.preset;
        check(mount, "Missing mount preset");
        const change = c.replace;
        if (change) {
          const old = this.mounts.pairs.get(change.pair);
          check(
            old &&
              old.carrier === c.carrier &&
              old.rider === c.rider &&
              old.revision === change.revision,
            "This mount changed. Reopen it before applying your changes.",
          );
        }
        const current = this.mounts.connect({
          id: change?.pair ?? this.authority.id("mount"),
          revision: change ? change.revision + 1 : 0,
          carrier: c.carrier,
          rider: c.rider,
          preset,
          mount,
        });
        this.event({
          kind: "mount",
          carrier: c.carrier,
          rider: c.rider,
          pair: current.id,
          revision: current.revision,
        });
        break;
      }
      case "link":
        this.joints.add(c.joint);
        break;
      case "wire":
        this.circuit.connect(c.wire);
        break;
      case "blast":
        this.blast(c.at, c.power, c.radius);
        break;
      case "gravity":
        this.gravity = [...c.vector];
        break;
      case "clock":
        this.speed = c.speed || this.speed;
        this.paused = c.speed === 0;
        break;
      case "say":
        this.report(c.text);
        break;
      case "camera": {
        const s = this.cameras.add(
          this.authority.id("shot"),
          lens(c.at, c.yaw, c.pitch, c.fov ?? 45),
        );
        this.cameras.use(s.id);
        break;
      }
      case "count":
      case "set": {
        check(sender, "Only mods can write pack properties");
        if (!Object.hasOwn(this.state, sender))
          this.state[sender] = Object.create(null) as Record<string, JsonValue>;
        check(
          Object.keys(this.state[sender]).length < 128 || Object.hasOwn(this.state[sender], c.key),
          "Mod state is full",
        );
        if (c.op === "count") {
          const v = this.state[sender][c.key] ?? 0;
          check(typeof v === "number" && Math.abs(v + c.by) <= 1e12, "Invalid counter");
          this.state[sender][c.key] = v + c.by;
        } else this.state[sender][c.key] = c.value;
        break;
      }
    }
  }
  private contacts() {
    for (const { a, b, force } of this.impacts.values()) {
      for (const id of [a, b]) {
        if (id === "floor") continue;
        this.joints.impact(id, force);
        this.circuit.pulse(id, "impact", force);
      }
      if (force >= 120 && this.seconds >= this.lastHit + 0.022) {
        this.event({ kind: "impact", a, b, force });
        this.lastHit = this.seconds;
      }
    }
    this.impacts.clear();
  }
  pre(dt: number) {
    this.extensions.flush();
    while (this.sounds.length && this.sounds[0].expires < this.seconds) this.sounds.shift();
    this.weapons.tick(dt);
    tickDamage(this, dt);
    if (dt > 0) {
      this.contacts();
      this.circuit.update();
      mechanisms(this, dt);
      for (const o of this.objects.values()) {
        if (o.behavior && this.seconds >= o.nextThink) {
          const behavior = this.mod.shelf.behaviors.get(o.behavior);
          if (behavior && matchesBehavior(behavior, o)) {
            this.extensions.think(behavior, o.id);
            o.nextThink = this.seconds + (behavior.interval ?? 0.23);
          }
        }
      }
      if (this.seconds >= this.nextUpdate) {
        this.nextUpdate = this.seconds + 0.1;
        this.event({ kind: "tick" });
      }
    }
    if (this.previousCamera !== this.cameras.current) {
      this.previousCamera = this.cameras.current;
      this.event({ kind: "camera", name: this.cameras.view });
    }
    this.joints.update(dt);
    for (const f of this.flashes) f.age += dt;
    while (this.flashes[0]?.age > 0.5) this.flashes.shift();
  }
  post(dt: number, beforeSolve?: (dt: number) => void) {
    // Physics can carry props off the finite floor or past the placement
    // bounds. Remove them before recording or streaming, including on restore.
    for (const p of this.props.values())
      if (p.position[1] < fallLimit || !vector(p.position)) this.forget(p.id);
    this.animate(dt);
    for (const a of this.actors.values()) {
      for (const marker of a.motion.markers) this.event({ kind: "marker", id: a.id, ...marker });
      a.motion.markers.length = 0;
    }
    beforeSolve?.(dt);
    this.mounts.evaluate(dt);
    this.pins(
      this.mounts.pairs.size
        ? new Set([...this.mounts.pairs.values()].map((m) => m.carrier))
        : undefined,
    );
    for (const a of this.actors.values()) a.limbs.update(dt);
  }
  clear() {
    this.weapons.clear();
    this.sounds.length = 0;
    this.joints.clear();
    this.circuit.clear();
    this.mounts.clear();
    this.fields.clear();
    this.multi.clear();
    this.impacts.clear();
    this.flashes.length = 0;
    super.clear();
  }
  destroy() {
    if (!this.alive) return;
    if (this.activeEvents) this.extensions.select();
    this.activeEvents = false;
    this.unsubscribe();
    super.destroy();
  }
}
