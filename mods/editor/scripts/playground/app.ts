import { Engine, Window } from "@whatever-engine/api";
import { watchCharacterLibrary } from "@mods/fur";
import { workbench } from "../app.ts";
import { installPack } from "../character/library.ts";
import { paint } from "../ui/paint.ts";
import { Controls, input, type Frame } from "./input.ts";
import { UI, accent, deep, ink, short } from "./ui.ts";
import { Preferences } from "./preferences.ts";
import { Settings } from "./settings.ts";
import { Extensions } from "./extensions.ts";
import { darkenEditor } from "./stage.ts";
import { Closet, type Build, type Asset, memory, mebibyte } from "./closet.ts";
import type { EditTicket } from "./authority.ts";
import { Showcase } from "./showcase.ts";
import { Picker, mainMenu, showcaseControls, popup, type Routes } from "./menu.ts";
import { loadScene } from "./load-scene.ts";
import { QuickConnect } from "./quick-connect.ts";
import { SteamAccess } from "./steam.ts";
import { Game } from "./game.ts";
import type { Source } from "./wardrobe.ts";

type Page = "home" | "editor" | "picker" | "game";
type Overlay = "settings" | "mods" | "quit" | "replace" | "connect" | "";
export class StudioApp {
  page: Page = "home";
  overlay: Overlay = "";
  readonly i = new Controls();
  readonly ui = new UI(paint(), this.i);
  readonly ext = new Extensions();
  readonly steam = new SteamAccess();
  readonly preferences = new Preferences(this.ext.catalog);
  readonly settings = new Settings(this.preferences);
  readonly picker = new Picker();
  readonly quick = new QuickConnect(this.preferences, this.picker, this.steam);
  private visit?: { solo?: Game; player: string };
  readonly assets = new Closet();
  readonly service = { assets: this.assets, prefs: this.preferences, mod: this.ext.catalog };
  bench?: ReturnType<typeof workbench>;
  editing?: { draft: ReturnType<typeof workbench>; ticket: EditTicket; resumeControl: boolean };
  game?: Game;
  demo?: Showcase;
  adding = false;
  busy?: Build;
  message = "";
  age = 0;
  private replacement?: () => void;
  private command?: () => void;
  private lastError = "";
  private get currentBench() {
    return this.editing?.draft ?? this.bench;
  }
  private get editor() {
    return this.currentBench?.editor;
  }
  init() {
    Engine.setVsync(true);
    Window.setInputMode("pointer");
    Window.setTitle("Character Editor");
    darkenEditor();
    watchCharacterLibrary((id, pack) => {
      try {
        if (installPack(id, pack) && this.editor) this.editor.dirty = true;
      } catch (e) {
        this.error(e);
      }
    });
    this.ext.start();
    void this.preferences.read().then(() => {
      if (this.preferences.values.borderless) Window.setMode("borderless");
    });
    this.i.layout = this.preferences.keys;
    this.demo = new Showcase(this.service);
  }
  say = (s: string) => {
    this.message = s;
    this.age = 4;
  };
  error = (e: unknown) => {
    const text = e instanceof Error ? e.message : String(e);
    this.say(text);
    if (this.lastError !== text)
      Engine.log(
        "warn",
        "Playground: " + String(e) + (e instanceof Error ? " " + (e.stack ?? "") : ""),
      );
    this.lastError = text;
  };
  private move(page: Page) {
    if (this.page === "editor") this.currentBench?.show(false);
    if (this.page === "game") this.game?.show(false, !!this.editing, !!this.game?.room.shared);
    if (page === "game" || page === "editor") {
      this.demo?.destroy();
      this.demo = undefined;
    } else this.demo ??= new Showcase(this.service);
    if (page === "editor") {
      this.currentBench?.show(true);
      // The editor can spend several frames preparing its first mesh. Retire
      // the previous route's retained UI before the first preparation step.
      this.ui.begin();
      this.ui.w.box(0, 0, this.ui.width, 720, deep);
      this.ui.w.text("Opening editor…", this.ui.width / 2, 360, 18, ink, true, 0.5);
      this.ui.w.finish();
    }
    if (page === "game") this.game?.show(true);
    this.page = page;
    this.overlay = "";
    this.command = undefined;
    this.ui.reset();
    this.message = "";
    Window.setInputMode("pointer");
    Window.setTitle(page === "game" ? "Playground  ·  Character Editor" : "Character Editor");
  }
  home = () => {
    this.command = () => {
      this.adding = false;
      if (this.page === "game") this.game?.journal.flush();
      this.move("home");
    };
  };
  choose = (adding = false) => {
    this.adding = adding;
    this.picker.refresh();
    this.picker.page = this.editor?.body || this.picker.files.length ? "characters" : "examples";
    if (this.demo?.actor) this.picker.page = "characters";
    this.move("picker");
  };
  resume = () => {
    if (this.game) this.move("game");
  };
  editActor(id: string) {
    const game = this.game;
    if (!game || this.editing || this.busy || this.page !== "game") return;
    const s = game.room,
      a = s.actors.get(id);
    if (!a) return;
    game.journal.trim(126 * mebibyte);
    if (memory().room < 96 * mebibyte)
      throw Error("Not enough graphics memory to open a live draft");
    const ticket = s.beginEdit(id);
    let draft: ReturnType<typeof workbench> | undefined;
    try {
      draft = workbench(false, this.ui.w);
      const e = draft.editor;
      this.editing = { ticket, draft, resumeControl: game.play.active };
      e.gpu.attach();
      this.move("editor");
      e.navigation = {
        draft: true,
        home: () => {
          this.command = () => e.replace(() => this.finishRevision(false));
        },
        play: () => {
          this.command = () => this.applyDraft();
        },
      };
      e.loadSettings();
      e.previous = this.i.keys;
      e.loadCharacter(a.asset.costume.recipe, a.name);
      Window.setTitle("Edit " + a.name + "  ·  Playground");
    } catch (error) {
      s.authority.cancelEdit(s.authority.host, ticket);
      draft?.destroy();
      this.editing = undefined;
      this.resume();
      throw error;
    }
  }
  private finishRevision(applied: boolean) {
    const edit = this.editing,
      game = this.game;
    if (!edit || !game) return;
    const s = game.room;
    if (!applied) s.authority.cancelEdit(s.authority.host, edit.ticket);
    this.move("game");
    edit.draft.destroy();
    this.editing = undefined;
    if (edit.resumeControl && s.player) game.play.resume();
    if (applied) {
      if (game.net.client) game.net.client.sendEdit();
      else this.say("Character updated in this scene");
    }
  }
  applyDraft() {
    const edit = this.editing,
      s = this.game?.room,
      e = edit?.draft.editor;
    if (!s || !edit || !e || e.job || e.busy || this.busy) return;
    const source = this.draft();
    if (!source) return;
    this.busy = this.assets.build(
      source,
      (asset) => {
        s.commitEdit(edit.ticket, asset, source.name);
        this.finishRevision(true);
      },
      (error) => {
        this.error(error);
        e.say(this.message);
      },
    );
  }
  edit(source?: Source, fresh = false) {
    if (!this.bench) {
      this.bench = workbench(false, this.ui.w);
      const e = this.bench.editor;
      e.gpu.attach();
      e.navigation = {
        home: this.home,
        play: () => {
          this.command = () => {
            if (!e.body || e.job) return;
            this.join(this.draft()!, !!this.game);
          };
        },
      };
      e.loadSettings();
    }
    this.move("editor");
    const e = this.bench.editor;
    e.previous = this.i.keys;
    if (source && "file" in source) e.replace(() => e.loadCharacter(source.file, source.name));
    else if (fresh || !e.body) e.modal("New character");
  }
  draft(): Source | undefined {
    const e = this.editor;
    if (!e?.body || e.job) return;
    const file = JSON.parse(JSON.stringify(e.model.save()));
    return { name: e.name, file };
  }
  join(s: Source, adding = this.adding, replace = false) {
    if (this.busy) return;
    if (this.game && !adding && !replace) {
      this.overlay = "replace";
      this.replacement = () => this.join(s, false, true);
      return;
    }
    if (this.page === "editor") {
      this.adding = adding;
      this.picker.refresh();
      this.move("picker");
    }
    this.busy = this.assets.build(s, (a) => this.enter(a, s.name, adding), this.error);
  }
  private controls = () => {
    this.settings.tab = "Controls";
    this.settings.group =
      this.page === "game" && this.game?.tools.flying ? "Freecam" : "First person";
    this.open("settings");
  };
  private newGame() {
    return new Game(this.service, this.ext, {
      home: this.home,
      steam: this.steam,
      add: () => this.choose(true),
      controls: this.controls,
      gamepad: () => {
        this.controls();
        this.settings.group = "Gamepad";
      },
      settings: () => this.open("settings"),
      mods: () => this.open("mods"),
      editor: () => this.edit(),
      editActor: (id) => {
        this.command = () => this.editActor(id);
      },
      openScene: (file) => this.openScene(file),
      report: this.say,
    });
  }
  private enter(a: Asset, name: string, adding: boolean) {
    const game = adding && this.game ? this.game : this.newGame();
    try {
      if (game !== this.game) {
        const stage = this.ext.catalog.shelf.stages.get(this.picker.stage);
        if (stage) game.room.setStage(stage);
      }
      game.add(a, name, this.i);
    } catch (e) {
      if (game !== this.game) game.destroy();
      this.demo?.room.cameras.show(true);
      throw e;
    }
    if (this.game !== game) this.game?.destroy();
    this.game = game;
    this.adding = false;
    this.resume();
  }
  private quickMenu = () => {
    const game = this.game;
    if (game?.net.active || game?.room.shared || game?.party.seats.size) {
      this.resume();
      game.play.release();
      if (game.net.client) game.net.client.toggleMenu(true);
      else game.tools.multiplayer?.();
      return;
    }
    const actor = game?.room.subject;
    const source = this.demo?.source;
    const e = this.editor;
    this.quick.begin([
      ...(actor
        ? [
            {
              name: actor.name,
              detail: "Current scene",
              read: (): Source => ({ name: actor.name, file: actor.asset.costume.recipe }),
            },
          ]
        : []),
      ...(e?.body && !e.job
        ? [{ name: e.name, detail: "Current editor project", read: () => this.draft()! }]
        : []),
      ...(source ? [{ name: source.name, detail: "On the menu now", read: () => source }] : []),
    ]);
    this.open("connect");
  };
  // Only the visiting character belongs to this game. Never flush the visitor
  // into an existing scene, even when the host disconnects mid-edit.
  private quickJoin = (source: Source, address: string) => {
    if (this.busy || this.visit) return;
    this.busy = this.assets.build(
      source,
      (asset) => {
        const solo = this.game;
        const game = this.newGame();
        let player: string;
        try {
          player = game.add(asset, source.name, this.i).id;
        } catch (e) {
          game.destroy();
          this.demo?.room.cameras.show(true);
          throw e;
        }
        this.visit = { solo, player };
        this.game = game;
        this.quick.close();
        this.resume();
        void game.net.join(player, address).catch((e) => {
          if (this.game !== game) return;
          game.net.problem = e instanceof Error ? e.message : String(e);
          game.net.leave();
        });
      },
      this.quick.failed,
    );
  };
  private endVisit() {
    const { visit, game } = this;
    if (!visit || !game || game.net.active || this.page !== "game" || this.editing) return;
    const a = game.room.actors.get(visit.player);
    if (a) this.quick.select({ name: a.name, file: a.asset.costume.recipe }, "Last visit");
    const { problem, mismatch } = game.net;
    this.move("home");
    game.destroy();
    this.game = visit.solo;
    this.visit = undefined;
    if (problem && problem !== "Join cancelled") {
      this.quickMenu();
      this.quick.problem = problem;
      this.quick.mismatch = mismatch;
    }
  }
  private open(o: Overlay) {
    if (this.overlay === "connect" && o !== "connect") this.quick.close();
    this.overlay = o;
    this.ui.reset();
    if (this.page === "game" && this.game)
      this.game.room.hold(!this.game.room.shared && (!!o || !!this.game.takes.review));
    if (o) Window.setInputMode("pointer");
    else if (this.page === "game" && this.i.focused) {
      if (this.game?.play.active) this.game.play.resume();
      else if (this.game?.tools.flying) Window.setInputMode("game");
    }
    this.settings.resetCapture();
  }
  private close = () => {
    this.open("");
    this.replacement = undefined;
  };
  private routes(): Routes {
    return {
      bench: () => this.edit(),
      send: (s) => this.join(s),
      fresh: () => this.edit(undefined, true),
      picker: () => this.choose(),
      connect: this.quickMenu,
      back: () => (this.adding ? this.resume() : this.home()),
      settings: () => this.open("settings"),
      mods: () => this.open("mods"),
      quit: () => this.open("quit"),
      edit: (s) => this.edit(s),
      resume: this.game ? this.resume : undefined,
    };
  }
  private quit = () => {
    Promise.all([this.preferences.save(), this.game?.journal.flush()]).finally(() =>
      Window.close(),
    );
  };
  private dialog() {
    const ui = this.ui;
    if (this.overlay === "connect")
      this.quick.draw(ui, this.quickJoin, this.close, () => this.open("mods"));
    if (this.overlay === "quit")
      popup(
        ui,
        "Quit Character Editor?",
        "Unsaved character and scene changes will be lost.",
        "Quit",
        this.quit,
        this.close,
      );
    if (this.overlay === "replace")
      popup(
        ui,
        "Start a new scene?",
        "Continuing will replace your current Playground. Save it first if you want to come back.",
        "Replace",
        () => {
          const go = this.replacement;
          this.close();
          go?.();
        },
        this.close,
      );
    if (this.overlay === "settings" || this.overlay === "mods")
      this.settings.draw(ui, this.close, this.overlay === "mods", this.game?.net.active);
  }
  private loading() {
    const job = this.busy;
    if (!job) return;
    const { w, width } = this.ui;
    this.ui.modal();
    w.box(0, 0, width, 720, "#0e0b15", 0, 0, 0.79);
    const x = width * 0.5 - 184,
      y = 282;
    w.box(x, y, 368, 156, deep, 15);
    w.box(x, y, 368, 156, ink, 15, 1, 0.16);
    w.text(short(job.name, 310, 18, true), x + 25, y + 33, 18, ink, true);
    w.text(job.label + "…", x + 25, y + 67, 13, accent);
    w.box(x + 25, y + 89, 318, 4, ink, 2, 0, 0.14);
    w.box(x + 25, y + 89, Math.max(8, 318 * (1 - Math.exp(-job.steps / 66))), 4, accent, 2);
    this.ui.button(x + 225, y + 107, 120, 31, "Cancel   Esc", () => this.cancelBake(), "clear");
  }
  private cancelBake() {
    if (this.busy) this.busy.cancelled = true;
    this.busy = undefined;
    if (this.editor) this.editor.dirty = true;
    this.ui.reset();
  }
  private frameMenu() {
    const { ui, demo, i } = this;
    if (!demo) return;
    if (!this.busy) demo.update(i, this.page === "picker" || !!this.overlay);
    const routes = this.routes();
    ui.locked = !!this.overlay || !!this.busy;
    if (!ui.locked && i.edge("Escape")) {
      if (this.page === "picker") routes.back();
      else routes.quit();
      return;
    }
    if (this.page === "home") {
      mainMenu(ui, demo, routes, !!this.editor?.body);
      showcaseControls(ui, demo, routes.edit);
      if (this.steam.invite && !this.game?.net.active) {
        const x = ui.width - 356;
        ui.w.box(x, 24, 330, 92, deep, 13, 0, 0.95);
        ui.w.text("Steam invitation", x + 16, 48, 16, ink, true);
        ui.button(x + 16, 67, 191, 33, "Review invitation", routes.connect, "accent", 13);
        ui.button(x + 213, 67, 102, 33, "Dismiss", () => this.steam.dismiss(), "clear", 13);
      }
    } else {
      const e = this.editor;
      this.picker.draw(
        ui,
        demo,
        routes,
        e?.body ? { name: e.name, get: () => this.draft()! } : undefined,
        this.adding,
        (name) => this.openScene(name),
        this.error,
      );
    }
    ui.locked = false;
  }
  openScene(name: string, replace = false) {
    if (this.busy) return;
    if (this.game && !replace) {
      this.overlay = "replace";
      this.replacement = () => this.openScene(name, true);
      return;
    }
    this.game?.journal.trim(156 * mebibyte);
    this.busy = loadScene(
      name,
      this.assets,
      this.ext.catalog,
      () => this.newGame(),
      (game) => {
        this.game?.destroy();
        this.game = game;
        this.adding = false;
        this.resume();
        this.say("Opened " + game.room.title);
      },
      this.error,
      () => (this.page === "game" ? this.game?.room : this.demo?.room)?.cameras.show(true),
    );
  }
  frame(f: Frame) {
    const { i, ui } = this;
    i.update(f);
    i.padCapture = this.overlay === "settings" && !!this.settings.pad.action;
    this.preferences.tick(i.dt);
    this.steam.tick(i.dt);
    if (this.age > 0 && (this.age -= i.dt) <= 0) this.message = "";
    try {
      this.endVisit();
      if (this.page !== "game" && this.game && (this.game.room.shared || this.game.net.active))
        this.game.background(i);
      if (this.busy && i.edge("Escape")) {
        this.cancelBake();
        return;
      }
      if (this.busy?.next(12)) this.busy = undefined;
      if (
        !this.busy &&
        !this.overlay &&
        this.page !== "editor" &&
        !this.game?.tools.dialogs.visible &&
        !this.game?.tools.wheel &&
        !this.game?.inventory.open &&
        !this.game?.net.client?.inventory.open &&
        i.edge("F6")
      )
        this.controls();
      else if (
        this.overlay === "settings" &&
        this.settings.tab === "Controls" &&
        !this.settings.capturing &&
        i.edge("F6")
      ) {
        this.close();
        return;
      }
      if (
        this.overlay &&
        i.edge("Escape") &&
        !this.settings.capturing &&
        !this.quick.dialogs.visible
      ) {
        this.close();
        return;
      }
      if (this.page === "editor") {
        if (this.busy) {
          ui.begin();
          this.loading();
          ui.finish();
        } else this.currentBench!.frame(f.seconds, f.width, f.scale, f.p, f.keys);
      } else {
        ui.begin();
        if (this.page === "game") {
          ui.locked = !!this.overlay || !!this.busy;
          this.game!.update(ui, ui.locked);
          ui.locked = false;
        } else this.frameMenu();
        if (this.overlay) this.dialog();
        if (this.busy) this.loading();
        if (
          this.message &&
          !this.overlay &&
          !(
            this.page === "game" &&
            (this.game?.suppressUI || this.game?.takes.review || this.game?.party.pending)
          )
        ) {
          const overlay =
            this.page === "game" && !this.game?.play.active && !this.game?.net.client
              ? this.game
              : undefined;
          const left = overlay?.tools.width ?? 0,
            right = ui.width - (overlay?.room.paused ? 192 : 0);
          const x = (left + right) * 0.5,
            span = Math.min(474, right - left - 32);
          ui.clip();
          const y = this.game?.net.client?.menu ? 9 : 65;
          ui.w.box(x - span * 0.5, y, span, 37, deep, 9, 0, 0.94);
          ui.w.text(short(this.message, span - 22, 13), x, y + 18, 13, accent, false, 0.5);
        }
        ui.finish();
      }
      const run = this.command;
      this.command = undefined;
      run?.();
    } catch (e) {
      this.error(e);
      this.ui.reset();
    }
  }
}
export function launchStudio() {
  const app = new StudioApp();
  Engine.on("init", () => app.init());
  Engine.on("tick", ({ deltaSeconds }) => app.frame(input(deltaSeconds)));
  return app;
}
