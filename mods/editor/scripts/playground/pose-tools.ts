import { DigitTools } from "./digit-tools.ts";
import type { Attachment } from "@mods/playground";
import { P, clamp, distance, angles, zero, localPoint, worldPoint, type Point3 } from "./space.ts";
import type { Toolbox } from "./toolbox.ts";
import type { Actor } from "./actor.ts";
import { type Pin, jointLabel, leg } from "./skeleton.ts";
import { full, field, vector, masks, subject } from "./widgets.ts";
import {
  jointMenu,
  attachmentFields,
  chooseAnchor,
  drawRig,
  pickGuide,
  flipAngle,
  mirrorNames,
} from "./rig-tools.ts";
import { type List, fmt, cyan, honey, accent } from "./ui.ts";
import { loadItem, saveItem } from "./library.ts";
import { capturePose, restorePose, turned, hold, unpose, type SavedPose } from "./pose-data.ts";
import { check } from "./rules.ts";
import { regions, type Region, title } from "./motion.ts";
const points = ["Joint", "Bone", "Surface"] as const;
type Mode = (typeof points)[number];
const tabs = ["IK pins", "Bend", "Digits", "Poses"] as const;
type Drag = { a: Actor; slot: number; depth: number; offset: Point3 };
export function poseTools(b: Toolbox) {
  const s = b.s,
    digits = new DigitTools();
  let tab: (typeof tabs)[number] = "IK pins",
    mode: Mode = "Bone",
    slot = 0,
    joint = "handR",
    drag: Drag | undefined;
  let xray = true,
    symmetry = false,
    snap = false,
    pinRotation = false,
    clipboard: SavedPose | undefined,
    blend = 1,
    region: Region = "all";
  const target = (pin: Pin) => {
    const tr = pin.follow && s.resolve(pin.follow, pin.socket);
    return tr ? worldPoint(tr, pin.at) : pin.at;
  };
  const seat = (a: Actor) => s.mounts.related(a.id).some((p) => p.carrier === a.id);
  const ready = (a: Actor) => {
    check(!a.doll, "Catch the ragdoll pose or recover first");
    check(s.authority.canEdit(s.authority.host, a.id), "Select a character you control");
  };
  const append = (a: Actor, anchor: Attachment, at: Point3) => {
    ready(a);
    const pins = a.motion.state.pins;
    s.issue({
      op: "pin",
      id: a.id,
      pin: {
        anchor,
        at,
        weight: 1,
        rotation: pinRotation ? [...a.fit.world[anchor.joint].rotation] : undefined,
      },
    });
    slot = pins.length - 1;
    joint = anchor.joint;
  };
  const set = (a: Actor, change: Partial<Pin>, k = slot) => {
    ready(a);
    const pin = a.motion.state.pins[k];
    check(pin, "Pin unavailable");
    s.issue({ op: "pin", id: a.id, index: k, pin: { ...pin, ...change } });
  };
  const move = (a: Actor, at: Point3, index = slot) => {
    const p = a.motion.state.pins[index],
      tr = p.follow && s.resolve(p.follow, p.socket);
    set(a, { at: tr ? localPoint(tr, at) : at }, index);
  };
  const release = () => (drag = undefined);
  b.add({
    page: "Pose",
    id: "pin",
    icon: "pin",
    name: "Pin & drag",
    hint: "Drag a joint or pin · Wheel moves in depth · Shift adds a second pin",
    arm: () => {
      tab = "IK pins";
      xray = true;
    },
    cancel: release,
    idle: release,
    mouse: (p) => {
      const { ray, i, x, y } = p;
      if (!i.held && !i.pressed) {
        release();
        return;
      }
      if (i.pressed) {
        const a = s.subject;
        check(a, "Choose a character");
        ready(a);
        const pins = a.motion.state.pins;
        let nearest = -1,
          score = 15;
        if (!i.shift)
          for (let k = 0; k < pins.length; k++) {
            const screen = s.cameras.project(target(pins[k]));
            if (!screen) continue;
            const d = Math.hypot(x - screen.x, y - screen.y);
            if (d < score) {
              score = d;
              nearest = k;
            }
          }
        if (nearest >= 0) {
          slot = nearest;
          joint = pins[slot].anchor.joint;
        } else {
          const sel = chooseAnchor(p, a.fit, mode);
          check(sel, "Click a joint on the selected character");
          if (!i.shift) nearest = pins.findIndex((v) => v.anchor.joint === sel.anchor.joint);
          if (nearest >= 0) {
            slot = nearest;
            joint = pins[slot].anchor.joint;
          } else append(a, sel.anchor, sel.at);
        }
        const at = target(pins[slot]),
          depth = P.dot(P.minus(at, ray.origin), ray.direction);
        drag = { a, slot, depth, offset: P.minus(at, P.plus(ray.origin, ray.direction, depth)) };
      }
      if (!drag || i.pressed) return;
      if (s.actors.get(drag.a.id) !== drag.a || !drag.a.motion.state.pins[drag.slot]) {
        release();
        return;
      }
      drag.depth = clamp(drag.depth * 1.07 ** i.wheel, 0.08, 150);
      let at = P.plus(P.plus(ray.origin, ray.direction, drag.depth), drag.offset);
      if (snap !== i.ctrl) {
        const n = s.prefs.values.snap;
        at = at.map((v) => Math.round(v / n) * n) as Point3;
      }
      move(drag.a, at, drag.slot);
    },
  });
  b.add({
    page: "Pose",
    id: "pose-follow",
    icon: "wire",
    name: "Attach",
    hint: "Click a target to follow · Shift uses its body centre",
    arm: () => (tab = "IK pins"),
    use: ({ hit, i }) => {
      const a = s.subject,
        o = hit.object;
      check(a && o && o !== a, "Choose a different target");
      check(a.motion.state.pins[slot], "Create a pin first");
      const socket = i.shift ? undefined : hit.anchor?.joint,
        tr = o.socket(socket);
      set(a, { follow: o.id, socket, at: i.shift ? zero() : localPoint(tr, hit.at) });
      b.arm("pin");
    },
  });
  b.add({
    page: "Pose",
    id: "pose-joint",
    icon: "rotate",
    name: "Bend",
    hint: "Click a joint to adjust its local rotation",
    arm: () => {
      tab = "Bend";
      xray = true;
    },
    use: (p) => {
      const a = s.subject;
      check(a, "Choose a character");
      const sel = chooseAnchor(p, a.fit, mode);
      check(sel, "Click a joint");
      joint = sel.anchor.joint;
    },
  });
  b.add({
    page: "Pose",
    id: "pose-digit",
    name: "Pose digits",
    icon: "hand",
    hint: "Click a finger or toe to curl, bend or spread it",
    arm: () => {
      tab = "Digits";
      xray = true;
    },
    use: (p) => {
      const a = s.subject;
      check(a, "Choose a character");
      const sel = chooseAnchor(p, a.fit, "Bone");
      digits.pick(sel && a.fit.bones.get(sel.anchor.joint));
    },
  });
  function pins(l: List, a: Actor) {
    b.grid(l, ["pin", "pose-follow", "select"]);
    l.options(points, mode, (v) => (mode = v), 3);
    const f = a.fit,
      m = a.motion,
      v = m.state.pins;
    slot = clamp(slot, 0, Math.max(0, v.length - 1));
    l.header("Targets", String(v.length));
    const pin = v[slot];
    if (!pin) {
      l.note(
        "Use Pin & drag to place a target. The highlighted character reaches with the nearest arm, leg, body or tail joint.",
      );
      jointMenu(l, b, "Joint", f, joint, (k) => (joint = k), seat(a));
      l.button(
        "Pin " + jointLabel(joint),
        () => {
          const anchor = { joint, fraction: 0.65 };
          append(a, anchor, f.point(anchor));
          b.arm("pin");
        },
        "on",
      );
    } else {
      field(l, "Pin " + (slot + 1), jointLabel(pin.anchor.joint), () =>
        b.dialogs.choose(
          "Pins",
          v.map((p, n) => ({
            label: n + 1 + "   " + jointLabel(p.anchor.joint),
            detail: p.follow ? (s.objects.get(p.follow)?.name ?? p.follow) : "World",
            icon: "pin",
            active: n === slot,
            run: () => {
              slot = n;
              joint = p.anchor.joint;
            },
          })),
        ),
      );
      const at = target(pin);
      const missed = distance(at, f.point(pin.anchor));
      if (f.passive.has(pin.anchor.joint))
        l.note("This limb is limp. Its target resumes on recovery.", honey);
      else if (seat(a) && leg(pin.anchor.joint))
        l.note("This pin waits while the carrier walks.", honey);
      else l.note(fmt(missed * 100, 1) + " cm from target", missed > 0.08 ? honey : cyan);
      l.row([
        ["Recentre", () => move(a, f.point(pin.anchor))],
        ["Remove pin", () => s.issue({ op: "pin", id: a.id, index: slot }), "danger"],
      ]);
      if (pin.follow)
        l.button("Detach from " + (s.objects.get(pin.follow)?.name ?? "object"), () =>
          set(a, { at, follow: undefined, socket: undefined }),
        );
      else
        l.button(
          "Follow an object or joint",
          () => b.arm("pose-follow"),
          b.tool === "pose-follow" ? "on" : "",
        );
      vector(
        l,
        b.dialogs,
        pin.follow ? "Offset from target" : "World target",
        pin.at,
        (v) => set(a, { at: v }),
        "m",
        0.003,
        -9999,
        9999,
      );
      masks(l, "Position", pin.axes ?? full(), (v) => set(a, { axes: v }));
      l.slider("Weight", pin.weight, 0, 1, 0.01, (v) => set(a, { weight: v }));
      l.toggle("Lock orientation", !!pin.rotation, (v) =>
        set(a, { rotation: v ? [...f.world[pin.anchor.joint].rotation] : undefined }),
      );
      if (pin.rotation)
        vector(
          l,
          b.dialogs,
          "World rotation",
          angles(pin.rotation),
          (v) => set(a, { rotation: P.euler(...v) }),
          "°",
          0.5,
          -360,
          360,
        );
      l.toggle("Set elbow or knee pole", !!pin.pole, (v) =>
        set(a, { pole: v ? P.plus(f.point(pin.anchor), [0, 0, -0.8]) : undefined }),
      );
      if (pin.pole)
        vector(l, b.dialogs, "World bend target", pin.pole, (v) => set(a, { pole: v }), "m", 0.005);
      l.header("Attachment");
      attachmentFields(
        l,
        b,
        "Joint",
        f,
        pin.anchor,
        (v) => {
          if (v) {
            set(a, { anchor: v });
            joint = v.joint;
          }
        },
        seat(a),
      );
      l.button("Release all pins", () => s.edit("release pins", () => v.splice(0)), "danger");
    }
    l.toggle("Snap to grid", snap, (v) => (snap = v));
    l.toggle("Lock new pin rotation", pinRotation, (v) => (pinRotation = v));
  }
  function bend(l: List, a: Actor) {
    const m = a.motion,
      v = m.state.pose;
    jointMenu(l, b, "Joint", a.fit, joint, (k) => (joint = k));
    b.button(l, "pose-joint", "Pick joint in scene");
    const rot = v[joint] ?? angles(a.fit.local[joint].rotation);
    const other = mirrorNames(a.fit, joint);
    const update = (patch: typeof v, weight = m.state.poseWeight) => {
      ready(a);
      s.issue({ op: "pose", id: a.id, rotations: patch, weight });
    };
    const rotate = (r: Point3) => {
      const next = { ...v, [joint]: r };
      if (other && symmetry) next[other] = flipAngle(r);
      update(next);
    };
    l.header("Local rotation", v[joint] ? "Override" : "Animated");
    vector(l, b.dialogs, "Degrees", rot, rotate, "°", 0.42, -360, 360);
    ["Pitch", "Yaw", "Roll"].forEach((label, k) =>
      l.slider(
        label,
        rot[k],
        -180,
        180,
        1,
        (n) => {
          const r: Point3 = [...rot];
          r[k] = n;
          rotate(r);
        },
        "°",
      ),
    );
    if (other) l.toggle("Mirror to " + jointLabel(other), symmetry, (v) => (symmetry = v));
    l.slider("Pose blend", m.state.poseWeight, 0, 1, 0.01, (n) => update(v, n));
    l.row([
      [
        "Release joint",
        v[joint]
          ? () => {
              const next = { ...v };
              delete next[joint];
              if (other && symmetry) delete next[other];
              update(next);
            }
          : null,
      ],
      ["Release all", () => update({})],
    ]);
    if (Object.keys(v).length) l.options(Object.keys(v), joint, (k) => (joint = k), 2, jointLabel);
  }
  function poses(l: List, a: Actor) {
    const fit = a.fit;
    const apply = (data: SavedPose) =>
      s.edit("apply pose", () => hold(a, restorePose(fit, data, region, blend)));
    l.header("Pose library");
    l.row([
      [
        "Save pose",
        () => saveItem(b, "poses", "pose", a.name + " pose", () => capturePose(a.fit)),
        "accent",
      ],
      [
        "Open",
        () =>
          loadItem<SavedPose>(b, "poses", "Saved poses", "pose", (v) => {
            apply(v);
            clipboard = v;
          }),
      ],
    ]);
    l.row([
      [
        "Copy",
        () => {
          clipboard = capturePose(a.fit);
          s.report("Pose copied");
        },
      ],
      ["Paste", clipboard ? () => apply(clipboard!) : null],
      ["Mirror", () => apply(turned(capturePose(fit)))],
    ]);
    l.select("Apply to", regions, region, (v) => (region = v), title);
    l.slider("Strength", blend, 0, 1, 0.01, (v) => (blend = v));
    l.button("Rest pose", () => s.edit("rest pose", () => hold(a, fit.rig.skeleton.pose())));
    l.button("Resume animation", () =>
      s.edit("resume animation", () => unpose(a, s.paused ? 0 : 0.18)),
    );
    l.note(
      "Poses follow the receiving skeleton’s proportions. Copy from one character and paste onto another, or isolate a body region.",
    );
    l.rule();
    l.button("Create keyframes", () => b.keyframes?.(), "on");
  }
  b.install({
    page: "Pose",
    enter: () => {
      tab = "IK pins";
      slot = 0;
    },
    draw: (l) => {
      const a = subject(l, s, b.dialogs);
      if (!a) return;
      if (!a.fit.bones.has(joint)) joint = "handR";
      if (a.doll) {
        l.note("Catch the current ragdoll pose to work on individual joints.");
        l.button("Catch pose", () => s.edit("catch pose", () => s.recover(a, true)), "accent");
        return;
      }
      if (a.frozen) {
        l.button("Thaw to pose", () => s.edit("thaw", () => a.freeze(false)), "accent");
        return;
      }
      l.options(
        tabs,
        tab,
        (v) => {
          tab = v;
          b.arm(
            v === "IK pins"
              ? "pin"
              : v === "Bend"
                ? "pose-joint"
                : v === "Digits"
                  ? "pose-digit"
                  : "select",
          );
        },
        4,
      );
      const state = a.motion.state;
      l.row([
        [
          state.hold ? "Release pose" : "Hold pose",
          () =>
            s.edit("hold pose", () => {
              if (state.hold) state.hold = undefined;
              else hold(a, a.fit.local);
            }),
          state.hold ? "on" : "",
        ],
        ["Frame", () => b.frame(a)],
        ["Skeleton", () => (xray = !xray), xray ? "on" : ""],
      ]);
      if (tab === "IK pins") pins(l, a);
      else if (tab === "Bend") bend(l, a);
      else if (tab === "Digits") digits.draw(l, b, a, ready);
      else poses(l, a);
    },
    guide: (g, p) => {
      const a = s.subject;
      if (!a || a.doll) return;
      const f = a.fit,
        v = a.motion.state.pins;
      if (xray)
        drawRig(
          g,
          f,
          cyan,
          tab === "IK pins" && seat(a),
          tab === "Digits" ? digits.selected : tab === "Bend" ? joint : v[slot]?.anchor.joint,
        );
      if (b.tool === "pin" || b.tool === "pose-joint")
        pickGuide(g, p, f, mode, b.tool === "pin" && seat(a));
      for (const [k, pin] of v.entries()) {
        const at = target(pin),
          here = f.point(pin.anchor),
          c = slot === k ? honey : accent;
        g.line(here, at, c);
        g.dot(here, c, 3);
        g.dot(at, c, 7, true);
        if (pin.pole) {
          g.line(here, pin.pole, c, 1);
          g.dot(pin.pole, c, 4);
        }
        if (slot === k) g.label(at, k + 1 + "   " + jointLabel(pin.anchor.joint), c);
      }
    },
  });
}
