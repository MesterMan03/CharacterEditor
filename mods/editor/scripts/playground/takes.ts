import { nameFor } from "./keymap.ts";
import type { Event } from "@mods/playground";
import { type Game } from "./game.ts";
import { type UI, rose, ink, bar } from "./ui.ts";
import { Review, timestamp } from "./review.ts";
import {
  blank,
  capture,
  trim,
  duration,
  span,
  sampleAt,
  performanceClip,
  maxBytes,
  type Data,
} from "./tape.ts";
import { hold, restorePose } from "./pose-data.ts";
import { check } from "./rules.ts";
import type { Actor } from "./actor.ts";

export class Takes {
  rolling = blank(20);
  saved?: Data;
  recording?: Data;
  review?: Review;
  inPoint = 0;
  outPoint = 0;
  cursor = 0;
  source = "";
  name = "Take 1";
  rate = 30;
  limit = 60;
  private clock = 0;
  private serial = 0;
  private next = 0;
  private resume = false;
  private fly = false;
  private pending: string[] = [];
  constructor(readonly game: Game) {
    game.room.observe = (e) => this.note(e);
  }
  get s() {
    return this.game.room;
  }
  private note(e: Event) {
    if (this.review || this.pending.length > 8 || this.s.staging) return;
    switch (e.kind) {
      case "marker":
      case "camera":
        this.pending.push(e.name);
        break;
      case "shot":
        if (!this.pending.includes("Shot")) this.pending.push("Shot");
        break;
      case "limb":
        this.pending.push(e.limb + " disabled");
        break;
      case "ragdoll":
      case "recover":
      case "mount":
      case "unmount":
      case "appearance":
        this.pending.push(e.kind);
        break;
    }
  }
  record() {
    if (this.recording) {
      this.stop();
      return;
    }
    const data = blank(this.rate);
    this.recording = data;
    this.rolling = blank(20);
    this.pending = [];
    this.clock = this.next = 0;
    this.s.report("Recording   ·   " + this.gameKey("record") + " to finish");
  }
  private gameKey(k: "record" | "replay") {
    return nameFor(this.s.prefs.keys, k);
  }
  private stop() {
    const data = this.recording;
    if (!data) return;
    this.recording = undefined;
    this.pending = [];
    this.clock = this.next = 0;
    if (duration(data) < 0.05) {
      this.s.report("Too short to record");
      return;
    }
    this.select(data, "Take " + ++this.serial);
    this.s.report(
      "Recorded " + timestamp(this.outPoint) + "   ·   " + this.gameKey("replay") + " to review",
    );
  }
  select(data: Data, name: string) {
    this.saved = data;
    this.name = name;
    this.source = [...data.channels.values()].find((c) => c.bones)?.id ?? "";
    this.cursor = this.inPoint = 0;
    this.outPoint = duration(data);
  }
  instant() {
    const r = this.rolling;
    check(duration(r) > 0.05, "No recent footage yet");
    this.select(r, "Replay " + ++this.serial);
    this.rolling = blank(20);
    this.pending = [];
    this.clock = this.next = 0;
  }
  mark(name: string) {
    const data = this.recording ?? this.saved;
    if (!data?.frames.length) return;
    check(data.cues.length < 1024, "Cue limit reached");
    data.cues.push({
      name: name.slice(0, 96),
      time: this.recording ? data.frames.at(-1)!.time : data.frames[0].time + this.cursor,
    });
    data.cues.sort((a, b) => a.time - b.time);
  }
  sample(dt: number, own: boolean) {
    const data = this.recording ?? this.rolling;
    if (!this.recording && !this.s.prefs.values.instant) {
      if (data.frames.length) this.rolling = blank(20);
      this.pending.length = 0;
      return;
    }
    if (dt <= 0) return;
    this.clock += dt;
    if (this.clock < this.next) return;
    this.next = Math.max(this.clock + 0.00001, this.next + 1 / data.fps);
    capture(data, this.s, this.clock, own);
    for (const name of this.pending) {
      if (data.cues.length >= 1024) break;
      data.cues.push({ name: name.slice(0, 96), time: this.clock });
    }
    this.pending.length = 0;
    if (this.recording) {
      if (
        duration(data) >= this.limit ||
        data.frames.length >= 7200 ||
        data.bytes >= maxBytes * 0.95
      )
        this.stop();
    } else trim(data, this.s.prefs.values.replayTime, maxBytes / 2);
  }
  badge(ui: UI) {
    const data = this.recording;
    if (!data) return;
    const { w, input: i, width } = ui;
    const x = width - 174;
    w.box(x, 111, 156, 33, bar, 9, 0, 0.91);
    w.ring(x + 15, 127, 4, 4, rose);
    w.text(
      timestamp(duration(data)) + "    " + i.label("record") + "   Stop",
      x + 27,
      127,
      12,
      ink,
      true,
    );
  }
  watch(recent = false, resume = false) {
    if (this.recording) this.stop();
    else if (recent || !this.saved) this.instant();
    const data = this.saved;
    check(data && duration(data) > 0.02, "Record a take first");
    const g = this.game;
    this.resume = g.play.active;
    this.fly = g.tools.flying;
    g.tools.interrupt();
    g.tools.dialogs.close();
    if (this.resume) g.play.suspend();
    this.review = new Review(
      g,
      data,
      this.inPoint,
      this.outPoint,
      resume ? this.cursor : this.inPoint,
    );
    if (resume) this.review.playing = false;
    this.s.hold(!this.s.shared);
    g.effects.hide();
  }
  exit = (returnToGame = true) => {
    const g = this.game,
      r = this.review;
    if (!r) return;
    this.review = undefined;
    this.cursor = r.time;
    this.inPoint = r.from;
    this.outPoint = r.to;
    r.dispose();
    this.s.hold(false);
    if (!returnToGame) return;
    if (this.resume && g.room.player) g.play.resume();
    else if (this.fly) g.tools.fly(true);
  };
  update(ui: UI, locked: boolean) {
    const review = this.review!,
      g = this.game,
      s = g.room,
      i = ui.input;
    const block = locked || !i.focused;
    if (!block && (i.edge("Escape") || i.tap("replay"))) {
      this.exit();
      return;
    }
    s.hold(!s.shared);
    if (s.shared) g.background(i, true);
    review.advance(i, block);
    g.suppressUI = review.hidden || g.takingPhoto;
    if (!g.suppressUI) {
      ui.locked = block;
      review.controls(ui, () => this.exit());
    }
    review.draw(ui, block);
  }
  private choose(a: Actor) {
    const data = this.saved,
      source = data?.channels.get(this.source);
    check(data && source?.bones, "Pick a performance track");
    check(this.s.authority.canEdit(this.s.authority.host, a.id), "Choose a character you control");
    return { data, source };
  }
  apply(a: Actor) {
    const { data, source } = this.choose(a);
    const frame = sampleAt(source, span(data, this.cursor));
    check(frame?.local, "That actor is missing at this time");
    const local = restorePose(a.fit, frame.local);
    this.s.edit("capture performance pose", () => hold(a, local));
  }
  clip(a: Actor) {
    const { data, source } = this.choose(a),
      s = this.s;
    check(a.motion.custom.size < 200, "Remove a clip first");
    const id = s.authority.id("clip");
    const clip = performanceClip(
      data,
      source,
      this.inPoint,
      this.outPoint,
      id,
      this.name + " · " + source.name.slice(0, 40),
    );
    s.edit("bake performance", () => {
      if (a.doll) s.recover(a);
      if (a.frozen) a.freeze(false);
      a.goal = undefined;
      const m = a.motion;
      m.state.pins = [];
      m.state.pose = {};
      m.state.overlay = undefined;
      m.state.tail = 0;
      m.custom.set(id, clip);
      s.issue({ op: "animate", id: a.id, clip: id, fade: 0 });
    });
    this.game.tools.open("Motion");
    s.report("Baked " + clip.name);
    return id;
  }
}
