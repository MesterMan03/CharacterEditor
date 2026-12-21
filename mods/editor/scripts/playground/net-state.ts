import { collectReadouts, validReadouts, type Readings } from "./readouts.ts";
import { validAim, type Aim } from "./fps-placement.ts";
import { validStagger, type Stagger } from "./stagger.ts";
import type { WeaponCue } from "@mods/playground";
import { Mods } from "@whatever-engine/api";
import { modList } from "./mod-list.ts";
import { limbNames, type Limb } from "./limbs.ts";
import type { Game } from "./game.ts";
import type { Seat } from "./party.ts";
import type { Room } from "./room.ts";
import type { Asset } from "./closet.ts";
import type { PropState } from "./scene.ts";
import type { Lighting } from "./stage.ts";
import { bodyTypes } from "../character/catalog.ts";
import { check, key, number, jointKey, maxJoints } from "./rules.ts";
import { validateLighting, validateProp } from "./scene-format.ts";
import { pose, zero, clamp } from "./space.ts";
import { width, blank, capture, type Channel } from "./tape.ts";
import { type Reference, reference, checkReference, differences, expand } from "./motion-wire.ts";
import { storeTake, readTake, type Reel } from "./tape-file.ts";

export type Member = Channel & { model: number; player?: number };
export type Part = Pick<PropState, "id" | "type" | "options" | "name">;
export type Roster = {
  initial: Reference;
  ownRevision?: number;
  stage: string;
  lighting: Lighting;
  actors: Member[];
  props: Part[];
};
export type Ask = { id: number; seconds: number; carrier: string; rider: string; preset?: string };
export type Hud = {
  readings?: Readings;
  held?: string;
  interaction?: string;
  aim?: Aim;
  status: string;
  fov: number;
  paused: boolean;
  tools: boolean;
  hurt: Limb[];
  stagger?: Stagger;
  request?: Ask;
  hit?: string;
  sounds?: (WeaponCue & { serial: number })[];
  gun?: { ref: string; rounds: number; loading: number; zoom: number };
};
type Snapshot = { frame: Omit<Reel["frames"][number], "rows"> & { changes: number[][] }; hud: Hud };
const title = (s: string) => s.trim().slice(0, 120) || "Untitled";
const validTitle = (s: string) => typeof s === "string" && s.length > 0 && s.length <= 160;
const natural = (x: number) => Number.isSafeInteger(x) && x >= 0;
export function manifest(room: Room) {
  return modList(Mods.all(), room.mod.disabled);
}
// This catches mismatched enabled packs and weapon slot order on direct
// connections. Recipes are data and only refer to already installed code.
export function catalog(room: Room) {
  const m = room.mod;
  const descriptor = JSON.stringify([
    1,
    [...m.packs.keys()].filter((k) => !m.disabled.has(k)).sort(),
    [...bodyTypes.keys()].sort(),
    [...m.shelf.weapons.keys()],
    [...m.shelf.props.values()]
      .filter((d) => d.model)
      .map((d) => d.ref)
      .sort(),
  ]);
  check(descriptor.length <= 4000, "Too many packs for multiplayer");
  return descriptor;
}

export class SceneStream {
  private ids = new WeakMap<Asset, number>();
  private next = 0;
  models = new Map<number, Asset>();
  text = "";
  serial = 0;
  private refresh = 0;
  private channels = new Map<string, Channel>();
  private stamp = 0;
  private roster?: Roster;
  private structure = "";
  private indexes = new Map<string, number>();
  constructor(readonly game: Game) {}
  // A return visit can reuse only this recipient's own accepted upload.
  // Never infer identity from the character's name or a client's model ID.
  forPlayer(id: string, known?: { asset: Asset; revision: number }) {
    const player = this.roster?.actors.find((a) => a.id === id);
    if (!known || !player || this.models.get(player.model) !== known.asset)
      return { body: this.text };
    return {
      body: JSON.stringify({ ...this.roster, ownRevision: known.revision }),
      model: player.model,
    };
  }
  private describe() {
    const game = this.game,
      s = game.room;
    const actors: Member[] = [],
      props: Part[] = [];
    const models = new Map<number, Asset>();
    const seats = new Map([...game.party.seats.values()].map((t) => [t.play.actor?.id, t.index]));
    for (const a of s.actors.values()) {
      let model = this.ids.get(a.asset);
      if (!model) {
        model = ++this.next;
        this.ids.set(a.asset, model);
      }
      models.set(model, a.asset);
      actors.push({
        id: a.id,
        name: title(a.name),
        model,
        player: seats.get(a.id) ?? (s.player === a ? 1 : undefined),
        bones: [...a.fit.list],
        ground: a.shape.ground,
      });
    }
    for (const p of s.props.values()) {
      // Power is a frame flag. Switching a light must not resend a scene.
      props.push({
        id: p.id,
        name: title(p.name),
        type: p.type,
        options: { ...p.options(), on: false },
      });
    }
    const roster: Roster = {
      initial: [],
      stage: s.stage.ref,
      lighting: s.env.lighting,
      actors,
      props,
    };
    const text = JSON.stringify(roster);
    if (text === this.structure) return;
    this.structure = text;
    this.roster = roster;
    this.serial++;
    this.models = models;
    this.channels = new Map([...actors, ...props].map((c) => [c.id, c]));
  }
  capture(dt: number) {
    const s = this.game.room;
    this.stamp += dt;
    this.refresh -= dt;
    if (
      this.refresh <= 0 ||
      this.channels.size !== s.objects.size ||
      [...s.objects.keys()].some((id) => !this.channels.has(id)) ||
      [...s.actors.values()].some(
        (a) => this.ids.get(a.asset) !== (this.channels.get(a.id) as Member)?.model,
      )
    ) {
      this.describe();
      this.refresh = 0.16;
    }
    const data = blank(30);
    data.channels = this.channels;
    capture(data, s, this.stamp, false);
    const { rows, ...frame } = storeTake(data).frames[0];
    const roster = this.roster!;
    if (!roster.initial.length) {
      roster.initial = reference(rows);
      this.indexes = new Map(roster.initial.map(([id], index) => [id, index]));
      this.text = JSON.stringify(roster);
    }
    frame.tracers = frame.tracers.slice(-192);
    frame.flashes = frame.flashes.slice(-48);
    return { ...frame, changes: differences(roster.initial, rows, this.indexes) };
  }
  frame(frame: Snapshot["frame"], seat: Seat, tools: boolean, aim?: Aim) {
    const game = this.game,
      s = game.room,
      a = seat.play.actor!,
      v = seat.view!,
      g = s.weapons.get(a.id);
    const ask = game.party.pending;
    const request = ask?.waiting.has(seat.peer)
      ? {
          id: ask.id,
          carrier: ask.carrier,
          rider: ask.rider,
          preset: ask.preset,
          seconds: ask.seconds,
        }
      : undefined;
    const feedback = s.weapons.feedback;
    const hud: Hud = {
      readings: collectReadouts(s),
      held: seat.play.grab.current ? title(seat.play.grab.current.object.name) : undefined,
      interaction: seat.play.interaction ? title(seat.play.interaction) : undefined,
      aim,
      request,
      sounds: s.sounds.length ? s.sounds.map(({ serial, cue }) => ({ serial, ...cue })) : undefined,
      tools,
      status: title(a.status),
      paused: s.paused,
      fov: s.prefs.values.viewFov,
      stagger: a.stagger,
      hurt: a.limbs.states.size
        ? a.limbs
            .save()
            .filter((d) => d.remaining > 0)
            .map((d) => d.limb)
        : [],
      gun: g
        ? { ref: g.ref, rounds: g.rounds, loading: Math.max(0, g.loading), zoom: g.zoom }
        : undefined,
      hit:
        feedback && feedback.shooter === a.id && feedback.marker > 0
          ? title(
              feedback.name +
                "  ·  " +
                feedback.label +
                (feedback.down ? "  ·  Down" : feedback.disabled ? " disabled" : ""),
            )
          : undefined,
    };
    const scope = (s.weapons.weapon(a.id)?.zoom ?? 1) > 2.25 && (g?.zoom ?? 0) > 0.36;
    const snapshot: Snapshot = {
      hud,
      frame: {
        ...frame,
        player: a.id,
        limb: a.motion.limb() || a.heldLimb || undefined,
        view: { ...v, pitch: clamp(v.pitch, -90, 90) },
        gear: frame.gear.map((t) => (t.id === a.id ? { ...t, scope } : t)),
      },
    };
    return JSON.stringify(snapshot);
  }
}
function rosterChannels(r: Roster): Channel[] {
  return [...r.actors, ...r.props.map((p) => ({ id: p.id, name: p.name }))];
}
export function readRoster(text: string, room: Room) {
  const r = JSON.parse(text) as Roster;
  check(
    r &&
      (r.ownRevision === undefined || natural(r.ownRevision)) &&
      key(r.stage) &&
      (r.stage === "studio" || room.mod.shelf.stages.has(r.stage)) &&
      Array.isArray(r.actors) &&
      r.actors.length > 0 &&
      r.actors.length <= 27 &&
      Array.isArray(r.props) &&
      r.props.length <= 1024,
    "Unsupported shared scene",
  );
  validateLighting(r.lighting);
  const known = new Set<string>();
  for (const a of r.actors) {
    check(
      key(a.id) &&
        !known.has(a.id) &&
        validTitle(a.name) &&
        natural(a.model) &&
        a.model > 0 &&
        (a.player === undefined || (natural(a.player) && number(a.player, 1, 4))) &&
        Array.isArray(a.bones) &&
        a.bones.length <= maxJoints &&
        a.bones.includes("hips") &&
        a.bones.every(jointKey) &&
        new Set(a.bones).size === a.bones.length &&
        number(a.ground, -10, 10),
      "Invalid shared character",
    );
    known.add(a.id);
  }
  for (const p of r.props) {
    check(!known.has(p.id) && room.mod.shelf.props.has(p.type), "Missing or duplicate shared prop");
    validateProp({
      id: p.id,
      type: p.type,
      name: p.name,
      options: p.options,
      visible: true,
      root: pose(),
      angular: zero(),
      velocity: zero(),
      nextThink: 0,
      cooldown: 0,
    });
    known.add(p.id);
  }
  checkReference(r.initial, new Map(rosterChannels(r).map((item) => [item.id, width(item)])));
  return r;
}
export function readFrame(text: string, r: Roster, actor: string) {
  const v = JSON.parse(text) as Snapshot;
  const h = v.hud,
    q = h.request,
    g = h.gun;
  check(
    v.frame?.player === actor &&
      validTitle(h.status) &&
      (h.readings === undefined || validReadouts(h.readings)) &&
      (h.held === undefined || validTitle(h.held)) &&
      (h.interaction === undefined || validTitle(h.interaction)) &&
      (h.aim === undefined || validAim(h.aim)) &&
      typeof h.paused === "boolean" &&
      typeof h.tools === "boolean" &&
      number(h.fov, 8, 145) &&
      (h.stagger === undefined || validStagger(h.stagger)) &&
      Array.isArray(h.hurt) &&
      h.hurt.length <= limbNames.length &&
      h.hurt.every((k) => limbNames.includes(k)) &&
      (!h.hit || validTitle(h.hit)),
    "Invalid player state",
  );
  if (h.sounds !== undefined) {
    check(
      Array.isArray(h.sounds) &&
        h.sounds.length <= 12 &&
        h.sounds.every(
          (v) =>
            v &&
            natural(v.serial) &&
            key(v.weapon) &&
            ["shot", "reload", "detonate"].includes(v.kind) &&
            (v.shooter === undefined || key(v.shooter)),
        ),
      "Invalid weapon cue",
    );
  }
  if (q)
    check(
      natural(q.id) &&
        key(q.carrier) &&
        key(q.rider) &&
        (q.preset === undefined || key(q.preset)) &&
        number(q.seconds, 0, 20),
      "Invalid mounting request",
    );
  if (g)
    check(
      key(g.ref) && natural(g.rounds) && number(g.loading, 0, 600) && number(g.zoom, 0, 1.001),
      "Invalid equipment",
    );
  const channels = rosterChannels(r);
  const { changes, ...frame } = v.frame;
  const rows = expand(r.initial, changes);
  const data = readTake({ channels, frames: [{ ...frame, rows }], fps: 30, cues: [] }, true);
  return { data, hud: h };
}
