import type { Session } from "./session.ts";
import type { Object3D } from "./room.ts";
import type { Connection } from "./joints.ts";
import type { Field, Relay } from "./logic.ts";
import { snapshot, type PropState } from "./scene.ts";
import { validateField, validateSignal, validateProp } from "./scene-format.ts";
import { check, checkJoint, key } from "./rules.ts";
import { P, angles, duplicate, turn, worldPoint, pose, type Point3 } from "./space.ts";
export interface Assembly {
  props: PropState[];
  joints: Connection[];
  signals: Relay[];
  fields: Field[];
}
const set = (os: Object3D[]) => new Set(os.map((o) => o.id));
export function linked(s: Session, ids: Set<string>) {
  const edges = [
    ...[...s.joints.all.values()].map(({ spec }) => [spec.a, spec.b]),
    ...[...s.circuit.wires.values()].map((w) => [w.source, w.target]),
    ...[...s.mounts.pairs.values()].map((m) => [m.carrier, m.rider]),
  ];
  const graph = new Map<string, Set<string>>();
  for (const [a, b] of edges) {
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a)!.add(b);
    graph.get(b)!.add(a);
  }
  for (const v of ids) for (const to of graph.get(v) ?? []) ids.add(to);
  return ids;
}
export function captureAssembly(s: Session, selection = s.selectionGroup()): Assembly {
  const ids = set(selection.filter((o) => o.kind === "prop"));
  check(ids.size, "Select some props to copy");
  const { scene } = snapshot(s);
  const props = scene.props.filter((p) => ids.has(p.id));
  const min: Point3 = [Infinity, Infinity, Infinity],
    max: Point3 = [-Infinity, -Infinity, -Infinity];
  for (const p of props) {
    const half = P.scale(p.options.size!, 0.5);
    for (let c = 0; c < 8; c++) {
      const v = worldPoint(p.root, half.map((x, k) => (c & (1 << k) ? x : -x)) as Point3);
      v.forEach((v, k) => {
        min[k] = Math.min(min[k], v);
        max[k] = Math.max(max[k], v);
      });
    }
  }
  const pivot = P.lerp(min, max, 0.5);
  pivot[1] = min[1];
  for (const p of props) p.root.position = P.minus(p.root.position, pivot);
  const fields = scene.fields.filter((f) => f.attach && ids.has(f.attach));
  for (const f of fields) f.at = P.minus(f.at, pivot);
  return {
    props,
    joints: scene.joints.filter(({ spec }) => ids.has(spec.a) && ids.has(spec.b)),
    signals: scene.signals.filter((w) => ids.has(w.source) && ids.has(w.target)),
    fields,
  };
}
export function validateAssembly(a: Assembly, s: Session) {
  check(
    a &&
      Array.isArray(a.props) &&
      a.props.length &&
      a.props.length <= 1024 &&
      Array.isArray(a.joints) &&
      a.joints.length <= 2048 &&
      Array.isArray(a.signals) &&
      a.signals.length <= 4096 &&
      Array.isArray(a.fields) &&
      a.fields.length <= 512,
    "Invalid assembly",
  );
  const ids = new Set<string>(),
    has = (id: string) => ids.has(id);
  for (const p of a.props) {
    check(p && key(p.id) && !has(p.id), "Invalid assembly part");
    validateProp(p);
    check(s.mod.shelf.props.has(p.type), "Enable the pack for " + p.type);
    ids.add(p.id);
  }
  for (const j of a.joints) {
    checkJoint(j.spec);
    check(has(j.spec.a) && has(j.spec.b) && typeof j.enabled === "boolean", "Broken connection");
  }
  for (const w of a.signals) validateSignal(w, has);
  for (const f of a.fields) validateField(f, has);
}
function connect(
  s: Session,
  a: Omit<Assembly, "props">,
  ids: Map<string, string>,
  at: Point3,
  yaw = 0,
) {
  for (const { spec, enabled } of a.joints) {
    if (ids.has(spec.a) && ids.has(spec.b))
      s.joints.add({ ...spec, a: ids.get(spec.a)!, b: ids.get(spec.b)! }, undefined, enabled);
  }
  for (const w of a.signals) {
    if (!ids.has(w.source) || !ids.has(w.target)) continue;
    const { event, action, threshold, delay, enabled, gate, interval, cooldown } = w;
    s.circuit.connect(
      { event, action, threshold, delay, source: ids.get(w.source)!, target: ids.get(w.target)! },
      { enabled, gate, interval, cooldown },
    );
  }
  for (const source of a.fields)
    if (source.attach && ids.has(source.attach)) {
      check(s.fields.size < 512, "Too many fields");
      const f = duplicate(source);
      f.id = s.authority.id("field");
      f.attach = ids.get(source.attach);
      f.at = worldPoint(pose(at, turn(yaw)), f.at);
      f.axis = P.rotate(turn(yaw), f.axis);
      s.fields.set(f.id, f);
    }
}
export function stamp(
  s: Session,
  copy: Assembly,
  at: Point3,
  yaw = 0,
  owner = s.authority.host,
  select = true,
) {
  validateAssembly(copy, s);
  check(s.props.size + copy.props.length <= 1024, "Object limit reached");
  check(
    s.joints.all.size + copy.joints.length <= 2048 &&
      s.circuit.wires.size + copy.signals.length <= 4096 &&
      s.fields.size + copy.fields.length <= 512,
    "Connection limit reached",
  );
  const ids = new Map<string, string>(),
    basis = pose(at, turn(yaw));
  s.edit("place assembly", () => {
    try {
      for (const p of copy.props) {
        const o = s.spawn(
          p.type,
          worldPoint(basis, p.root.position),
          angles(P.combine(basis.rotation, p.root.rotation)),
          duplicate(p.options),
          undefined,
          owner,
        );
        ids.set(p.id, o.id);
        o.name = p.name;
        o.visible = p.visible;
        o.behavior = p.behavior;
      }
      connect(s, copy, ids, at, yaw);
    } catch (error) {
      // A shared session cannot rewind unrelated players to roll back a
      // failed stamp. Release just the new parts and their connections.
      for (const id of ids.values()) s.forget(id);
      throw error;
    }
    if (select) {
      s.choose();
      for (const id of ids.values()) s.choose(id, true);
    }
  });
  return ids;
}
export function duplicateGroup(s: Session, offset: Point3 = [1.1, 0.05, 0]) {
  const rows = s.selectionGroup();
  if (!rows.length) return;
  if (s.shared) {
    s.issue(...rows.map((o) => ({ op: "clone" as const, id: o.id })));
    return;
  }
  s.edit("duplicate group", () => {
    const ids = new Map<string, string>();
    const joints = s.joints.export(),
      signals = s.circuit.export(),
      fields = [...s.fields.values()],
      mounts = s.mounts.export();
    s.choose();
    for (const o of rows) {
      const next = s.clone(o, offset);
      next.name = o.name.slice(0, 149) + " copy";
      next.visible = o.visible;
      if (o.kind === "actor" && next.kind === "actor") {
        next.goal = o.goal ? duplicate(o.goal) : undefined;
        const weapon = s.weapons.get(o.id)?.ref;
        if (weapon) s.weapons.equip(next.id, weapon);
      }
      ids.set(o.id, next.id);
      s.choose(next.id, true);
    }
    for (const id of ids.values()) {
      const a = s.actors.get(id);
      if (!a) continue;
      if (a.goal?.target) a.goal.target = ids.get(a.goal.target) ?? a.goal.target;
      if (a.goal?.at) a.goal.at = P.plus(a.goal.at, offset);
      if (a.goal?.points) a.goal.points = a.goal.points.map((p) => P.plus(p, offset));
      for (const p of a.motion.state.pins) if (p.follow) p.follow = ids.get(p.follow) ?? p.follow;
    }
    for (const m of mounts)
      if (ids.has(m.carrier) && ids.has(m.rider))
        s.mounts.connect(
          {
            ...m,
            id: s.authority.id("mount"),
            carrier: ids.get(m.carrier)!,
            rider: ids.get(m.rider)!,
          },
          false,
        );
    connect(s, { joints, signals, fields }, ids, offset);
  });
}
