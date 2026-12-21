import { File } from "@whatever-engine/api";
import { memory, mebibyte } from "./closet.ts";
import { packScene, restore, snapshot, type Snapshot } from "./scene.ts";
import { maxSceneSize } from "./scene-format.ts";
import { check } from "./rules.ts";
import type { Session } from "./session.ts";

const directory = "playground/scenes/";
export const autosave = "_Autosave.json";
export const sceneName = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 _-]/g, "")
    .trim()
    .slice(0, 56);
type Entry = { label: string; value: Snapshot; bytes: number };
const budget = 20 * mebibyte;

// One record per gesture. Character geometry isn't copied into the undo
// stack. References retain the original suit across deletion or a live edit.
export class Journal {
  private past: Entry[] = [];
  private future: Entry[] = [];
  private point?: Entry;
  private running = false;
  private gesture = "";
  private down = false;
  private age = 0;
  private change = 1;
  private autoRevision = 0;
  private lastSave = 0;
  private pending: Promise<void> = Promise.resolve();
  private used = 0;
  private revisions = new Map<string, number>();
  file = "";
  saving = false;
  constructor(
    readonly session: Session,
    readonly beforeRestore: () => void,
  ) {
    session.edit = (label, action) => this.edit(label, action);
  }
  get dirty() {
    return this.lastSave !== this.change;
  }
  get undoCount() {
    return this.past.length;
  }
  get redoCount() {
    return this.future.length;
  }
  get undoLabel() {
    return this.past.at(-1)?.label;
  }
  get redoLabel() {
    return this.future.at(-1)?.label;
  }
  get hasCheckpoint() {
    return !!this.point;
  }
  get bytes() {
    return this.used;
  }
  private capture(label: string): Entry {
    const value = snapshot(this.session),
      bytes = JSON.stringify(value.scene).length * 2;
    for (const a of value.assets) this.session.assets.retain(a);
    this.used += bytes;
    return { label, value, bytes };
  }
  private release(e: Entry) {
    for (const a of e.value.assets) this.session.assets.release(a);
    this.used -= e.bytes;
  }
  private drain(stack: Entry[]) {
    while (stack.length) this.release(stack.pop()!);
  }
  trim(required = 84 * mebibyte) {
    while (
      (this.past.length + this.future.length > 48 ||
        this.used > budget ||
        memory().room < required) &&
      (this.past.length || this.future.length)
    ) {
      const old = this.past.shift() ?? this.future.shift()!;
      this.release(old);
    }
  }
  private changed() {
    this.change++;
    this.drain(this.future);
    this.trim();
  }
  edit(label: string, action: () => void) {
    const s = this.session;
    if (this.running || s.staging) return action();
    if (s.shared) {
      if (this.past.length || this.future.length) this.destroy();
      action();
      this.change++;
      return;
    }
    if (this.down && this.gesture === label) {
      // Keep the transaction active on every repeat. Move, rotate and scale
      // issue one nested command per object in the selection on each tick.
      this.running = true;
      try {
        action();
      } finally {
        this.running = false;
      }
      return;
    }
    const before = this.capture(label);
    this.running = true;
    try {
      action();
      this.past.push(before);
      this.gesture = this.down ? label : "";
      this.changed();
    } catch (error) {
      // A compound construction command may have created several objects
      // before a missing definition failed. Restore the group as a unit.
      try {
        if (
          !s.authority.snapshot().editing.length &&
          JSON.stringify(snapshot(s).scene) !== JSON.stringify(before.value.scene)
        )
          this.install(before, true);
      } finally {
        this.release(before);
      }
      throw error;
    } finally {
      this.running = false;
    }
  }
  private install(item: Entry, preserveView: boolean) {
    const s = this.session,
      a = s.authority;
    const versions = new Map<string, { value: number; key: string }>();
    for (const [id, o] of s.actors) {
      const value = a.claims.get(id)?.revision ?? 0;
      versions.set(id, { value, key: o.asset.key });
      this.revisions.set(id, Math.max(this.revisions.get(id) ?? 0, value));
    }
    this.beforeRestore();
    restore(s, item.value, preserveView);
    for (const [id, actor] of s.actors) {
      const prior = versions.get(id),
        claim = a.claims.get(id)!;
      const before = this.revisions.get(id);
      const n = Math.max(claim.revision ?? 0, before ?? 0);
      if (before !== undefined && (!prior || prior.key !== actor.asset.key)) {
        claim.revision = n + 1;
        s.event({ kind: "appearance", id, revision: n + 1 });
      } else claim.revision = n;
      this.revisions.set(id, claim.revision);
    }
    this.gesture = "";
    this.change++;
  }
  private local() {
    check(!this.session.shared, "A shared scene cannot be rewound locally");
    check(!this.session.authority.snapshot().editing.length, "Finish editing the character first");
  }
  undo(redo = false) {
    this.local();
    const [from, to] = redo ? [this.future, this.past] : [this.past, this.future];
    const record = from.at(-1);
    if (!record) return;
    const current = this.capture(record.label);
    try {
      this.install(record, !/camera|shot|checkpoint/i.test(record.label));
    } catch (e) {
      try {
        this.install(current, false);
      } finally {
        this.release(current);
      }
      throw e;
    }
    to.push(current);
    from.pop();
    this.release(record);
    this.session.report((redo ? "Redid " : "Undid ") + record.label);
  }
  checkpoint() {
    this.local();
    const fresh = this.capture("checkpoint");
    if (this.point) this.release(this.point);
    this.point = fresh;
    this.session.report("Checkpoint stored");
  }
  rewind() {
    this.local();
    const saved = this.point;
    if (!saved) return;
    this.edit("checkpoint", () => this.install(saved, false));
    this.session.report("Restored checkpoint");
  }
  loaded(file: string) {
    this.file = file === autosave ? "" : file;
    this.change++;
    this.lastSave = this.autoRevision = this.change;
  }
  save(name = this.session.title, automatic = false, overwrite = false) {
    const s = this.session,
      title = sceneName(name);
    check(title.length > 0 && title.toLowerCase() !== "_autosave", "Choose another scene name");
    check(!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(title), "Choose another scene name");
    const file = automatic ? autosave : title + ".json";
    const source = JSON.stringify(packScene(s, title));
    check(source.length <= maxSceneSize, "Scene too large to save");
    const revision = this.change;
    this.saving = true;
    const write = async () => {
      if (!automatic && !overwrite && file.toLowerCase() !== this.file.toLowerCase()) {
        const names = await File.list(directory.slice(0, -1));
        check(
          !names.some((v) => v.toLowerCase() === file.toLowerCase()),
          "That scene already exists. Choose a different name.",
        );
      }
      await File.writeAtomic(directory + file, source);
      if (automatic) this.autoRevision = revision;
      else {
        this.lastSave = revision;
        this.file = file;
        s.title = title;
        if (s.alive) s.report("Saved " + file);
      }
    };
    const task = this.pending.then(write);
    this.pending = task.then(
      () => {},
      (e) => {
        if (s.alive)
          s.report("Could not save scene · " + (e instanceof Error ? e.message : String(e)));
      },
    );
    this.pending.then(() => {
      this.saving = false;
    });
    return this.pending;
  }
  flush() {
    const s = this.session;
    if (
      !s.alive ||
      s.shared ||
      s.staging ||
      !s.prefs.values.autosave ||
      !s.actors.size ||
      this.saving ||
      this.autoRevision === this.change
    )
      return this.pending;
    try {
      return this.save(s.title, true);
    } catch (e) {
      s.report(e instanceof Error ? e.message : String(e));
      return this.pending;
    }
  }
  frame(held: boolean, dt: number, pressed = false, released = false) {
    // UI.finish may deliver one final slider value on button-up.
    this.down = held || (released && this.down);
    if (!this.down || pressed) this.gesture = "";
    this.age += dt;
    if (this.age >= 90 && !this.down) {
      this.age = 0;
      this.flush();
    }
  }
  destroy() {
    this.drain(this.past);
    this.drain(this.future);
    if (this.point) this.release(this.point);
    this.point = undefined;
    this.gesture = "";
  }
}
