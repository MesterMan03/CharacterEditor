import { Voice } from "@whatever-engine/api";
import { propLayer, type Actor } from "./actor.ts";
import { rotateView } from "./camera.ts";
import type { Guest } from "./guest.ts";
import type { Controls } from "./input.ts";
import type { Listen } from "./listen.ts";
import type { Replica } from "./replica.ts";
import type { Room } from "./room.ts";
import { P, right, zero, type Point3 } from "./space.ts";
import { cyan, honey, rose, short, type List, type UI } from "./ui.ts";

const ranges = { Whisper: 3, Normal: 15, Shout: 35 };
type Player = { seat: number; actor: Actor; peer?: string; position: Point3 };
type Mix = { id: string; muted: boolean; volume: number };

export class ProximityVoice {
  private status?: Voice.Status;
  get state() {
    return this.status;
  }
  private enabled = true;
  private microphone = false;
  private handsFree = false;
  private test = 0;
  private volume = 80;
  private mode: keyof typeof ranges = "Normal";
  private players: Player[] = [];
  private local = 0;
  private mix = new Map<number, Mix>();
  private error = "";

  reset() {
    for (const p of this.players) p.actor.speech = 0;
    this.players = [];
    this.mix.clear();
    this.status = undefined;
    this.test = this.local = 0;
    this.handsFree = this.microphone = false;
    this.error = "";
  }

  host(host: Listen, i: Controls, visible: boolean) {
    const g = host.game,
      room = g.room,
      players: Player[] = [];
    const me = room.player;
    if (me) players.push({ seat: 1, actor: me, position: me.fit.eye() });
    for (const link of host.links.values()) {
      const actor = link.seat?.play.actor;
      if (link.seat && actor && !link.left && link.peer.connected && link.actor === actor.id)
        players.push({
          seat: link.seat.index,
          actor,
          peer: link.peer.id,
          position: actor.fit.eye(),
        });
    }
    this.update(
      room,
      players,
      1,
      i,
      visible,
      visible && g.play.active && !g.inventory.open && !g.tools.wheel,
    );
  }

  guest(guest: Guest, replica: Replica, i: Controls, visible: boolean) {
    const players: Player[] = [];
    for (const member of replica.roster?.actors ?? []) {
      const actor = replica.room.actors.get(member.id);
      if (member.player && actor?.preview && replica.player.sample.actors.has(member.id))
        players.push({ seat: member.player, actor, position: actor.preview.eye() });
    }
    this.update(
      replica.room,
      players,
      guest.index,
      i,
      visible,
      visible && !guest.menu && !guest.inventory.open && !guest.game.tools.dialogs.visible,
    );
  }

  private update(
    room: Room,
    players: Player[],
    local: number,
    i: Controls,
    visible: boolean,
    playing: boolean,
  ) {
    const me = players.find((p) => p.seat === local);
    for (const old of this.players) {
      if (!players.some((p) => p.actor === old.actor)) old.actor.speech = 0;
      if (old.seat !== 1 && !players.some((p) => p.seat === old.seat)) this.mix.delete(old.seat);
    }
    this.players = players;
    this.local = local;
    if (!i.focused || !visible || !this.enabled) this.test = 0;
    const monitor = this.test > 0;
    this.test = Math.max(0, this.test - i.dt);
    const transmit =
      !!me &&
      this.enabled &&
      this.microphone &&
      playing &&
      i.focused &&
      !monitor &&
      (this.handsFree || i.down("talk"));
    try {
      const seats: Voice.Seat[] = players.map(({ seat, peer, position, actor }) => {
        // P1 can release and possess a different character in the same lobby.
        const id = seat === 1 ? "host" : (peer ?? actor.id);
        let mix = this.mix.get(seat);
        if (!mix || mix.id !== id) {
          mix = { id, muted: false, volume: 100 };
          this.mix.set(seat, mix);
        }
        let muffled = false;
        if (me && seat !== local && this.enabled && !mix.muted && visible) {
          const delta = P.minus(position, me.position);
          const length = P.length(delta);
          if (length > 0.1 && length < ranges.Shout) {
            muffled = !!room.physics.castRay(me.position, P.scale(delta, 1 / length), {
              groups: { memberships: 0xffffffff, filter: propLayer },
              maxDistance: length - 0.05,
            });
          }
        }
        return { seat, peer, position, volume: !me || mix.muted ? 0 : mix.volume / 100, muffled };
      });
      // Allow the host to check their microphone before possessing a body.
      if (monitor && !me) seats.push({ seat: local, position: zero(), volume: 1, muffled: false });
      const result = Voice.update({
        seats,
        local,
        right: P.rotate(rotateView(room.cameras.active), right),
        near: 2,
        range: ranges[this.mode],
        maxRange: ranges.Shout,
        volume: this.enabled && visible && (me || monitor) ? this.volume / 100 : 0,
        transmit,
        monitor,
      });
      this.status = result;
      this.error = result.failed ? "Steam could not start the microphone." : "";
      if (result.granted === false || result.failed) {
        this.microphone = false;
        this.test = 0;
      }
    } catch (e) {
      this.status = undefined;
      this.microphone = false;
      this.test = 0;
      this.error = String(e);
    }
    for (const p of players) {
      const level = this.status?.levels[p.seat] ?? 0;
      const speed = level > p.actor.speech ? 32 : 14;
      p.actor.speech += (level - p.actor.speech) * (1 - Math.exp(-speed * i.dt));
    }
  }

  label(seat: number) {
    return "P" + seat + ((this.status?.levels[seat] ?? 0) > 0.04 ? "  ·  Speaking" : "");
  }

  badge(ui: UI) {
    const s = this.status;
    if (s?.monitoring || s?.transmitting)
      ui.badge(
        ui.width / 2 - 60,
        56,
        s.monitoring ? "Mic test · Local" : "Mic on · " + this.mode,
        s.monitoring ? honey : cyan,
      );
  }

  settings(l: List) {
    const s = this.status;
    l.rule();
    l.header("Proximity voice", s?.monitoring ? "Testing" : s?.transmitting ? "Live" : "Steam");
    if (this.error) l.note(this.error, rose);
    if (!s?.available) {
      if (!this.error) l.note("Steam Voice unavailable");
      return;
    }
    l.toggle("Voice chat", this.enabled, (on) => {
      this.enabled = on;
      this.microphone = false;
      this.test = 0;
    });
    if (!this.enabled) return;
    if (!this.players.some((p) => p.seat === this.local))
      l.note(
        "Press " +
          l.ui.input.label("possess") +
          " to control a character and join the conversation.",
      );
    if (!s.granted) {
      l.note(
        s.granted === false
          ? "Microphone denied. You can still listen."
          : "Mic off. The host relays voice to nearby players.",
      );
      l.button(
        s.pending ? "Waiting for permission…" : "Enable microphone",
        s.pending
          ? null
          : () => {
              try {
                Voice.requestMicrophone();
                this.microphone = true;
              } catch (e) {
                this.error = String(e);
              }
            },
        "accent",
      );
    } else {
      l.toggle("Microphone", this.microphone, (on) => {
        this.microphone = on;
        this.test = 0;
      });
      if (this.microphone) {
        l.row([
          [
            "Hold " + l.ui.input.label("talk"),
            () => (this.handsFree = false),
            this.handsFree ? "" : "on",
          ],
          ["Open mic", () => (this.handsFree = true), this.handsFree ? "on" : ""],
        ]);
        l.select(
          "Range",
          Object.keys(ranges) as (keyof typeof ranges)[],
          this.mode,
          (v) => (this.mode = v),
          (v) => v + " · " + ranges[v] + " m",
        );
        l.button(
          this.test > 0 ? "Stop test · " + Math.ceil(this.test) + " s" : "Test microphone · 5 s",
          () => (this.test = this.test > 0 ? 0 : 5),
        );
        if (this.test) l.note("Local playback only. Use headphones.", honey);
      }
    }
    l.slider("Voice volume", this.volume, 0, 100, 1, (v) => (this.volume = v), "%");
    for (const p of this.players) {
      const mix = this.mix.get(p.seat);
      if (!mix || p.seat === this.local) continue;
      l.toggle(
        "Mute " + short(p.actor.name, 145) + " · P" + p.seat,
        mix.muted,
        (v) => (mix.muted = v),
      );
      if (!mix.muted)
        l.slider(this.label(p.seat), mix.volume, 0, 150, 5, (v) => (mix.volume = v), "%");
    }
  }
}
