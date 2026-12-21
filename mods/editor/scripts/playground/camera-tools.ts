import type { Toolbox } from "./toolbox.ts";
import { P, clamp, duplicate, zero, pose, worldPoint, type Point3 } from "./space.ts";
import { lens, look, rotateView, type Lens, type Shot } from "./camera.ts";
import { type List, fmt, cyan, short, accent } from "./ui.ts";
import { rowItem, vector, field } from "./widgets.ts";
import { jointLabel } from "./skeleton.ts";
import { check } from "./rules.ts";
import { title } from "./motion.ts";
import { saveItem, loadItem } from "./library.ts";
import { validateLens } from "./scene-format.ts";
const tabs = ["View", "Cameras", "Path"] as const;
type PathKey = Lens & Pick<Shot, "duration" | "blend" | "name">;
export function cameraTools(b: Toolbox) {
  const s = b.s,
    c = s.cameras;
  let tab: (typeof tabs)[number] = "View",
    loop = false,
    markers = true,
    height = 1.5,
    transition = 0.3;
  const edit = (fn: () => void) => s.edit("camera settings", fn);
  const shot = (from = c.active, track?: string, bone?: string) => {
    check(c.shots.length < 2048, "Camera limit reached");
    const a = c.add(s.authority.id("shot"), from);
    a.track = track;
    a.bone = bone;
    return a;
  };
  const add = () =>
    s.edit("add camera", () => {
      const v = shot();
      c.use(v.id);
      tab = "Cameras";
    });
  const activate = (v: Shot) => {
    c.use(v.id, transition);
    tab = "Cameras";
  };
  const spot = (
    l: List,
    label: string,
    bone: string | undefined,
    id: string,
    assign: (v: string | undefined) => void,
  ) => {
    const a = s.actors.get(id);
    if (!a) return;
    field(l, label, bone ? jointLabel(bone) : "Body centre", () =>
      b.dialogs.choose(label, [
        { label: "Body centre", icon: "cast", run: () => assign(undefined) },
        ...[...a.fit.bones.keys()].map((k) => ({
          label: jointLabel(k),
          icon: "pivot",
          detail: k,
          active: bone === k,
          run: () => assign(k),
        })),
      ]),
    );
  };
  const choose = (
    l: List,
    label: string,
    current: string | undefined,
    assign: (id?: string) => void,
  ) => {
    field(l, label, current ? (s.objects.get(current)?.name ?? "Missing") : "Off", () =>
      b.dialogs.choose(label, [
        { label: "Off", icon: "close", run: () => assign() },
        ...[...s.objects.values()].map((o) => ({
          label: o.name,
          detail: o.id + "   ·   " + o.status,
          icon: o.kind === "actor" ? "cast" : "cube",
          active: current === o.id,
          run: () => assign(o.id),
        })),
      ]),
    );
  };
  b.add({
    page: "Cameras",
    id: "camera",
    icon: "camera",
    name: "Camera",
    hint: "Click to place a camera · Shift-click a character to follow it",
    arm: () => (tab = "Cameras"),
    use: ({ hit, i }) => {
      const d = P.plus(hit.at, [0, height, 0]);
      const p = lens(d, c.active.yaw, -5, c.active.fov);
      if (s.selection) look(p, s.selection.position);
      s.edit("place camera", () => {
        const a = shot(p);
        if (i.shift && hit.object) {
          a.track = hit.object.id;
          a.bone = hit.anchor?.joint;
        }
        s.report(a.name + " placed");
      });
    },
    guide: (g, p) => {
      if (!p) return;
      const d = P.plus(p.hit.at, [0, height, 0]);
      g.line(p.hit.at, d, cyan);
      g.dot(d, cyan);
      g.label(d, "Camera +" + fmt(height) + " m", cyan);
    },
  });
  b.add({
    page: "Cameras",
    id: "aim",
    icon: "target",
    name: "Aim",
    hint: "Click an object to track a point · Shift aims without tracking",
    use: ({ hit, i }) => {
      const a = c.shot;
      if (a)
        edit(() => {
          if (hit.object && !i.shift) {
            a.track = hit.object.id;
            a.bone = hit.anchor?.joint;
            a.offset = zero();
          } else {
            const v = c.resolve(a, s.resolve);
            look(v, hit.at);
            a.pitch = v.pitch;
            a.yaw = v.yaw;
            a.track = undefined;
            a.bone = undefined;
          }
        });
      else {
        if (c.follow) c.detach();
        look(c.free, hit.at);
      }
    },
  });
  function controls(l: List, v: Lens, free: boolean, track = false) {
    const change = (fn: () => void) => (free ? fn() : edit(fn));
    l.slider("Field of view", v.fov, 8, 118, 1, (n) => change(() => (v.fov = n)), "°");
    l.slider("Roll", v.roll, -180, 180, 0.5, (n) => change(() => (v.roll = n)), "°");
    if (!track) {
      vector(
        l,
        b.dialogs,
        "Pitch, yaw & roll",
        [v.pitch, v.yaw, v.roll],
        (r) =>
          change(() => {
            v.pitch = clamp(r[0], -89.99, 89.99);
            v.yaw = r[1];
            v.roll = clamp(r[2], -180, 180);
          }),
        "°",
        0.35,
        -3600,
        3600,
      );
    }
  }
  function view(l: List) {
    const { input } = l.ui;
    l.header("Current view", short(c.view, 121, 11.5));
    l.row([
      ["Freecam", () => c.use(), !c.current && !c.follow ? "on" : ""],
      ["Fly    " + input.label("fly"), () => b.fly(true)],
      ["Frame", () => b.frame()],
    ]);
    l.row([
      ["Orbit", s.selection ? () => c.followShot(s.selected) : null, c.follow ? "on" : ""],
      ["First person", s.subject ? () => b.game.play.take(s.subject!) : null],
    ]);
    if (c.follow) {
      const f = c.follow;
      l.note("Drag the right mouse button to orbit. Scroll to move closer.");
      spot(l, "Pivot", f.bone, f.id, (v) => (f.bone = v));
      l.slider("Distance", f.distance, 0.2, 35, 0.05, (v) => (f.distance = v), " m");
      l.slider("Elevation", f.pitch, -89, 89, 1, (v) => (f.pitch = v), "°");
      l.slider("Smoothing speed", f.ease, 0.5, 40, 0.5, (v) => (f.ease = v));
    } else if (c.shot) {
      l.button("Edit " + c.shot.name, () => (tab = "Cameras"));
      l.button("Fly from here", () => c.detach());
    } else {
      l.note(
        "Right drag to look. Middle drag to pan. " +
          input.flyKeys +
          " to fly and " +
          input.label("down") +
          " / " +
          input.label("up") +
          " for height. Ctrl + wheel changes FOV.",
      );
      vector(l, b.dialogs, "Position", c.free.at, (n) => (c.free.at = n));
      controls(l, c.free, true);
      l.button("Reset freecam", () => {
        c.free = lens();
        c.free.fov = s.prefs.values.flyFov;
        b.frame();
      });
    }
    l.rule();
    l.button("Save current view     " + input.label("camera"), add, "on");
    l.row([
      ["Clean view   " + input.label("hide"), () => (b.clean = true)],
      ["PNG   " + input.label("photo"), () => b.game.capture()],
    ]);
  }
  function cameras(l: List) {
    l.row([
      ["Save view", add, "accent"],
      ["Place", () => b.arm("camera"), b.tool === "camera" ? "on" : ""],
      ["Aim", () => b.arm("aim"), b.tool === "aim" ? "on" : ""],
    ]);
    if (b.tool === "camera") {
      l.slider("Mount height", height, 0.05, 12, 0.05, (v) => (height = v), " m");
      l.note(b.active.hint, cyan);
    } else if (b.tool === "aim") l.note(b.active.hint, cyan);
    const v = c.shot;
    l.header("Shots", c.shots.length + " placed");
    if (c.shots.length) {
      field(l, "Active", c.view, () =>
        b.dialogs.choose("Cameras", [
          { label: "Freecam", icon: "fly", run: () => c.use() },
          ...c.shots.map((q) => ({
            label: q.name,
            icon: "camera",
            active: q === v,
            run: () => activate(q),
          })),
        ]),
      );
      l.row([
        ["Previous", () => c.cycle(-1)],
        ["Freecam", () => c.use()],
        ["Next", () => c.cycle(1)],
      ]);
    }
    if (v) {
      l.row([
        [
          "Rename",
          () =>
            b.dialogs.name(
              "Camera name",
              v.name,
              "Rename",
              (name) => edit(() => (v.name = name)),
              "",
              48,
              /[\x00-\x1f]/g,
            ),
        ],
        [
          "Copy",
          () =>
            s.edit("copy camera", () => {
              const copy = shot(v);
              Object.assign(copy, duplicate(v), {
                id: copy.id,
                name: short(v.name, 240) + " copy",
              });
              c.use(copy.id);
            }),
        ],
        ["Delete", () => s.edit("remove camera", () => c.remove(v.id)), "danger"],
      ]);
      choose(l, "Track", v.track, (id) =>
        edit(() => {
          if (!id) {
            const t = c.resolve(v, s.resolve);
            v.pitch = t.pitch;
            v.yaw = t.yaw;
          }
          v.track = id;
          v.bone = undefined;
          v.offset = undefined;
        }),
      );
      if (v.track) {
        spot(l, "Aim at", v.bone, v.track, (bone) => edit(() => (v.bone = bone)));
        vector(l, b.dialogs, "Aim offset", v.offset ?? zero(), (p) => edit(() => (v.offset = p)));
      }
      choose(l, "Attach", v.attached, (id) => edit(() => c.attach(v, s.resolve, id)));
      if (v.attached) {
        spot(l, "Socket", v.socket, v.attached, (bone) =>
          edit(() => c.attach(v, s.resolve, v.attached, bone)),
        );
        vector(l, b.dialogs, "Socket offset", v.relative ?? zero(), (p) =>
          edit(() => (v.relative = p)),
        );
        l.button("Place directly on socket", () => edit(() => (v.relative = zero())));
      } else vector(l, b.dialogs, "Camera position", v.at, (n) => edit(() => (v.at = n)));
      controls(l, v, false, !!v.track);
      l.slider("Follow smoothing", v.ease ?? 0, 0, 50, 0.5, (n) => edit(() => (v.ease = n)), " /s");
    } else if (c.shots.length) {
      for (const a of c.shots)
        rowItem(
          l,
          a.name,
          (a.track ? "Tracking" : "Static") + "   ·   " + fmt(a.fov) + "°",
          () => activate(a),
          "camera",
        );
    } else
      l.note(
        "Save the current view or place a camera in the scene. The active view is rendered by one camera.",
      );
    l.toggle("Show positions", markers, (v) => (markers = v));
    l.slider("Switch blend", transition, 0, 2, 0.05, (n) => (transition = n), " s");
  }
  function timeline(l: List) {
    l.header(
      "Camera path",
      fmt(
        c.shots.reduce((t, v, k) => t + (k === c.shots.length - 1 && !loop ? 0 : v.duration), 0),
      ) + " s",
    );
    const run = () => {
      c.use(c.shots[0].id);
      c.path = { time: 0, start: 0, loop };
    };
    l.row([
      [
        c.path ? "Stop" : "Play path",
        c.path ? () => (c.path = undefined) : c.shots.length >= 2 ? run : null,
        "accent",
      ],
      [
        "Loop",
        () => {
          loop = !loop;
          if (c.path) c.path.loop = loop;
        },
        loop ? "on" : "",
      ],
    ]);
    l.row([
      [
        "Save path",
        c.shots.length >= 2
          ? () =>
              saveItem(b, "paths", "path", "Camera path", () =>
                c.shots.map((v) => ({
                  ...c.resolve(v, s.resolve),
                  duration: v.duration,
                  blend: v.blend,
                  name: v.name,
                })),
              )
          : null,
      ],
      [
        "Append path",
        () =>
          loadItem<PathKey[]>(b, "paths", "Camera paths", "path", (data) => {
            check(
              Array.isArray(data) && data.length <= 2048 - c.shots.length,
              "Invalid camera path",
            );
            for (const d of data) {
              validateLens(d);
              check(
                d.duration >= 0.01 &&
                  d.duration <= 3600 &&
                  typeof d.name === "string" &&
                  d.name.length > 0 &&
                  d.name.length <= 100 &&
                  ["smooth", "linear", "cut"].includes(d.blend),
                "Invalid camera key",
              );
            }
            s.edit("append camera path", () => {
              for (const d of data) {
                const v = shot(d);
                v.name = d.name;
                v.duration = d.duration;
                v.blend = d.blend;
              }
            });
          }),
      ],
    ]);
    if (c.shots.length < 2)
      l.note(
        "Save at least two camera views. The duration on each shot controls travel to the next.",
      );
    l.button("+   Add current view", () => {
      s.edit("add camera", () => shot());
    });
    const keys = c.shots;
    keys.forEach((v, n) => {
      const active = c.current === v.id;
      rowItem(
        l,
        n + 1 + "   " + v.name,
        title(v.blend) + "   ·   " + fmt(v.duration) + " s",
        () => c.use(v.id),
        "camera",
        active,
      );
      if (!active) return;
      if (c.path) {
        l.note("Playing   " + fmt(c.path.time, 1) + " s", cyan);
        return;
      }
      const swap = (other: number) =>
        edit(() => {
          [keys[n], keys[other]] = [keys[other], keys[n]];
        });
      l.options(
        ["smooth", "linear", "cut"] as const,
        v.blend,
        (k) => edit(() => (v.blend = k)),
        3,
        title,
      );
      l.slider("Duration", v.duration, 0.1, 30, 0.1, (d) => edit(() => (v.duration = d)), " s");
      l.row([
        ["Earlier", n ? () => swap(n - 1) : null],
        ["Later", n + 1 < keys.length ? () => swap(n + 1) : null],
        ["Edit", () => (tab = "Cameras")],
      ]);
    });
  }
  b.install({
    page: "Cameras",
    draw: (l) => {
      l.options(tabs, tab, (v) => {
        tab = v;
        b.arm("select");
      });
      if (tab === "View") view(l);
      else if (tab === "Cameras") cameras(l);
      else timeline(l);
    },
    guide: (g) => {
      if (!markers || c.path) return;
      let last: Point3 | undefined;
      for (const v of c.shots.slice(0, 100)) {
        const p = c.resolve(v, s.resolve);
        if (tab === "Path" && last) g.line(last, p.at, accent, 1.3);
        last = p.at;
        if (
          c.current === v.id ||
          P.length(P.minus(c.active.at, p.at)) < 0.5 ||
          !c.visible(p.at, 0.22)
        )
          continue;
        const t = pose(p.at, rotateView(p));
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y]) => worldPoint(t, [x * 0.14, y * 0.085, -0.23]));
        corners.forEach((q, n) => {
          g.line(p.at, q, cyan, 1.2);
          g.line(q, corners[(n + 1) % 4], cyan, 1.2);
        });
        g.label(p.at, v.name, cyan);
      }
    },
  });
}
