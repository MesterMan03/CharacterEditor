import type { Toolbox } from "./toolbox.ts";
import { type List, fmt, cyan, honey, mute, short } from "./ui.ts";
import { field, subject } from "./widgets.ts";
import { duration, maxBytes } from "./tape.ts";
import { type Reel, readTake, storeTake } from "./tape-file.ts";
import { timestamp } from "./review.ts";
import { loadItem, saveItem } from "./library.ts";
import { nameFor } from "./keymap.ts";
import { check } from "./rules.ts";
const tabs = ["Capture", "Review", "Extract"] as const;
export function takeTools(b: Toolbox) {
  const s = b.s,
    t = b.game.takes;
  let tab: (typeof tabs)[number] = "Capture";
  const go = (k: (typeof tabs)[number]) => {
    tab = k;
    b.open("Takes");
  };
  const load = () =>
    loadItem<Reel>(b, "takes", "Load performance", "take", (source, name) => {
      check(!t.recording && !t.review, "Finish recording or playback first");
      const reel = readTake(source);
      const open = () => {
        t.select(reel, name);
        go("Review");
      };
      if (t.saved)
        b.dialogs.ask("Open " + name + "?", "This replaces the take in memory.", "Open", open);
      else open();
    });
  const save = () => {
    const take = t.saved;
    if (!take) return;
    saveItem(
      b,
      "takes",
      "take",
      t.name,
      () => storeTake(take),
      (name) => {
        if (t.saved === take) t.name = name;
      },
    );
  };
  const recent = () => {
    t.instant();
    go("Review");
    t.watch();
  };
  b.additional.add(() => [
    {
      label: t.recording ? "Stop recording" : "Record a take",
      icon: "take",
      detail: nameFor(s.prefs.keys, "record"),
      run: () => t.record(),
    },
    {
      label: "Review performance",
      icon: "play",
      detail: nameFor(s.prefs.keys, "replay"),
      run: () => t.watch(),
    },
    {
      label: "Instant replay",
      icon: "take",
      detail: "Keep recent movement in memory",
      run: recent,
    },
    { label: "Open a saved take", icon: "open", run: load },
  ]);
  function capture(l: List) {
    const rec = t.recording,
      v = s.prefs.values,
      i = l.ui.input;
    if (rec) {
      l.header("Recording", timestamp(duration(rec)), honey);
      l.note(
        fmt(rec.bytes / 1048576, 1) +
          " / " +
          fmt(maxBytes / 1048576, 0) +
          " MiB   ·   " +
          rec.fps +
          " fps   ·   " +
          rec.frames.length +
          " frames",
      );
      l.button(
        "Stop and keep take     " + i.label("record"),
        () => {
          t.record();
          go("Review");
        },
        "accent",
        35,
      );
      l.button("Mark this moment", () => t.mark("Cue " + (rec.cues.length + 1)));
      l.note(
        "Try a stunt, take control of a character or trigger a contraption. Recording stops at the time or memory limit.",
      );
      if (s.paused) l.button("Resume scene", () => (s.paused = false), "on");
      return;
    }
    l.button("Start recording     " + i.label("record"), () => t.record(), "accent", 36);
    l.options(
      ["15 fps", "24 fps", "30 fps", "60 fps"],
      t.rate + " fps",
      (v) => (t.rate = parseInt(v)),
      4,
    );
    l.slider("Time limit", t.limit, 5, 120, 5, (v) => (t.limit = v), " s");
    if (s.paused) l.button("Resume scene", () => (s.paused = false), "on");
    if (t.saved) {
      l.header(short(t.name, 144, 13), timestamp(duration(t.saved)));
      l.row([
        ["Review", () => go("Review"), "on"],
        ["Save", save],
        ["Extract", () => go("Extract")],
      ]);
      l.note("The next completed recording replaces this take in memory.");
    }
    l.button("Open saved take", load);
    l.rule();
    l.toggle("Instant replay", v.instant, (on) => {
      v.instant = on;
      s.prefs.changed();
    });
    if (v.instant) {
      const n = duration(t.rolling);
      l.slider(
        "History",
        v.replayTime,
        4,
        45,
        1,
        (n) => {
          v.replayTime = n;
          s.prefs.changed();
        },
        " s",
      );
      l.button("Watch last " + fmt(n, 1) + " seconds", n > 0.05 ? recent : null, "on", 34);
      l.note(
        "Keeps a rolling buffer in memory. Watching it replaces the previous take. Save a take to keep it on disk.",
      );
    }
    l.note(
      "Motion is sampled in scene time. Pauses are skipped. The camera, joint motion and props are recorded without audio.",
      mute,
    );
  }
  function edit(l: List, extract: boolean) {
    const data = t.saved;
    if (!data) {
      l.note("Record a take or keep the last few seconds from the instant replay buffer.");
      l.button("Capture", () => go("Capture"), "accent");
      l.button("Open saved take", load);
      return;
    }
    const d = duration(data),
      n = data.frames.length;
    l.header(short(t.name, 164, 13), fmt(d, 2) + " s", cyan);
    l.note(
      n +
        " frames   ·   " +
        data.channels.size +
        " tracks   ·   " +
        fmt(data.bytes / 1048576, 1) +
        " MiB",
    );
    l.row([
      ["Watch   " + l.ui.input.label("replay"), () => t.watch(), "on"],
      ["Inspect", () => t.watch(false, true)],
    ]);
    l.slider("Frame", t.cursor, 0, d, 0.001, (v) => (t.cursor = v), " s");
    if (extract) {
      const tracks = [...data.channels.values()].filter((c) => c.bones);
      if (!tracks.length) {
        l.note("No character tracks in this take.");
        return;
      }
      field(l, "Source", data.channels.get(t.source)?.name ?? "Choose", () =>
        b.dialogs.choose(
          "Performance track",
          tracks.map((c) => ({
            label: c.name,
            detail: c.id,
            icon: "motion",
            active: c.id === t.source,
            run: () => (t.source = c.id),
          })),
        ),
      );
      const a = subject(l, s, b.dialogs, "Apply to");
      if (!a) return;
      l.button("Bake section into animation", () => t.clip(a), "accent", 35);
      l.button("Hold pose at cursor", () => t.apply(a));
      l.note(
        "Extracted animation fits the selected body and stays in place. The take keeps the original world movement.",
      );
    }
    l.header("Section", fmt(t.outPoint - t.inPoint, 2) + " s");
    l.row([
      ["In", t.cursor < t.outPoint - 0.02 ? () => (t.inPoint = t.cursor) : null],
      ["Out", t.cursor > t.inPoint + 0.02 ? () => (t.outPoint = t.cursor) : null],
      [
        "Full",
        () => {
          t.inPoint = 0;
          t.outPoint = d;
        },
      ],
    ]);
    l.note(timestamp(t.inPoint) + "   →   " + timestamp(t.outPoint));
    if (extract) return;
    l.row([
      ["Save take", save, "accent"],
      ["Open", load],
      ["Extract", () => go("Extract")],
    ]);
    const missing = [...data.channels.keys()].filter((id) => !s.objects.has(id)).length;
    if (missing)
      l.note(
        missing + " tracks have no matching scene object. You can still extract their animations.",
        honey,
      );
    else
      l.note(
        "Playback uses this scene’s characters and props. Save the scene as well as the take to keep the full cast.",
      );
    l.header("Markers", String(data.cues.length));
    l.row([
      [
        "Add cue",
        () => b.dialogs.name("Add cue", "Cue " + (data.cues.length + 1), "Add", (v) => t.mark(v)),
      ],
      [
        "Jump to cue",
        data.cues.length
          ? () =>
              b.dialogs.choose(
                "Replay cues",
                data.cues.map((c) => ({
                  label: c.name,
                  detail: timestamp(c.time - data.frames[0].time),
                  icon: "flag",
                  run: () => {
                    t.cursor = c.time - data.frames[0].time;
                    t.watch(false, true);
                  },
                })),
              )
          : null,
      ],
    ]);
    l.button(
      "Discard from memory",
      () =>
        b.dialogs.ask("Discard take?", "Saved files will be kept.", "Discard", () => {
          t.saved = undefined;
          go("Capture");
        }),
      "danger",
    );
  }
  b.install({
    page: "Takes",
    draw: (l) => {
      if (t.recording) tab = "Capture";
      else l.options(tabs, tab, go);
      if (tab === "Capture") capture(l);
      else edit(l, tab === "Extract");
    },
  });
}
