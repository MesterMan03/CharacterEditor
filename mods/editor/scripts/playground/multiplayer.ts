import { steamAddress, steamRoute } from "./lobby-code.ts";
import { Window } from "@whatever-engine/api";
import { ProximityVoice } from "./voice.ts";
import { Guest } from "./guest.ts";
import { Listen } from "./listen.ts";
import { messageOf, openGuest, openServer, port, remoteAddress } from "./protocol.ts";
import { check } from "./rules.ts";
import type { Game } from "./game.ts";
import type { Controls } from "./input.ts";
import type { UI } from "./ui.ts";

export class Multiplayer {
  host?: Listen;
  readonly voice = new ProximityVoice();
  private opening?: Listen;
  steamCode = "";
  visibility: "private" | "friends" = "private";
  mode: "Steam" | "Local" = "Steam";
  modeChosen = false;
  client?: Guest;
  busy = "";
  problem = "";
  mismatch: string[] = [];
  address = "127.0.0.1:" + port;
  target = "";
  private closing: Promise<void> = Promise.resolve();
  private token = 0;
  private hidden = false;
  private alive = true;
  constructor(readonly game: Game) {}
  get active() {
    return !!(this.host || this.client || this.busy);
  }
  private start(message: string) {
    check(!this.active, "Disconnect before starting another session");
    check(this.game.room.actors.size, "Add a character first");
    this.busy = message;
    this.problem = "";
    this.mismatch = [];
    return ++this.token;
  }
  private failed(e: unknown) {
    this.problem = messageOf(e);
    this.game.nav.report(this.problem);
  }
  async listen(lan = false, bindPort = port, steam?: "private" | "friends") {
    const t = this.start(steam ? "Creating Steam lobby…" : "Opening server…");
    try {
      await this.closing;
      if (t !== this.token) return;
      const server = await openServer();
      try {
        if (t !== this.token) return await server.close();
        const host = (this.opening = new Listen(this.game, server, lan));
        const info = steam
          ? await server.listenSteam({ visibility: steam, maxClients: 3, virtualPort: 423 })
          : await server.listen({
              address: (lan ? "0.0.0.0:" : "127.0.0.1:") + bindPort,
              maxClients: 6,
            });
        if (t !== this.token) return await host.close();
        this.opening = undefined;
        this.host = host;
        this.game.nav.report(
          steam
            ? steam === "private"
              ? "Private Steam lobby open"
              : "Friends-only Steam lobby open"
            : (lan ? "LAN server open" : "Local server open") + "  ·  " + info.address,
        );
      } catch (e) {
        if (t === this.token) {
          this.opening = undefined;
          await server.close().catch(() => {});
        }
        throw e;
      }
    } catch (e) {
      if (t === this.token) this.failed(e);
    } finally {
      if (t === this.token) this.busy = "";
    }
  }
  async join(id: string, address = this.address) {
    const g = this.game;
    check(!g.room.shared && !g.party.seats.size, "End your current party first");
    check(g.room.actors.has(id), "Pick a character to join");
    const route = steamAddress(address) ? steamRoute(address) : remoteAddress(address);
    const t = this.start("Connecting…");
    this.target = id;
    this.address = route;
    g.tools.reset();
    g.takes.exit(false);
    g.play.release();
    g.effects.hide();
    g.room.show(false);
    this.hidden = true;
    try {
      await this.closing;
      if (t !== this.token) return;
      const client = await openGuest();
      if (t !== this.token) return await client.close();
      const session = (this.client = new Guest(g, client, id, route));
      this.busy = "";
      await session.start();
    } catch (e) {
      if (t === this.token) {
        this.leave();
        this.failed(e);
      }
    }
  }
  invite() {
    this.host?.server.inviteSteam().catch((e) => {
      if (this.alive) this.failed(e);
    });
  }
  show(on: boolean) {
    if (!this.hidden) return false;
    this.client?.show(on);
    return true;
  }
  step(i: Controls, ui?: UI, locked = false) {
    if (this.hidden) {
      this.game.suppressUI = this.game.takingPhoto || !!this.client?.clean;
      this.client?.update(i, ui, locked);
      const guest = this.client;
      if (guest?.live && guest.replica && steamAddress(guest.address)) {
        this.voice.guest(guest, guest.replica, i, !!ui && !locked && !guest.editing);
        if (ui && !this.game.takingPhoto) this.voice.badge(ui);
      }
      const reason = this.client?.issue;
      if (reason) {
        this.leave(!!ui);
        this.failed(reason);
        if (this.mismatch.length) this.game.tools.multiplayer?.();
      }
      return true;
    }
    const host = this.host;
    if (host) {
      if (host.stopped) {
        this.leave();
        this.failed(host.stopped);
        return false;
      }
      host.step(i.dt);
      if (host.server.listener?.lobbyId) {
        this.voice.host(host, i, !!ui && !locked && !this.game.tools.dialogs.visible);
      }
      if (
        ui &&
        i.focused &&
        !locked &&
        !this.game.tools.dialogs.visible &&
        !this.game.tools.wheel
      ) {
        const p = host.pending,
          party = this.game.party,
          mount = party.pending,
          me = this.game.room.authority.host;
        if (i.edge("Enter") || i.edge("Backspace")) {
          const yes = !i.edge("Backspace");
          if (mount?.waiting.has(me)) {
            try {
              party.answer(me, mount.id, yes);
            } catch (e) {
              this.game.nav.report(messageOf(e));
            }
          } else if (p) host.accept(p.peer.id, yes);
        }
      }
    }
    return false;
  }
  leave(restore = true) {
    this.voice.reset();
    this.token++;
    this.busy = "";
    const h = this.host ?? this.opening,
      c = this.client;
    this.host = undefined;
    this.opening = undefined;
    this.client = undefined;
    if (c || h) {
      const task = h ? h.close() : c!.close();
      this.closing = task.catch((e) => {
        if (this.alive) this.failed(e);
      });
    }
    if (this.hidden && this.alive) {
      this.game.tools.dialogs.close();
      this.game.suppressUI = false;
      if (restore) {
        this.game.room.show(true);
        this.game.room.hold(false);
        Window.setInputMode("pointer");
        this.game.nav.report("Returned to your scene");
      }
    }
    this.hidden = false;
  }
  destroy() {
    this.alive = false;
    this.leave(false);
  }
}
