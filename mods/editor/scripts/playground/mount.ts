import { glove } from "./glove.ts";
import type { Attachment, Lock, Mount, HandGrip } from "@mods/playground";
import {
  P,
  clamp,
  angles,
  pose,
  zero,
  duplicate,
  worldPoint,
  localPoint,
  ease,
  type Point3,
  type JointPose,
} from "./space.ts";
import { type Fitted, axisFilter, mixPose } from "./skeleton.ts";
import type { Actor } from "./actor.ts";
import { check, checkMount, leg } from "./rules.ts";

export type Constraint = {
  id: string;
  carrier: string;
  rider: string;
  preset: string;
  mount: Mount;
  revision?: number;
  broken?: number[];
};
export type Residual = {
  distance: number;
  angle: number;
  force: number;
  broken: boolean;
  carrier: Point3;
  rider: Point3;
  goal: Point3;
};
export type Pair = Constraint & {
  links: Residual[];
  age: number;
};
const distanceLimit = 1e-4;
const lockState = (): Residual => ({
  distance: 0,
  angle: 0,
  force: 0,
  broken: false,
  carrier: zero(),
  rider: zero(),
  goal: zero(),
});
export function pair(c: Constraint): Pair {
  const links = c.mount.locks.map(lockState);
  for (const n of c.broken ?? []) if (links[n]) links[n].broken = true;
  return { ...duplicate(c), revision: c.revision ?? 0, links, age: 0 };
}
export function lockTemplate(): Lock {
  return {
    carrier: { joint: "handL", fraction: 0.75 },
    rider: { joint: "handR", fraction: 0.75 },
    strength: 1,
    influence: 0.5,
    slack: 0,
    priority: 1,
    damping: 0.38,
  };
}
export function validatePair(c: Fitted, r: Fitted, m: Mount) {
  checkMount(m);
  const known = (rig: Fitted, a?: Attachment) => {
    if (a) check(rig.bones.has(a.joint), "This character does not have " + a.joint);
  };
  known(c, m.carrierRoot);
  known(r, m.riderRoot);
  for (const l of m.locks) {
    known(c, l.carrier);
    known(r, l.rider);
  }
  for (const name of [...Object.keys(m.carrierPose ?? {}), ...Object.keys(m.carrierAim ?? {})])
    check(c.bones.has(name), "Missing carrier joint " + name);
  for (const name of [...Object.keys(m.riderPose ?? {}), ...Object.keys(m.riderAim ?? {})])
    check(r.bones.has(name), "Missing rider joint " + name);
}
function anchor(f: Fitted, a?: Attachment): JointPose {
  if (!a) return f.root;
  return pose(f.point(a), f.world[a.joint].rotation);
}
export function mountedRoot(c: Fitted, r: Fitted, m: Mount) {
  const base = anchor(c, m.carrierRoot);
  const q = m.followRotation === false ? c.root.rotation : base.rotation;
  const target = P.plus(
    base.position,
    P.rotate(q, P.scale(m.offset, m.relative ? c.model.height : 1)),
  );
  const rotation = P.combine(q, P.euler(...(m.angles ?? zero())));
  const delta = m.riderRoot ? localPoint(r.root, r.point(m.riderRoot)) : zero();
  return pose(P.minus(target, P.rotate(rotation, delta)), rotation);
}
// A plantigrade and a digitigrade suit may have very different rest bends.
// Resolve directions in parent-first order using the actual joint centres.
function direct(f: Fitted, directions: Mount["riderAim"], overrides: Mount["riderPose"]) {
  if (!directions) return;
  for (const name of f.list) {
    const d = directions[name];
    if (!d || overrides?.[name]) continue;
    const start = f.bones.get(name)!;
    const next = (
      { arm: "forearm", forearm: "hand", thigh: "shin", shin: "foot" } as Record<string, string>
    )[name.slice(0, -1)];
    const end =
      (next && f.bones.get(next + name.slice(-1))?.origin) ||
      (f.bones.get(name + ".2") ?? start).end;
    f.setRotation(name, P.combine(f.root.rotation, P.between(P.minus(end, start.origin), d)));
  }
}
export function positionPair(c: Fitted, r: Fitted, m: Mount, poseBoth = true) {
  if (poseBoth && m.carrierPose) {
    mixPose(c.local, m.carrierPose);
    c.begin();
  }
  if (poseBoth && m.riderPose) {
    mixPose(r.local, m.riderPose);
    r.begin();
  }
  if (poseBoth) {
    direct(c, m.carrierAim, m.carrierPose);
    direct(r, m.riderAim, m.riderPose);
  }
  if (!m.free) r.begin(r.local, mountedRoot(c, r, m));
}
function error(c: Fitted, r: Fitted, l: Lock, s: Residual) {
  const p = c.point(l.carrier),
    q = r.point(l.rider),
    source = c.world[l.carrier.joint];
  const goal = P.plus(p, P.rotate(source.rotation, l.position ?? zero()));
  const relative = P.rotate(P.inverse(source.rotation), P.minus(q, goal));
  const d = P.rotate(source.rotation, axisFilter(relative, l.axes));
  const mismatch = P.length(d);
  s.distance = Math.max(0, mismatch - (l.slack ?? 0));
  s.carrier = p;
  s.rider = q;
  s.goal = goal;
  return mismatch > distanceLimit ? P.scale(d, s.distance / mismatch) : zero();
}
function orient(c: Fitted, r: Fitted, l: Lock, s: Residual, strength: number, share: number) {
  const mask = l.rotationAxes;
  if (!mask?.some(Boolean)) {
    s.angle = 0;
    return;
  }
  const a = c.world[l.carrier.joint],
    b = r.world[l.rider.joint];
  const want = P.combine(a.rotation, P.euler(...(l.rotation ?? zero())));
  const diff = P.combine(P.inverse(want), b.rotation);
  const limited = axisFilter(angles(diff), mask);
  s.angle = Math.hypot(...limited);
  if (s.angle < 0.02 || !strength) return;
  // Express angular correction in world coordinates before splitting it
  // between the two participants. A local hinge can retain free twist.
  const correction = P.combine(P.combine(want, P.euler(...limited)), P.inverse(want));
  if (share > 0)
    c.setRotation(l.carrier.joint, P.combine(correction, a.rotation), strength * share);
  if (share < 1)
    r.setRotation(
      l.rider.joint,
      P.combine(P.inverse(correction), b.rotation),
      strength * (1 - share),
    );
}
// Solve the wrist, with its fitted contact subtracted in the requested
// palm orientation. A locked rotation always supersedes the grip hint.
function reachContact(
  f: Fitted,
  a: Attachment,
  target: Point3,
  pole: Point3 | undefined,
  gain: number,
  g?: HandGrip,
) {
  if (!g || !/^hand[LR](\.\d+)?$/.test(a.joint)) return f.reach(a, target, pole, gain);
  const side = a.joint[4] as "L" | "R";
  const { joint, rotation } = glove(f, side, g.along, g.palm);
  const q = P.combine(f.root.rotation, rotation);
  const offset = P.rotate(
    P.inverse(f.world[joint].rotation),
    P.minus(f.point(a), f.world[joint].position),
  );
  const wrist = P.minus(target, P.rotate(q, offset));
  const miss = f.reach({ joint }, wrist, pole, gain, false);
  f.setRotation(joint, q, gain);
  // If the wrist hits full extension, let the palm tip toward the goal.
  if (miss > 0.004) f.reach(a, target, pole, gain, false);
  return miss;
}
function pass(c: Fitted, r: Fitted, l: Lock, s: Residual, iteration: number) {
  if (s.broken || c.passive.has(l.carrier.joint) || r.passive.has(l.rider.joint)) return;
  const strength = l.strength ?? 1;
  if (!strength) return;
  const share = l.influence ?? 0.5;
  const damping = l.damping ?? 0.3;
  const gain = strength * (1 - damping * (iteration ? 0.46 : 0.18));
  orient(c, r, l, s, gain, share);
  const delta = error(c, r, l, s);
  if (s.distance < distanceLimit) return;
  const cp = l.carrierPole && worldPoint(c.root, l.carrierPole);
  const rp = l.riderPole && worldPoint(r.root, l.riderPole);
  const guided = !l.rotationAxes?.some(Boolean);
  if (share > 0)
    reachContact(
      c,
      l.carrier,
      P.plus(s.carrier, delta, share * gain),
      cp,
      clamp(gain + 0.16, 0, 1),
      guided ? l.carrierGrip : undefined,
    );
  if (share < 1)
    reachContact(
      r,
      l.rider,
      P.plus(s.rider, delta, -(1 - share) * gain),
      rp,
      clamp(gain + 0.16, 0, 1),
      guided ? l.riderGrip : undefined,
    );
}
export function solve(c: Fitted, r: Fitted, p: Pair, dt: number, iterations = 5, breakable = true) {
  const locks = p.mount.locks;
  while (p.links.length < locks.length) p.links.push(lockState());
  p.links.length = locks.length;
  p.age += dt;
  const order = locks
    .map((_, i) => i)
    .sort((a, b) => (locks[a].priority ?? 1) - (locks[b].priority ?? 1));
  for (const i of order) {
    const l = locks[i];
    if (p.links[i].broken || l.strength === 0 || l.rotationAxes?.some(Boolean)) continue;
    if (l.carrierGrip && l.carrier.joint.startsWith("hand"))
      c.digits.play(
        c,
        l.carrier.joint.split(".")[0],
        "Grip",
        l.carrierGrip.curl ?? 0.8,
        p.mount.carrierPose,
      );
    if (l.riderGrip && l.rider.joint.startsWith("hand"))
      r.digits.play(
        r,
        l.rider.joint.split(".")[0],
        "Grip",
        l.riderGrip.curl ?? 0.8,
        p.mount.riderPose,
      );
  }
  for (let it = 0; it < iterations; it++) {
    let miss = 0;
    for (const i of order) {
      const l = locks[i],
        s = p.links[i];
      pass(c, r, l, s, it);
      if (!s.broken) miss = Math.max(miss, s.distance, s.angle / 180);
    }
    if (miss < distanceLimit) break;
  }
  for (const [i, l] of locks.entries()) {
    const s = p.links[i];
    if (s.broken) continue;
    error(c, r, l, s);
    if (c.passive.has(l.carrier.joint) || r.passive.has(l.rider.joint)) {
      s.force = 0;
      continue;
    }
    orient(c, r, l, s, 0, 0);
    // Spring equivalent after the final solve, smoothed in seconds. A
    // freshly posed pair gets a short settling interval before breakage.
    const tension = (s.distance * 1800 + s.angle * 1.35) * (l.strength ?? 1);
    s.force += (tension - s.force) * ease(28 - 22 * (l.damping ?? 0.3), dt);
    if (breakable && p.age > 0.18 && l.breakForce && s.force > l.breakForce) s.broken = true;
  }
  return p.links.length > 0 && p.links.every((l) => l.broken);
}

export class Mounts {
  readonly pairs = new Map<string, Pair>();
  constructor(
    readonly actors: Map<string, Actor>,
    readonly report: (s: string) => void,
  ) {}
  find(rider: string) {
    return [...this.pairs.values()].find((c) => c.rider === rider);
  }
  related(id: string) {
    return [...this.pairs.values()].filter((c) => c.carrier === id || c.rider === id);
  }
  root(id: string) {
    let current = id,
      p = this.find(id);
    while (p && !p.mount.free) {
      current = p.carrier;
      p = this.find(current);
    }
    return this.actors.get(current);
  }
  validate(d: Constraint) {
    const c = this.actors.get(d.carrier),
      r = this.actors.get(d.rider);
    check(c && r && c !== r, "Choose a carrier and a different rider");
    validatePair(c.fit, r.fit, d.mount);
    const prev = this.find(d.rider);
    check(!prev || prev.id === d.id, "The rider is already mounted. Dismount first.");
    let ancestor: string | undefined = d.carrier;
    while (ancestor) {
      check(ancestor !== d.rider, "A character cannot carry itself in a circle");
      ancestor = this.find(ancestor)?.carrier;
    }
    return { c, r };
  }
  connect(d: Constraint, position = true) {
    const { c, r } = this.validate(d);
    const p = pair(d);
    if (c.doll) c.recover();
    if (r.doll) r.recover();
    const update = this.pairs.has(d.id);
    this.pairs.set(p.id, p);
    r.mount(!p.mount.free);
    if (p.mount.free && !update && position) {
      const frame = mountedRoot(c.fit, r.fit, d.mount);
      r.place(frame.position, angles(frame.rotation));
    }
    return p;
  }
  detach(id: string, place = true) {
    const p = this.pairs.get(id);
    if (!p) return;
    const c = this.actors.get(p.carrier),
      r = this.actors.get(p.rider);
    this.pairs.delete(id);
    if (r?.riding) {
      r.mount(false);
      if (c && place) {
        const at = worldPoint(c.root, [
          c.shape.radius + r.shape.radius + 0.56,
          r.shape.ground - c.shape.ground + 0.05,
          0,
        ]);
        r.place(at, [0, c.yaw, 0]);
      }
    }
  }
  release(actor: string) {
    for (const p of this.related(actor)) this.detach(p.id);
  }
  clear() {
    for (const id of this.pairs.keys()) this.detach(id, false);
  }
  evaluate(dt: number) {
    if (!this.pairs.size) return;
    const list: Pair[] = [],
      seen = new Set<string>();
    const visit = (p: Pair) => {
      if (seen.has(p.id)) return;
      seen.add(p.id);
      const above = this.find(p.carrier);
      if (above) visit(above);
      list.push(p);
    };
    for (const p of this.pairs.values()) visit(p);
    for (const p of list) {
      const c = this.actors.get(p.carrier),
        r = this.actors.get(p.rider);
      if (!c || !r || c.doll || r.doll) {
        this.detach(p.id);
        continue;
      }
      // Apply the walking pose before mounting. IK may adjust the waist,
      // never the carrier's locomotion chains (including segmented joints).
      const fixed = c.fit.protected;
      for (const name of c.fit.list) if (leg(name)) fixed.add(name);
      try {
        positionPair(c.fit, r.fit, p.mount);
        if (!p.mount.free) {
          r.root = r.fit.root;
          r.velocity = [...c.velocity];
        }
        const broken = solve(c.fit, r.fit, p, dt);
        if (broken) {
          this.detach(p.id);
          this.report("Mount released under load");
        }
      } finally {
        fixed.clear();
      }
    }
  }
  export(): Constraint[] {
    return [...this.pairs.values()].map(
      ({ id, carrier, rider, preset, mount, revision, links }) => ({
        id,
        carrier,
        rider,
        preset,
        revision,
        broken: links.flatMap((v, n) => (v.broken ? [n] : [])),
        mount: duplicate(mount),
      }),
    );
  }
}
