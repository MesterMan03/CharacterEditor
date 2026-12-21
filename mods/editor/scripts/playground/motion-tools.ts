import type { Clip, Command } from "@mods/playground";
import { type Toolbox } from "./toolbox.ts";
import { type Actor } from "./actor.ts";
import { type List, fmt, cyan, honey, mute, short } from "./ui.ts";
import { subject, field, rowItem } from "./widgets.ts";
import { motions, regions, title, type Track } from "./motion.ts";
import { keyTools } from "./key-tools.ts";
import { check } from "./rules.ts";
import { clamp } from "./space.ts";
import { nameFor } from "./keymap.ts";

const tabs = ["Library", "Layers", "Keys"] as const;
export function motionTools(b: Toolbox) {
  const s = b.s;
  let tab: (typeof tabs)[number] = "Library",
    layer = false,
    all = false,
    fade = 0.18,
    keepPins = true,
    region: Track["region"] = "upper",
    blend = 1;
  const track = (a: Actor) => (layer ? a.motion.state.overlay : a.motion.state.base);
  const name = (a: Actor, id: string) => a.motion.clip(id)?.name ?? title(id);
  const targets = (a: Actor) => (all ? [...s.actors.values()] : [a]);
  const perform = (a: Actor, clip: string, custom?: Clip) => {
    const rows = targets(a),
      local = custom ?? a.motion.custom.get(clip);
    check(
      rows.every((o) => !local || o.motion.custom.has(clip) || o.motion.custom.size < 200),
      "Remove a saved motion first",
    );
    s.edit("play animation", () => {
      for (const o of rows) {
        if (o.frozen) o.freeze(false);
        if (local) o.motion.custom.set(clip, local);
        if (!layer) {
          o.goal = undefined;
          o.motion.locomotion.active = false;
          o.motion.state.pose = {};
          if (!keepPins) o.motion.state.pins = [];
          if (custom) {
            o.motion.state.overlay = undefined;
            o.motion.state.pins = [];
            o.motion.state.tail = 0;
          }
        }
      }
      const commands = rows.map((o): Command => ({
        op: "animate",
        id: o.id,
        clip,
        layer,
        region: layer ? region : "all",
        weight: layer ? blend : 1,
        fade: s.paused ? 0 : fade,
      }));
      s.issue(...commands);
    });
  };
  const keys = keyTools(b, (a, c) => {
    layer = false;
    all = false;
    perform(a, c.id, c);
  });
  b.keyframes = () => {
    tab = "Keys";
    b.open("Motion");
  };
  b.additional.add(() => {
    const a = s.subject;
    if (!a) return [];
    return [...motions, ...s.mod.shelf.animations.keys(), ...a.motion.custom.keys()].map((id) => ({
      icon: "motion",
      label: "Play " + name(a, id),
      detail: "Animation on " + a.name,
      group: "Animation",
      run: () => {
        all = false;
        layer = false;
        perform(a, id);
        tab = "Library";
        b.open("Motion");
      },
    }));
  });
  function change(a: Actor, action: (t: Track, a: Actor) => void) {
    s.edit("animation layer", () => {
      for (const o of targets(a)) {
        const t = track(o);
        if (t) action(t, o);
      }
    });
  }
  function seek(a: Actor, time: number) {
    const t = track(a)!;
    const f = clamp(time / a.motion.duration(t.id), 0, 1);
    change(a, (k, o) => {
      o.motion.fade(0);
      k.playing = false;
      k.time = o.motion.duration(k.id) * f;
    });
  }
  function transport(l: List, a: Actor) {
    const m = a.motion,
      t = track(a);
    if (!t) {
      l.note("Choose a clip in Library to add an overlay track.", mute);
      return;
    }
    const d = m.duration(t.id);
    l.header(short(name(a, t.id), 140, 13.5), fmt(t.time, 2) + " / " + fmt(d, 2) + " s", cyan);
    l.row([
      [
        t.playing ? "Pause" : "Play",
        () => {
          const play = !t.playing;
          change(a, (k, o) => {
            if (play) {
              const end = o.motion.duration(k.id);
              if (k.speed >= 0 && k.time >= end) k.time = 0;
              else if (k.speed < 0 && k.time <= 0) k.time = end;
            }
            k.playing = play;
          });
        },
        "on",
      ],
      [
        "Restart",
        () =>
          change(a, (k, o) => {
            k.time = k.speed < 0 ? o.motion.duration(k.id) : 0;
            k.playing = true;
            o.motion.fade(0);
          }),
      ],
      [
        "Loop",
        () => {
          const loop = !t.loop;
          change(a, (k) => (k.loop = loop));
        },
        t.loop ? "on" : "",
      ],
    ]);
    l.slider("Playhead", t.time, 0, d, 0.001, (v) => seek(a, v), " s");
    if (s.paused)
      l.button(
        "Resume scene     " + nameFor(s.prefs.keys, "pause"),
        () => (s.paused = false),
        "on",
      );
    if (m.state.hold && !layer)
      l.button(
        "Release held pose",
        () => s.edit("release hold", () => (m.state.hold = undefined)),
        "on",
      );
    if (a.goal && !layer)
      l.button(
        "Stop directing character",
        () => s.issue({ op: "direct", id: a.id, mode: "stop" }),
        "on",
      );
    if (m.lastMarker) l.note("Cue   ·   " + m.lastMarker, cyan);
  }
  function library(l: List, a: Actor) {
    const current = track(a)?.id;
    l.header("Built in", motions.length + " clips");
    for (let n = 0; n < motions.length; n += 3)
      l.row(
        motions
          .slice(n, n + 3)
          .map((id) => [
            title(id),
            () => perform(a, id),
            current === id ? "on" : "",
            fmt(a.motion.duration(id), 2) + " seconds",
          ]),
      );
    if (a.motion.custom.size) {
      l.header("On this character");
      for (const [id, c] of a.motion.custom)
        rowItem(
          l,
          c.name,
          fmt(c.duration, 2) + " s  ·  Custom clip",
          () => perform(a, id),
          "motion",
          current === id,
          cyan,
        );
    }
    if (s.mod.shelf.animations.size) {
      l.header("From packs");
      for (const [id, c] of s.mod.shelf.animations)
        rowItem(
          l,
          c.name,
          c.provider + "  ·  " + fmt(c.duration, 2) + " s",
          () => perform(a, id),
          "motion",
          current === id,
          honey,
          c.description,
        );
    }
    l.toggle("Keep IK pins on play", keepPins, (v) => (keepPins = v));
    l.slider("Crossfade", fade, 0, 2, 0.01, (v) => (fade = v), " s");
    l.button("Author keyframes", () => b.keyframes?.());
  }
  function settings(l: List, a: Actor) {
    const m = a.motion,
      t = track(a);
    if (t) {
      l.row([
        ["− 1 frame", () => seek(a, t.time - 1 / 30)],
        ["+ 1 frame", () => seek(a, t.time + 1 / 30)],
        ["Reverse", () => change(a, (k) => (k.speed = -k.speed)), t.speed < 0 ? "on" : ""],
      ]);
      l.slider("Speed", t.speed, -4, 4, 0.05, (v) => change(a, (k) => (k.speed = v)), "×");
      l.slider("Weight", t.weight, 0, 1, 0.01, (v) => {
        if (layer) blend = v;
        change(a, (k) => (k.weight = v));
      });
      l.header("Joint mask");
      l.options(
        regions,
        t.region,
        (v) => {
          if (layer) region = v;
          change(a, (k) => (k.region = v));
        },
        4,
        title,
      );
      const marks = m.clip(t.id)?.markers ?? [];
      if (marks.length) {
        field(l, "Jump to", marks.length + " cues", () =>
          b.dialogs.choose(
            "Jump to marker",
            marks.map((k) => ({
              label: k.name,
              detail: fmt(k.time, 3) + " s",
              icon: "flag",
              run: () => seek(a, k.time),
            })),
          ),
        );
      }
      if (layer)
        l.button(
          "Clear overlay",
          () =>
            s.edit("clear overlay", () => {
              for (const o of targets(a)) {
                o.motion.fade(s.paused ? 0 : fade);
                o.motion.state.overlay = undefined;
              }
            }),
          "danger",
        );
      if (m.custom.has(t.id))
        l.button(
          "Remove clip from actor",
          () =>
            b.dialogs.ask(
              "Remove " + name(a, t.id) + "?",
              "Saved files will stay in your library.",
              "Remove",
              () =>
                s.edit("remove clip", () => {
                  if (m.state.overlay?.id === t.id) m.state.overlay = undefined;
                  if (m.state.base.id === t.id) m.play("idle");
                  m.custom.delete(t.id);
                }),
            ),
          "danger",
        );
    } else
      l.button(
        "Choose overlay",
        () => {
          tab = "Library";
          b.open("Motion");
        },
        "on",
      );
    l.rule();
    l.slider("Tail movement", m.state.tail, 0, 1, 0.01, (v) =>
      s.edit("tail sway", () => {
        for (const o of targets(a)) o.motion.state.tail = v;
      }),
    );
    l.slider("Pose influence", m.state.poseWeight, 0, 1, 0.01, (v) =>
      s.edit("pose weight", () => (m.state.poseWeight = v)),
    );
    l.button("Pose and IK pins", () => b.open("Pose"));
  }
  b.install({
    page: "Motion",
    draw: (l) => {
      const a = subject(l, s, b.dialogs);
      if (!a) return;
      l.options(tabs, tab, (v) => {
        tab = v;
        b.open("Motion");
      });
      if (tab === "Keys") {
        keys(l, a);
        return;
      }
      l.row([
        ["Base", () => (layer = false), !layer ? "on" : ""],
        ["Overlay", () => (layer = true), layer ? "on" : ""],
        [
          "All cast",
          () => (all = !all),
          all ? "on" : "",
          "Play and adjust the selected track on the entire cast",
        ],
      ]);
      transport(l, a);
      if (tab === "Library") library(l, a);
      else settings(l, a);
    },
  });
}
