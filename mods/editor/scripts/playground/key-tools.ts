import type { Clip } from "@mods/playground";
import { type Toolbox } from "./toolbox.ts";
import { type Actor } from "./actor.ts";
import { type List, fmt, accent, cyan, honey, mute, ink, control } from "./ui.ts";
import { clamp } from "./space.ts";
import { capturePose, restorePose, hold, turned } from "./pose-data.ts";
import { saveItem, loadItem } from "./library.ts";
import {
  sheet,
  checkSheet,
  insert,
  bakeSheet,
  easings,
  type Easing,
  type Sheet,
} from "./keyframes.ts";
import { check } from "./rules.ts";

// A sheet belongs to the session. Select another actor to retarget it.
export function keyTools(b: Toolbox, play: (a: Actor, c: Clip) => void) {
  const s = b.s;
  let v = sheet(),
    time = 0,
    spacing = 0.5,
    ease: Easing = "Smooth",
    title = "My clip",
    id = "";
  const at = (t: number) => v.frames.find((f) => Math.abs(f.time - t) < 0.0009);
  const clear = () => {
    v = sheet();
    time = 0;
    id = "";
    title = "My clip";
  };
  const select = (a: Actor, t: number) => {
    time = t;
    const frame = at(time);
    if (frame) {
      ease = frame.ease;
      s.edit("preview key", () => hold(a, restorePose(a.fit, frame.pose)));
    }
  };
  function timeline(l: List, a: Actor) {
    const { w, x, y, width } = l;
    if (l.visible) {
      const on = l.ui.hit(
        x,
        y,
        width,
        58,
        (p) => {
          const cursor = clamp((p - x - 9) / (width - 18), 0, 1) * v.duration;
          const nearest = v.frames.find(
            (f) => (Math.abs(f.time - cursor) * (width - 18)) / v.duration <= 6,
          );
          if (nearest && !l.ui.input.shift) {
            if (time !== nearest.time || l.ui.input.pressed) select(a, nearest.time);
          } else time = clamp(Math.round(cursor * 100) / 100, 0, v.duration);
        },
        true,
        "Drag to seek · Select a key to restore its pose · Shift bypasses snapping",
      );
      const pos = (t: number) => x + 9 + ((width - 18) * t) / v.duration;
      w.box(x, y, width, 56, control, 8);
      w.line(pos(0), y + 30, pos(v.duration), y + 30, mute, 1);
      for (let j = 0; j <= 8; j++)
        w.line(pos((v.duration * j) / 8), y + 26, pos((v.duration * j) / 8), y + 34, mute, 1);
      for (const f of v.frames)
        w.box(pos(f.time) - 4, y + 24, 8, 12, f === at(time) ? cyan : accent, 2);
      for (const m of v.markers) w.box(pos(m.time) - 2, y + 7, 4, 8, honey, 2);
      w.line(pos(time), y + 5, pos(time), y + 50, on ? ink : cyan, 1.8);
      w.text("0", x + 8, y + 46, 10, mute);
      w.text(fmt(v.duration, 2) + " s", x + width - 8, y + 46, 10, mute, false, 1);
    }
    l.y += 61;
  }
  return (l: List, a: Actor) => {
    const selected = at(time),
      n = v.frames.length;
    l.header("Pose keys", n + "   ·   " + fmt(time, 2) + " s");
    timeline(l, a);
    const prev = v.frames.filter((k) => k.time < time - 0.001).at(-1),
      next = v.frames.find((k) => k.time > time + 0.001);
    l.row([
      ["Previous", prev ? () => select(a, prev.time) : null],
      ["Next", next ? () => select(a, next.time) : null],
      ["Pose tools", () => b.open("Pose")],
    ]);
    l.button(
      selected ? "Replace key at " + fmt(time, 2) + " s" : "+   Key current pose",
      () => {
        insert(v, time, capturePose(a.fit), ease);
        time = clamp(Math.round((time + spacing) * 1000) / 1000, 0, v.duration);
      },
      "accent",
      35,
    );
    l.row([
      [
        "Mirror",
        selected
          ? () => {
              selected.pose = turned(selected.pose);
              select(a, time);
            }
          : null,
      ],
      ["Remove", selected ? () => v.frames.splice(v.frames.indexOf(selected), 1) : null, "danger"],
      [
        "Clear",
        n
          ? () =>
              b.dialogs.ask(
                "Clear keyframes?",
                "Compiled clips stay on the character.",
                "Clear",
                clear,
              )
          : null,
      ],
    ]);
    l.options(easings, selected?.ease ?? ease, (k) => {
      ease = k;
      if (selected) selected.ease = k;
    });
    const compile = () => {
      if (!id) id = s.authority.id("clip");
      play(a, bakeSheet(v, id, title));
    };
    l.button(
      "Build and play   ·   " + title,
      n ? compile : null,
      "on",
      34,
      "Adds a clip to this actor’s library. Rebuilding replaces this clip.",
    );
    if (s.paused) l.button("Resume scene", () => (s.paused = false));
    l.row([
      ["Rename", () => b.dialogs.name("Name animation", title, "Apply", (name) => (title = name))],
      [
        "New sheet",
        () => {
          if (n)
            b.dialogs.ask(
              "Start a new sheet?",
              "Save your keyframes to keep an editable copy.",
              "New",
              clear,
            );
          else clear();
        },
      ],
    ]);
    l.row([
      [
        "Save keys",
        n
          ? () =>
              saveItem(
                b,
                "clips",
                "keyframes",
                title,
                () => v,
                (name) => (title = name),
              )
          : null,
      ],
      [
        "Open keys",
        () =>
          loadItem<Sheet>(b, "clips", "Open keyframes", "motion", (data, name) => {
            checkSheet(data);
            const load = () => {
              v = data;
              title = name;
              id = "";
              time = v.frames[0]?.time ?? 0;
            };
            if (n)
              b.dialogs.ask(
                "Open " + name + "?",
                "This replaces your current keyframes.",
                "Open",
                load,
              );
            else load();
          }),
      ],
    ]);
    l.rule();
    l.slider("Cursor", time, 0, v.duration, 0.01, (t) => (time = t), " s");
    l.slider("Auto advance", spacing, 0, Math.min(v.duration, 4), 0.05, (t) => (spacing = t), " s");
    l.slider(
      "Duration",
      v.duration,
      0.1,
      Math.max(12, v.duration),
      0.05,
      (t) => {
        const scale = t / v.duration;
        check(
          v.frames.every((f, k) => k === 0 || (f.time - v.frames[k - 1].time) * scale >= 0.0009),
          "Not enough space between keys",
        );
        time = clamp(time * scale, 0, t);
        for (const f of [...v.frames, ...v.markers]) f.time = clamp(f.time * scale, 0, t);
        v.duration = t;
      },
      " s",
    );
    l.toggle("Loop back to first key", v.loop, (value) => (v.loop = value));
    l.header("Event markers", "Playground SDK");
    l.button("+   Add marker at " + fmt(time, 2) + " s", () =>
      b.dialogs.name("Marker name", "Cue " + (v.markers.length + 1), "Add", (name) => {
        check(v.markers.length < 128, "Marker limit reached");
        v.markers.push({ name, time });
        v.markers.sort((a, b) => a.time - b.time);
      }),
    );
    for (const mark of v.markers)
      l.row([
        [fmt(mark.time, 2) + " s   ·   " + mark.name, () => (time = mark.time)],
        ["Remove", () => v.markers.splice(v.markers.indexOf(mark), 1), "danger"],
      ]);
    l.note(
      "Capture a pose, change it in Pose tools, then capture another. Save keys to reuse a sheet across different body shapes. Build and play stores the animation in the scene.",
    );
  };
}
