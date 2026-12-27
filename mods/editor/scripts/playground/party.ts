import { type GamepadSnapshot } from "@whatever-engine/api";
import { ControlStream, pad, type ControlPacket } from "./drive.ts";
import { type Game } from "./game.ts";
import { Play } from "./play.ts";
import { type Actor } from "./actor.ts";
import { type Controls } from "./input.ts";
import { type UI, short, bar } from "./ui.ts";
import { Guides } from "./guides.ts";
import { type Lens, lens, rotateView } from "./camera.ts";
import { type Point3, P, ease, rad, zero } from "./space.ts";
import { check } from "./rules.ts";

export type Seat = {
  index: number;
  peer: string;
  device?: string;
  play: Play;
  stream: ControlStream;
  view?: Lens;
};
type Proposal = {
  id: number;
  carrier: string;
  rider: string;
  preset?: string;
  signature: string;
  commit: () => void;
  waiting: Set<string>;
  approved: Set<string>;
  seconds: number;
};
const colors = ["#cfbcff", "#77ead7", "#ffc279", "#fb96c4"];
export class Party {
  readonly seats = new Map<string, Seat>();
  open = false;
  group = true;
  together = false;
  labels = true;
  prefer = "";
  pending?: Proposal;
  private lease = 0;
  private nonce = 0;
  private frame?: Lens;
  private s;
  constructor(readonly game: Game) {
    this.s = game.room;
    this.s.requestMount = (carrier, rider, fn) =>
      this.propose(this.s.authority.host, carrier, rider, fn);
  }
  // An invitation comes from the session host. Never accept peer IDs,
  // assignments or a replacement lease from a control frame.
  invite(peer: string, actor: Actor, device?: string) {
    const s = this.s;
    check(
      this.seats.size < 3 && peer !== s.authority.host && !this.seats.has(peer),
      "No free player slot",
    );
    check(s.actors.get(actor.id) === actor, "Choose a live character");
    check(
      !device || ![...this.seats.values()].some((t) => t.device === device),
      "Controller in use",
    );
    const index = [2, 3, 4].find((n) => ![...this.seats.values()].some((t) => t.index === n))!;
    const play = new Play(s, peer, index - 1);
    play.take(actor);
    const seat: Seat = {
      peer,
      index,
      device,
      play,
      stream: new ControlStream(s.authority, peer, actor.id, ++this.lease),
    };
    this.seats.set(peer, seat);
    s.report("P" + index + "  ·  " + actor.name + " joined");
    return seat;
  }
  receive(peer: string, packet: ControlPacket) {
    const seat = this.seats.get(peer);
    check(seat && !seat.device, "No input channel for this player");
    seat.stream.receive(peer, packet);
  }
  leave(peer: string) {
    const seat = this.seats.get(peer);
    if (!seat) return;
    const p = this.pending;
    if (p && (p.waiting.has(peer) || p.approved.has(peer))) this.pending = undefined;
    this.s.disconnect(peer);
    seat.play.release();
    this.seats.delete(peer);
    if (!this.seats.size) this.frame = undefined;
    this.s.report("P" + seat.index + " left the party");
  }
  close() {
    this.open = false;
    this.pending = undefined;
    for (const k of this.seats.keys()) this.leave(k);
  }
  available() {
    const a = this.s.authority;
    return [...this.s.actors.values()].filter((o) => {
      const c = a.claims.get(o.id);
      return c && !c.controller && c.owner === a.host && !o.riding;
    });
  }
  private join(p: GamepadSnapshot, i: Controls) {
    const s = this.s;
    if (this.seats.size >= 3) return s.report("All four player slots are in use");
    const free = this.available();
    // Reserve an unclaimed character for the keyboard player. Copies
    // reuse the baked appearance while each rig, weapon and body is private.
    const ref = s.subject ?? s.actors.values().next().value;
    check(ref, "Add a character first");
    let actor = free.find((a) => a.id === this.prefer);
    if (!actor) actor = free.find((a) => s.player || a !== ref);
    if (!actor) {
      const selected = s.selected;
      actor = this.game.add(ref.asset, ref.name + " " + (this.seats.size + 2), i);
      if (selected) s.choose(selected);
    }
    this.prefer = "";
    this.invite("pad-" + (this.lease + 1), actor, p.id);
  }
  private signature(a: string, b: string) {
    return JSON.stringify(
      [a, b].map((id) => {
        const c = this.s.authority.claims.get(id);
        return c && [id, c.controller ?? c.owner, c.revision ?? 0];
      }),
    );
  }
  propose(initiator: string, carrier: string, rider: string, commit: () => void, preset?: string) {
    const a = this.s.authority;
    check(!this.pending, "Another mount request is pending");
    check(carrier !== rider, "Choose another character");
    const remote = initiator !== a.host;
    if (remote) {
      const by = this.seats.get(initiator)?.play.actor?.id;
      check(by && (carrier === by || rider === by), "Choose your own character");
    }
    const waiting = new Set<string>();
    for (const id of [carrier, rider]) {
      const c = a.claims.get(id);
      check(c, "Participant left");
      const peer = c.controller ?? c.owner;
      if (peer !== initiator) waiting.add(peer);
    }
    if (!waiting.size) return commit();
    for (const peer of waiting)
      check(peer === a.host || this.seats.has(peer), "Player unavailable");
    this.pending = {
      id: ++this.nonce,
      carrier,
      rider,
      signature: this.signature(carrier, rider),
      waiting,
      preset,
      approved: new Set(remote ? [initiator] : []),
      commit,
      seconds: 15,
    };
    const d = this.game.tools.mount;
    if (!remote && d && this.game.tools.page === "Mount") {
      d.preview = true;
      d.frame(this.game.tools.width);
    }
  }
  answer(peer: string, id: number, accept: boolean) {
    const p = this.pending;
    check(
      p &&
        p.id === id &&
        p.waiting.has(peer) &&
        (peer === this.s.authority.host || this.seats.has(peer)),
      "No matching mount request",
    );
    if (!accept) {
      this.pending = undefined;
      this.s.report("Mount declined");
      return;
    }
    check(
      p.seconds > 0 && this.signature(p.carrier, p.rider) === p.signature,
      "Mount request expired",
    );
    p.waiting.delete(peer);
    p.approved.add(peer);
    if (p.waiting.size) return;
    this.pending = undefined;
    const a = this.s.authority;
    try {
      for (const who of p.approved) a.allowMount(who, p.carrier, p.rider, true);
      p.commit();
    } finally {
      for (const who of p.approved) a.allowMount(who, p.carrier, p.rider, false);
    }
  }
  step(i: Controls, dt: number, background = false) {
    const s = this.s,
      q = this.pending;
    if (q && ((q.seconds -= i.dt) <= 0 || this.signature(q.carrier, q.rider) !== q.signature)) {
      this.pending = undefined;
      s.report("Mount request expired");
    }
    if (this.open && i.focused && !background)
      for (const p of i.pads) {
        if (p.wasPressed("start") && ![...this.seats.values()].some((t) => t.device === p.id)) {
          try {
            this.join(p, i);
          } catch (e) {
            s.report(String(e));
          }
        }
      }
    if (!this.seats.size) return;
    for (const [peer, t] of this.seats) {
      const a = t.play.actor,
        device = t.device;
      const p = device ? i.pads.find((p) => p.id === device) : undefined;
      if (
        !a ||
        s.authority.claims.get(a.id)?.controller !== peer ||
        (device && (!p || (i.focused && !i.padCapture && p.wasPressed("select"))))
      ) {
        this.leave(peer);
        continue;
      }
      try {
        if (p) {
          const q = this.pending;
          const asked = q?.waiting.has(peer);
          if (
            q &&
            asked &&
            i.focused &&
            !background &&
            (p.wasPressed("north") || p.wasPressed("east"))
          )
            this.answer(peer, q.id, !p.wasPressed("east"));
          const drive = pad(
            p,
            i.dt,
            s.prefs.values,
            t.play.belt.selected,
            9,
            !i.focused || !!asked || i.padCapture,
            s.prefs.padKeys,
          );
          t.stream.receive(peer, t.stream.packet(drive));
        }
        const drive = t.stream.drain(i.dt);
        if (p) t.play.local(drive, dt);
        else t.play.drive(drive, dt);
      } catch (e) {
        t.stream.reset();
        s.report(String(e));
      }
    }
  }
  solve(dt: number) {
    for (const t of this.seats.values()) t.view = t.play.view(dt);
  }
  viewFor = (id: string) => {
    const peer = this.s.authority.claims.get(id)?.controller;
    return peer ? this.seats.get(peer)?.view : undefined;
  };
  get framing() {
    return !!this.frame;
  }
  free() {
    if (!this.frame) return;
    this.s.cameras.detach();
    this.frame = undefined;
    this.group = false;
  }
  overview(dt: number, first?: Lens) {
    const g = this.game,
      c = this.s.cameras,
      b = g.tools;
    if (
      !this.group ||
      !this.seats.size ||
      (this.game.net.host && ![...this.seats.values()].some((t) => t.device)) ||
      (first
        ? !this.together
        : !!(b.flying || c.path || c.current || c.follow || b.page === "Mount"))
    ) {
      this.frame = undefined;
      return;
    }
    const actors = [...this.seats.values()].map((t) => t.play.actor).filter((a): a is Actor => !!a);
    const main = this.s.player ?? this.s.subject;
    if (main && !actors.includes(main)) actors.push(main);
    if (!actors.length) return;
    const target = P.scale(
      actors.reduce((sum, a) => P.plus(sum, a.center), zero()),
      1 / actors.length,
    );
    const camera = lens(target, 0, -18, 54);
    const rot = rotateView(camera),
      sidebar = first ? 0 : b.width;
    const focal = 360 / c.fit / Math.tan(camera.fov * rad * 0.5);
    let d = 2.7;
    for (const a of actors) {
      const q = P.rotate(P.inverse(rot), P.minus(a.center, target));
      d = Math.max(
        d,
        q[2] +
          focal *
            Math.max(
              (Math.abs(q[1]) + a.shape.height * 0.74) / 271,
              (Math.abs(q[0]) + a.shape.radius * 1.6) / Math.max(110, (c.width - sidebar) * 0.43),
            ),
      );
    }
    const offset: Point3 = [(-sidebar * 0.5 * d) / focal, 0, d];
    camera.at = P.plus(target, P.rotate(rot, offset));
    if (this.frame) camera.at = P.lerp(this.frame.at, camera.at, ease(7, dt));
    return (this.frame = camera);
  }
  draw(ui: UI, first?: Lens) {
    if (!this.seats.size) return;
    const s = this.s,
      sidebar = this.game.play.active ? 0 : this.game.tools.width;
    const g = new Guides(ui, s.cameras, sidebar);
    if (this.labels && !this.game.tools.mount?.preview) {
      const mark = (a: Actor, n: number, view?: Lens) => {
        const slot = s.weapons.get(a.id);
        const belt =
          n === 1
            ? this.game.play.belt
            : [...this.seats.values()].find((t) => t.device && t.index === n)?.play.belt;
        const info = slot
          ? slot.loading > 0
            ? "Reloading"
            : s.weapons.weapon(a.id)?.name + "  " + slot.rounds
          : belt?.tool
            ? belt.selected + "   " + belt.tool.name
            : a.name;
        g.label(
          P.plus(a.fit.eye(), [0, 0.22, 0]),
          this.game.net.voice.label(n) + "  ·  " + info,
          colors[n - 1],
          -12,
        );
        if (!view || (!slot && !belt?.pointing)) return;
        const direction = P.rotate(rotateView(view), [0, 0, -1]);
        const hit = s.pick({ origin: view.at, direction }, 25, a.id);
        g.dot(hit.at, colors[n - 1], 4, true);
      };
      for (const t of this.seats.values())
        if (t.play.actor) mark(t.play.actor, t.index, t.device ? t.view : undefined);
      if (this.frame && s.player) mark(s.player, 1, first);
    }
    const q = this.pending;
    if (q) {
      const title =
        [...q.waiting].map((w) => "P" + (this.seats.get(w)?.index ?? 1)).join(" + ") +
        "   ·   " +
        s.actors.get(q.rider)?.name +
        " on " +
        s.actors.get(q.carrier)?.name +
        (q.preset ? "   ·   " + (s.mod.shelf.mounts.get(q.preset)?.name ?? "") : "");
      const x = (ui.width + sidebar) * 0.5,
        w = Math.min(ui.width - sidebar - 20, 410);
      g.w.box(x - w / 2, 67, w, 60, bar, 10, 0, 0.98);
      g.w.text(short(title, w - 22, 14, true), x, 85, 14, "#fff2dc", true, 0.5);
      g.w.text(
        (q.waiting.has(s.authority.host)
          ? "Enter   Accept    /    Backspace   Decline     ·     "
          : [...q.waiting].some((k) => this.seats.get(k)?.device)
            ? "Y  Accept    /    B  Decline     ·     "
            : "Waiting for approval    ·    ") +
          Math.ceil(q.seconds) +
          " s",
        x,
        109,
        13,
        colors[0],
        true,
        0.5,
      );
    }
  }
}
