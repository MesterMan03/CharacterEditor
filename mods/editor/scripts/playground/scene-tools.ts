import { hotkeys, rowLetters } from "./hotbar.ts";
import { nameFor } from "./keymap.ts";
import type { Toolbox } from "./toolbox.ts";
import { P, zero, type Point3 } from "./space.ts";
import { type List, fmt, cyan, honey, mute, short, accent } from "./ui.ts";
import { swatches, vector, field, rowItem } from "./widgets.ts";
import { step, save, open } from "./dock.ts";
import { memory, mebibyte } from "./closet.ts";
import { defaultLighting } from "./stage.ts";
import { fields } from "./content.ts";
export function sceneTools(b: Toolbox) {
  const s = b.s,
    g = b.game,
    j = g.journal;
  let sceneTab = "Scene",
    worldTab = "Stage",
    kind = "All";
  b.additional.add(() => [
    {
      label: "Add character",
      detail: "Choose a project, randomize or add an example",
      icon: "cast",
      run: g.nav.add,
    },
    {
      label: "Save scene",
      detail: nameFor(s.prefs.keys, "save"),
      icon: "save",
      run: () => save(b),
    },
    {
      label: "Open scene",
      detail: nameFor(s.prefs.keys, "open"),
      icon: "open",
      run: () => open(b),
    },
    { label: "Save checkpoint", icon: "flag", run: () => j.checkpoint() },
    {
      label: "Take a clean PNG",
      detail: nameFor(s.prefs.keys, "photo"),
      icon: "camera",
      run: () => g.capture(),
    },
    { label: "Change controls", detail: "F6", icon: "settings", run: g.nav.controls },
    { label: "Settings", icon: "settings", run: g.nav.settings },
    { label: "Manage mods", icon: "community", run: g.nav.mods },
  ]);
  function objectList(l: List) {
    l.options(["All", "Characters", "Props"], kind, (k) => (kind = k));
    const rows = [...s.objects.values()].filter(
      (o) => kind === "All" || (kind === "Characters") === (o.kind === "actor"),
    );
    l.row([
      [
        "Select all",
        () => {
          s.choose();
          for (const v of rows) s.choose(v.id, true);
        },
      ],
      ["Clear", () => s.choose()],
      ["Frame", () => b.frame()],
    ]);
    l.header("Scene objects", rows.length + " total");
    l.row([
      [
        "Show",
        () =>
          b.apply("show", (o) => {
            o.visible = true;
            o.show(true);
          }),
      ],
      [
        "Hide",
        () =>
          b.apply("hide", (o) => {
            o.visible = false;
            o.show(false);
          }),
      ],
      ["Remove", () => b.remove(), "danger"],
    ]);
    for (const o of rows) {
      rowItem(
        l,
        o.name,
        (o.visible ? o.status : "Hidden") + "   ·   " + o.id,
        () => s.choose(o.id, l.ui.input.shift),
        o.kind === "prop" ? "cube" : "cast",
        s.multi.has(o.id) || s.selected === o.id,
        o.visible ? accent : mute,
      );
    }
  }
  b.install({
    page: "Scene",
    draw: (l) => {
      l.options(["Scene", "Objects", "Session"], sceneTab, (t) => (sceneTab = t));
      if (sceneTab === "Objects") return objectList(l);
      if (sceneTab === "Session") {
        const mem = memory();
        l.header("Session", s.shared ? "Shared" : "Local");
        l.note("Session  " + s.authority.session + "    ·    Tick  " + s.authority.tick);
        l.note(
          "Host  " +
            s.authority.host +
            "    ·    " +
            s.authority.history.length +
            " recent commands",
        );
        l.header("Resources");
        l.note(s.actors.size + " actors sharing " + s.assets.size + " baked suits");
        l.note(
          s.props.size +
            " props   ·   " +
            s.joints.all.size +
            " joints   ·   " +
            s.circuit.wires.size +
            " wires",
        );
        l.note(
          fmt(mem.bytes / mebibyte, 1) +
            " / " +
            fmt(mem.limit / mebibyte, 1) +
            " MiB of graphics memory",
        );
        l.note(fmt(j.bytes / mebibyte, 2) + " MiB of scene history");
        l.rule();
        l.header("Participants");
        l.button("Local party     ·    Controllers", b.party!);
        for (const a of s.actors.values()) {
          const c = s.authority.claims.get(a.id);
          rowItem(
            l,
            a.name,
            (c?.controller ?? c?.owner ?? "") + "   ·   revision " + (c?.revision ?? 0),
            () => s.choose(a.id),
            "cast",
            a.id === s.selected,
          );
        }
        l.note(
          "This build runs local sessions. Host ownership, live edits and mount approvals use the same persistent character IDs.",
        );
        return;
      }
      l.header(short(s.title, 154, 14, true), j.saving ? "Saving…" : j.dirty ? "Unsaved" : "Saved");
      l.button("Save scene     " + nameFor(s.prefs.keys, "save"), () => save(b), "accent", 35);
      l.row([
        ["Save as", () => save(b, true)],
        ["Open", () => open(b)],
      ]);
      l.toggle("Autosave", s.prefs.values.autosave, (v) => {
        s.prefs.values.autosave = v;
        s.prefs.changed();
      });
      l.rule();
      l.header("History");
      if (s.shared) l.note("Scene rewind is unavailable while other players control objects.");
      l.row([
        ["Undo", j.undoLabel && !s.shared ? () => j.undo() : null, "", j.undoLabel],
        ["Redo", j.redoLabel && !s.shared ? () => j.undo(true) : null, "", j.redoLabel],
      ]);
      l.note(
        j.undoLabel
          ? "Undo " + j.undoLabel + "   ·   " + nameFor(s.prefs.keys, "undo")
          : "Make a change to start a history.",
      );
      l.row([
        [j.hasCheckpoint ? "Replace point" : "Checkpoint", s.shared ? null : () => j.checkpoint()],
        ["Restore", !s.shared && j.hasCheckpoint ? () => j.rewind() : null],
      ]);
      l.header("Clean up");
      l.row([
        ["Loose props", () => remove(false)],
        ["All props", () => remove(true), "danger"],
      ]);
      l.button("Return to character editor", g.nav.editor);
      l.button("Back to main menu", g.nav.home);
    },
  });
  const remove = (all: boolean) => {
    const rows = [...s.props.values()].filter((o) => all || !o.frozen);
    if (!rows.length) return s.report("No matching props");
    b.dialogs.ask(
      "Remove " + rows.length + " props?",
      "Their wires and joints will also be removed.",
      "Remove",
      () =>
        s.edit("clear props", () => {
          for (const o of rows) s.forget(o.id);
        }),
    );
  };
  b.install({
    page: "World",
    draw: (l) => {
      l.options(["Stage", "Lighting", "Time"], worldTab, (v) => (worldTab = v));
      const e = s.env,
        light = e.lighting,
        pref = s.prefs.values,
        change = (fn: () => void) => s.edit("lighting", fn);
      if (worldTab === "Stage") {
        l.header("Stage");
        for (const d of s.mod.shelf.stages.values()) {
          rowItem(
            l,
            d.name,
            d.description ?? (d.objects?.length ?? 0) + " starting objects",
            () => s.edit("change stage", () => s.setStage(d, false)),
            "world",
            d.ref === s.stage.ref,
            cyan,
          );
        }
        l.note("Changing the stage keeps your cast and props. Add the stage props separately.");
        if (s.stage.objects?.length)
          l.button(
            "Add " + s.stage.objects.length + " stage props",
            () => s.edit("add stage props", () => s.layout(s.stage.objects)),
            "on",
          );
        l.rule();
        l.toggle("Floor grid", pref.grid, (v) => {
          pref.grid = v;
          s.prefs.changed();
        });
        l.toggle("Contact shadows", pref.shadows, (v) => {
          pref.shadows = v;
          s.prefs.changed();
        });
        l.toggle("Sky", light.sky, (v) => change(() => (light.sky = v)));
        const props = [...s.mod.shelf.props.values()];
        const mirror = props.find((p) => p.device === "mirror"),
          lamp = props.find((p) => p.device === "lamp");
        l.row([
          ["Place mirror", mirror ? () => b.arm("prop-" + mirror.ref) : null],
          ["Place light", lamp ? () => b.arm("prop-" + lamp.ref) : null],
        ]);
      } else if (worldTab === "Lighting") {
        l.header("Sun & studio lights");
        l.slider("Key light", light.strength, 0, 4, 0.02, (v) =>
          change(() => (light.strength = v)),
        );
        l.slider(
          "Direction",
          light.angle,
          -360,
          360,
          1,
          (v) => change(() => (light.angle = v)),
          "°",
        );
        l.slider(
          "Elevation",
          light.elevation,
          -85,
          90,
          1,
          (v) => change(() => (light.elevation = v)),
          "°",
        );
        l.slider("Ambient", light.ambient, 0, 3, 0.01, (v) => change(() => (light.ambient = v)));
        l.slider("Rim", light.rim, 0, 3, 0.01, (v) => change(() => (light.rim = v)));
        l.slider("Warmth", light.warmth, 0, 1, 0.01, (v) => change(() => (light.warmth = v)));
        swatches(l, b.dialogs, "Key color", light.tint, (v) => change(() => (light.tint = v)));
        l.button("Reset lighting", () => change(() => Object.assign(light, defaultLighting())));
      } else {
        l.header("Clock", fmt(s.seconds, 1) + " s");
        l.row([
          [s.paused ? "Resume" : "Pause", () => (s.paused = !s.paused), "on"],
          ["Single tick", () => step(b)],
        ]);
        l.slider("Time scale", s.speed, 0.01, 3, 0.01, (v) => (s.speed = v), "×");
        l.row([
          ["Slow", () => (s.speed = 0.2)],
          ["Normal", () => (s.speed = 1)],
          ["Fast", () => (s.speed = 2)],
        ]);
        l.rule();
        l.header("Gravity");
        const gravity = (v: Point3) =>
          s.edit("gravity", () => s.issue({ op: "gravity", vector: v }));
        vector(l, b.dialogs, "Acceleration", s.gravity, gravity, "m/s²", 0.08, -100, 100);
        l.slider(
          "Vertical gravity",
          s.gravity[1],
          -40,
          24,
          0.01,
          (v) => gravity([s.gravity[0], v, s.gravity[2]]),
          " m/s²",
        );
        l.row([
          ["Earth", () => gravity([0, -9.81, 0])],
          ["Moon", () => gravity([0, -1.62, 0])],
          ["Zero", () => gravity(zero())],
        ]);
        l.row([
          ["Reverse", () => gravity(P.scale(s.gravity, -1))],
          ["Sideways", () => gravity([9.81, 0, 0])],
        ]);
        l.button("Add a local field", () => b.arm("field", true));
      }
    },
  });
  b.install({
    page: "Mods",
    draw: (l) => {
      const { mod } = s;
      l.button("Manage packs", g.nav.mods, "accent");
      l.header("Community tools", String(mod.shelf.tools.size));
      if (!mod.shelf.tools.size) l.note("Enable a tool pack to populate this list.");
      for (const d of mod.shelf.tools.values()) {
        const id = "tool-" + d.ref;
        rowItem(
          l,
          d.name,
          d.category ?? d.provider,
          () => b.arm(id),
          "spark",
          id === b.tool,
          honey,
          d.description,
        );
        if (b.tool === id) {
          l.note(d.hint ?? d.description ?? "Click the scene to use this tool.", cyan);
          l.fields(d.settings, mod.values[d.ref], () => s.prefs.changed());
          if (d.settings?.length)
            l.button("Reset tool settings", () => {
              mod.values[d.ref] = fields(d.settings);
              s.prefs.changed();
            });
          l.rule();
        }
      }
      if (mod.shelf.behaviors.size) {
        const o = s.selection;
        l.header("Behaviors");
        if (!o) l.note("Select a character or prop to attach a behavior.");
        else {
          l.note("Selected  ·  " + o.name);
          l.button(
            "Off",
            () => s.edit("disable behavior", () => (o.behavior = undefined)),
            o.behavior ? "" : "on",
          );
          for (const d of mod.shelf.behaviors.values()) {
            rowItem(
              l,
              d.name,
              d.provider,
              () => s.edit("set behavior", () => (o.behavior = d.ref)),
              "bolt",
              o.behavior === d.ref,
            );
            if (o.behavior === d.ref) {
              if (d.description) l.note(d.description);
              l.fields(d.settings, mod.values[d.ref], () => s.prefs.changed());
            }
          }
        }
      }
      l.rule();
      l.header("Quick tools", "Shift-click a slot");
      l.select(
        "Hotbar",
        [0, 1, 2, 3],
        b.row,
        (v) => b.showRow(v),
        (v) => "Row " + rowLetters[v],
      );
      l.toggle("Show all four rows", s.prefs.values.stacked, () => b.stack());
      b.slots.forEach((v, n) =>
        field(l, "Slot " + rowLetters[b.row] + hotkeys[n], b.tools.get(v)?.name ?? "Missing", () =>
          b.configure(n),
        ),
      );
      l.button("Restore row " + rowLetters[b.row] + " defaults", () => b.resetRow());
    },
  });
}
