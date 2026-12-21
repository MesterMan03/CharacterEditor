import { Inventory } from "./inventory.ts";
import { Belt, placement, type BuildOptions } from "./fps-items.ts";
import { Transfer, recipeLimit, receipt } from "./outfit-stream.ts";
import { lobbyId, steamAddress } from "./lobby-code.ts";
import { Profiler, Window } from "@whatever-engine/api";
import { InputDelay } from "./network-time.ts";
import { keyboard, neutral, type Drive } from "./drive.ts";
import type { Game } from "./game.ts";
import type { Controls } from "./input.ts";
import { catalog, manifest } from "./net-state.ts";
import { modDifferences } from "./mod-list.ts";
import { check, key } from "./rules.ts";
import { messageOf, type Welcome, type Gesture, type Guest as Client } from "./protocol.ts";
import { Replica } from "./replica.ts";
import { clamp } from "./space.ts";
import { guestHud, guestMenu } from "./guest-ui.ts";
import type { UI } from "./ui.ts";
type Packet = {
  sample: number;
  serial: number;
  tick: number;
  ack: number;
  revision: number;
  body: string;
};
type Delta = { serial: number; turn: number; tilt: number };

export class Guest {
  welcome?: Welcome;
  replica?: Replica;
  issue = "";
  status = "Connecting…";
  revision = 0;
  tick = 0;
  received = 0;
  readonly inputDelay = new InputDelay();
  fps = true;
  menu = false;
  clean = false;
  index = 0;
  editing = false;
  tab: "Session" | "Tools" | "Mount" = "Session";
  readonly inventory: Inventory;
  private previewFrame?: { sample: number; tick: number };
  get tool() {
    return this.inventory.belt.tool;
  }
  group = "";
  subject = "";
  riding = true;
  pose = "";
  private visible = true;
  private pointer = true;
  private closed = false;
  private serial = 0;
  private next = 0;
  private seen = 0;
  private ack = 0;
  private moving = false;
  private age = 0;
  private delay = 0;
  private act = 0;
  private offered?: number;
  private draft?: { model: number; text: string };
  private upload?: Transfer;
  get progress() {
    return this.upload?.progress;
  }
  private posting = false;
  private inflight = 0;
  private ready = false;
  private queue: (() => void)[] = [];
  private message?: Packet;
  private unsent = neutral();
  private deltas: Delta[] = [];
  get live() {
    return !!this.welcome && !!this.replica?.latest;
  }
  get source() {
    return this.game.room.actors.get(this.id);
  }
  get pending() {
    return this.editing || !!this.draft || !!this.upload;
  }
  constructor(
    readonly game: Game,
    readonly client: Client,
    readonly id: string,
    readonly address: string,
  ) {
    this.inventory = new Inventory(new Belt(game.room.prefs, true));
    client.onDisconnect((reason) => this.fail(reason || "Host disconnected"));
    client.on("party.message", (v) => this.enqueue(() => this.game.nav.report(v.text)));
    client.on("party.declined", (v) =>
      this.enqueue(() => {
        this.editing = false;
        this.draft = this.upload = undefined;
        this.offered = undefined;
        this.game.nav.report("Change declined · " + v.text);
      }),
    );
    client.on("party.accepted", () =>
      this.enqueue(() => {
        check(this.draft && !this.upload, "Unexpected upload request");
        this.upload = new Transfer(this.draft.model, this.draft.text);
        this.draft = undefined;
        this.status = "Sharing your character…";
      }),
    );
    client.on("party.received", (v) =>
      this.enqueue(() => {
        check(this.upload, "Unexpected upload acknowledgement");
        this.upload.confirm(v);
        this.age = 0;
        if (this.upload.done) {
          this.upload = undefined;
          this.status = "Preparing your character…";
        }
      }),
    );
    client.on("party.welcome", (v) =>
      this.enqueue(() => {
        check(
          !this.welcome &&
            key(v.session) &&
            key(v.actor) &&
            v.index > 1 &&
            v.index <= 4 &&
            v.lease > 0,
          "Invalid seat",
        );
        this.welcome = v;
        this.index = v.index;
        this.status = "Joining the scene…";
      }),
    );
    // The roster and its first sample can be delivered in separate ticks.
    // Install them together, keeping the previous view live until then.
    let roster: { serial: number; body: string } | undefined;
    client.on("party.roster", (v) => {
      roster = v;
    });
    client.on("party.outfit", (v) =>
      this.enqueue(() => {
        check(this.welcome && this.replica, "Missing character roster");
        this.replica.piece(v);
        this.client.send("party.received", receipt(v)).catch(this.fail);
      }),
    );
    // Bodies are independent absolute samples. Once newer input has arrived,
    // parsing older samples after a slow render would only add latency.
    client.on("party.frame", (v) => {
      const pending = roster;
      if (pending && v.serial === pending.serial) {
        roster = undefined;
        this.enqueue(() => {
          check(this.welcome && this.replica, "Missing player assignment");
          this.replica.describe(
            pending.serial,
            pending.body,
            this.welcome.actor,
            this.offered,
            this.source?.asset,
          );
        });
      }
      this.message = v;
    });
  }
  fail = (e: unknown) => {
    if (!this.issue && !this.closed) this.issue = messageOf(e) || "Connection failed";
  };
  private enqueue(f: () => void) {
    if (this.closed || this.issue) return;
    if (this.queue.length > 160) return this.fail("Too many pending changes");
    this.queue.push(f);
  }
  private offer(model: number) {
    const a = this.source;
    check(a, "Choose a character");
    const text = a.asset.recipeText;
    check(text.length <= recipeLimit, "Character is too large to share");
    this.offered = model;
    this.draft = { model, text };
    return { name: a.name.trim().slice(0, 90) || "Guest", family: a.type };
  }
  async start() {
    const mine = manifest(this.game.room);
    let answered = false;
    this.client.on("party.sync", (m) =>
      this.enqueue(() => {
        check(!answered, "Mod list already checked");
        answered = true;
        const issues = modDifferences(mine, m.mods);
        if (issues.length) {
          this.game.net.mismatch = issues;
          this.fail(
            "Mod mismatch · " + issues.length + " difference" + (issues.length === 1 ? "" : "s"),
          );
          return;
        }
        // Only after matching mods does the host receive an introduction.
        const identity = this.offer(0);
        this.status = "Waiting for the host to accept…";
        this.client
          .send("party.hello", { ...identity, catalog: catalog(this.game.room) })
          .catch(this.fail);
      }),
    );
    if (steamAddress(this.address)) {
      this.status = "Joining Steam lobby…";
      await this.client.connectSteam({ lobbyId: lobbyId(this.address) });
    } else await this.client.connect({ address: this.address, trust: "tofu" });
    if (this.closed) return;
    this.status = "Checking installed mods…";
    await this.client.send("party.sync", { mods: mine });
  }
  sendEdit() {
    if (!this.live || this.pending) return;
    const identity = this.offer(this.revision + 1);
    this.editing = true;
    this.client
      .send("party.update", { name: identity.name, revision: this.revision })
      .catch(this.fail);
    this.game.nav.report("Sharing your updated character");
  }
  private async sendChunks() {
    if (!this.upload || this.posting) return;
    this.posting = true;
    try {
      const sending = this.upload;
      for (let j = 0; j < 2 && !this.closed && this.upload === sending; j++) {
        const p = sending.next();
        if (!p) break;
        await this.client.send("party.outfit", p);
      }
    } finally {
      this.posting = false;
    }
  }
  answer(allow: boolean) {
    const q = this.replica?.hud?.request;
    if (q) this.client.send("party.answer", { id: q.id, allow }).catch(this.fail);
  }
  action(data: Gesture, slot?: number, secondary?: boolean, options?: BuildOptions) {
    if (!this.live || !this.welcome) return;
    const { op, ref, target } = data;
    const preview = placement(data) ? this.previewFrame : undefined;
    if (placement(data) && slot && !preview) {
      this.game.nav.report("Waiting for placement preview");
      return;
    }
    this.client
      .send("party.action", {
        op,
        ref,
        target,
        revision: this.revision,
        lease: this.welcome.lease,
        serial: ++this.act,
        options:
          options && (placement(data) || op === "paint") ? JSON.stringify(options) : undefined,
        slot,
        secondary,
        sample: preview?.sample,
        tick: preview?.tick ?? this.tick,
      })
      .catch(this.fail);
  }
  equip(tool: Gesture & { name: string }) {
    const b = this.inventory.belt;
    const key = tool.op + (tool.ref ? "/" + tool.ref : "");
    const slot = b.slots.indexOf(key) + 1;
    if (slot) b.select(slot);
    else b.assign(b.tool ? b.selected : 9, key);
    this.view(true);
  }
  view(fps: boolean) {
    const c = this.replica?.room.cameras;
    if (!fps && c && this.fps) {
      c.detach();
      c.free.fov = this.game.room.prefs.values.flyFov;
    }
    this.fps = fps;
    this.menu = false;
  }
  toggleMenu(on: boolean) {
    this.menu = on;
    this.tab = "Session";
    if (on) this.clean = false;
    this.mouse(on);
  }
  private mouse(pointer: boolean) {
    if (pointer === this.pointer) return;
    this.pointer = pointer;
    this.ready = false;
    Window.setInputMode(pointer ? "pointer" : "game");
  }
  show(on: boolean) {
    this.visible = on;
    if (!on) {
      this.inventory.preview.clear();
      if (this.inventory.open) this.inventory.close(false);
    }
    this.mouse(true);
    this.replica?.show(on);
  }
  private sendDrive(d: Drive, dt: number) {
    const w = this.welcome;
    if (!w || !this.live) return;
    const previous = this.unsent;
    d.turn = clamp(d.turn + previous.turn, -180, 180);
    d.tilt = clamp(d.tilt + previous.tilt, -180, 180);
    d.press = [...new Set([...previous.press, ...d.press])];
    if (d.slot === undefined) {
      d.slot = previous.slot;
      d.weapon = previous.weapon;
    }
    this.unsent = d;
    this.next += dt;
    // A send promise means enqueued, not processed by the other game.
    // Keep only a few unconsumed controls in flight. Coalesce motion and
    // latch taps (including quick down/up) across slow host frames.
    const moving = !!(
      d.across ||
      d.forward ||
      d.turn ||
      d.tilt ||
      d.fire ||
      d.aim ||
      d.crouch ||
      d.sprint
    );
    const interval = moving || this.moving ? 1 / 60 : 1 / 15;
    if (
      this.inflight >= 2 ||
      this.serial - this.ack >= this.inputDelay.limit ||
      (this.next < interval && !d.press.length && d.slot === undefined && moving === this.moving)
    )
      return;
    this.next %= interval;
    this.moving = moving;
    const serial = ++this.serial;
    this.inputDelay.sent(serial, Profiler.now());
    this.unsent = neutral();
    if (d.turn || d.tilt) this.deltas.push({ serial, turn: d.turn, tilt: d.tilt });
    if (this.deltas.length > 90) this.deltas.shift();
    this.inflight++;
    this.client
      .send("party.drive", {
        seen: this.seen,
        pointing: this.inventory.belt.pointing && this.fps,
        session: w.session,
        actor: w.actor,
        lease: w.lease,
        tick: this.tick,
        revision: this.revision,
        serial,
        ...d,
      })
      .catch(this.fail)
      .finally(() => {
        this.inflight--;
      });
  }
  private predicted() {
    const gun = this.replica?.hud?.gun;
    const spec = gun && this.game.room.mod.shelf.weapons.get(gun.ref);
    const gain = 1 / (1 + (gun?.zoom ?? 0) * ((spec?.zoom ?? 1.5) - 1));
    let yaw = -this.unsent.turn * gain,
      pitch = -this.unsent.tilt * gain;
    for (const d of this.deltas) {
      yaw -= d.turn * gain;
      pitch -= d.tilt * gain;
    }
    return { yaw, pitch };
  }
  private events(i: Controls) {
    this.age += i.dt;
    this.delay += i.dt;
    if (!this.replica) {
      this.replica = new Replica(this.game);
      if (!this.visible) this.replica.show(false);
    }
    const r = this.replica;
    for (const run of this.queue.splice(0)) run();
    const m = this.message;
    if (m) {
      check(
        this.welcome &&
          m.sample > this.seen &&
          m.ack >= this.ack &&
          m.ack <= this.serial &&
          m.revision >= this.revision,
        "Unexpected frame",
      );
      this.message = undefined;
      this.tick = m.tick;
      this.inputDelay.received(m.ack, Profiler.now());
      this.ack = m.ack;
      this.seen = m.sample;
      this.received++;
      this.delay = 0;
      if (m.revision > this.revision) {
        this.deltas = [];
        this.editing = false;
        this.game.nav.report("Appearance updated");
      }
      this.revision = m.revision;
      this.deltas = this.deltas.filter((d) => d.serial > m.ack);
      r.sample(m.serial, m.body, this.welcome.actor);
    }
    if (this.age > 150 && !this.live) this.fail("Join timed out");
    if (this.live && this.delay > 16) this.fail("Lost contact with host");
    if (this.upload && !this.posting) this.sendChunks().catch(this.fail);
    r.step();
    return r;
  }
  private camera(i: Controls) {
    const c = this.replica!.room.cameras;
    if (i.tap("camera") && c.shots.length < 64) {
      const shot = c.add("client-" + ++this.act);
      this.game.nav.report("Placed private " + shot.name);
    }
    if (i.tap("cycle")) c.cycle(i.shift ? -1 : 1);
    if (i.tap("free")) c.detach();
    if (!c.current) c.flight(i);
    if (i.wheel) c.scroll(clamp(i.wheel, -6, 6), i.ctrl);
  }
  update(i: Controls, ui?: UI, locked = false) {
    if (this.closed) return;
    try {
      const r = this.events(i);
      if (!ui || !this.visible) {
        this.sendDrive(neutral(), i.dt);
        return;
      }
      const blocked = locked || !i.focused;
      const dialogs = this.game.tools.dialogs;
      const dialog = dialogs.visible;
      const bag = this.inventory,
        belt = bag.belt;
      belt.refresh(r.hud?.tools ?? true);
      const usingInventory =
        !blocked && !dialog && this.live && this.fps && !this.menu && bag.handle(i);
      if (!blocked && !dialog && !usingInventory) {
        if (!this.live && i.edge("Escape")) this.issue = "Join cancelled";
        if (this.live) {
          if (i.edge("Escape") || i.tap("tools")) this.toggleMenu(!this.menu);
          else if (!this.menu) {
            if (i.tap("edit") && !this.pending) this.game.nav.editActor(this.id);
            if (i.tap("possess") || i.tap("fly")) this.view(!this.fps);
            if (i.tap("hide")) this.clean = !this.clean;
            if (i.tap("photo")) this.game.capture();
            if (r.hud?.request && (i.edge("Enter") || i.edge("Backspace")))
              this.answer(!i.edge("Backspace"));
          }
        }
      }
      const active = this.live && !blocked && !this.menu && !dialog && !bag.open && !usingInventory;
      this.mouse(!active);
      const v = this.game.room.prefs.values;
      let d = neutral();
      if (active && this.ready) {
        if (this.fps) d = keyboard(i, v.sensitivity, v.invert, v.swapMouse);
        else this.camera(i);
      }
      this.ready = active;
      if (this.fps && active)
        belt.apply(d, i.dt, (item, slot, other, o) => this.action(item, slot, other, o));
      this.sendDrive(d, i.dt);
      if (this.live) r.render(i, this.fps, this.predicted());
      const contact = active && this.fps && !this.game.takingPhoto ? r.hud?.aim : undefined;
      bag.preview.show(r.room, belt.tool, contact, belt.options, true);
      this.previewFrame = contact ? { sample: this.seen, tick: this.tick } : undefined;
      if (!blocked && !this.game.takingPhoto) {
        if (bag.open) bag.draw(ui);
        else if (!this.live || this.menu) guestMenu(this, ui);
        else if (!this.clean) guestHud(this, ui);
        if (dialog) dialogs.draw(ui);
      }
    } catch (e) {
      this.fail(e);
    }
  }
  close() {
    this.closed = true;
    this.inventory.preview.clear();
    if (this.inventory.open) this.inventory.close(false);
    this.mouse(true);
    this.replica?.destroy();
    this.replica = undefined;
    this.queue.length = 0;
    this.game.effects.hide();
    return this.client.close();
  }
}
