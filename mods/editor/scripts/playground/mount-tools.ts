import { mountHandles } from "./mount-handles.ts";
import { nameFor } from "./keymap.ts";
import type { Attachment, Lock, Mount } from "@mods/playground";
import { P, angles, zero, worldPoint, type Point3 } from "./space.ts";
import type { Toolbox, Cursor } from "./toolbox.ts";
import type { Guides } from "./guides.ts";
import { MountDraft, mirrorMount, flipLock, type Seat } from "./mount-draft.ts";
import { jointLabel, leg } from "./skeleton.ts";
import { full, empty, field, vector, masks, subject, rowItem } from "./widgets.ts";
import {
  jointMenu,
  attachmentFields,
  chooseAnchor,
  drawRig,
  pickGuide,
  fitPoint,
  flipAngle,
  mirrorNames,
} from "./rig-tools.ts";
import { type List, fmt, cyan, honey, mute, short, rose, accent } from "./ui.ts";
import { loadItem, saveItem } from "./library.ts";
import { lockTemplate } from "./mount.ts";
import { check, checkAttachment } from "./rules.ts";
const lockTabs = ["Points", "Axes", "Force", "Poles"] as const;
const pages = ["Pair", "Root", "Locks", "Pose"] as const;
const points = ["Joint", "Bone", "Surface"] as const;
type Mode = (typeof points)[number];
type Channel = Seat | "link" | "carrierRoot" | "riderRoot" | "pose" | "";
const label = (v: Seat) => (v === "carrier" ? "Carrier" : "Rider");
const tint = (v: Seat) => (v === "carrier" ? cyan : accent);
export function mountTools(b: Toolbox) {
  const s = b.s,
    d = (b.mount = new MountDraft(s));
  let tab: (typeof pages)[number] = "Pair",
    part: (typeof lockTabs)[number] = "Points",
    mode: Mode = "Bone",
    overlay = true,
    xray = false;
  let selecting: Channel = "",
    pending: Attachment | undefined,
    who: Seat = "rider",
    joint = "armL";

  const frame = () => d.frame(b.width);
  const start = (ref: string) => {
    const p = s.mod.shelf.mounts.get(ref);
    check(p, "Missing mount preset");
    d.refresh();
    d.stage(p, p.name, p.ref);
    frame();
    tab = "Pair";
  };
  b.additional.add(() =>
    [...s.mod.shelf.mounts.values()].map((m) => ({
      label: m.name,
      key: "mount-" + m.ref,
      detail: "Mount   ·   " + m.locks.length + " locks   ·   " + m.provider,
      icon: "mount",
      run: () => {
        b.open("Mount");
        start(m.ref);
      },
    })),
  );
  const browse = () =>
    b.dialogs.choose(
      "Mount positions",
      [...s.mod.shelf.mounts.values()].map((p) => ({
        label: p.name,
        detail:
          (p.free ? "Independent" : "Carried") +
          "   ·   " +
          p.locks.length +
          " locks   ·   " +
          p.provider,
        key: "mount-" + p.ref,
        active: d.preset === p.ref,
        icon: "mount",
        color: p.free ? cyan : accent,
        run: () => start(p.ref),
      })),
    );
  const actorFor = (): Seat =>
    selecting === "link"
      ? pending
        ? "rider"
        : "carrier"
      : selecting === "pose"
        ? who
        : selecting === "carrier" || selecting === "carrierRoot"
          ? "carrier"
          : "rider";
  const pick = (channel: Channel) => {
    if (b.tool === "mount-pick" && selecting === channel) {
      b.arm("select");
      return;
    }
    b.arm("mount-pick");
    selecting = channel;
    xray = true;
  };
  b.add({
    id: "mount-pick",
    page: "Mount",
    name: "Pick joint",
    icon: "pivot",
    hint: "Click the highlighted skeleton · Esc cancels",
    arm: () => {
      selecting = "link";
      tab = "Locks";
      part = "Points";
      xray = true;
    },
    cancel: () => {
      pending = undefined;
      selecting = "";
    },
    use: (p) => {
      check(d.host && d.guest, "Choose two characters");
      const side = actorFor(),
        carrier = side === "carrier";
      const hit = chooseAnchor(p, d.rig(side), mode);
      check(hit, "Click a joint on the " + side);
      checkAttachment(hit.anchor, carrier);
      if (selecting === "link") {
        if (!pending) {
          pending = hit.anchor;
          return;
        }
        d.add({ ...lockTemplate(), carrier: pending, rider: hit.anchor });
        pending = undefined;
        tab = "Locks";
        part = "Points";
      } else if (selecting === "pose") {
        joint = hit.anchor.joint;
        tab = "Pose";
      } else if (selecting === "carrierRoot" || selecting === "riderRoot") {
        d.change("root", (m) => (m[carrier ? "carrierRoot" : "riderRoot"] = hit.anchor));
        tab = "Root";
      } else {
        check(d.lock, "Add a lock first");
        d.setLock("pick", { [side]: hit.anchor });
      }
      b.arm("select");
    },
  });
  mountHandles(b, d, (lock) => {
    tab = lock ? "Locks" : "Root";
    if (lock) part = "Axes";
  });
  function controls(l: List) {
    const { input: i } = l.ui;
    if (!i.held) d.endDrag();
    if (d.stale) {
      l.note("The pair changed while you were editing.", rose);
      l.button("Reload live position", () => d.reset(), "on");
      return;
    }
    const status = d.preview ? "Preview" : d.active ? "Mounted" : "Separate";
    l.header(
      short((d.host?.name ?? "") + " + " + (d.guest?.name ?? ""), 168, 13.5, true),
      status,
      d.preview ? honey : d.active ? cyan : accent,
    );
    l.row(
      [
        [
          d.active ? "Apply edits" : "Mount",
          () => {
            d.apply();
            b.arm("select");
            frame();
          },
          "go",
        ],
        [
          d.preview ? "Show live" : "Preview",
          () => {
            d.preview = !d.preview;
            if (d.preview) frame();
          },
          d.preview ? "on" : "",
        ],
        ["Detach", d.active ? () => d.detach() : null, "danger"],
      ],
      32,
    );
    l.options(
      pages,
      tab,
      (v) => {
        tab = v;
        b.arm(v === "Root" ? "mount-drag" : "select");
      },
      4,
    );
    if (selecting) {
      const actor = actorFor();
      l.note(
        "Pick the " +
          actor +
          "'s " +
          (mode === "Surface" ? "surface point" : mode === "Bone" ? "bone" : "joint") +
          " in the scene.",
        tint(actor),
      );
      l.options(points, mode, (v) => (mode = v), 3);
      l.button("Cancel picking", () => b.arm("select"));
    }
  }
  function actors(l: List) {
    subject(l, s, b.dialogs, "Carrier", d.carrier, (id) => {
      if (id === d.rider) d.choose(id, d.carrier);
      else d.choose(id, d.rider);
      s.choose(id);
    });
    subject(l, s, b.dialogs, "Rider", d.rider, (id) => d.choose(d.carrier, id), d.carrier);
    l.row([
      [
        "Swap",
        () => {
          d.choose(d.rider, d.carrier);
          s.choose(d.carrier);
        },
      ],
      ["Frame", frame],
      ["+ Cast", b.game.nav.add],
    ]);
    l.note(
      "The carrier walks. The rider can use either leg for locks. " +
        nameFor(s.prefs.keys, "release") +
        " releases your mounts.",
      mute,
      11.6,
    );
    const other = s.mounts.find(d.rider);
    if (other && other.carrier !== d.carrier) {
      l.note("This rider is already with " + s.actors.get(other.carrier)?.name + ".", rose);
      l.button("Edit their current mount", () => d.choose(other.carrier, other.rider));
    }
    l.header("Starting positions", String(s.mod.shelf.mounts.size));
    field(l, "Preset", d.name, browse);
    const choices = [...s.mod.shelf.mounts.values()];
    for (let row = 0; row < choices.length; row += 2) {
      l.row(
        choices
          .slice(row, row + 2)
          .map((p) => [
            p.name,
            () => start(p.ref),
            d.preset === p.ref ? "on" : "",
            p.description ?? p.locks.length + " locks",
          ]),
        29,
      );
    }
    l.button("New custom position", () => {
      d.stage({ offset: zero(), locks: [] }, "Custom");
      d.captureRoot();
      tab = "Root";
      b.arm("mount-drag");
      frame();
    });
    if (s.mounts.pairs.size) {
      l.header("Live mounts");
      for (const v of s.mounts.pairs.values()) {
        const a = s.actors.get(v.carrier),
          r = s.actors.get(v.rider);
        rowItem(
          l,
          (a?.name ?? "") + " → " + (r?.name ?? ""),
          v.mount.locks.length + " locks  ·  " + v.id,
          () => {
            d.choose(v.carrier, v.rider);
            frame();
          },
          "mount",
          d.active === v,
          cyan,
        );
      }
    }
  }
  function roots(l: List) {
    const m = d.mount,
      held = l.ui.input.held;
    l.header("Rider transform");
    l.row([
      ["Move", () => b.arm("mount-drag"), b.tool === "mount-drag" ? "on" : ""],
      ["Rotate", () => b.arm("mount-turn"), b.tool === "mount-turn" ? "on" : ""],
      ["Frame", frame],
    ]);
    l.note(
      b.tool === "mount-turn"
        ? "Drag a ring around the rider. Hold Ctrl to snap."
        : "Drag an arrow or the centre. Hold Shift for depth or Ctrl to snap.",
    );
    l.row([
      ["Keep spacing", () => d.captureRoot()],
      ["Zero rotation", () => d.change("reset angle", (n) => (n.angles = zero()))],
    ]);
    vector(
      l,
      b.dialogs,
      m.relative ? "Offset in carrier heights" : "Offset in metres",
      m.offset,
      (v) => d.change("offset", (n) => (n.offset = v), held),
      m.relative ? "heights" : "m",
      0.002,
      -8,
      8,
    );
    vector(
      l,
      b.dialogs,
      "Rotation",
      m.angles ?? zero(),
      (v) => d.change("angles", (n) => (n.angles = v), held),
      "°",
      0.5,
      -360,
      360,
    );
    l.toggle("Scale with carrier height", !!m.relative, (v) =>
      d.change("relative", (n) => {
        const h = d.host!.shape.height;
        n.offset = P.scale(n.offset, v ? 1 / h : h);
        n.relative = v;
      }),
    );
    l.toggle("Inherit pivot rotation", m.followRotation !== false, (v) =>
      d.change("inherit", (n) => (n.followRotation = v)),
    );
    l.toggle("Both walk independently", !!m.free, (v) => d.change("free", (n) => (n.free = v)));
    if (m.free)
      l.note(
        "The offset sets the starting distance. Both bodies keep independent movement. IK links them within reach.",
      );
    for (const actor of ["carrier", "rider"] as const) {
      l.rule();
      const key = actor === "carrier" ? "carrierRoot" : "riderRoot";
      l.header(label(actor) + " pivot", "", tint(actor));
      l.button(
        "Pick " + actor + " pivot",
        () => {
          pick(key);
          tab = "Root";
        },
        selecting === key ? "on" : "",
      );
      attachmentFields(
        l,
        b,
        "Joint",
        d.rig(actor),
        m[key],
        (a) => d.change("pivot " + actor, (n) => (n[key] = a), held),
        actor === "carrier",
        true,
      );
    }
  }
  function locks(l: List) {
    const m = d.mount,
      held = l.ui.input.held;
    l.header("Attachment locks", m.locks.length + " / 32");
    l.row([
      ["+ Pick both", () => pick("link"), selecting === "link" ? "on" : "accent"],
      [
        "+ By name",
        () => {
          d.add();
          part = "Points";
        },
      ],
    ]);
    if (!m.locks.length) {
      l.note(
        "Pick a point on the carrier and a point on the rider. The solver bends both chains to meet there. Carrier legs stay free.",
      );
      return;
    }
    field(
      l,
      "Lock " + (d.slot + 1),
      jointLabel(d.lock.carrier.joint) + " → " + jointLabel(d.lock.rider.joint),
      () =>
        b.dialogs.choose(
          "Attachment locks",
          m.locks.map((v, k) => {
            const result = d.solved?.links[k];
            const detail = result?.broken
              ? "Broken"
              : result
                ? fmt(result.distance * 1000, 1) + " mm error   ·   " + fmt(result.force) + " N"
                : "Unsolved";
            return {
              label:
                k + 1 + ".  " + jointLabel(v.carrier.joint) + " → " + jointLabel(v.rider.joint),
              detail,
              icon: "lock",
              active: d.slot === k,
              run: () => (d.slot = k),
            };
          }),
        ),
    );
    const k = d.slot,
      lock = d.lock,
      r = d.solved?.links[k];
    l.row([
      ["Previous", () => (d.slot = (k + m.locks.length - 1) % m.locks.length)],
      ["Next", () => (d.slot = (k + 1) % m.locks.length)],
      ["Mirror +", m.locks.length < 32 ? () => d.add(flipLock(lock)) : null],
    ]);
    l.row([
      ["Move contact", () => b.arm("mount-offset"), b.tool === "mount-offset" ? "on" : ""],
      ["Rotate contact", () => b.arm("mount-angle"), b.tool === "mount-angle" ? "on" : ""],
    ]);
    if (r) {
      const msg = r.broken
        ? "Broken lock · Apply to reconnect"
        : fmt(r.distance * 1000, 1) +
          " mm   ·   " +
          fmt(r.angle, 1) +
          "°   ·   " +
          fmt(r.force, 1) +
          " N";
      l.note(msg, r.broken ? rose : r.distance > 0.025 ? honey : cyan);
    }
    l.options(lockTabs, part, (v) => (part = v), 4);
    const change = (v: Partial<Lock>) => d.setLock("lock " + k + " " + Object.keys(v)[0], v, held);
    if (part === "Points") {
      for (const actor of ["carrier", "rider"] as const) {
        l.header(
          label(actor),
          short((actor === "carrier" ? d.host : d.guest)!.name, 128, 11.5),
          tint(actor),
        );
        l.button("Pick point on " + actor, () => pick(actor), selecting === actor ? "on" : "");
        attachmentFields(
          l,
          b,
          "Joint",
          d.rig(actor),
          lock[actor],
          (a) => change({ [actor]: a }),
          actor === "carrier",
        );
        const bone = lock[actor].joint;
        if (/^hand[LR](\.\d+)?$/.test(bone)) {
          const key = actor === "carrier" ? "carrierGrip" : "riderGrip";
          const grip = lock[key];
          if (lock.rotationAxes?.some(Boolean)) {
            l.note("Unlock rotation in Axes to guide the palm.");
          } else {
            const sign = bone[4] === "L" ? 1 : -1;
            const kind = !grip
              ? "Free"
              : grip.palm[1] < -0.6
                ? "Over"
                : grip.palm[1] > 0.6
                  ? "Under"
                  : "Side";
            l.options(
              ["Free", "Over", "Under", "Side"] as const,
              kind,
              (v) => {
                const palm: Point3 =
                  v === "Over" ? [0, -1, -0.2] : v === "Under" ? [0, 1, -0.1] : [-sign, 0, 0];
                const along: Point3 =
                  v === "Over" ? [0, -0.45, 1] : v === "Under" ? [0, 0.13, 1] : [0, 0.38, 1];
                change({
                  [key]: v === "Free" ? undefined : { palm, along, curl: grip?.curl ?? 0.8 },
                });
              },
              4,
            );
            if (grip)
              l.slider(
                "Finger curl",
                (grip.curl ?? 0.8) * 100,
                0,
                100,
                1,
                (v) => change({ [key]: { ...grip, curl: v / 100 } }),
                "%",
              );
          }
        }
      }
    } else if (part === "Axes") {
      l.header("Locked axes");
      masks(l, "Position", lock.axes ?? full(), (v) => change({ axes: v }));
      masks(l, "Rotation", lock.rotationAxes ?? empty(), (v) => change({ rotationAxes: v }));
      vector(
        l,
        b.dialogs,
        "Gap in carrier joint space",
        lock.position ?? zero(),
        (v) => change({ position: v }),
        "m",
        0.001,
        -5,
        5,
      );
      vector(
        l,
        b.dialogs,
        "Relative rotation",
        lock.rotation ?? zero(),
        (v) => change({ rotation: v }),
        "°",
        0.5,
        -360,
        360,
      );
      l.row([
        ["Keep gap", () => change({ position: d.bindPosition() })],
        ["Keep angle", () => change({ rotation: d.bindRotation(), rotationAxes: full() })],
      ]);
      l.note(
        "Click an axis to lock it. Unlocked axes stay free. Capture the current relative angle to retain a bent grip.",
      );
    } else if (part === "Force") {
      l.slider(
        "Carrier share",
        (lock.influence ?? 0.5) * 100,
        0,
        100,
        1,
        (v) => change({ influence: v / 100 }),
        "%",
      );
      l.note(
        "At 0% the rider reaches. At 100% the carrier reaches. In between, both move.",
        mute,
        11.4,
      );
      l.slider("Strength", lock.strength ?? 1, 0, 1, 0.01, (v) => change({ strength: v }));
      l.slider("Damping", lock.damping ?? 0.3, 0, 1, 0.01, (v) => change({ damping: v }));
      l.slider(
        "Slack",
        (lock.slack ?? 0) * 100,
        0,
        125,
        0.5,
        (v) => change({ slack: v / 100 }),
        " cm",
      );
      l.slider("Priority", lock.priority ?? 1, 0, 100, 1, (v) => change({ priority: v }));
      l.toggle("Break on strain", !!lock.breakForce, (v) => change({ breakForce: v ? 150 : 0 }));
      if (lock.breakForce)
        l.slider(
          "Break force",
          lock.breakForce,
          1,
          3000,
          1,
          (v) => change({ breakForce: v }),
          " N",
        );
      l.note("Higher priorities solve last. All locks breaking releases the pair.");
    } else {
      l.note(
        "A pole guides which way the elbow or knee bends. Coordinates follow each character’s root.",
      );
      for (const actor of ["carrier", "rider"] as const) {
        const key = actor === "carrier" ? "carrierPole" : "riderPole",
          pole = lock[key];
        const side = lock[actor].joint.includes("L") ? 1 : -1;
        const start: Point3 = leg(lock[actor].joint)
          ? [side * 0.12, -0.2, 1.1]
          : [side * 0.42, 0, -0.8];
        l.toggle(label(actor) + " pole", !!pole, (v) => change({ [key]: v ? start : undefined }));
        if (pole)
          vector(
            l,
            b.dialogs,
            "Bend target",
            pole,
            (v) => change({ [key]: v }),
            "m",
            0.005,
            -10,
            10,
          );
      }
    }
    l.row([
      ["Duplicate", m.locks.length < 32 ? () => d.add(lock) : null],
      ["Delete lock", () => d.change("remove", (v) => v.locks.splice(k, 1)), "danger"],
    ]);
  }
  function poseEditor(l: List) {
    const key = who === "carrier" ? "carrierPose" : "riderPose";
    const aimKey = who === "carrier" ? "carrierAim" : "riderAim";
    const aim = d.mount[aimKey] ?? {};
    const rig = d.rig(who);
    if (!rig.bones.has(joint) || (who === "carrier" && leg(joint))) joint = "armL";
    const pose = d.mount[key] ?? {},
      rot = pose[joint] ?? (aim[joint] ? angles(rig.local[joint].rotation) : zero());
    const other = mirrorNames(rig, joint);
    const held = l.ui.input.held;
    const set = (v: Point3) =>
      d.change(
        "pose " + joint,
        (m) => {
          (m[key] ??= {})[joint] = v;
        },
        held,
      );
    l.header("Pose under IK");
    l.options(["carrier", "rider"] as const, who, (v) => (who = v), 2, label);
    jointMenu(l, b, "Joint", rig, joint, (v) => (joint = v), who === "carrier");
    l.button(
      "Pick joint in scene",
      () => {
        pick("pose");
        tab = "Pose";
      },
      selecting === "pose" ? "on" : "",
    );
    vector(l, b.dialogs, "Bend, twist & roll", rot, set, "°", 0.5, -360, 360);
    ["Pitch", "Yaw", "Roll"].forEach((a, k) =>
      l.slider(
        a,
        rot[k],
        -180,
        180,
        1,
        (v) => {
          const n: Point3 = [...rot];
          n[k] = v;
          set(n);
        },
        "°",
      ),
    );
    l.row([
      [
        "Mirror limb",
        other
          ? () =>
              d.change("mirror pose", (m) => {
                (m[key] ??= {})[other] = flipAngle(rot);
              })
          : null,
      ],
      [
        "Clear joint",
        () =>
          d.change("clear joint", (m) => {
            if (m[key]) delete m[key]![joint];
            if (m[aimKey]) delete m[aimKey]![joint];
          }),
      ],
    ]);
    l.button("Clear " + who + " pose", () =>
      d.change("clear pose", (m) => {
        delete m[key];
        delete m[aimKey];
      }),
    );
    const directed = Object.keys({ ...aim, ...pose });
    if (directed.length) l.options(directed, joint, (v) => (joint = v), 2, jointLabel);
  }
  function draw(l: List) {
    d.refresh();
    if (!d.host || !d.guest) {
      l.header("Mounting");
      l.note("Choose two characters for a carry, shoulder ride or a custom pair of poses.");
      l.button("+   Add a second character", b.game.nav.add, "accent");
      return;
    }
    controls(l);
    if (d.stale) return;
    if (tab === "Pair") actors(l);
    else if (tab === "Root") roots(l);
    else if (tab === "Locks") locks(l);
    else poseEditor(l);
    l.rule();
    l.header("Draft");
    l.row([
      ["Undo", d.canUndo ? () => d.undo() : null],
      ["Redo", d.canRedo ? () => d.undo(true) : null],
      ["Reset", () => d.reset()],
    ]);
    l.row([
      ["Save preset", () => saveItem(b, "mounts", "mount", d.name, () => d.mount)],
      [
        "Open preset",
        () =>
          loadItem<Mount>(b, "mounts", "Saved mounts", "mount", (m, name) => {
            d.stage(m, name);
            frame();
          }),
      ],
    ]);
    l.button("Mirror entire mount", () => d.stage(mirrorMount(d.mount), d.name + " mirrored"));
    l.toggle("Show connections", overlay, (v) => (overlay = v));
    l.toggle("Show both skeletons", xray, (v) => (xray = v));
  }
  function guide(g: Guides, p?: Cursor) {
    if (!d.host || !d.guest || d.stale) return;
    const c = d.rig("carrier"),
      r = d.rig("rider");
    if (xray || selecting) {
      const side = actorFor();
      if (!selecting || side === "carrier")
        drawRig(
          g,
          c,
          cyan,
          true,
          tab === "Pose" && who === "carrier" ? joint : d.lock?.carrier.joint,
        );
      if (!selecting || side === "rider")
        drawRig(
          g,
          r,
          accent,
          false,
          tab === "Pose" && who === "rider" ? joint : d.lock?.rider.joint,
        );
    }
    const locks = d.solved?.links;
    if (overlay && locks) {
      for (const [k, v] of locks.entries()) {
        const chosen = tab === "Locks" && k === d.slot;
        const color = v.broken ? rose : chosen ? honey : v.distance > 0.04 ? rose : cyan;
        g.line(v.carrier, v.goal, mute, 1.3);
        g.line(v.goal, v.rider, color, chosen ? 3 : 1.75);
        g.dot(v.carrier, cyan, chosen ? 6 : 3.6);
        g.dot(v.rider, accent, chosen ? 9 : 5.7, true);
        if (chosen)
          g.label(v.goal, "Lock " + (k + 1) + "  ·  " + fmt(v.distance * 100, 1) + " cm", color);
      }
      if (tab === "Locks" && part === "Poles" && d.lock) {
        for (const side of ["carrier", "rider"] as const) {
          const pole = d.lock[side === "carrier" ? "carrierPole" : "riderPole"],
            f = d.rig(side);
          if (pole) {
            const at = worldPoint(f.root, pole);
            g.dot(at, honey, 5);
            g.line(at, f.point(d.lock[side]), honey);
            g.label(at, label(side) + " pole");
          }
        }
      }
    }
    if (tab === "Root") {
      const ca = fitPoint(c, d.mount.carrierRoot),
        ra = fitPoint(r, d.mount.riderRoot);
      g.line(ca, ra, honey);
      g.dot(ca, cyan, 6);
      g.dot(ra, accent, 6);
      if (!b.tool.startsWith("mount-")) g.label(ra, "Rider", accent);
    }
    if (selecting) {
      const side = actorFor();
      pickGuide(g, p, d.rig(side), mode, side === "carrier");
      if (pending && p) {
        const start = c.point(pending);
        g.dot(start, honey, 6);
        const end = chooseAnchor(p, r, mode)?.at ?? p.hit.at;
        g.line(start, end, honey, 2);
      }
    }
    if (d.preview && !b.game.party.pending) {
      const l = b.width + 18;
      g.ui.badge(l, 114, "Private preview", honey);
    }
  }
  b.install({
    page: "Mount",
    draw,
    guide,
    enter: () => {
      d.refresh(true);
      if (b.game.party.seats.size) frame();
    },
    leave: () => {
      d.release();
      b.game.party.pending = undefined;
    },
    beforeSolve: (dt) => d.beforeSolve(dt),
    afterSolve: () => d.afterSolve(),
  });
}
