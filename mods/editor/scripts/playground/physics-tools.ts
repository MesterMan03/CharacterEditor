import { nameFor } from "./keymap.ts";
import type { Toolbox, Cursor } from "./toolbox.ts";
import { P, clamp, duplicate, zero } from "./space.ts";
import { cyan, mute, honey, fmt, type List } from "./ui.ts";
import type { Field } from "./logic.ts";
import { limbOf, limbLabel } from "./limbs.ts";
import { vector, field } from "./widgets.ts";
import { title } from "./motion.ts";
import { check } from "./rules.ts";
export function physicsTools(b: Toolbox) {
  const s = b.s,
    grab = b.game.grab;
  let loose = true,
    centre = false,
    amount = 10,
    duration = 4,
    burst = 16,
    radius = 3.5,
    collapse = false,
    fieldId = "",
    attached = false;
  const modes: Field["mode"][] = ["vortex", "float", "attract", "repel", "lift", "wind"];
  const source: Field = {
    at: zero(),
    axis: [1, 0.3, 0],
    id: "",
    radius: 3.5,
    enabled: true,
    strength: 14,
    falloff: false,
    mode: "vortex",
  };
  const add = (id: string, name: string, icon: string, hint: string, use: (p: Cursor) => void) =>
    b.add({ id, name, icon, hint, page: "Physics", use });
  const give = (p: Cursor, n: number) => {
    const { hit, ray, i } = p,
      o = hit.object;
    if (!o) return;
    b.select(o);
    s.edit("impulse", () => {
      if (collapse && o.kind === "actor" && !o.doll) s.ragdoll(o);
      if (o.frozen) o.freeze(false);
      const speed = amount * (i.shift ? 2 : 1) * n,
        mass = o.kind === "actor" && o.doll ? 3.5 : o.mass;
      s.issue({
        op: "impulse",
        id: o.id,
        vector: P.scale(ray.direction, clamp(speed * mass, -1e4, 1e4)),
        at: hit.at,
        joint: hit.anchor?.joint,
      });
      s.flash(hit.at, 0.18, n > 0 ? honey : cyan);
    });
  };
  b.add({
    id: "grab",
    name: "Grab",
    icon: "hand",
    page: "Physics",
    get hint() {
      return (
        "Drag to lift · Wheel for depth · " +
        nameFor(s.prefs.keys, "rotateGrab") +
        " rotates · RMB freezes · " +
        nameFor(s.prefs.keys, "throw") +
        " throws"
      );
    },
    mouse: (p) => {
      const { i, ray, hit, dt } = p;
      if (grab.current) {
        if (!i.held || i.alt || i.tap("throw"))
          grab.release(i.tap("throw") ? ray.direction : undefined, i.alt);
        else {
          if (i.down("rotateGrab")) grab.rotate(i.dx * 0.7, i.dy * 0.7);
          grab.drag(ray, dt, i.wheel, i.down("rotateGrab") ? grab.current.target : undefined);
        }
      } else if (i.pressed && hit.object) {
        b.select(hit.object);
        s.edit("grab", () => check(grab.start(hit, loose, centre), "Dismount the rider first"));
      }
    },
    guide: (g) => {
      const v = grab.current;
      if (!v) return;
      g.line(v.at, v.target, cyan, 2.1);
      g.dot(v.at, cyan, 5);
      g.dot(v.target, cyan, 7, true);
      g.label(v.target, fmt(v.depth, 1) + " m", cyan);
    },
  });
  add("push", "Push", "rocket", "Click to push · Shift doubles the impulse", (p) => give(p, 1));
  add("pull", "Pull", "hand", "Click to pull towards the lens", (p) => give(p, -1));
  add("freeze", "Freeze", "freeze", "Click to freeze or resume a body", ({ hit }) => {
    const o = hit.object;
    if (o) {
      b.select(o);
      s.issue({ op: "freeze", id: o.id, enabled: !o.frozen });
    }
  });
  add("ragdoll", "Ragdoll", "pose", "Click a character to drop or stand up", ({ hit }) => {
    const o = hit.object;
    if (o?.kind === "actor") {
      b.select(o);
      s.issue({ op: o.doll ? "recover" : "ragdoll", id: o.id });
    }
  });
  add(
    "limp",
    "Limp limb",
    "break",
    "Click a limb to disable it · Shift clears it",
    ({ hit, i, ray }) => {
      const o = hit.object,
        k = hit.anchor?.joint,
        limb = k && limbOf(k);
      if (o?.kind !== "actor" || !limb || !k) return s.report("Aim at an arm, leg or tail");
      b.select(o);
      s.edit("limp limb", () =>
        s.issue({
          op: "limb",
          id: o.id,
          joint: k,
          seconds: i.shift ? 0 : duration,
          vector: P.scale(ray.direction, 2),
          at: hit.at,
        }),
      );
    },
  );
  add("stand", "Recover", "up", "Click to clear ragdoll and disabled limbs", ({ hit }) => {
    const o = hit.object;
    if (o?.kind !== "actor") return;
    b.select(o);
    s.edit("stand up", () => {
      o.limbs.clear();
      if (o.doll) s.issue({ op: "recover", id: o.id });
      o.freeze(false);
    });
  });
  const blast = add(
    "blast",
    "Blast",
    "blast",
    "Click for a shockwave · Shift implodes",
    ({ hit, i }) =>
      s.edit("blast", () => {
        if (collapse)
          for (const o of s.actors.values())
            if (P.length(P.minus(o.position, hit.at)) < radius) s.ragdoll(o);
        s.issue({ op: "blast", at: hit.at, power: i.shift ? -burst : burst, radius });
      }),
  );
  blast.guide = (g, p) => {
    if (p) g.circle(p.hit.at, radius, p.i.shift ? cyan : honey);
  };
  add(
    "field",
    "Field",
    "wind",
    "Click to create a force field · Shift attaches it to the target",
    ({ hit, i }) => {
      s.edit("force field", () => {
        check(s.fields.size < 512, "Too many fields");
        const f = duplicate(source);
        f.id = s.authority.id("field");
        f.attach = i.shift || attached ? hit.object?.id : undefined;
        f.at = [...hit.at];
        s.fields.set(f.id, f);
        fieldId = f.id;
      });
    },
  );
  add("use", "Activate", "bolt", "Click a switch, device or wired object", ({ hit }) => {
    if (hit.object) {
      b.select(hit.object);
      s.issue({ op: "activate", id: hit.object.id });
    }
  });
  add("remove", "Remove", "trash", "Click an object to remove it", ({ hit }) => {
    if (hit.object) {
      s.choose(hit.object.id);
      b.remove();
    }
  });
  function fields(l: List) {
    const item = s.fields.get(fieldId),
      f = item ?? source;
    const change = (fn: () => void) => (item ? s.edit("adjust field", fn) : fn());
    l.header("Force fields", String(s.fields.size));
    if (s.fields.size)
      field(l, "Editing", item ? title(item.mode) + "  ·  " + item.id : "Next field", () =>
        b.dialogs.choose("Force fields", [
          {
            label: "New field",
            icon: "plus",
            run: () => {
              fieldId = "";
              b.arm("field");
            },
          },
          ...[...s.fields.values()].map((f) => ({
            label: title(f.mode) + "   ·   " + f.id,
            detail: fmt(f.radius, 1) + " m   ·   " + (f.enabled ? "On" : "Off"),
            icon: "wind",
            run: () => {
              fieldId = f.id;
              b.arm("field");
            },
            active: f === item,
          })),
        ]),
      );
    l.options(
      modes,
      f.mode,
      (v) =>
        change(() => {
          f.mode = v;
          if (v === "float") {
            f.strength = 10;
            f.falloff = false;
          }
        }),
      3,
      title,
    );
    if (f.mode === "wind")
      vector(l, b.dialogs, "Wind direction", f.axis, (v) => change(() => (f.axis = v)), "", 0.01);
    l.slider("Radius", f.radius, 0.2, 18, 0.1, (v) => change(() => (f.radius = v)), " m");
    l.slider("Strength", f.strength, -60, 100, 0.5, (v) => change(() => (f.strength = v)));
    l.toggle("Weaker near the edge", f.falloff, (v) => change(() => (f.falloff = v)));
    if (item) {
      l.toggle("Enabled", f.enabled, (v) => change(() => (f.enabled = v)));
      const target = f.attach && s.objects.get(f.attach);
      if (!target) vector(l, b.dialogs, "Centre", f.at, (v) => change(() => (f.at = v)));
      l.row([
        [
          "Copy settings",
          () => {
            Object.assign(source, duplicate(f));
            fieldId = "";
            b.arm("field");
          },
        ],
        ["Remove", () => s.edit("remove field", () => s.fields.delete(f.id)), "danger"],
      ]);
      if (target)
        l.button("Detach from " + target.name, () =>
          change(() => {
            f.at = [...target.position];
            f.attach = undefined;
          }),
        );
      else if (s.selection)
        l.button("Attach to " + s.selection.name, () => change(() => (f.attach = s.selected)));
    } else l.toggle("Attach to clicked object", attached, (v) => (attached = v));
  }
  b.install({
    page: "Physics",
    draw: (l) => {
      b.grid(l, [
        "grab",
        "freeze",
        "ragdoll",
        "push",
        "pull",
        "blast",
        "limp",
        "stand",
        "field",
        "select",
        "use",
        "remove",
      ]);
      l.space(2);
      l.note(b.active.hint, cyan);
      if (b.tool === "grab") {
        l.header("Physics handle");
        l.toggle(
          "Grab individual limbs",
          loose,
          (v) => (loose = v),
          "Let the character go limp when you grab a joint",
        );
        l.toggle("Hold at centre of mass", centre, (v) => (centre = v));
        l.toggle("Keep prop orientation", grab.lockRotation, (v) => (grab.lockRotation = v));
        l.slider("Spring stiffness", grab.strength, 4, 50, 0.5, (v) => (grab.strength = v));
        l.slider("Max force", grab.force, 200, 15000, 100, (v) => (grab.force = v), " N");
        l.slider("Throw speed", grab.throwSpeed, 1, 55, 0.5, (v) => (grab.throwSpeed = v), " m/s");
      } else if (["push", "pull", "blast"].includes(b.tool)) {
        l.header("Impulse");
        if (b.tool === "blast") {
          l.slider("Shockwave", burst, 1, 66, 0.5, (v) => (burst = v));
          l.slider("Radius", radius, 0.25, 18, 0.25, (v) => (radius = v), " m");
        } else l.slider("Speed", amount, 0.25, 55, 0.25, (v) => (amount = v), " m/s");
        l.toggle("Knock characters over", collapse, (v) => (collapse = v));
      } else if (b.tool === "limp") {
        l.slider("Limp duration", duration, 0.5, 20, 0.25, (v) => (duration = v), " s");
      }
      if (b.tool === "field" || s.fields.size) fields(l);
      const a = s.subject;
      if (a) {
        l.rule();
        l.header("Body", a.status);
        l.row([
          [
            a.doll ? "Stand up" : "Go limp",
            () => s.issue({ op: a.doll ? "recover" : "ragdoll", id: a.id }),
          ],
          [
            "Catch pose",
            a.doll
              ? () =>
                  s.edit("catch pose", () => {
                    s.recover(a, true);
                    b.open("Pose");
                  })
              : null,
          ],
        ]);
        for (const [k, v] of a.limbs.states)
          l.button(
            limbLabel(k) +
              "   ·   " +
              (v.remaining ? fmt(v.remaining, 1) + " s" : fmt(v.damage * 100, 0) + "%") +
              "   ·   Reset",
            () => s.issue({ op: "limb", id: a.id, joint: k, seconds: 0 }),
          );
        l.row([
          [
            "Drop all",
            () =>
              s.edit("ragdoll cast", () => {
                for (const a of s.actors.values()) s.ragdoll(a);
              }),
          ],
          [
            "Stand all",
            () =>
              s.edit("recover cast", () => {
                for (const a of s.actors.values()) {
                  s.recover(a);
                  a.freeze(false);
                  a.limbs.clear();
                }
              }),
          ],
        ]);
      }
      if (s.selection) {
        l.rule();
        l.header("Selection", String(s.selectionGroup().length));
        l.row([
          ["Freeze", () => b.apply("freeze", (o) => o.freeze(true))],
          ["Thaw", () => b.apply("thaw", (o) => o.freeze(false))],
          ["Delete", () => b.remove(), "danger"],
        ]);
      }
    },
    guide: (g, p) => {
      const active = s.fields.get(fieldId);
      for (const f of s.fields.values()) {
        const v = (f.attach ? s.objects.get(f.attach)?.position : undefined) ?? f.at;
        const c = !f.enabled ? mute : f === active ? honey : cyan;
        g.dot(v, c, 5, true);
        if (f === active || s.fields.size <= 5) {
          g.circle(v, f.radius, c);
          if (f === active) g.circle(v, f.radius, c, 0, 0.4);
          g.label(v, title(f.mode), c);
        }
      }
      if (b.tool === "field" && p) g.circle(p.hit.at, source.radius, cyan);
    },
  });
}
