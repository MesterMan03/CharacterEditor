import { Playback } from "./playback.ts";
import type { Game } from "./game.ts";
import { P, clamp, duplicate } from "./space.ts";
import { type Lens, rotateView } from "./camera.ts";
import { type Data, span, duration, type Span } from "./tape.ts";
import { type UI, bar, ink, mute, honey, accent, cyan, fmt, short } from "./ui.ts";
import type { Controls } from "./input.ts";
export const timestamp = (value: number) => {
  const n = Math.max(0, Math.round(value * 100));
  return (
    Math.floor(n / 6000) +
    ":" +
    String(Math.floor(n / 100) % 60).padStart(2, "0") +
    "." +
    String(n % 100).padStart(2, "0")
  );
};
export class Review {
  playing = true;
  loop = true;
  rate = 1;
  hidden = false;
  camera = "";
  private free: Lens;
  private playback: Playback;
  constructor(
    readonly game: Game,
    readonly data: Data,
    public from: number,
    public to: number,
    public time = from,
  ) {
    this.playback = new Playback(game.room);
    this.free = duplicate(game.room.cameras.active);
    this.playing = time < to;
  }
  seek(time: number) {
    this.time = clamp(time, 0, duration(this.data));
    this.playing = false;
  }
  private lens(frame: Span) {
    const c = this.game.room.cameras;
    if (this.camera === "free") return this.free;
    const shot = c.shots.find((x) => x.id === this.camera);
    return shot ? c.resolve(shot, this.playback.resolve) : frame.view;
  }
  private inspect() {
    if (this.camera !== "free") this.free = duplicate(this.game.room.cameras.active);
    this.camera = "free";
  }
  cycle(reverse = false) {
    const shots = ["", "free", ...this.game.room.cameras.shots.map((q) => q.id)];
    const id =
      shots[(shots.indexOf(this.camera) + (reverse ? -1 : 1) + shots.length) % shots.length];
    if (id === "free") this.inspect();
    else this.camera = id;
  }
  toggle() {
    if (!this.playing) {
      if (this.time >= this.to && this.rate > 0) this.time = this.from;
      if (this.time <= this.from && this.rate < 0) this.time = this.to;
    }
    this.playing = !this.playing;
  }
  advance(i: Controls, block: boolean) {
    if (block) return;
    if (i.tap("hide") || i.tap("tools")) this.hidden = !this.hidden;
    if (i.tap("photo")) this.game.capture();
    if (i.tap("pause")) this.toggle();
    if (i.tap("step")) this.seek(this.time + (i.shift ? -1 : 1) / this.data.fps);
    if (i.tap("cycle")) this.cycle(i.shift);
    if (i.tap("free")) this.inspect();
    if (this.playing) {
      this.time += this.rate * i.dt;
      if (this.time > this.to || this.time < this.from) {
        this.time =
          this.rate < 0 ? (this.loop ? this.to : this.from) : this.loop ? this.from : this.to;
        if (!this.loop) this.playing = false;
      }
    }
  }
  draw(ui: UI, block: boolean) {
    const g = this.game,
      s = g.room,
      i = ui.input;
    if (!block && this.camera === "free" && !ui.blocked) {
      s.cameras.flight(i, false, this.free);
      if (i.wheel) {
        if (i.ctrl) this.free.fov = clamp(this.free.fov - i.wheel * 3, 8, 118);
        else
          this.free.at = P.plus(
            this.free.at,
            P.rotate(rotateView(this.free), [0, 0, -1]),
            s.prefs.values.flySpeed * 0.105 * clamp(i.wheel, -6, 6),
          );
      }
    }
    const pair = span(this.data, this.time);
    s.weapons.show(false);
    const sample = this.playback.draw(pair, this.data, !this.camera);
    s.render(i, this.lens(pair), false, sample);
    g.effects.render(s, pair.mix > 0.5 ? pair.b : pair.a);
  }
  controls(ui: UI, exit: () => void) {
    const { w, input: i, width } = ui,
      s = this.game.room;
    const wide = Math.min(854, width - 32),
      x = (width - wide) / 2;
    const label = !this.camera
      ? "Recorded view"
      : this.camera === "free"
        ? "Freecam"
        : (s.cameras.shots.find((q) => q.id === this.camera)?.name ?? "Recorded view");
    ui.block(x, 16, wide, 55);
    w.box(x, 16, wide, 55, bar, 11, 0, 0.94);
    w.text("Replay", x + 17, 43, 17, ink, true);
    w.text(
      timestamp(this.time) + "   /   " + timestamp(duration(this.data)),
      x + 93,
      43,
      12.5,
      mute,
    );
    ui.button(
      x + 251,
      27,
      135,
      33,
      short(label, 110, 12),
      () => this.cycle(i.shift),
      "on",
      12,
      "Cycle views   " + i.label("cycle"),
    );
    ui.button(
      x + 393,
      27,
      86,
      33,
      "Inspect",
      () => this.inspect(),
      this.camera === "free" ? "on" : "",
      12,
      "Fly with the keyboard and right mouse",
    );
    ui.button(
      x + 486,
      27,
      70,
      33,
      "PNG",
      () => this.game.capture(),
      "",
      12,
      "Capture without UI   " + i.label("photo"),
    );
    ui.button(
      x + 563,
      27,
      77,
      33,
      "Hide",
      () => (this.hidden = true),
      "",
      12,
      "Show / hide   " + i.label("hide"),
    );
    ui.button(
      x + wide - 132,
      27,
      120,
      33,
      "Exit replay",
      exit,
      "accent",
      12,
      "Return to live scene   Esc",
    );
    const span = duration(this.data),
      left = x + 18,
      right = x + wide - 18;
    const at = (t: number) => left + ((right - left) * t) / span;
    ui.block(x, 599, wide, 103);
    w.box(x, 599, wide, 103, bar, 12, 0, 0.96);
    const hot = ui.hit(
      left - 5,
      606,
      right - left + 10,
      40,
      (p) => this.seek((span * (p - left)) / (right - left)),
      true,
      "Drag to scrub",
    );
    w.box(left, 624, right - left, 5, "#464051", 2);
    w.box(at(this.from), 624, at(this.to) - at(this.from), 5, accent, 2);
    for (const k of this.data.cues) {
      const px = at(k.time - this.data.frames[0].time);
      w.box(px - 1.5, 613, 3, 11, honey, 1);
      if (ui.contains(px - 4, 610, 8, 23))
        w.text(short(k.name, 180, 12), clamp(px, left + 92, right - 92), 588, 12, honey, true, 0.5);
    }
    const px = at(this.time);
    w.box(px - 1, 610, 2, 31, hot ? ink : cyan, 1);
    w.ring(px, 626, 5, 5, cyan);
    const y = 652;
    ui.button(
      left,
      y,
      76,
      34,
      this.playing ? "Pause" : "Play",
      () => this.toggle(),
      "accent",
      12,
      i.label("pause"),
    );
    ui.button(left + 82, y, 56, 34, "−1", () => this.seek(this.time - 1 / this.data.fps), "", 13);
    ui.button(left + 144, y, 56, 34, "+1", () => this.seek(this.time + 1 / this.data.fps), "", 13);
    ui.button(left + 206, y, 66, 34, "Loop", () => (this.loop = !this.loop), this.loop ? "on" : "");
    ui.button(
      left + 278,
      y,
      84,
      34,
      "Reverse",
      () => (this.rate = -this.rate),
      this.rate < 0 ? "on" : "",
    );
    ui.button(
      left + 368,
      y,
      68,
      34,
      fmt(Math.abs(this.rate), 2) + "×",
      () => {
        const values = [0.1, 0.25, 0.5, 1, 2, 4];
        this.rate =
          Math.sign(this.rate) * values[(values.indexOf(Math.abs(this.rate)) + 1) % values.length];
      },
      "",
      13,
    );
    ui.button(
      right - 286,
      y,
      86,
      34,
      "Set in",
      this.time < this.to - 0.02 ? () => (this.from = this.time) : null,
      "",
      12,
      timestamp(this.from),
    );
    ui.button(
      right - 194,
      y,
      86,
      34,
      "Set out",
      this.time > this.from + 0.02 ? () => (this.to = this.time) : null,
      "",
      12,
      timestamp(this.to),
    );
    ui.button(right - 102, y, 102, 34, "Full take", () => {
      this.from = 0;
      this.to = duration(this.data);
    });
    if (this.camera === "free")
      ui.badge(x + wide * 0.5 - 126, 84, "Right drag to look   ·   " + i.flyKeys + " to fly", cyan);
  }
  dispose() {
    this.playback.dispose();
  }
}
