import { Window } from "@whatever-engine/api";
import { Guest } from "./guest.ts";
import { Listen } from "./listen.ts";
import { messageOf, openGuest, openServer, port, remoteAddress } from "./protocol.ts";
import { check } from "./rules.ts";
import type { Game } from "./game.ts";
import type { Controls } from "./input.ts";
import type { UI } from "./ui.ts";

export class Multiplayer {
  host?: Listen;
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
  async listen(lan = false, bindPort = port) {
    const t = this.start("Opening server…");
    try {
      await this.closing;
      if (t !== this.token) return;
      const server = await openServer();
      try {
        if (t !== this.token) return await server.close();
        const host = new Listen(this.game, server, lan);
        const info = await server.listen({
          address: (lan ? "0.0.0.0:" : "127.0.0.1:") + bindPort,
          maxClients: 6,
        });
        if (t !== this.token) return await host.close();
        this.host = host;
        this.game.nav.report(
          (lan ? "LAN server open" : "Local server open") + "  ·  " + info.address,
        );
      } catch (e) {
        await server.close().catch(() => {});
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
    const route = remoteAddress(address);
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
  show(on: boolean) {
    if (!this.hidden) return false;
    this.client?.show(on);
    return true;
  }
  step(i: Controls, ui?: UI, locked = false) {
    if (this.hidden) {
      this.game.suppressUI = this.game.takingPhoto || !!this.client?.clean;
      this.client?.update(i, ui, locked);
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
      host.step(i.dt);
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
    this.token++;
    this.busy = "";
    const h = this.host,
      c = this.client;
    this.host = undefined;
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
