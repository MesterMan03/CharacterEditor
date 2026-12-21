import { Engine, type JsonValue } from "@whatever-engine/api";
import {
  playgroundHost,
  type Event,
  type WeaponCue,
  type Response,
  type InputHit,
  type View,
  type Tool,
  type Behavior,
} from "@mods/playground";
import { Content, type Entry } from "./content.ts";
import { check } from "./rules.ts";

export interface Receiver {
  view(): View;
  state: Record<string, Record<string, JsonValue>>;
  respond: (id: string, response: Response) => void;
}
export class Extensions {
  readonly catalog = new Content();
  private broker?: ReturnType<typeof playgroundHost>;
  private active?: Receiver;
  private queue: { provider: string; response: Response }[] = [];
  start() {
    this.broker = playgroundHost(
      (id, pack) => this.catalog.publish(id, pack),
      (provider, response) => {
        if (!this.active || this.catalog.disabled.has(provider)) return;
        check(this.queue.length < 64, "Extension command queue is full");
        this.queue.push({ provider, response });
      },
    );
  }
  use(tool: Entry<Tool>, hit: InputHit, kind: "use" | "drag" | "release" = "use") {
    this.send(tool.provider, { kind, tool: tool.id, hit, settings: this.catalog.values[tool.ref] });
  }
  think(behavior: Entry<Behavior>, id: string) {
    this.send(behavior.provider, {
      kind: "think",
      behavior: behavior.id,
      id,
      settings: this.catalog.values[behavior.ref],
    });
  }
  select(session?: Receiver) {
    if (session === this.active) return;
    if (this.active) this.emit({ kind: "stop" });
    this.queue = [];
    this.active = session;
    if (session) this.emit({ kind: "start" });
  }
  private send(provider: string, event: Event) {
    if (!this.active || this.catalog.disabled.has(provider)) return;
    this.broker?.send(provider, {
      view: this.active.view(),
      event,
      settings: this.catalog.values[provider] ?? {},
      state: this.active.state[provider] ?? {},
    });
  }
  cue({ weapon, kind, shooter }: WeaponCue) {
    // Look up the installed provider locally. A network cue cannot address a
    // different mod, supply a file path or set the listener's sound level.
    const id = this.catalog.shelf.weapons.get(weapon)?.provider;
    if (id) this.broker?.cue(id, { kind, weapon, shooter }, this.catalog.values[id] ?? {});
  }
  emit(e: Event) {
    if (!this.active) return;
    for (const [provider, pack] of this.catalog.packs)
      if (
        pack.events?.includes(e.kind) &&
        (e.kind !== "tick" ||
          !pack.tickWhile ||
          this.active.state[provider]?.[pack.tickWhile] != null)
      )
        this.send(provider, e);
  }
  // Drain a bounded batch at a simulation boundary. An add-on reacting to
  // its own new objects cannot re-enter spawn or mutate a solver in progress.
  flush() {
    const next = this.queue;
    this.queue = [];
    for (const { provider, response } of next) {
      if (this.catalog.disabled.has(provider)) continue;
      try {
        this.active?.respond(provider, response);
      } catch (e) {
        Engine.log("warn", "Playground skipped " + provider + " command: " + String(e));
      }
    }
  }
  close() {
    this.select();
    this.broker?.close();
    this.broker = undefined;
  }
}
