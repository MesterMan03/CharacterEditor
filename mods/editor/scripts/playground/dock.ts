import { equipmentHud, itemHint } from "./inventory.ts";
import { hotbar } from "./hotbar-ui.ts";
import { nameFor } from "./keymap.ts";
import type { UI } from "./ui.ts";
import {
  ink,
  mute,
  dim,
  honey,
  accent,
  paper,
  bar,
  cyan,
  control,
  fmt,
  icon,
  ribbon,
  short,
  measure,
} from "./ui.ts";
import { type Toolbox, pages, pageNames } from "./toolbox.ts";
import type { Game } from "./game.ts";
import { drawAim } from "./reticle.ts";
import { clamp } from "./space.ts";
import { memory, mebibyte } from "./closet.ts";
import { entries } from "./library.ts";
import { autosave } from "./journal.ts";

export function save(b: Toolbox, as = false) {
  const j = b.game.journal;
  if (j.file && !as) {
    j.save();
    return;
  }
  b.dialogs.name(
    "Save scene",
    b.s.title,
    "Save",
    (name) => j.save(name),
    "Stores characters, props, animation, cameras and wiring.",
    48,
  );
}
export function open(b: Toolbox) {
  entries("playground/scenes")
    .then((names) => {
      const s = b.s;
      if (!s.alive || !s.onscreen) return;
      if (!names.length) {
        s.report("No saved scenes yet");
        return;
      }
      b.dialogs.choose(
        "Open scene",
        names.map((file) => ({
          icon: "scene",
          label: file === autosave ? "Recover autosave" : file.slice(0, -5),
          detail: file,
          run: () => b.game.nav.openScene(file),
        })),
      );
    })
    .catch((e) => b.s.report(String(e)));
}
export function perspectives(b: Toolbox) {
  const s = b.s,
    c = s.cameras;
  b.dialogs.choose("Choose a view", [
    {
      label: "Freecam",
      icon: "fly",
      detail: "Fly around with the keyboard and right mouse",
      active: !c.current && !c.follow && !b.game.party.framing,
      run: () => {
        b.game.party.free();
        c.use();
      },
    },
    ...(b.game.party.seats.size
      ? [
          {
            label: "Party view",
            icon: "cast",
            detail: "Keep everyone in frame",
            active: b.game.party.framing,
            run: () => {
              c.use();
              b.game.party.group = true;
              if (b.page === "Mount") b.party!();
            },
          },
        ]
      : []),
    {
      label: "Fly from this view",
      icon: "camera",
      detail: "Capture the mouse for continuous movement",
      run: () => b.fly(true),
    },
    ...(s.selection
      ? [
          {
            label: "Orbit " + s.selection.name,
            icon: "rotate",
            run: () => c.followShot(s.selected),
          },
        ]
      : []),
    ...[...s.actors.values()].map((a) => ({
      label: "Play as " + a.name,
      icon: "target",
      detail: "First person",
      run: () => b.game.play.take(a),
    })),
    ...c.shots.map((q) => ({
      label: q.name,
      icon: "camera",
      detail: "Placed camera",
      active: c.current === q.id,
      run: () => c.use(q.id),
    })),
    { label: "Manage cameras", icon: "settings", run: () => b.open("Cameras") },
  ]);
}
export function pauseMenu(b: Toolbox) {
  const s = b.s,
    game = b.game;
  b.dialogs.choose("Playground", [
    { label: "Resume", icon: "play", detail: s.title, run: () => {} },
    { label: "Multiplayer", detail: "Host / Join", icon: "world", run: b.multiplayer! },
    {
      label: "Save scene",
      icon: "save",
      detail: nameFor(s.prefs.keys, "save"),
      run: () => save(b),
    },
    { label: "Open scene", icon: "open", run: () => open(b) },
    { label: "Controls", detail: "F6", icon: "settings", run: game.nav.controls },
    { label: "Settings", icon: "settings", run: game.nav.settings },
    { label: "Mod packs", icon: "community", run: game.nav.mods },
    { label: "Main menu", icon: "left", detail: "Keep this session open", run: game.nav.home },
  ]);
}
export function step(b: Toolbox) {
  b.s.paused = true;
  b.s.step = true;
}
export function sidebar(b: Toolbox, ui: UI) {
  const { w, input: i, width } = ui,
    s = b.s,
    game = b.game;
  const { nav, journal: j } = game,
    c = s.cameras;
  if (b.clean) return;
  if (b.flying) {
    if (s.prefs.values.hints) {
      const help =
        "Free flight    ·    " + i.label("fly") + " to release mouse    ·    F6 Controls";
      w.box(width * 0.5 - 129, 15, 258, 29, bar, 7, 0, 0.81);
      w.text(help, width * 0.5, 29, 12, ink, false, 0.5);
    }
    return;
  }
  ui.clip();
  const top = 50,
    left = b.width;
  ui.block(0, 0, width, top);
  w.box(0, 0, width, top, bar);
  w.box(0, top - 1, width, 1, ink, 0, 0, 0.07);
  if (ui.hit(8, 6, 47, 37, nav.home, false, "Main menu · Keep scene open"))
    w.box(8, 6, 47, 37, accent, 7, 0, 0.12);
  ribbon(w, 16, 15, 30);
  w.text("Playground", 63, 24, 18, ink, true);
  const own = ui.hit(177, 7, 158, 36, () => b.open("Scene"), false, s.title + " · Scene settings");
  w.box(173, 15, 1, 20, ink, 0, 0, 0.14);
  const dirty = j.saving ? cyan : j.dirty ? honey : dim;
  w.ring(190, 25, 3, 3, dirty);
  w.text(short(j.saving ? "Saving…" : s.title, 129), 201, 24.5, 13, own ? accent : mute);
  const undo = j.undoLabel,
    redo = j.redoLabel;
  if (width >= 882)
    ui.symbol(
      348,
      8,
      35,
      34,
      "undo",
      undo && !s.shared ? () => j.undo() : null,
      "Undo " + (undo ?? "") + "   " + i.label("undo"),
    );
  if (width >= 882)
    ui.symbol(
      383,
      8,
      35,
      34,
      "redo",
      redo && !s.shared ? () => j.undo(true) : null,
      "Redo " + (redo ?? "") + "   " + i.label("redo"),
    );
  ui.symbol(
    width >= 882 ? 418 : 337,
    8,
    35,
    34,
    "save",
    () => save(b),
    "Save scene   " + i.label("save"),
  );
  if (width >= 970)
    ui.symbol(453, 8, 35, 34, "open", () => open(b), "Open scene   " + i.label("open"));
  if (width > 1110) {
    const span = width - 980;
    w.text(
      short(
        s.stage.name + "    ·    " + s.actors.size + " cast    ·    " + s.props.size + " props",
        span,
        12,
      ),
      611 + span * 0.5,
      25,
      12,
      dim,
      false,
      0.5,
    );
  }
  const vx = width - 328;
  if (width >= 915)
    ui.symbol(
      vx - 42,
      8,
      35,
      34,
      "frame",
      () => b.frame(),
      "Frame selection   " + i.label("focus"),
    );
  const ctl = width >= 970 ? 492 : width >= 882 ? 454 : 376;
  ui.button(
    ctl,
    8,
    Math.min(107, vx - (width >= 915 ? 47 : 6) - ctl),
    34,
    width >= 934 ? "Controls   F6" : "Controls",
    nav.controls,
    "",
    12,
    "Change controls   F6",
  );
  const hover = ui.hit(
    vx,
    8,
    139,
    34,
    () => perspectives(b),
    false,
    "Change camera or take control",
  );
  w.box(vx, 8, 139, 34, hover ? "#4d475c" : control, 8);
  icon(w, c.current ? "camera" : c.follow ? "rotate" : "fly", vx + 18, 25, 15, accent);
  w.text(short(b.game.party.framing ? "Party view" : c.view, 83, 12.5), vx + 34, 24.5, 12.5, ink);
  icon(w, "down", vx + 122, 25, 12, mute);
  ui.button(
    width - 181,
    8,
    129,
    34,
    "+   Character",
    nav.add,
    "accent",
    13,
    "Choose a character, example or saved project",
  );
  ui.symbol(width - 45, 8, 35, 34, "settings", nav.settings, "Settings");
  if (left) {
    ui.block(0, top, left, 720 - top);
    w.box(0, top, 54, 720 - top, bar);
    w.box(54, top, left - 54, 720 - top, paper, 0, 0, 0.99);
    w.box(left - 1, top, 1, 720 - top, ink, 0, 0, 0.07);
    const entries = pageNames.filter((k) => b.panels.has(k));
    let y = top + 10;
    for (const k of entries) {
      if (k === "Physics" || k === "Pose" || k === "Cameras" || k === "World") {
        w.box(13, y + 1, 28, 1, ink, 0, 0, 0.1);
        y += 7;
      }
      const [glyph, name] = pages[k],
        on = k === b.page;
      if (on) w.box(1, y + 7, 3, 23, accent, 2);
      ui.symbol(8, y, 38, 38, glyph, () => b.open(k), name, on, 20);
      if (k === "Multiplayer" && game.net.host) w.ring(42, y + 6, 3, 3, cyan);
      y += 41;
    }
    ui.symbol(
      8,
      669,
      38,
      39,
      "hide",
      () => (b.sidebar = false),
      "Hide tools   " + i.label("tools"),
      false,
      20,
    );
    w.text(pages[b.page][1], 71, 80, 20, ink, true);
    ui.symbol(
      left - 85,
      64,
      33,
      33,
      "search",
      () => b.search(),
      "Search tools, props & actions   " + i.label("search"),
      false,
      17,
    );
    ui.symbol(
      left - 48,
      64,
      33,
      33,
      "hide",
      () => (b.sidebar = false),
      "Hide tools   " + i.label("tools"),
      false,
      17,
    );
    w.box(70, 105, left - 88, 1, ink, 0, 0, 0.09);
    const l = ui.list(b.scroll(ui), 70, 114, left - 88, 655);
    b.panels.get(b.page)?.draw(l);
    l.finish();
    w.box(54, 664, left - 54, 56, bar, 0, 0, 0.65);
    w.box(54, 664, left - 54, 1, ink, 0, 0, 0.06);
    const active = b.active;
    icon(w, active.icon, 83, 692, 20, active.color ?? cyan);
    w.text(short(active.name, 153, 13, true), 104, 692, 13, ink, true);
    ui.button(
      left - 77,
      678,
      61,
      29,
      b.tool === "select" ? "Find" : "Clear",
      () => (b.tool === "select" ? b.search() : b.arm("select")),
      "",
      11.5,
    );
  } else {
    ui.block(12, 65, 41, 40);
    w.box(12, 65, 41, 40, bar, 9, 0, 0.91);
    ui.symbol(
      12,
      65,
      41,
      40,
      "show",
      () => (b.sidebar = true),
      "Show tools   " + i.label("tools"),
      false,
      20,
    );
  }
  transport(b, ui);
}
function transport(b: Toolbox, ui: UI) {
  const { w, input: i, width } = ui,
    s = b.s,
    left = b.width;
  const span = width - left;
  const compact = span < 560,
    base = compact ? 663 : 660;
  const tw = compact ? 112 : 158;
  const { tx, top } = hotbar(b, ui, left, base, tw);
  w.box(tx, base, tw, 48, bar, 11, 0, 0.94);
  w.box(tx, base, tw, 48, ink, 11, 1, 0.09);
  ui.symbol(
    tx + (compact ? 3 : 6),
    base + 6,
    compact ? 28 : 36,
    36,
    s.paused ? "play" : "pause",
    () => (s.paused = !s.paused),
    (s.paused ? "Resume" : "Pause") + "   " + i.label("pause"),
    s.paused,
    19,
  );
  ui.symbol(
    tx + (compact ? 31 : 42),
    base + 6,
    compact ? 26 : 34,
    36,
    "step",
    () => step(b),
    "Single tick   " + i.label("step"),
    false,
    18,
  );
  const rates = [0.05, 0.1, 0.25, 0.5, 1, 1.5, 2, 3];
  ui.button(
    tx + (compact ? 58 : 83),
    base + 8,
    compact ? 49 : 66,
    32,
    fmt(s.speed) + "×",
    () =>
      b.dialogs.choose(
        "Time scale",
        rates.map((v) => ({
          label: fmt(v) + "×",
          icon: "clock",
          active: s.speed === v,
          run: () => {
            s.speed = v;
            s.paused = false;
          },
        })),
      ),
    s.speed === 1 ? "clear" : "on",
    12.5,
    "Time scale",
  );
  if (s.prefs.values.hints && !b.tool.startsWith("gun-")) {
    const hint = short(b.active.hint, span - 78, 11.5),
      width = measure(hint, 11.5) + 22,
      mid = left + span * 0.5;
    w.box(mid - width * 0.5, top - 32, width, 24, bar, 6, 0, 0.71);
    w.text(hint, mid, top - 20, 11.5, ink, false, 0.5);
    if (hint !== b.active.hint) ui.help(mid - width / 2, top - 32, width, 24, b.active.hint);
  }
  if (s.paused) {
    const label = "Paused   ·   " + i.label("pause") + " to resume";
    const tw = measure(label, 11.5, true) + 24;
    w.box(ui.width - tw - 17, 65, tw, 28, bar, 7, 0, 0.86);
    w.text(label, ui.width - tw * 0.5 - 17, 79, 11.5, honey, true, 0.5);
  }
}
export function firstPerson(game: Game, ui: UI) {
  const { w, input: i, width } = ui,
    s = game.room;
  drawAim(ui, s, s.possessed);
  const a = s.player;
  if (!a) return;
  const gun = s.weapons.get(s.possessed);
  const [main, other] = s.prefs.values.swapMouse ? ["RMB", "LMB"] : ["LMB", "RMB"];
  const hint = a.stagger?.remaining
    ? "Getting up in " + a.stagger.remaining.toFixed(1) + " s"
    : a.doll
      ? i.label("ragdoll") + "   Get up"
      : gun
        ? main + "   Fire       " + other + "   Aim"
        : itemHint(game.play.belt, i, game.play.grab.current?.object.name);
  equipmentHud(
    ui,
    game.play.belt,
    !!gun?.scoped,
    game.play.grab.current?.object.name,
    game.play.interaction,
    game.play.contact?.aim,
  );
  if (s.prefs.values.hints && !gun?.scoped) {
    const label =
      hint + "       " + i.label("inventory") + "   Inventory      0   Hands      Esc   Leave";
    const span = measure(label, 11.5) + 34;
    w.box(width * 0.5 - span * 0.5, 16, span, 31, bar, 8, 0, 0.74);
    w.text(label, width * 0.5, 31, 11.5, ink, false, 0.5);
  }
  if (game.play.marker > 0) {
    const c = width * 0.5;
    for (const dx of [-1, 1])
      for (const dy of [-1, 1])
        w.line(c + 6 * dx, 360 + 6 * dy, c + 11 * dx, 360 + 11 * dy, honey, 2);
  }
  if (s.paused)
    ui.badge(width * 0.5 - 65, 76, "Paused  ·  " + i.label("pause") + " to resume", honey);
}
export function stats(b: Toolbox, ui: UI, fps: number) {
  const m = memory(),
    s = b.s;
  const text =
    fmt(fps, 0) +
    " fps    ·    " +
    fmt(m.bytes / mebibyte, 0) +
    " MiB    ·    " +
    s.actors.size +
    " cast    ·    " +
    s.props.size +
    " props";
  const width = measure(text, 11) + 24;
  ui.w.box(ui.width - width - 15, 105, width, 26, bar, 7, 0, 0.84);
  ui.w.text(text, ui.width - width - 3, 118, 11, cyan, false, 1);
}
/** Packs supply scalar values. The host owns placement, clipping and the
 * clean camera path so mods cannot cover menus or replace controls. */
export function readouts(game: Game, ui: UI) {
  const s = game.room,
    { w, width } = ui;
  let y = game.play.active ? 77 : 125;
  for (const d of s.mod.shelf.readouts.values()) {
    const n = s.state[d.provider]?.[d.key];
    if (!["string", "boolean", "number"].includes(typeof n)) continue;
    const value =
      (typeof n === "number"
        ? fmt(n, 2)
        : typeof n === "boolean"
          ? n
            ? "On"
            : "Off"
          : String(n)) + (d.unit ?? "");
    const color = d.color ?? cyan;
    const x = width - 188;
    w.box(x, y, 172, 34, bar, 8, 0, 0.92);
    w.text(short(d.name, 87, 12.5, true), x + 11, y + 16, 12.5, ink, true);
    w.text(short(value, 63, 13, true), x + 161, y + 16, 13, color, true, 1);
    if (d.max && typeof n === "number") {
      w.box(x + 8, y + 28, 156, 3, control, 1);
      const span = 156 * clamp(n / d.max, 0, 1);
      if (span > 0) w.box(x + 8, y + 28, span, 3, color, 1);
    }
    y += 39;
    if (y >= 310) break;
  }
}
