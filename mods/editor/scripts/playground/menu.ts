import { File } from "@whatever-engine/api";
import { bodyTypes, newBody } from "../character/catalog.ts";
import { example, fromText, surprise, type Source } from "./wardrobe.ts";
import { type Showcase, menuWidth } from "./showcase.ts";
import {
  UI,
  ink,
  mute,
  accent,
  deep,
  bar,
  paper,
  cyan,
  short,
  icon,
  chevron,
  triangle,
  ribbon,
  type Click,
} from "./ui.ts";

export type Routes = {
  bench: () => void;
  send: (s: Source) => void;
  fresh: () => void;
  picker: () => void;
  connect: () => void;
  back: () => void;
  settings: () => void;
  mods: () => void;
  quit: () => void;
  edit: (file: Source) => void;
  resume?: () => void;
};
export function mainMenu(ui: UI, demo: Showcase, r: Routes, hasDraft: boolean) {
  const { w, width } = ui,
    left = menuWidth(width);
  const x = Math.round(left * 0.121),
    bw = Math.min(354, left - x * 1.6);
  w.gradient(0, 0, width * 0.71, 720, "#0f0d19", "#151321", 1, 0);
  w.gradient(0, 0, left + 129, 720, "#181420", "#151320", 0.98, 0);
  w.gradient(0, 0, width, 720, "#171421", "#282037", 0.11, 0.05);
  ribbon(w, x, 55, 43);
  const y = 114;
  w.text("Character", x - 2, y, 53, ink, true);
  w.text("Editor", x - 2, y + 56, 53, accent, true);
  const insert = (
    p: number,
    name: string,
    sub: string,
    key: string,
    action: Click,
    hotkey: string,
    featured = false,
  ) => {
    const hot = ui.hit(x, p, bw, 65, action);
    const color = featured ? deep : ink;
    if (featured)
      w.gradient(x, p, bw, 65, hot ? "#f1e7ff" : "#e2d3ff", hot ? "#dfcaff" : "#bda4f4", 1, 1, 13);
    else {
      w.box(x, p, bw, 65, hot ? "#534764" : "#302c40", 13, 0, hot ? 0.97 : 0.82);
      w.box(x, p, bw, 65, "#efe3ff", 13, 1, hot ? 0.32 : 0.1);
    }
    const cx = x + 33,
      cy = p + 32;
    if (key === "play") triangle(w, cx, cy, 9.3, color);
    else icon(w, key, cx, cy, 23, featured ? deep : accent, 1.9);
    w.text(name, x + 62, p + 22, 18, color, true);
    w.text(short(sub, bw - 96, 12), x + 62, p + 44, 12, featured ? "#42335f" : mute);
    if (hot) w.text(hotkey, x + bw - 20, p + 22, 11, color, true, 1);
    else chevron(w, x + bw - 25, cy, color, 5);
  };
  let top = r.resume ? 222 : 252;
  if (r.resume) {
    insert(top, "Continue", "Return to your scene", "loop", r.resume, "Enter");
    top += 74;
  }
  insert(
    top,
    "Editor",
    hasDraft ? "Resume character editing" : "Create a character",
    "brush",
    r.bench,
    "E",
  );
  insert(top + 74, "Playground", "Pose, build and play", "play", r.picker, "P", true);
  insert(top + 148, "Quick Connect", "Steam, LAN or this PC", "multiplayer", r.connect, "J");
  top += 235;
  for (const [j, [name, key, run]] of (
    [
      ["Settings", "settings", r.settings],
      ["Mods", "layers", r.mods],
      ["Quit", "break", r.quit],
    ] as const
  ).entries()) {
    const y = top + j * 43;
    const hot = ui.hit(x, y, bw, 42, run);
    if (hot) w.box(x, y, bw, 42, ink, 9, 0, 0.082);
    icon(w, key, x + 33, y + 21, 19, hot ? accent : mute, 1.7);
    w.text(name, x + 61, y + 20, 15, hot ? ink : mute, true);
    if (hot) chevron(w, x + bw - 24, y + 21, accent, 4);
  }
  w.text(
    [...bodyTypes.values()].reduce((s, c) => s + (c.examples?.length ?? 0), 0) +
      " examples   ·   " +
      demo.service.mod.packs.size +
      " Playground packs",
    x,
    686,
    12,
    "#aaa4bd",
  );
  if (ui.locked) return;
  if (ui.input.edge("KeyE")) r.bench();
  else if (ui.input.edge("KeyP")) r.picker();
  else if (ui.input.edge("KeyJ")) r.connect();
  else if (ui.input.edge("Enter")) (r.resume ?? r.picker)();
}
export function showcaseControls(
  ui: UI,
  demo: Showcase,
  edit: (source: Source) => void,
  canEdit = true,
) {
  const { w, width } = ui,
    left = menuWidth(width);
  const space = width - left;
  const bw = Math.min(466, space - 42);
  const x = width - bw - 27,
    y = 627;
  const a = demo.actor;
  const prefs = demo.service.prefs.values;
  const motion = prefs.menu && !prefs.reduced;
  w.box(x, y, bw, 66, deep, 13, 0, 0.77);
  w.box(x, y, bw, 66, ink, 13, 1, 0.13);
  const at = x + bw - 98;
  if (a) {
    w.text(short(a.name, bw - 211, 15, true), x + 19, y + 21, 15, ink, true);
    w.text(
      short(
        demo.job ? "Preparing next character…" : motion ? demo.scenario.name : "Random character",
        bw - 187,
        12,
      ),
      x + 19,
      y + 43,
      12,
      mute,
    );
    const source = demo.source;
    if (canEdit && source)
      ui.button(
        at - 73,
        y + 16,
        64,
        34,
        "Edit",
        () => edit(source),
        "on",
        12,
        "Open this exact look in Editor",
      );
  } else if (demo.failed || !bodyTypes.size) {
    w.text(
      demo.failed ? "Preview unavailable" : "Waiting for a character pack",
      x + 19,
      y + 32,
      13,
      mute,
    );
  } else {
    w.text("Creating a character", x + 20, y + 21, 14, ink, true);
    w.text(demo.job?.label ?? "Loading library", x + 20, y + 43, 12, mute);
  }
  if (motion) {
    const hot = ui.hit(
      at,
      y + 15,
      35,
      35,
      () => (demo.playing = !demo.playing),
      false,
      demo.playing ? "Pause" : "Play",
    );
    if (hot) w.box(at, y + 15, 35, 35, paper, 7);
    if (demo.playing) {
      w.box(at + 12, y + 26, 3.8, 14, mute, 1);
      w.box(at + 20, y + 26, 3.8, 14, mute, 1);
    } else triangle(w, at + 18, y + 33, 7, mute);
  }
  ui.symbol(
    at + 41,
    y + 15,
    39,
    35,
    "loop",
    demo.job ? null : () => demo.roll(),
    "Generate another character",
    false,
    19,
  );
}
export class Picker {
  page: "characters" | "examples" | "scenes" = "characters";
  files: string[] = [];
  scenes: string[] = [];
  opening = false;
  stage = "stunts:studio";
  private ticket = 0;
  cancel() {
    this.ticket++;
    this.opening = false;
  }
  refresh() {
    this.cancel();
    File.list("swatches")
      .then((list) => {
        this.files = list.filter((x) => x.endsWith(".json")).sort();
      })
      .catch(() => {
        this.files = [];
      });
    File.list("playground/scenes")
      .then((list) => {
        this.scenes = list.filter((x) => x.endsWith(".json")).sort();
      })
      .catch(() => {
        this.scenes = [];
      });
  }
  async load(name: string, go: (s: Source) => void, error: (e: unknown) => void) {
    const ticket = ++this.ticket;
    this.opening = true;
    try {
      const data = await File.read("swatches/" + name);
      if (this.ticket === ticket) go(fromText(name.slice(0, -5), data));
    } catch (e) {
      if (this.ticket === ticket) error(e);
    } finally {
      if (this.ticket === ticket) this.opening = false;
    }
  }
  draw(
    ui: UI,
    demo: Showcase,
    r: Routes,
    draft: { name: string; get: () => Source } | undefined,
    adding: boolean,
    load: (name: string) => void,
    error: (e: unknown) => void,
  ) {
    const { w, width } = ui;
    const span = Math.min(width * 0.51, 522),
      x = Math.max(26, 0.07 * span),
      bw = span - 2 * x;
    w.gradient(0, 0, span + 82, 720, deep, deep, 1, 0.73);
    w.gradient(span + 82, 0, 132, 720, deep, deep, 0.73, 0);
    w.box(0, 0, span, 720, bar, 0, 0, 0.96);
    ui.button(x - 13, 28, 92, 32, "‹   Back", r.back, "clear", 14);
    w.text(adding ? "Add character" : "Playground", x, 94, 31, ink, true);
    w.text(
      adding ? "Place another character in your scene." : "Choose a character to start a scene.",
      x,
      132,
      14,
      mute,
    );
    const choices = adding
      ? (["characters", "examples"] as const)
      : (["characters", "examples", "scenes"] as const);
    if (adding && this.page === "scenes") this.page = "characters";
    choices.forEach((v, i) => {
      const s = (bw + 6) / choices.length;
      const label =
        v === "characters" ? "My characters" : v === "examples" ? "Examples" : "Load scene";
      ui.button(
        x + i * s,
        160,
        s - 6,
        32,
        label,
        () => (this.page = v),
        this.page === v ? "on" : "clear",
        12.5,
      );
    });
    const withStage = !adding && this.page !== "scenes";
    const l = ui.list("picker/" + this.page, x, 211, bw, withStage ? 597 : 678);
    const card = (
      name: string,
      sub: string,
      symbol: string,
      run: Click,
      key?: string,
      tint = accent,
    ) => {
      if (!l.visible) {
        l.y += 73;
        return;
      }
      const y = l.y;
      const hot = ui.hit(x, y, bw, 64, run, false, key);
      w.box(x, y, bw, 64, hot ? "#4d405f" : "#312e3d", 12, 0, 0.93);
      w.box(x, y, bw, 64, tint, 12, 1, hot ? 0.72 : 0.15);
      w.box(x + 13, y + 12, 40, 40, tint, 11, 0, hot ? 0.27 : 0.115);
      if (symbol === "+") {
        w.line(x + 25, y + 32, x + 41, y + 32, tint, 2);
        w.line(x + 33, y + 24, x + 33, y + 40, tint, 2);
      } else icon(w, symbol, x + 33, y + 32, 22, tint, 1.6);
      w.text(short(name, bw - 110, 15, true), x + 68, y + 21, 15, ink, true);
      w.text(short(sub, bw - 110, 12.5), x + 68, y + 43, 12.5, mute);
      chevron(w, x + bw - 25, y + 32, tint, 5);
      l.y += 73;
    };
    if (this.page === "characters") {
      if (draft)
        card(
          draft.name,
          "Current editor project",
          "brush",
          () => r.send(draft.get()),
          "Use an independent copy",
          cyan,
        );
      const here = demo.source;
      if (here) card(here.name, "On the menu now", "eye", () => r.send(here), undefined, "#f7cf96");
      card("New character", "Create one in Editor, then press F5", "+", r.fresh);
      card("Random character", "Generate from installed packs", "loop", () => r.send(surprise()));
      if (this.files.length) l.header("Saved projects", String(this.files.length));
      for (const file of this.files)
        card(file.slice(0, -5), "Saved character", "open", () => this.load(file, r.send, error));
    } else if (this.page === "examples") {
      for (const [id, d] of bodyTypes) {
        l.header(d.name, id.split(":")[0]);
        for (const starter of d.examples ?? []) {
          card(starter.name, "Example   ·   " + d.name, "anatomy", () =>
            r.send(example(id, starter)),
          );
        }
        if (!d.examples?.length)
          card(d.name, "Starter", "anatomy", () => r.send({ name: d.name, body: newBody(id) }));
      }
    } else {
      if (!this.scenes.length)
        l.note("No saved scenes yet. Choose a character to make your first one.");
      for (const scene of this.scenes)
        card(scene.slice(0, -5), "Saved Playground scene", "open", () => load(scene));
    }
    l.finish();
    if (withStage) {
      w.box(x, 603, bw, 1, ink, 0, 0, 0.12);
      const stages = [...demo.service.mod.shelf.stages.values()];
      if (!stages.find((d) => d.ref === this.stage)) this.stage = stages[0]?.ref ?? "studio";
      const choice = stages.find((d) => d.ref === this.stage);
      if (choice) {
        const selector = ui.list("stages", x, 612, bw, 702);
        selector.select(
          "Starting scene",
          stages.map((d) => d.ref),
          this.stage,
          (k) => (this.stage = k),
          (k) => stages.find((s) => s.ref === k)!.name,
        );
        selector.note(choice.description ?? "An empty studio.");
        selector.finish();
      }
    }
    if (this.opening) w.text("Opening…", span - 44, 43, 13, accent, true, 1);
  }
}

export function popup(
  ui: UI,
  title: string,
  detail: string,
  confirm: string,
  yes: Click,
  no: Click,
) {
  const { width, w } = ui,
    x = width * 0.5 - 218,
    y = 266;
  ui.modal();
  w.box(0, 0, width, 720, "#080610", 0, 0, 0.74);
  w.box(x, y, 436, 188, paper, 17);
  w.box(x, y, 436, 188, ink, 17, 1, 0.15);
  w.text(title, x + 26, y + 36, 23, ink, true);
  const words = detail.split(" ");
  let line = "",
    top = y + 73;
  for (const str of words) {
    if ((line + str).length > 49) {
      w.text(line, x + 26, top, 13, mute);
      line = "";
      top += 19;
    }
    line += str + " ";
  }
  if (line) w.text(line, x + 26, top, 13, mute);
  ui.button(x + 178, y + 132, 104, 34, "Cancel", no, "clear", 13);
  ui.button(x + 286, y + 132, 124, 34, confirm, yes, "danger", 13);
}
