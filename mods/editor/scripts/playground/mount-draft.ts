import type { Lock, Mount } from "@mods/playground";
import { P, clamp, duplicate, angles, distance } from "./space.ts";
import { Fitted, leg, sideChange } from "./skeleton.ts";
import type { Session } from "./session.ts";
import type { Actor } from "./actor.ts";
import {
  pair,
  positionPair,
  solve,
  mountedRoot,
  validatePair,
  lockTemplate,
  type Pair,
} from "./mount.ts";
import { check } from "./rules.ts";
import { flipAttachment, flipAngle, flipPoint, flipPose } from "./rig-tools.ts";

type Previous = { pair: string; revision: number };
type MountState = { mount: Mount; name: string; preset: string };
export type Seat = "carrier" | "rider";
function flipGrip(g: NonNullable<Lock["carrierGrip"]>) {
  return { ...g, along: flipPoint(g.along), palm: flipPoint(g.palm) };
}
function flipAim(aim: NonNullable<Mount["carrierAim"]>) {
  return Object.fromEntries(Object.entries(aim).map(([k, v]) => [sideChange(k), flipPoint(v)]));
}
export function flipLock(l: Lock): Lock {
  return {
    ...duplicate(l),
    carrier: flipAttachment(l.carrier),
    rider: flipAttachment(l.rider),
    position: l.position && flipPoint(l.position),
    rotation: l.rotation && flipAngle(l.rotation),
    carrierGrip: l.carrierGrip && flipGrip(l.carrierGrip),
    riderGrip: l.riderGrip && flipGrip(l.riderGrip),
    carrierPole: l.carrierPole && flipPoint(l.carrierPole),
    riderPole: l.riderPole && flipPoint(l.riderPole),
  };
}
export function mirrorMount(m: Mount): Mount {
  const reflected = duplicate(m);
  reflected.offset = flipPoint(m.offset);
  if (m.angles) reflected.angles = flipAngle(m.angles);
  if (m.carrierRoot) reflected.carrierRoot = flipAttachment(m.carrierRoot);
  if (m.riderRoot) reflected.riderRoot = flipAttachment(m.riderRoot);
  if (m.carrierAim) reflected.carrierAim = flipAim(m.carrierAim);
  if (m.riderAim) reflected.riderAim = flipAim(m.riderAim);
  if (m.carrierPose) reflected.carrierPose = flipPose(m.carrierPose);
  if (m.riderPose) reflected.riderPose = flipPose(m.riderPose);
  reflected.locks = m.locks.map(flipLock);
  return reflected;
}
const current = (a: Actor) => a.preview ?? a.fit;
function previewFit(source: Actor, reuse?: Fitted) {
  const src = source.fit;
  const copy = reuse?.model === src.model ? reuse : new Fitted(src.model);
  copy.begin(src.rig.skeleton.pose(src.local), src.root);
  copy.passive.clear();
  for (const k of src.passive) copy.passive.add(k);
  return copy;
}
function blank(): Mount {
  return { relative: true, offset: [0, 0.18, -0.21], locks: [] };
}
export class MountDraft {
  carrier = "";
  rider = "";
  name = "Custom";
  preset = "";
  mount = blank();
  preview = false;
  edited = false;
  baseline?: Previous;
  slot = 0;
  private past: MountState[] = [];
  private future: MountState[] = [];
  private dragging = "";
  private carrierRig?: Fitted;
  private riderRig?: Fitted;
  private result?: Pair;
  private frameNext = false;
  frameWidth = 0;
  constructor(readonly session: Session) {}
  get host() {
    return this.session.actors.get(this.carrier);
  }
  get guest() {
    return this.session.actors.get(this.rider);
  }
  get active() {
    const p = this.session.mounts.find(this.rider);
    return p?.carrier === this.carrier ? p : undefined;
  }
  get stale() {
    const value = this.active;
    return this.baseline
      ? this.baseline.pair !== value?.id || this.baseline.revision !== value?.revision
      : !!value;
  }
  get lock() {
    return this.mount.locks[this.slot];
  }
  get solved() {
    return this.preview ? this.result : this.active;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  rig(who: Seat) {
    return current((who === "carrier" ? this.host : this.guest)!);
  }
  private snapshot(): MountState {
    return { name: this.name, preset: this.preset, mount: duplicate(this.mount) };
  }
  private replace(value: MountState) {
    this.mount = value.mount;
    this.preset = value.preset;
    this.name = value.name;
    this.slot = clamp(this.slot, 0, Math.max(0, value.mount.locks.length - 1));
    this.result = undefined;
  }
  private clear() {
    this.past = [];
    this.future = [];
    this.dragging = "";
    this.slot = 0;
    this.preview = false;
    this.edited = false;
    this.frameNext = false;
    this.result = undefined;
  }
  release() {
    this.preview = false;
    for (const actor of [this.host, this.guest]) if (actor) actor.preview = undefined;
    this.carrierRig = undefined;
    this.riderRig = undefined;
  }
  choose(carrier: string, rider: string) {
    this.release();
    this.carrier = carrier;
    this.rider = rider;
    this.reset();
  }
  refresh(enter = false) {
    const s = this.session;
    if (!this.host || !this.guest || this.carrier === this.rider || enter) {
      const selected = s.subject;
      const attached = selected && s.mounts.find(selected.id);
      const carrier = attached?.carrier ?? selected?.id ?? "";
      const rider =
        attached?.rider ??
        s.mounts.related(carrier).find((p) => p.carrier === carrier)?.rider ??
        [...s.actors.keys()].find((id) => id !== carrier) ??
        "";
      if (carrier !== this.carrier || rider !== this.rider) this.choose(carrier, rider);
    }
    if (!this.edited && this.stale) this.reset();
  }
  reset() {
    this.clear();
    const active = this.active;
    this.baseline = active ? { pair: active.id, revision: active.revision ?? 0 } : undefined;
    if (active)
      this.replace({
        mount: duplicate(active.mount),
        preset: active.preset,
        name: this.session.mod.shelf.mounts.get(active.preset)?.name ?? "Custom",
      });
    else {
      const p =
        this.session.mod.shelf.mounts.get("stunts:piggyback") ??
        this.session.mod.shelf.mounts.values().next().value;
      this.replace(
        p
          ? { mount: duplicate(p), preset: p.ref, name: p.name }
          : { mount: blank(), preset: "", name: "Custom" },
      );
    }
  }
  private validate(m: Mount) {
    const c = this.host,
      r = this.guest;
    check(c && r && c !== r, "Choose a different rider");
    validatePair(c.fit, r.fit, m);
  }
  stage(m: Mount, name: string, preset = "") {
    this.validate(m);
    this.past.push(this.snapshot());
    this.future = [];
    this.slot = 0;
    this.replace({ name, preset, mount: duplicate(m) });
    this.edited = true;
    this.preview = true;
  }
  change(label: string, fn: (m: Mount) => void, held = false) {
    const next = duplicate(this.mount);
    fn(next);
    this.validate(next);
    if (!held || this.dragging !== label) {
      this.past.push(this.snapshot());
      if (this.past.length > 48) this.past.shift();
    }
    this.future = [];
    this.dragging = held ? label : "";
    this.replace({ mount: next, name: this.name, preset: "" });
    this.preview = this.edited = true;
  }
  endDrag() {
    this.dragging = "";
  }
  undo(redo = false) {
    const [from, to] = redo ? [this.future, this.past] : [this.past, this.future];
    const state = from.pop();
    if (!state) return;
    to.push(this.snapshot());
    this.replace(state);
    this.edited = true;
    this.preview = true;
  }
  setLock(label: string, delta: Partial<Lock>, held = false) {
    this.change(label, (m) => Object.assign(m.locks[this.slot], delta), held);
  }
  add(lock = lockTemplate()) {
    check(this.mount.locks.length < 32, "A mount supports up to 32 locks");
    this.change("add lock", (m) => m.locks.push(duplicate(lock)));
    this.slot = this.mount.locks.length - 1;
  }
  bindPosition(n = this.slot) {
    const l = this.mount.locks[n],
      c = this.rig("carrier"),
      r = this.rig("rider");
    const v = P.minus(r.point(l.rider), c.point(l.carrier));
    return P.rotate(P.inverse(c.world[l.carrier.joint].rotation), v);
  }
  bindRotation() {
    const l = this.lock,
      c = this.rig("carrier"),
      r = this.rig("rider");
    return angles(
      P.combine(P.inverse(c.world[l.carrier.joint].rotation), r.world[l.rider.joint].rotation),
    );
  }
  captureRoot() {
    const c = this.rig("carrier"),
      r = this.rig("rider"),
      m = this.mount;
    const pivot = m.carrierRoot ? c.point(m.carrierRoot) : c.root.position;
    const rider = m.riderRoot ? r.point(m.riderRoot) : r.root.position;
    const q =
      m.carrierRoot && m.followRotation !== false
        ? c.world[m.carrierRoot.joint].rotation
        : c.root.rotation;
    const inv = P.inverse(q);
    this.change("keep spacing", (n) => {
      n.offset = P.scale(
        P.rotate(inv, P.minus(rider, pivot)),
        1 / (n.relative ? c.model.height : 1),
      );
      n.angles = angles(P.combine(inv, r.root.rotation));
    });
  }
  apply() {
    this.validate(this.mount);
    check(!this.stale, "Mount changed. Reset the draft to edit its new position.");
    const s = this.session;
    const preset = s.mod.shelf.mounts.get(this.preset);
    const value =
      preset && JSON.stringify(preset) === JSON.stringify(this.mount)
        ? this.preset
        : duplicate(this.mount);
    const { carrier, rider, baseline } = this;
    const original = JSON.stringify(this.mount);
    const commit = () => {
      check(
        this.carrier === carrier &&
          this.rider === rider &&
          !this.stale &&
          original === JSON.stringify(this.mount),
        "Mount draft changed. Ask again.",
      );
      s.issue({ op: "mount", carrier, rider, preset: value, replace: baseline });
      this.reset();
      s.report(this.guest!.name + "  ·  Mounted with " + this.host!.name);
    };
    if (s.requestMount) s.requestMount(carrier, rider, commit);
    else commit();
  }
  detach() {
    const active = this.active;
    if (!active) return;
    const s = this.session;
    const id = s.authority.canEdit(s.authority.host, this.rider) ? this.rider : this.carrier;
    s.issue({ op: "unmount", id, pair: active.id });
    this.reset();
  }
  frame(width: number) {
    this.frameNext = true;
    this.frameWidth = width;
  }
  private center(c: Fitted, r: Fitted) {
    const a = c.root.position,
      b = r.root.position;
    const low = Math.min(a[1] - c.model.ground, b[1] - r.model.ground);
    const high = Math.max(
      a[1] - c.model.ground + c.model.height,
      b[1] - r.model.ground + r.model.height,
    );
    const centre = P.lerp(a, b, 0.5);
    centre[1] = (high + low) * 0.5;
    const cam = this.session.cameras;
    const view = Math.max(1, (cam.width - this.frameWidth) / 720);
    const radius = Math.max((high - low) * 0.52, (distance(a, b) * 0.5 + 0.7) / view);
    cam.focus(centre, radius, this.frameWidth);
    this.frameNext = false;
  }
  beforeSolve(dt: number) {
    const host = this.host,
      guest = this.guest;
    if (!host || !guest || host === guest) return;
    if (this.preview) {
      try {
        const c = (this.carrierRig = previewFit(host, this.carrierRig)),
          r = (this.riderRig = previewFit(guest, this.riderRig));
        const p = (this.result ??= pair({
          mount: this.mount,
          carrier: host.id,
          rider: guest.id,
          id: "preview",
          preset: this.preset,
        }));
        validatePair(c, r, p.mount);
        for (const k of c.list) if (leg(k)) c.protected.add(k);
        positionPair(c, r, p.mount);
        if (p.mount.free && !this.active) r.begin(r.local, mountedRoot(c, r, p.mount));
        solve(c, r, p, dt, 5, false);
        host.preview = c;
        guest.preview = r;
      } catch (e) {
        this.preview = false;
        this.session.report(e instanceof Error ? e.message : String(e));
      }
    }
  }
  afterSolve() {
    if (this.frameNext && this.host && this.guest)
      this.center(current(this.host), current(this.guest));
  }
}
