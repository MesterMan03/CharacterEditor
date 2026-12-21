import { trace, type Contact } from "./fps-placement.ts";
import { Profiler } from "@whatever-engine/api";
import { SentFrames } from "./network-time.ts";
import { Transfer, Incoming, receipt } from "./outfit-stream.ts";
import type { Game } from "./game.ts";
import type { Seat } from "./party.ts";
import type { EditTicket } from "./authority.ts";
import type { Build, Asset } from "./closet.ts";
import { fromText, type Source } from "./wardrobe.ts";
import type { Drive } from "./drive.ts";
import { bodyTypes } from "../character/catalog.ts";
import { check, named } from "./rules.ts";
import { SceneStream, catalog, manifest } from "./net-state.ts";
import { modDifferences } from "./mod-list.ts";
import {
  messageOf,
  type Server,
  type Peer,
  type Piece,
  type Hello,
  type InputFrame,
  type BeginUpload,
} from "./protocol.ts";

import { gesture } from "./guest-actions.ts";
type Upload = {
  name: string;
  model: number;
  data: Incoming;
  ticket?: EditTicket;
  source?: Source;
  original?: string;
  job?: Build;
};
export type Link = {
  peer: Peer;
  key: string;
  compatible?: boolean;
  hello?: Hello;
  seat?: Seat;
  actor?: string;
  upload?: Upload;
  left?: string;
  timeout: number;
  ack: number;
  sample: number;
  frames: SentFrames;
  contacts: Map<number, Contact>;
  pointing: boolean;
  seen: number;
  replied: number;
  serial: number;
  action: number;
  credits: number;
  sending: boolean;
  sent: Set<number>;
  known?: { asset: Asset; revision: number };
  transfer?: Transfer;
  cooldown: number;
  lastTool: number;
};
const playerName = (v: string) => {
  const name = v.replace(/[\x00-\x1f\x7f]+/g, " ").trim();
  check(named(name), "Choose a shorter character name");
  return name;
};
let serial = 0;
export class Listen {
  readonly links = new Map<string, Link>();
  readonly scene: SceneStream;
  readonly mods: string;
  readonly manifest: string;
  readonly events: (() => void)[] = [];
  tools = true;
  closed = false;
  stopped = "";
  private clock = 0;
  private interval = 0;

  constructor(
    readonly game: Game,
    readonly server: Server,
    readonly lan: boolean,
  ) {
    server.onStopped((reason) => {
      this.stopped = reason;
    });
    this.scene = new SceneStream(game);
    this.mods = manifest(game.room);
    this.manifest = catalog(game.room);
    server.onConnect((peer) => {
      if (this.closed) return;
      this.links.set(peer.id, {
        peer,
        key: "remote-" + ++serial,
        timeout: 15,
        ack: 0,
        sample: 0,
        frames: new SentFrames(),
        contacts: new Map(),
        pointing: false,
        seen: 0,
        replied: 0,
        serial: 0,
        sending: false,
        sent: new Set(),
        action: 0,
        credits: 8,
        cooldown: 0,
        lastTool: -1,
      });
    });
    server.onDisconnect((peer, reason) => {
      const link = this.links.get(peer.id);
      if (link) link.left = reason || "Player disconnected";
    });
    // Network callbacks can run between game frames. Queue scene mutations for
    // the beginning of a tick. Raw inputs and partial files contain no entities.
    server.on("party.sync", (m, p) =>
      this.handle(p, (l) => {
        check(l.compatible === undefined && !l.seat, "Mod list already checked");
        l.compatible = modDifferences(m.mods, this.mods).length === 0;
        this.server.send(p, "party.sync", { mods: this.mods }).catch((e) => {
          l.left = messageOf(e);
        });
      }),
    );
    server.on("party.hello", (h, p) => this.handle(p, (l) => this.hello(l, h)));
    server.on("party.drive", (m, p) => this.handle(p, (l) => this.receive(l, m)));
    server.on("party.outfit", (m, p) => this.handle(p, (l) => this.outfit(l, m)));
    server.on("party.received", (m, p) =>
      this.handle(p, (l) => {
        check(l.transfer, "Unexpected model acknowledgement");
        l.transfer.confirm(m);
        if (l.transfer.done) {
          l.sent.add(l.transfer.model);
          l.transfer = undefined;
        }
      }),
    );
    server.on("party.update", (m, p) =>
      this.handle(
        p,
        (l) => {
          check(l.seat, "Join before editing");
          try {
            this.update(l, m);
          } catch (e) {
            this.decline(l, e);
          }
        },
        true,
      ),
    );
    server.on("party.answer", (m, p) =>
      this.handle(
        p,
        (l) => {
          check(l.seat, "Join before mounting");
          this.game.party.answer(l.key, m.id, m.allow);
        },
        true,
      ),
    );
    server.on("party.action", (m, p) =>
      this.handle(
        p,
        (l) => {
          const a = this.game.room.authority;
          check(
            l.seat &&
              l.actor &&
              m.lease === l.seat.stream.lease &&
              m.revision === (a.claims.get(l.actor)?.revision ?? 0) &&
              m.serial > l.action &&
              l.frames.recent(m.tick, Profiler.now(), m.sample),
            "Expired action",
          );
          l.action = m.serial;
          gesture(this, l, m);
        },
        true,
      ),
    );
  }
  get pending() {
    return [...this.links.values()].find((l) => l.hello && !l.left && !l.upload && !l.seat);
  }
  private handle(p: Peer, run: (l: Link) => void, deferred = false) {
    const l = this.links.get(p.id);
    if (this.closed || !l || l.left) return;
    const fn = () => {
      if (this.closed || l.left || this.links.get(p.id) !== l) return;
      try {
        run(l);
      } catch (e) {
        if (!deferred || !l.seat) l.left = messageOf(e) || "Bad connection";
        else this.tell(l, messageOf(e));
      }
    };
    if (!deferred) return fn();
    if (l.credits < 1 || this.events.length >= 40) return;
    l.credits--;
    this.events.push(fn);
  }
  private hello(l: Link, h: Hello) {
    check(l.compatible, "Mod mismatch");
    check(!l.hello && !l.upload && !l.seat, "Already joined");
    check(
      h.catalog === this.manifest && bodyTypes.has(h.family),
      "Use matching character and Playground packs",
    );
    check(this.game.party.seats.size < 3, "Party is full");
    l.hello = { ...h, name: playerName(h.name) };
    l.timeout = 60;
  }
  accept(id: string, allow = true) {
    const l = this.links.get(id);
    if (!l?.hello || l.seat || l.upload || l.left) return;
    if (!allow) return this.remove(l, "The host declined the request");
    if (this.game.party.seats.size >= 3) return this.remove(l, "Party is full");
    l.timeout = 120;
    l.upload = { name: l.hello.name, model: 0, data: new Incoming() };
    this.server.send(l.peer, "party.accepted", {}).catch((e) => {
      l.left = messageOf(e);
    });
  }
  private receive(l: Link, m: InputFrame) {
    const { session, actor, lease, serial, tick, revision, seen, pointing, ...input } = m;
    const a = this.game.room.authority;
    check(
      l.seat && l.actor === actor && l.seat.stream.lease === lease && session === a.session,
      "Invalid player assignment",
    );
    if (serial <= l.ack) return;
    check(seen >= l.seen && seen <= l.sample, "Invalid scene acknowledgement");
    // Confirm consumption even of a control that expired (or arrived during
    // a rebake). This lets the client immediately resume with fresh input.
    l.ack = serial;
    l.seen = seen;
    if (
      !l.frames.recent(tick, Profiler.now(), seen) ||
      revision !== (a.claims.get(actor)?.revision ?? 0)
    )
      return;
    l.pointing = pointing;
    this.game.party.receive(l.key, {
      session,
      actor,
      lease,
      serial,
      // The issued sample passed validation. Apply this input on the
      // current host update, like a locally connected controller.
      tick: a.tick,
      revision,
      input: input as Drive,
    });
  }
  private decline(l: Link, reason: unknown) {
    this.server.send(l.peer, "party.declined", { text: messageOf(reason) }).catch((e) => {
      l.left = messageOf(e);
    });
  }
  private update(l: Link, m: BeginUpload) {
    const s = this.game.room;
    check(
      l.seat && l.actor && !l.upload && l.cooldown <= 0,
      "A character update is already pending",
    );
    check(m.revision === (s.authority.claims.get(l.actor)?.revision ?? 0), "Character has changed");
    const name = playerName(m.name),
      ticket = s.beginEdit(l.actor, l.key);
    l.timeout = 120;
    l.upload = { name, model: m.revision + 1, data: new Incoming(), ticket };
    this.server.send(l.peer, "party.accepted", {}).catch((e) => {
      l.left = messageOf(e);
    });
  }
  private outfit(l: Link, p: Piece) {
    const u = l.upload;
    check(u && !u.job && !u.source && p.model === u.model, "Unexpected character");
    const text = u.data.take(p);
    l.timeout = 120;
    if (text) {
      u.source = fromText("Shared character", text);
      u.original = text;
      check("file" in u.source && u.source.file.sheet?.body, "Missing character");
      const family = u.source.file.sheet.body.family;
      check(
        bodyTypes.has(family) && (u.ticket || l.hello?.family === family),
        "Unknown character family",
      );
    }
    this.server.send(l.peer, "party.received", receipt(p)).catch((e) => {
      l.left = messageOf(e);
    });
  }
  private install(l: Link, u: Upload, asset: Asset) {
    const g = this.game,
      s = g.room;
    if (u.ticket) {
      check(l.actor === u.ticket.id && g.party.seats.get(l.key) === l.seat, "Player has left");
      s.commitEdit(u.ticket, asset, u.name, l.key);
      l.cooldown = 0.25;
      s.report(u.name + " changed their character");
    } else {
      check(g.party.seats.size < 3, "Party is full");
      const at = g.nextTo(asset.costume.model.ground + 0.014);
      const a = s.actor(asset, at, undefined, l.key);
      a.name = u.name;
      l.actor = a.id;
      const t = (l.seat = g.party.invite(l.key, a));
      if (!s.onscreen) s.show(false, true);
      this.server
        .send(l.peer, "party.welcome", {
          session: s.authority.session,
          actor: a.id,
          index: t.index,
          lease: t.stream.lease,
        })
        .catch((e) => {
          l.left = messageOf(e);
        });
    }
    // The host may normalize an old format or replace data during baking.
    // Send that result as usual unless the upload was already byte-identical.
    l.contacts.clear();
    l.known = asset.recipeText === u.original ? { asset, revision: u.model } : undefined;
    l.upload = undefined;
  }
  private cancel(l: Link) {
    const u = l.upload;
    if (u?.job) u.job.cancelled = true;
    if (u?.ticket) this.game.room.authority.cancelEdit(l.key, u.ticket);
    l.upload = undefined;
  }
  step(dt: number) {
    for (const run of this.events.splice(0)) run();
    let budget = true;
    for (const l of this.links.values()) {
      const u = l.upload;
      l.lastTool = Math.max(0, l.lastTool - dt);
      l.credits = Math.min(l.credits + dt * 5, 8);
      l.cooldown = Math.max(0, l.cooldown - dt);
      if (l.left || !l.peer.connected) return this.remove(l, l.left || "Connection closed");
      if (l.seat && this.game.party.seats.get(l.key) !== l.seat)
        return this.remove(l, "The host ended your turn");
      if ((!l.seat || u) && (l.timeout -= dt) <= 0) return this.remove(l, "Join request timed out");
      if (!u?.source || !budget) continue;
      budget = false;
      u.job ??= this.game.room.assets.build(
        u.source,
        (asset) => this.install(l, u, asset),
        (e) => {
          this.cancel(l);
          if (l.seat) this.decline(l, e);
          else l.left = messageOf(e);
        },
      );
      u.job.next(7);
    }
  }
  tell(l: Link, text: string) {
    this.server.send(l.peer, "party.message", { text: text.slice(0, 148) }).catch((e) => {
      l.left = messageOf(e);
    });
  }
  push(dt: number) {
    if (!this.links.size || this.closed) return;
    this.clock += dt;
    this.interval += dt;
    if (this.interval < 1 / 30) return;
    const alive = [...this.links.values()].filter(
      (l) =>
        l.seat?.view &&
        l.seat.play.actor &&
        !l.left &&
        !l.sending &&
        // Bound the downstream queue when the guest is busy. An outstanding
        // drive still gets a reply, so two full windows can never deadlock.
        (l.sample - l.seen < 3 || l.ack > l.replied),
    );
    if (!alive.length) return;
    this.interval %= 1 / 30;
    const base = this.scene.capture(this.clock);
    this.clock = 0;
    for (const l of alive) {
      const a = this.game.room.authority,
        seat = l.seat!;
      const sample = ++l.sample;
      const contact =
        this.tools && l.pointing ? trace(this.game.room, seat.view!, l.actor!, l.key) : undefined;
      l.contacts.delete(sample - 32);
      if (contact) l.contacts.set(sample, contact);
      const body = this.scene.frame(base, seat, this.tools, contact?.aim);
      const frame = {
        serial: this.scene.serial,
        tick: a.tick,
        ack: l.ack,
        sample,
        revision: a.claims.get(l.actor!)?.revision ?? 0,
        body,
      };
      l.replied = l.ack;
      l.sending = true;
      this.flush(l, frame)
        .catch((e) => {
          l.left = messageOf(e);
        })
        .finally(() => {
          l.sending = false;
        });
    }
  }
  // Serialize one transfer per connection. Skip intermediate snapshots if
  // a previous write is still queued. A slow guest never stalls another.
  private async flush(
    l: Link,
    frame: {
      serial: number;
      tick: number;
      ack: number;
      sample: number;
      revision: number;
      body: string;
    },
  ) {
    if (l.serial !== frame.serial) {
      l.serial = frame.serial;
      for (const id of l.sent) if (!this.scene.models.has(id)) l.sent.delete(id);
      const { body, model } = this.scene.forPlayer(l.actor!, l.known);
      if (model !== undefined) l.sent.add(model);
      await this.server.send(l.peer, "party.roster", { serial: l.serial, body });
    }
    if (this.closed || l.left) return;
    l.frames.sent(frame.sample, frame.tick, Profiler.now());
    await this.server.send(l.peer, "party.frame", frame);
    if (!l.transfer) {
      const next = [...this.scene.models].find(([id]) => !l.sent.has(id));
      if (!next) return;
      l.transfer = new Transfer(next[0], next[1].recipeText);
    }
    const sending = l.transfer;
    for (let i = 0; i < 2 && !this.closed && !l.left && l.transfer === sending; i++) {
      const piece = sending.next();
      if (!piece) break;
      await this.server.send(l.peer, "party.outfit", piece);
    }
  }
  remove(l: Link, reason = "Removed by host") {
    if (!this.links.delete(l.peer.id)) return;
    l.left = reason;
    this.cancel(l);
    this.game.party.leave(l.key);
    if (l.actor) this.game.room.forget(l.actor);
    if (l.peer.connected && !this.closed)
      this.server.disconnect(l.peer, reason.slice(0, 112)).catch(() => {});
  }
  close() {
    if (this.closed) return Promise.resolve();
    this.closed = true;
    this.events.length = 0;
    for (const l of this.links.values()) this.remove(l);
    return this.server.close();
  }
}
