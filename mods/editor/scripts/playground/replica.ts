import type { Game } from "./game.ts";
import type { Asset, Build } from "./closet.ts";
import type { Controls } from "./input.ts";
import { fromText, type Source } from "./wardrobe.ts";
import type { Data, Moment } from "./tape.ts";
import { Room, fallback } from "./room.ts";
import { Playback } from "./playback.ts";
import { type Hud, type Roster, readFrame, readRoster } from "./net-state.ts";
import { type Piece, Incoming } from "./outfit-stream.ts";
import { P, clamp, zero } from "./space.ts";
import { blend, type Lens } from "./camera.ts";
import { check } from "./rules.ts";

// A guest keeps its solo game alive, but hidden and paused. The replica has
// no command authority, event listeners, active motors, or physics steps.
export class Replica {
  readonly room: Room;
  readonly player: Playback;
  private incoming = new Incoming();
  private models = new Map<number, Asset>();
  private waiting = new Map<number, Source>();
  private props = new Map<string, string>();
  private modelJobs?: { model: number; job: Build };
  private serial = 0;
  private heard = 0;
  private age = 0;
  private previous?: Moment;
  private data?: Data;
  roster?: Roster;
  hud?: Hud;
  constructor(readonly game: Game) {
    this.room = new Room(game.room);
    this.room.show(true, false);
    this.player = new Playback(this.room);
  }
  get latest() {
    return this.data?.frames[0];
  }
  get remaining() {
    return (
      this.roster?.actors.filter((a) => {
        const actor = this.room.actors.get(a.id);
        return !actor || actor.asset !== this.models.get(a.model);
      }).length ?? 0
    );
  }
  get downloading() {
    return this.incoming.progress;
  }
  get progress() {
    return this.modelJobs?.job.label;
  }
  describe(
    serial: number,
    body: string,
    actor: string,
    offered: number | undefined,
    asset: Asset | undefined,
  ) {
    if (serial <= this.serial) return;
    const r = readRoster(body, this.room);
    const s = this.room;
    const need = new Set(r.actors.map((a) => a.model));
    const selected = new Set(r.props.map((p) => p.id));
    if (r.ownRevision !== undefined) {
      const own = r.actors.find((a) => a.id === actor);
      check(own, "Missing local character in roster");
      if (!this.models.has(own.model)) {
        check(
          asset &&
            offered === r.ownRevision &&
            asset.costume.model.links.length === own.bones!.length &&
            asset.costume.model.links.every((j, k) => j.name === own.bones![k]),
          "Shared character differs from your local rig",
        );
        this.models.set(own.model, s.assets.retain(asset));
        this.waiting.delete(own.model);
        if (this.modelJobs?.model === own.model) {
          this.modelJobs.job.cancelled = true;
          this.modelJobs = undefined;
        }
      }
    }
    if (r.stage !== s.stage.ref) s.setStage(s.mod.shelf.stages.get(r.stage) ?? fallback, false);
    s.env.lighting = r.lighting;
    for (const a of s.actors.values()) {
      const n = r.actors.find((x) => x.id === a.id);
      if (!n) s.forget(a.id);
      // A replacement may take many guest frames to bake. Keep rendering
      // the previous rig until the new asset is actually ready. Retargeting
      // ignores joints that aren't in both rigs.
      else if (this.models.get(n.model) === a.asset) a.name = n.name;
    }
    for (const id of this.props.keys())
      if (!selected.has(id)) {
        s.forget(id);
        this.props.delete(id);
      }
    for (const p of r.props) {
      const signature = JSON.stringify(p);
      if (this.props.get(p.id) === signature) continue;
      s.forget(p.id);
      const o = s.spawn(p.type, zero(), zero(), p.options, p.id);
      o.name = p.name;
      this.props.set(p.id, signature);
    }
    for (const [id, asset] of this.models)
      if (!need.has(id)) {
        this.models.delete(id);
        s.assets.release(asset);
      }
    for (const id of this.waiting.keys()) if (!need.has(id)) this.waiting.delete(id);
    if (this.modelJobs && !need.has(this.modelJobs.model)) {
      this.modelJobs.job.cancelled = true;
      this.modelJobs = undefined;
    }
    this.serial = serial;
    this.roster = r;
    this.previous = this.data = undefined;
    this.create();
  }
  private create() {
    for (const a of this.roster?.actors ?? []) {
      const model = this.models.get(a.model);
      if (!model) continue;
      const old = this.room.actors.get(a.id);
      if (old?.asset === model) continue;
      if (old) this.room.forget(a.id);
      const o = this.room.actor(model, undefined, a.id);
      o.name = a.name;
    }
  }
  piece(p: Piece) {
    const text = this.incoming.take(p);
    if (text && this.roster?.actors.some((a) => a.model === p.model) && !this.models.has(p.model)) {
      this.waiting.set(p.model, fromText("Shared character", text));
    }
  }
  step() {
    if (!this.modelJobs) {
      const work = this.waiting.entries().next().value;
      if (!work) return;
      const [model, source] = work;
      this.waiting.delete(model);
      const assets = this.room.assets;
      const job = assets.build(
        source,
        (asset) => {
          this.models.set(model, assets.retain(asset));
          this.create();
        },
        (e) => {
          throw e;
        },
      );
      this.modelJobs = { model, job };
    }
    if (this.modelJobs.job.next(8)) this.modelJobs = undefined;
  }
  sample(serial: number, body: string, actor: string) {
    check(serial === this.serial && this.roster, "Missing shared scene");
    const { data, hud } = readFrame(body, this.roster, actor);
    // Cues are repeated for a small window. Play each sequence number once,
    // including across roster changes and skipped snapshots.
    for (const cue of hud.sounds ?? [])
      if (cue.serial > this.heard) {
        this.heard = cue.serial;
        if (this.room.onscreen) this.game.extensions.cue(cue);
      }
    const earlier = this.latest;
    this.previous =
      earlier && P.length(P.minus(earlier.view.at, data.frames[0].view.at)) < 3
        ? earlier
        : undefined;
    this.age = 0;
    this.data = data;
    this.hud = hud;
  }
  render(i: Controls, fps: boolean, look: { yaw: number; pitch: number }) {
    const s = this.room,
      d = this.data,
      h = this.hud,
      b = this.latest;
    if (!d || !b || !h) return;
    const a = this.previous ?? b;
    const mix =
      a === b ? 1 : clamp(this.age / Math.max(1 / 120, Math.min(0.08, b.time - a.time)), 0, 1);
    this.age += i.dt;
    const view: Lens = blend(a.view, b.view, mix);
    // Predict only the mouse rotation not yet acknowledged by the server.
    // Locomotion, collisions, ragdolls and all interactions stay authoritative.
    view.yaw = b.view.yaw + look.yaw;
    view.pitch = clamp(b.view.pitch + look.pitch, -90, 90);
    view.fov = clamp((view.fov * s.prefs.values.viewFov) / h.fov, 8, 145);
    const r = this.player.draw({ a, b, mix, view }, d, fps, fps);
    s.render(i, fps ? view : undefined, false, r);
    this.game.effects.render(this.game.room, b);
  }
  show(on: boolean) {
    if (!on) {
      this.player.dispose();
      this.game.effects.hide();
    }
    this.room.show(on, false);
  }
  destroy() {
    if (this.modelJobs) this.modelJobs.job.cancelled = true;
    this.player.dispose();
    this.room.destroy();
    for (const asset of this.models.values()) this.room.assets.release(asset);
    this.models.clear();
    this.waiting.clear();
  }
}
