import type { Graphics as G } from "@whatever-engine/api";

// Gameplay actors have independent rigs but share just two scene passes.
// Draw bindings only change on a visibility or detail transition. Always
// release references in both passes before dropping an actor's buffers.
export class CastDraws {
  private rows = new Set<{ main: G.Draw[]; feed: G.Draw[] }>();
  private retired: G.Buffer[] = [];
  private dirty = false;
  private cameraDirty = false;
  constructor(
    private readonly main: G.RenderPass,
    private readonly feed: G.RenderPass,
  ) {}
  slot() {
    const row: { main: G.Draw[]; feed: G.Draw[] } = { main: [], feed: [] };
    this.rows.add(row);
    return {
      main: (draws: G.Draw[]) => {
        if (row.main.length || draws.length) this.dirty = true;
        row.main = draws;
      },
      camera: (draws: G.Draw[]) => {
        if (row.feed.length || draws.length) this.cameraDirty = true;
        row.feed = draws;
      },
      destroy: () => {
        this.rows.delete(row);
        this.dirty ||= !!row.main.length;
        this.cameraDirty ||= !!row.feed.length;
        this.flush();
      },
    };
  }
  retire(buffer: G.Buffer) {
    this.retired.push(buffer);
  }
  flush() {
    if (this.dirty) {
      this.main.setDraws([...this.rows].flatMap((a) => a.main));
      this.dirty = false;
    }
    if (this.cameraDirty) {
      this.feed.setDraws([...this.rows].flatMap((a) => a.feed));
      this.cameraDirty = false;
    }
    while (this.retired.length) this.retired.pop()!.destroy();
  }
}
