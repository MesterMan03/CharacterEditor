import type { Plan, Blueprint, Pack } from "@mods/playground";
import { P, pose, angles, zero, duplicate } from "./space.ts";
import type { Assembly } from "./assembly.ts";
import { check, checkPlan, qualified } from "./rules.ts";
import { propSettings } from "./prop.ts";
import type { Session } from "./session.ts";

export function preparePlan(s: Session, plan: Plan, provider: string): Assembly {
  checkPlan(plan);
  const props = plan.parts.map((t) => {
    const ref = qualified(provider, t.prop);
    const kind = s.mod.shelf.props.get(ref);
    check(kind, "Enable the pack for " + ref);
    const behavior = t.behavior && qualified(provider, t.behavior);
    if (behavior) check(s.mod.shelf.behaviors.has(behavior), "Missing behavior " + behavior);
    return {
      id: t.id,
      type: ref,
      name: t.name ?? kind.name,
      visible: true,
      root: pose(t.at, P.euler(...(t.angles ?? zero()))),
      options: propSettings(kind, t.options),
      velocity: zero(),
      angular: zero(),
      cooldown: 0,
      behavior,
      nextThink: 0,
    };
  });
  const joints = (plan.joints ?? []).map(({ enabled = true, ...spec }, i) => ({
    id: "j" + i,
    enabled,
    spec,
  }));
  const signals = (plan.signals ?? []).map((w, i) => ({
    ...w,
    id: "w" + i,
    gate: w.gate ?? ("every" as const),
    enabled: w.enabled ?? true,
    interval: w.interval ?? 2,
    cooldown: w.cooldown ?? 0.2,
    count: 0,
  }));
  const fields = (plan.fields ?? []).map((f, i) => ({
    ...f,
    id: "f" + i,
    axis: f.axis ?? ([0, 1, 0] as [number, number, number]),
    at: props.find((p) => p.id === f.attach)!.root.position,
    enabled: f.enabled ?? true,
    falloff: f.falloff ?? true,
  }));
  return { props, joints, signals, fields };
}

/** Strip transient simulation state. Re-number the parts so an exported
 * plan never refers to the source scene, its controllers or engine handles. */
export function exportPlan(a: Assembly, name: string): Pack {
  const ids = new Map(a.props.map((p, i) => [p.id, "part-" + (i + 1)]));
  const resolve = (key: string) => {
    const id = ids.get(key);
    check(id, "Only internal connections can be exported");
    return id;
  };
  const id =
    "plan-" +
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 42);
  const plan: Blueprint = {
    id,
    name,
    parts: a.props.map((o) => ({
      id: resolve(o.id),
      prop: o.type,
      name: o.name.slice(0, 96),
      at: o.root.position,
      angles: angles(o.root.rotation),
      options: o.options,
      behavior: o.behavior,
    })),
    joints: a.joints.map(({ spec, enabled }) => ({
      ...spec,
      a: resolve(spec.a),
      b: resolve(spec.b),
      enabled,
    })),
    signals: a.signals.map(
      ({ source, target, event, action, gate, threshold, delay, interval, cooldown, enabled }) => ({
        source: resolve(source),
        target: resolve(target),
        event,
        action,
        gate,
        threshold,
        delay,
        interval,
        cooldown,
        enabled,
      }),
    ),
    fields: a.fields.map(({ mode, attach, axis, radius, strength, enabled, falloff }) => ({
      mode,
      attach: resolve(attach!),
      axis,
      radius,
      strength,
      enabled,
      falloff,
    })),
  };
  checkPlan(plan);
  return { blueprints: [duplicate(plan)] };
}
