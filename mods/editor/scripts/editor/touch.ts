import type { TouchPoint } from "@whatever-engine/api";
import { clamp } from "../math.ts";
import type { Editor } from "./Editor.ts";
import type { Pointer } from "./controls.ts";

// Own the gesture until every finger lifts. Ignore synthesized mouse input meanwhile.
export class TouchControls {
  private contacts = new Map<number, TouchPoint>();
  private pinch?: {
    distance: number;
    x: number;
    y: number;
    zoom: number;
    panX: number;
    panY: number;
  };
  private multi = false;

  clear() {
    this.contacts.clear();
    this.pinch = undefined;
    this.multi = false;
  }

  update(editor: Editor, events: readonly TouchPoint[]) {
    let pointer: Pointer | null = null,
      pressure = 1,
      pressed = false;
    for (const sample of events) {
      const ended = sample.phase === "ended" || sample.phase === "cancelled";
      if (ended) this.contacts.delete(sample.id);
      else this.contacts.set(sample.id, sample);
      if (this.contacts.size > 1) this.multi = true;
      if (!this.multi) {
        const [x, y] = sample.position;
        pressed ||= sample.phase === "began";
        pointer = { x, y, inside: true, down: !ended, released: ended, pressed };
        if (!ended) pressure = sample.pressure;
      }
    }
    if (this.multi) {
      if (this.contacts.size >= 2 && !editor.dialog && !editor.crowd && !editor.job) {
        const [a, b] = this.contacts.values();
        const [x1, y1] = a.position,
          [x2, y2] = b.position;
        const distance = Math.max(1, Math.hypot(x1 - x2, y1 - y2));
        const x = (x1 + x2) / (2 * editor.fit),
          y = (y1 + y2) / (2 * editor.fit);
        const camera = editor.model.camera;
        if (!this.pinch)
          this.pinch = { distance, x, y, zoom: camera.zoom, panX: camera.x, panY: camera.y };
        const start = this.pinch;
        const zoom = clamp((start.zoom * distance) / start.distance, 0.01, 7);
        const panX = clamp(start.panX + (x - start.x) / editor.stage, -3, 3);
        const panY = clamp(start.panY + (y - start.y) / 640, -3, 3);
        if (camera.zoom !== zoom || camera.x !== panX || camera.y !== panY) {
          Object.assign(camera, { zoom, x: panX, y: panY });
          editor.interact();
          editor.dirty = true;
        }
      } else this.pinch = undefined;
      pointer = null;
    }
    if (!this.contacts.size) this.clear();
    return { pointer, pressure };
  }
}
