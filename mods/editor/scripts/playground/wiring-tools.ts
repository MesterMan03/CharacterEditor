import type { JointSettings, Wire, ConstraintKind } from "@mods/playground";
import type { Toolbox, Cursor } from "./toolbox.ts";
import type { Gate, Relay } from "./logic.ts";
import {
  P,
  duplicate,
  distance,
  localPoint,
  worldPoint,
  right,
  zero,
  type Point3,
} from "./space.ts";
import { type List, fmt, cyan, honey, mute, short, accent } from "./ui.ts";
import { vector, axes } from "./widgets.ts";
import { title } from "./motion.ts";
import { check, connections, actions, checkJoint } from "./rules.ts";
const label = (v: ConstraintKind) => (v === "nocollide" ? "No collide" : title(v));
const cable = (v: ConstraintKind) => v === "rope" || v === "spring" || v === "winch";
const triggers = ["press", "touch", "impact", "timer"] as const;
const gateName = (v: Gate) =>
  ({
    every: "Always",
    once: "Only once",
    alternate: "Every other",
    powered: "If powered",
    off: "If off",
  })[v];
const newJoint = (): JointSettings => ({
  kind: "weld",
  a: "",
  b: "",
  stiffness: 150,
  damping: 20,
  speed: 2,
  force: 500,
  axis: [1, 0, 0],
  breakForce: 0,
  contacts: false,
});
const newWire = (): Relay => ({
  source: "",
  target: "",
  id: "",
  enabled: true,
  action: "activate",
  event: "press",
  gate: "every",
  interval: 2,
  delay: 0,
  threshold: 0,
  count: 0,
  cooldown: 0.2,
});
export function wiringTools(b: Toolbox) {
  const s = b.s,
    joints = s.joints,
    system = s.circuit;
  let a = "",
    anchor: Point3 = zero(),
    link = "",
    wire = "",
    j = newJoint(),
    w = newWire(),
    measure = true,
    centres = false;
  let signals = false,
    filter = false;
  const clear = () => {
    a = "";
    anchor = zero();
  };
  const name = (key: string) => s.objects.get(key)?.name ?? "Missing";
  const pair = (x: string, y: string) => name(x) + " → " + name(y);
  const join = (p: Cursor, signal: boolean) => {
    const { hit } = p,
      o = hit.object;
    check(o, signal ? "Choose an input or output" : "Click a prop");
    check(signal || o.kind === "prop", "Choose props here. Use Mounting for characters.");
    if (a && !s.objects.has(a)) clear();
    const local = centres ? zero() : localPoint(o.root, hit.at);
    if (!a) {
      a = o.id;
      anchor = local;
      s.choose(a);
      return;
    }
    const start = s.objects.get(a)!;
    if (signal) {
      const { action, event, delay, threshold, gate, interval, cooldown } = w;
      const spec: Wire = { source: a, target: o.id, action, event, delay, threshold };
      s.edit("wire " + name(a), () => {
        s.issue({ op: "wire", wire: spec });
        const last = [...system.wires.values()].at(-1)!;
        last.gate = gate;
        last.interval = interval;
        last.cooldown = cooldown;
        last.next = s.seconds + interval;
        wire = last.id;
      });
    } else {
      check(o !== start, "Pick a second prop");
      const l = cable(j.kind);
      const spec: JointSettings = {
        ...duplicate(j),
        a,
        b: o.id,
        localA: anchor,
        localB: l ? local : undefined,
      };
      if (l && measure)
        spec.length = Math.max(
          0.01,
          distance(worldPoint(start.root, anchor), worldPoint(o.root, local)),
        );
      if (j.kind !== "spring") delete spec.stiffness;
      if (j.kind === "slider") spec.length = j.length ?? 1;
      s.issue({ op: "link", joint: spec });
      link = [...joints.all.keys()].at(-1)!;
    }
    s.choose(o.id);
    s.report(signal ? "Signal connected" : label(j.kind) + " connected");
    clear();
  };
  for (const [id, n, icon, hint] of [
    ["link", "Join", "wire", "Click the first prop, then another prop"],
    ["wire", "Wire", "bolt", "Click a source, then the object it controls"],
  ] as const) {
    b.add({
      page: "Wiring",
      id,
      name: n,
      icon,
      hint,
      arm: () => {
        signals = id === "wire";
        if (signals) wire = "";
        else link = "";
        clear();
      },
      use: (p) => join(p, id === "wire"),
      cancel: clear,
    });
  }
  b.add({
    page: "Wiring",
    id: "unlink",
    name: "Unlink",
    icon: "break",
    hint: "Click to remove all joints from a prop · Shift removes wires",
    use: (p) => {
      const o = p.hit.object;
      if (!o) return;
      s.edit("disconnect", () => {
        if (p.i.shift) system.drop(o.id);
        else joints.drop(o.id);
      });
    },
  });
  function physical(l: List) {
    const row = joints.all.get(link);
    const value = row?.spec ?? j;
    const replace = (delta: Partial<JointSettings>) => {
      const prior = joints.all.get(link);
      if (!prior) {
        Object.assign(j, delta);
        return;
      }
      const next = { ...prior.spec, ...delta };
      checkJoint(next);
      s.edit("adjust " + label(next.kind), () => {
        joints.remove(prior.id);
        joints.add(next, prior.id, prior.enabled);
      });
    };
    l.header(
      row ? "Joint" : "New joint",
      row ? fmt(row.strain, 0) + " N" : String(joints.all.size) + " live",
    );
    if (!row) {
      l.options(
        connections,
        value.kind,
        (v) => {
          j.kind = v;
          b.arm("link");
        },
        3,
        label,
      );
      l.toggle("Anchor at prop centres", centres, (v) => (centres = v));
    } else {
      l.note(label(row.spec.kind) + "   ·   " + pair(row.spec.a, row.spec.b), cyan);
      l.row([
        [
          row.enabled ? "Disable" : "Enable",
          () => s.edit("toggle joint", () => joints.enable(row, !row.enabled)),
        ],
        ["Remove", () => s.edit("remove joint", () => joints.remove(row.id)), "danger"],
      ]);
    }
    if (cable(value.kind) || value.kind === "slider") {
      if (!row && cable(value.kind))
        l.toggle("Measure distance on placement", measure, (v) => (measure = v));
      if (!measure || row || value.kind === "slider")
        l.slider(
          value.kind === "slider" ? "Travel" : "Length",
          value.length ?? 1,
          0.05,
          30,
          0.05,
          (v) => replace({ length: v }),
          " m",
        );
    }
    if (value.kind === "spring")
      l.slider("Stiffness", value.stiffness ?? 150, 2, 2000, 2, (v) => replace({ stiffness: v }));
    if (value.kind === "motor" || value.kind === "spring") {
      l.slider("Damping", value.damping ?? 22, 0, 120, 1, (v) => replace({ damping: v }));
      l.slider("Max force", value.force ?? 500, 10, 5000, 10, (v) => replace({ force: v }), " N");
    }
    if (value.kind === "motor" || value.kind === "winch")
      l.slider(
        "Speed",
        value.speed ?? 2,
        -20,
        20,
        0.1,
        (v) => replace({ speed: v }),
        value.kind === "motor" ? " rad/s" : " m/s",
      );
    if (["motor", "hinge", "slider"].includes(value.kind)) {
      const axis = value.axis ?? right;
      l.header("First prop axis");
      l.options(axes, axes[axis.findIndex((v) => Math.abs(v) === 1)], (axis) =>
        replace({ axis: axes.map((x) => Number(x === axis)) as Point3 }),
      );
    }
    if (value.kind !== "nocollide") {
      l.toggle("Allow contacts", !!value.contacts, (v) => replace({ contacts: v }));
      l.toggle("Break under load", !!value.breakForce, (v) =>
        replace({ breakForce: v ? 1500 : 0 }),
      );
      if (value.breakForce)
        l.slider(
          "Break force",
          value.breakForce,
          10,
          25000,
          10,
          (v) => replace({ breakForce: v }),
          " N",
        );
    }
    if (row && value.kind !== "nocollide") {
      vector(
        l,
        b.dialogs,
        "Anchor on " + short(name(value.a), 132),
        value.localA ?? zero(),
        (v) => replace({ localA: v }),
        "m",
        0.002,
        -80,
        80,
      );
      vector(
        l,
        b.dialogs,
        "Anchor on " + short(name(value.b), 132),
        value.localB ?? zero(),
        (v) => replace({ localB: v }),
        "m",
        0.002,
        -80,
        80,
      );
    }
    if (!row && j.kind === "weld")
      l.note(
        "Weld preserves the current distance and rotation. Use Freeze to hold everything still while building.",
      );
    if (!row && cable(j.kind)) l.note("The two clicked points become the cable ends.");
    if (!row && ["hinge", "motor", "ball"].includes(j.kind))
      l.note("The first click sets the pivot. Use a fixed prop as an anchor.");
  }
  function wiring(l: List) {
    const q = system.wires.get(wire);
    const value = q ?? w;
    const set = (change: Partial<Relay>) => {
      if (!q) {
        Object.assign(w, change);
        return;
      }
      s.edit("adjust wire", () => {
        Object.assign(q, change);
        if (change.interval) q.next = s.seconds + q.interval;
      });
    };
    l.header(q ? "Signal" : "New signal", q ? q.count + " pulses" : system.wires.size + " wired");
    if (q) {
      l.note(pair(q.source, q.target), cyan);
      l.row([
        [q.enabled ? "Disable" : "Enable", () => set({ enabled: !q.enabled })],
        ["Test", () => s.edit("fire wire", () => system.fire(q))],
        ["Remove", () => s.edit("remove wire", () => system.remove(q.id)), "danger"],
      ]);
      if (q.gate === "once" || q.gate === "alternate")
        l.button("Reset counter", () => set({ count: 0 }));
    }
    l.header("When this happens");
    l.options(triggers, value.event ?? "press", (event) => set({ event, threshold: 0 }), 4, title);
    if (value.event === "timer")
      l.slider("Interval", value.interval, 0.1, 15, 0.1, (interval) => set({ interval }), " s");
    if (value.event === "impact")
      l.slider(
        "Impact threshold",
        value.threshold ?? 0,
        0,
        15000,
        10,
        (threshold) => set({ threshold }),
        " N",
      );
    l.header("Do this");
    l.options(actions, value.action, (v) => set({ action: v }), 3, title);
    l.select(
      "Gate",
      ["every", "once", "alternate", "powered", "off"] as Gate[],
      value.gate,
      (v) => set({ gate: v }),
      gateName,
    );
    l.slider("Delay", value.delay ?? 0, 0, 20, 0.05, (delay) => set({ delay }), " s");
    l.slider("Cooldown", value.cooldown, 0, 8, 0.05, (cooldown) => set({ cooldown }), " s");
    if (!q)
      l.note(
        "Press runs when a device is used or a pressure plate is stepped on. A camera signal switches to a shot linked to the target.",
      );
  }
  const pick = () => {
    const items = signals
      ? [...system.wires.values()]
          .filter((q) => !filter || q.source === s.selected || q.target === s.selected)
          .map((q) => ({
            label: pair(q.source, q.target),
            detail: title(q.event ?? "press") + "  →  " + title(q.action) + "   ·   " + q.id,
            icon: "bolt",
            active: wire === q.id,
            run: () => {
              b.arm("select");
              wire = q.id;
            },
          }))
      : [...joints.all.values()]
          .filter((v) => !filter || v.spec.a === s.selected || v.spec.b === s.selected)
          .map((v) => ({
            label: pair(v.spec.a, v.spec.b),
            detail: label(v.spec.kind) + "   ·   " + v.id,
            icon: "wire",
            active: link === v.id,
            run: () => {
              b.arm("select");
              link = v.id;
            },
          }));
    if (!items.length) {
      s.report(filter ? "No links on the selected object" : "No links yet");
      return;
    }
    b.dialogs.choose(signals ? "Signals" : "Physical joints", items);
  };
  b.install({
    page: "Wiring",
    draw: (l) => {
      l.row([
        [
          "Joints",
          () => {
            signals = false;
            b.arm("link");
          },
          signals ? "" : "on",
        ],
        [
          "Signals",
          () => {
            signals = true;
            b.arm("wire");
          },
          signals ? "on" : "",
        ],
      ]);
      l.row([
        [
          "+ New",
          () => b.arm(signals ? "wire" : "link"),
          ["link", "wire"].includes(b.tool) ? "on" : "",
        ],
        ["Browse", pick],
        ["Unlink", () => b.arm("unlink"), b.tool === "unlink" ? "on" : ""],
      ]);
      l.row([
        ["Select", () => b.arm("select"), b.tool === "select" ? "on" : ""],
        ["Activate", () => b.arm("use"), b.tool === "use" ? "on" : ""],
        ["Freeze", () => b.arm("freeze"), b.tool === "freeze" ? "on" : ""],
      ]);
      if (a && s.objects.has(a)) {
        l.button("From " + name(a) + "   ·   Cancel", clear, "on");
        l.note(signals ? "Choose an output in the scene." : "Click the second prop.", cyan);
      } else l.note(b.active.hint, cyan);
      if (signals) wiring(l);
      else physical(l);
      l.toggle("Show only linked to selection", filter, (v) => (filter = v));
    },
    guide: (g, p) => {
      const from = s.objects.get(a);
      if (from && p) {
        const start = worldPoint(from.root, anchor);
        g.line(start, p.hit.at, honey, 2.4);
        g.dot(start, honey);
        g.dot(p.hit.at, cyan);
      }
      let n = 0;
      if (signals) {
        for (const q of system.wires.values()) {
          if (filter && q.source !== s.selected && q.target !== s.selected) continue;
          const left = s.objects.get(q.source),
            right = s.objects.get(q.target);
          if (!left || !right || n++ > 80) continue;
          const color = !q.enabled ? mute : q.id === wire ? honey : cyan;
          g.line(left.position, right.position, color, q.id === wire ? 3 : 1.55);
          g.dot(P.lerp(left.position, right.position, 0.8), color);
          if (q.id === wire)
            g.label(P.lerp(left.position, right.position, 0.5), title(q.action), color);
        }
      } else {
        for (const v of joints.all.values()) {
          if (filter && v.spec.a !== s.selected && v.spec.b !== s.selected) continue;
          const left = s.objects.get(v.spec.a),
            right = s.objects.get(v.spec.b);
          if (!left || !right || n++ > 80) continue;
          const color = !v.enabled ? mute : v.id === link ? honey : accent;
          const p = worldPoint(left.root, v.spec.localA ?? zero()),
            q = worldPoint(right.root, v.spec.localB ?? zero());
          g.line(left.position, p, color, 1);
          g.line(p, q, color, 1.8);
          g.line(q, right.position, color, 1);
          g.dot(p, color, 3.8);
          g.dot(q, color, 3.8);
          if (v.id === link) g.label(p, label(v.spec.kind), color);
        }
      }
    },
  });
}
