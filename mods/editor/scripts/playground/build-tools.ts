import { modelLabel } from "./models.ts";
import { behaviorList } from "./behaviors.ts";
import { ScaleTool } from "./scale-tool.ts";
import { preparePlan, exportPlan } from "./blueprint.ts";
import type { Blueprint } from "@mods/playground";
import { Physics, type Entity } from "@whatever-engine/api";
import { type Toolbox, type Cursor, selectTool } from "./toolbox.ts";
import { P, clamp, place, pose, angles, turn, worldPoint, type Point3 } from "./space.ts";
import { type List, fmt, cyan, short } from "./ui.ts";
import type { Prop } from "@mods/playground";
import { type Entry } from "./content.ts";
import { equip, propEntity } from "./shapes.ts";
import { rowItem, swatches, vector, field, rename } from "./widgets.ts";
import { Transforms, quantize } from "./transform-tools.ts";
import {
  captureAssembly,
  duplicateGroup,
  linked,
  stamp,
  validateAssembly,
  type Assembly,
} from "./assembly.ts";
import { saveItem, loadItem } from "./library.ts";
import { title } from "./motion.ts";
const shift = (at: Point3, snap: number): Point3 => [
  quantize(at[0], snap),
  at[1],
  quantize(at[2], snap),
];
const tabs = ["Place", "Edit", "Finish", "Plans"] as const;
type Tab = (typeof tabs)[number];
function propIcon(p: Prop) {
  if (p.device === "mirror") return "eye";
  if (p.device === "lamp") return "sun";
  if (p.device) return "bolt";
  return p.shape === "ball" ? "world" : "cube";
}
export function buildTools(b: Toolbox) {
  const s = b.s,
    gizmo = new Transforms(b),
    resize = new ScaleTool(b, gizmo);
  let tab: Tab = "Place",
    ref = "stunts:ball",
    spin = 0,
    tilt = 0,
    roll = 0,
    scale = 1,
    raise = 0,
    paint = "#d8c4ff",
    shine = 0.1,
    category = "Shapes",
    custom = false;
  let fixed: "Default" | "Fixed" | "Loose" = "Default";
  let ghost: Entity | undefined,
    seen = "",
    previewModel = false,
    localMesh = pose(),
    showing = false,
    plan: Assembly | undefined,
    fromPack: string | undefined,
    planName = "";
  const hide = () => {
    if (showing) ghost?.setEnabled(false);
    showing = false;
  };
  const angle = (p: Cursor) => {
    const n = s.prefs.values.snapAngle;
    if (p.i.shift && p.i.wheel)
      spin = ((((spin + Math.sign(p.i.wheel) * n + 540) % 360) + 360) % 360) - 180;
    return quantize(s.cameras.active.yaw + spin, gizmo.snap !== p.i.ctrl ? n : 0);
  };
  const size = (d: Prop) => d.size.map((v) => clamp(v * scale, 0.01, 100)) as Point3;
  const preview = (d: Entry<Prop>, p: Cursor) => {
    const yaw = angle(p),
      rot: Point3 = [tilt, yaw, roll],
      q = P.euler(...rot),
      n = p.hit.normal;
    const local = P.rotate(P.inverse(q), n),
      dims = size(d);
    const extent = local.reduce((v, k, j) => v + Math.abs(k) * dims[j] * 0.5, 0);
    const at = shift(
      P.plus(p.hit.at, n, extent + 0.012 + raise),
      gizmo.snap !== p.i.ctrl ? s.prefs.values.snap : 0,
    );
    if (!ghost || previewModel !== !!d.model || (d.model && !seen.startsWith(d.ref + "/"))) {
      ghost?.destroy();
      ghost = propEntity(true);
      previewModel = !!d.model;
      seen = "";
      showing = false;
    }
    const key = d.ref + "/" + dims.join() + "-" + s.mod.revision + (custom ? paint : "");
    if (key !== seen) {
      localMesh = equip(ghost, d, { ghost: true, size: dims, color: custom ? paint : undefined });
      seen = key;
    }
    place(ghost, pose(P.plus(at, P.rotate(q, localMesh.position)), q, localMesh.scale));
    if (!showing) {
      ghost.setEnabled(true);
      showing = true;
    }
    if (p.i.pressed) {
      s.edit("place " + d.name, () => {
        const o = s.spawn(d.ref, at, rot, {
          size: dims,
          fixed: fixed === "Default" ? undefined : fixed === "Fixed",
          color: custom ? paint : undefined,
          shine: custom ? shine : undefined,
        });
        s.choose(o.id, p.i.shift);
      });
    }
  };
  b.installProp = (key) => {
    const d = s.mod.shelf.props.get(key)!;
    return {
      id: "prop-" + key,
      page: "Build",
      name: d.name,
      group: d.category ?? "Props",
      color: d.color,
      icon: propIcon(d),
      hint: (d.category ?? "Prop") + " · Click to place · Shift + wheel rotates · Ctrl snaps",
      arm: () => {
        tab = "Place";
        ref = d.ref;
        category = d.category ?? "Props";
      },
      mouse: (p) => preview(d, p),
      idle: hide,
      cancel: hide,
    };
  };
  b.duplicateGroup = () => duplicateGroup(s);
  b.add({
    page: "Build",
    id: "stamp",
    name: "Stamp",
    icon: "stamp",
    hint: "Click to place the copied assembly · Shift + wheel rotates",
    arm: () => {
      tab = "Plans";
      if (!plan)
        b.dialogs.choose("Choose a plan", [
          ...planChoices(),
          { label: "Copy selected props", run: copy },
          { label: "Open a saved assembly", run: load },
        ]);
    },
    mouse: (p) => {
      if (!plan) return;
      const yaw = angle(p);
      if (p.i.pressed) {
        const at = shift(p.hit.at, gizmo.snap !== p.i.ctrl ? s.prefs.values.snap : 0);
        if (fromPack) s.issue({ op: "build", plan: fromPack, at, yaw });
        else stamp(s, plan, at, yaw);
      }
    },
    guide: (g, p) => {
      if (!plan || !p) return;
      const q = turn(
          quantize(
            s.cameras.active.yaw + spin,
            gizmo.snap !== p.i.ctrl ? s.prefs.values.snapAngle : 0,
          ),
        ),
        basis = pose(shift(p.hit.at, gizmo.snap !== p.i.ctrl ? s.prefs.values.snap : 0), q);
      for (const row of plan.props.slice(0, 20))
        g.box(
          pose(worldPoint(basis, row.root.position), P.combine(q, row.root.rotation)),
          row.options.size!,
          cyan,
        );
      g.label(p.hit.at, planName + " · " + plan.props.length + " parts", cyan);
    },
  });
  b.add({
    page: "Build",
    id: "paint",
    name: "Paint",
    icon: "brush",
    hint: "Click to paint · Shift samples a material",
    arm: () => (tab = "Finish"),
    use: ({ hit, i }) => {
      if (hit.object?.kind !== "prop") return;
      const o = hit.object;
      b.select(o);
      if (i.shift) {
        paint = o.color ?? o.source.color;
        shine = o.shine;
        return;
      }
      s.edit("paint prop", () => {
        o.color = paint;
        o.shine = shine;
        o.repaint();
      });
    },
  });
  b.add({
    page: "Build",
    id: "pick",
    name: "Sample",
    icon: "copy",
    hint: "Click a prop to build with its scale and material",
    use: ({ hit }) => {
      const o = hit.object;
      if (o?.kind !== "prop") return;
      scale = clamp(o.size[0] / o.source.size[0], 0.1, 5);
      custom = true;
      paint = o.color ?? o.source.color;
      shine = o.shine;
      spin = angles(o.rotation)[1] - s.cameras.active.yaw;
      fixed = o.frozen ? "Fixed" : "Loose";
      b.arm("prop-" + o.type);
    },
  });
  function setPlan(t: Entry<Blueprint>) {
    plan = preparePlan(s, t, t.provider);
    planName = t.name;
    fromPack = t.ref;
    tab = "Plans";
    b.arm("stamp", true);
  }
  function planChoices() {
    return [...s.mod.shelf.blueprints.values()].map((t) => ({
      label: t.name,
      detail: "Plan   ·   " + t.provider + "   ·   " + t.parts.length + " parts",
      icon: "stamp",
      run: () => setPlan(t),
    }));
  }
  b.additional.add(planChoices);
  function copy() {
    fromPack = undefined;
    plan = captureAssembly(s);
    planName = "Clipboard";
    b.arm("stamp");
    s.report("Copied " + plan.props.length + " props");
  }
  function load() {
    loadItem<Assembly>(b, "assemblies", "Open assembly", "cube", (data, name) => {
      validateAssembly(data, s);
      fromPack = undefined;
      plan = data;
      planName = name;
      b.arm("stamp");
    });
  }
  const catalog = () => {
    const items = [...s.mod.shelf.props.values()].map((d) => ({
      ...selectTool(b, "prop-" + d.ref),
      detail:
        (d.description ? d.description + " · " : "") +
        (d.category ?? "Props") +
        " · " +
        d.size.map((n) => fmt(n)).join(" × ") +
        " m   ·   " +
        d.provider,
    }));
    b.dialogs.choose("Prop library", items, new Set(items.map((v) => v.group)).size <= 7);
  };
  function library(l: List) {
    const values = [...s.mod.shelf.props.values()];
    if (!values.length) {
      l.note("Enable a prop pack in Mods.");
      return;
    }
    if (!s.mod.shelf.props.has(ref)) ref = values[0].ref;
    l.button("Browse all " + values.length + " props", catalog, "accent");
    const categories = [...new Set(values.map((v) => v.category ?? "Props"))];
    if (!categories.includes(category)) category = categories[0];
    l.select("Category", categories, category, (v) => (category = v));
    if (category === "Models" && s.mod.packs.has("modelbox"))
      l.note(
        "Add GLB, glTF or OBJ files in mods/modelbox/Models and restart. Include glTF buffers and images. Use matching files to play together.",
      );
    const group = values.filter((p) => (p.category ?? "Props") === category);
    b.grid(
      l,
      group.map((p) => "prop-" + p.ref),
      2,
    );
    l.rule();
    const current = s.mod.shelf.props.get(ref)!;
    l.header(
      short(current.name, 154, 13, true),
      size(current)
        .map((v) => fmt(v, 1))
        .join(" × ") + " m",
    );
    if (b.tool !== "prop-" + ref) b.button(l, "prop-" + ref, "Place " + current.name);
    l.options(["Default", "Fixed", "Loose"] as const, fixed, (v) => (fixed = v));
    if (current.model)
      l.note(modelLabel(current, fixed === "Default" ? !!current.fixed : fixed === "Fixed"));
    l.slider("Scale", scale, 0.1, 5, 0.05, (v) => (scale = v), "×");
    l.slider("Height offset", raise, -1, 3, 0.01, (v) => (raise = v), " m");
    vector(
      l,
      b.dialogs,
      "Rotation",
      [tilt, spin, roll],
      (v) => {
        [tilt, spin, roll] = v;
      },
      "°",
      0.5,
      -360,
      360,
    );
    l.toggle("Snap to grid", gizmo.snap, (v) => (gizmo.snap = v));
    l.toggle("Use paint color", custom, (v) => (custom = v));
    if (custom) swatches(l, b.dialogs, "Color", paint, (v) => (paint = v));
    l.button("Reset placement", () => {
      scale = 1;
      spin = roll = tilt = raise = 0;
      custom = false;
      fixed = "Default";
    });
  }
  function plans(l: List) {
    const selection = s.selectionGroup();
    l.header("Assemblies", selection.length + " selected");
    l.note("Shift-click to group props. Copies include joints, wires and attached fields.");
    l.row([
      [
        "Select linked",
        s.selection
          ? () => {
              const keys = linked(s, new Set(selection.map((v) => v.id)));
              s.multi.clear();
              for (const id of keys) s.multi.add(id);
              b.arm("select");
            }
          : null,
      ],
      ["Clear", () => s.choose()],
    ]);
    l.row([
      ["Copy props", selection.length ? copy : null, "on"],
      ["Duplicate", selection.length ? b.duplicateGroup! : null],
    ]);
    l.button("Open assembly", load);
    if (plan) {
      l.rule();
      l.header(short(planName, 172), plan.props.length + " parts");
      l.note(
        plan.joints.length +
          " joints  ·  " +
          plan.signals.length +
          " wires  ·  " +
          plan.fields.length +
          " fields",
      );
      b.button(l, "stamp", "Stamp in scene");
      l.button(
        "Save assembly",
        () =>
          saveItem(
            b,
            "assemblies",
            "assembly",
            planName === "Clipboard" ? "New assembly" : planName,
            () => plan!,
            (name) => (planName = name),
          ),
        "accent",
      );
      l.slider("Angle", spin, -180, 180, 1, (v) => (spin = v), "°");
      l.button("Export as mod data", () =>
        saveItem(b, "packs", "mod data", planName === "Clipboard" ? "New plan" : planName, (name) =>
          exportPlan(plan!, name),
        ),
      );
    }
    const items = [...s.mod.shelf.blueprints.values()];
    if (items.length) l.header("Pack plans", String(items.length));
    for (const t of items)
      rowItem(
        l,
        t.name,
        t.provider + "    ·    " + t.parts.length + " parts",
        () => setPlan(t),
        "stamp",
        fromPack === t.ref && b.tool === "stamp",
        cyan,
        t.description,
      );
  }
  function inspector(l: List) {
    const o = s.selection;
    if (!o) {
      l.note("Select a character or prop in the scene.");
      return;
    }
    const change = (name: string, run: () => void) => s.edit(name, run);
    field(l, "Selection", o.name, () =>
      b.dialogs.choose(
        "Scene objects",
        [...s.objects.values()].map((v) => ({
          label: v.name,
          detail: v.id + " · " + v.status,
          active: v === o,
          icon: v.kind === "actor" ? "cast" : "cube",
          run: () => s.choose(v.id),
        })),
      ),
    );
    l.row([
      ["Frame", () => b.frame(o)],
      ["Copy", b.duplicateGroup!],
      ["Rename", () => rename(b.dialogs, s, o)],
    ]);
    l.row([
      ["Freeze", () => b.apply("freeze", (v) => v.freeze(true))],
      ["Thaw", () => b.apply("thaw", (v) => v.freeze(false))],
      ["Remove", () => b.remove(), "danger"],
    ]);
    if (b.tool === "scale") {
      if (o.kind !== "prop") {
        l.note("Click a prop to scale it. Character proportions are available in the editor.");
        return;
      }
      resize.draw(l, o);
    } else {
      gizmo.draw(l, o);
      if (o.kind === "prop")
        b.button(l, "scale", "Scale  ·  " + o.size.map((v) => fmt(v, 2)).join(" × ") + " m");
    }
    if (o.kind !== "prop") return;
    if (o.device) {
      l.header(title(o.device), o.status);
      l.toggle("Powered", o.on, (v) => change("power", () => o.activate(v)));
      if (!["plate", "mirror"].includes(o.device)) {
        const lamp = o.device === "lamp";
        l.slider(lamp ? "Intensity" : "Power", o.power, lamp ? 0 : -35, lamp ? 180 : 82, 0.1, (v) =>
          change("power", () => {
            o.power = v;
            if (lamp) o.repaint();
          }),
        );
        if (["fan", "lamp", "magnet"].includes(o.device))
          l.slider(
            "Range",
            o.radius,
            0.1,
            30,
            0.1,
            (v) =>
              change("range", () => {
                o.radius = v;
                if (lamp) o.repaint();
              }),
            " m",
          );
      }
      if (o.device === "mirror")
        l.note(o.feed ? "Live reflection" : "Face the reflective side to see the mirror.");
      l.button("Wire this device", () => b.arm("wire", true));
    }
    l.rule();
    l.header("Size & physics", o.source.model ? "Model" : o.source.shape);
    if (o.source.model) {
      const modes = { Auto: "auto", Hull: "hull", Simple: "primitive" } as const;
      const keys = Object.keys(modes) as (keyof typeof modes)[];
      l.options(keys, keys.find((k) => modes[k] === o.collision) ?? "Auto", (k) =>
        change("change collider", () => {
          o.collision = modes[k];
          o.updateCollider();
        }),
      );
      l.note(modelLabel(o.source, o.frozen && !(o.device === "motor" && o.on), o.collision));
      l.note(
        "Auto keeps openings on fixed scenery. Moving props use a solid hull when possible. Simple uses the fallback shape.",
      );
    }
    l.slider(
      "Mass",
      o.mass,
      0.1,
      180,
      0.1,
      (v) =>
        change("mass", () => {
          o.mass = v;
          o.updateCollider();
        }),
      " kg",
    );
    l.slider(
      "Gravity scale",
      o.gravity,
      -4,
      4,
      0.05,
      (v) =>
        change("gravity scale", () => {
          o.gravity = v;
          o.body.editComponent(Physics.RigidBody, (e) => (e.gravityScale = v));
        }),
      "×",
    );
    l.slider("Bounciness", o.bounce, 0, 2, 0.01, (v) =>
      change("bounce", () => {
        o.bounce = v;
        o.updateCollider();
      }),
    );
    l.slider("Friction", o.friction, 0, 4, 0.01, (v) =>
      change("friction", () => {
        o.friction = v;
        o.updateCollider();
      }),
    );
    l.toggle("Solid collisions", o.collide, (v) =>
      change("collision", () => {
        o.collide = v;
        o.updateCollider();
      }),
    );
    l.toggle("Visible", o.visible, (v) => change("visibility", () => (o.visible = v)));
    behaviorList(s, l, o);
  }
  function finish(l: List) {
    b.grid(l, ["paint", "pick", "select"]);
    swatches(l, b.dialogs, "Paint", paint, (v) => {
      paint = v;
      b.arm("paint");
    });
    l.slider("Gloss", shine, 0, 1, 0.01, (v) => (shine = v));
    const surfaces = ["Wood", "Rubber", "Ice", "Steel", "Foam", "Spring"];
    l.header("Physics materials");
    l.options(
      surfaces,
      "",
      (name) => {
        const [friction, bounce] = [
          [0.72, 0.24],
          [1.6, 0.82],
          [0.02, 0.08],
          [0.43, 0.2],
          [1.15, 0.016],
          [0.3, 1.3],
        ][surfaces.indexOf(name)];
        b.apply("material", (o) => {
          if (o.kind === "prop") {
            o.friction = friction;
            o.bounce = bounce;
            o.updateCollider();
          }
        });
      },
      3,
    );
    l.note(
      "Materials set friction and bounce on all selected props. Shift-click with Paint to sample a finish.",
    );
    const group = s.selectionGroup().filter((o) => o.kind === "prop");
    l.row([
      [
        "Apply paint",
        group.length
          ? () =>
              b.apply("paint", (o) => {
                if (o.kind === "prop") {
                  o.color = paint;
                  o.shine = shine;
                  o.repaint();
                }
              })
          : null,
        "accent",
      ],
      [
        "Restore",
        group.length
          ? () =>
              b.apply("restore material", (o) => {
                if (o.kind === "prop") {
                  o.color = undefined;
                  o.shine = 0;
                  o.friction = o.source.friction ?? 0.68;
                  o.bounce = o.source.bounce ?? 0.08;
                  o.repaint();
                  o.updateCollider();
                }
              })
          : null,
      ],
    ]);
  }
  for (const id of ["move", "rotate", "scale"]) b.tools.get(id)!.arm = () => (tab = "Edit");
  b.install({
    page: "Build",
    draw: (l) => {
      l.options(
        tabs,
        tab,
        (v) => {
          tab = v;
          b.arm("select");
        },
        4,
      );
      b.grid(l, ["select", "move", "rotate", "scale"], 4);
      l.note(b.active.hint, cyan, 11.5);
      if (tab === "Place") library(l);
      else if (tab === "Edit") inspector(l);
      else if (tab === "Plans") plans(l);
      else finish(l);
    },
    leave: hide,
    destroy: () => ghost?.destroy(),
  });
}
