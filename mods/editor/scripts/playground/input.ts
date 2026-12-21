import { Display, Input, type GamepadSnapshot, type PointerInput } from "@whatever-engine/api";
import { bindings, nameFor, chords, canonical, type Binding } from "./keymap.ts";
import { clamp } from "../math.ts";

export type Mouse = Pick<PointerInput, "x" | "y" | "inside"> & Partial<PointerInput>;
export type Frame = {
  seconds: number;
  width: number;
  scale: number;
  p: Mouse | null;
  keys: Set<string>;
  focused: boolean;
  pads?: readonly GamepadSnapshot[];
  mouse?: {
    dx: number;
    dy: number;
    left: boolean;
    right: boolean;
    middle: boolean;
    pressed: boolean;
    alt: boolean;
  };
};
export function input(seconds: number): Frame {
  const focused = Input.focused && !Input.consoleOpen;
  return {
    seconds,
    width: Display.width,
    scale: Display.pixelRatio,
    p: focused ? Input.pointer : null,
    keys: new Set(focused ? Input.keysPressed : []),
    focused,
    pads: Input.gamepads,
    mouse:
      focused && Input.mouseCaptured
        ? {
            dx: Input.mouseDelta[0],
            dy: Input.mouseDelta[1],
            left: Input.isMouseButtonDown("Left"),
            right: Input.isMouseButtonDown("Right"),
            middle: Input.isMouseButtonDown("Middle"),
            pressed: Input.wasMouseButtonPressed("Left"),
            alt: Input.wasMouseButtonPressed("Right"),
          }
        : undefined,
  };
}
const outside: Mouse = { inside: false, x: -1, y: -1 };
export class Controls {
  width = 1280;
  fit = 1;
  scale = 1;
  dt = 0;
  focused = true;
  private refocusClick = false;
  captured = false;
  padCapture = false;
  p = outside;
  dx = 0;
  dy = 0;
  pressed = false;
  alt = false;
  middle = false;
  held = false;
  right = false;
  released = false;
  wheel = 0;
  pads: readonly GamepadSnapshot[] = [];
  keys = new Set<string>();
  private middleDown = false;
  previous = new Set<string>();
  layout = { ...bindings };
  get shift() {
    return this.key("ShiftLeft");
  }
  get ctrl() {
    return this.key("ControlLeft") || this.key("SuperLeft") || this.key("SuperRight");
  }
  get option() {
    return this.key("AltLeft");
  }
  key(k: string) {
    return this.keys.has(k);
  }
  edge(k: string) {
    return this.key(k) && !this.previous.has(k);
  }
  down(k: Binding) {
    return this.key(this.layout[k]);
  }
  tap(k: Binding) {
    return this.edge(this.layout[k]);
  }
  label(k: Binding) {
    return nameFor(this.layout, k);
  }
  get flyKeys() {
    return (["forward", "left", "back", "right"] as const).map((k) => this.label(k)).join(" / ");
  }
  // Pointer-only shortcuts never consume combinations during mouse look,
  // locked flight, active tools or first-person movement.
  shortcut(flying: boolean) {
    return this.ctrl && !this.captured && !this.right && !this.held && !flying
      ? chords.find((k) => this.down(k))
      : undefined;
  }
  update(f: Frame) {
    this.dt = clamp(f.seconds, 0, 0.1);
    const returning = !this.focused && f.focused;
    this.focused = f.focused;
    this.pads = f.pads ?? [];
    this.padCapture = false;
    this.width = Math.max(816, f.width);
    this.scale = f.scale;
    this.fit = Math.max(1, f.width) / this.width;
    this.previous = this.keys;
    this.keys = new Set<string>();
    if (f.focused) for (const key of f.keys) this.keys.add(canonical(key));
    const m = f.focused ? f.mouse : undefined,
      p = f.focused ? f.p : null,
      last = this.p;
    // The click used to activate a window belongs to the desktop. Swallow
    // held buttons until release, including a switch to relative mouse input.
    this.refocusClick =
      (returning || this.refocusClick) &&
      !!(
        m?.left ||
        m?.right ||
        m?.middle ||
        m?.pressed ||
        m?.alt ||
        p?.down ||
        p?.secondary ||
        p?.middle ||
        p?.pressed
      );
    this.captured = !!m;
    if (this.refocusClick || returning) {
      this.p = outside;
      this.dx = this.dy = this.wheel = 0;
      this.pressed =
        this.alt =
        this.middle =
        this.held =
        this.right =
        this.middleDown =
        this.released =
          false;
      return;
    }
    this.p =
      p && f.focused ? { ...p, x: p.x / this.fit, y: (p.y - 360) / this.fit + 360 } : outside;
    const valid = last.inside && this.p.inside;
    this.dx = m?.dx ?? (valid ? this.p.x - last.x : 0);
    this.dy = m?.dy ?? (valid ? this.p.y - last.y : 0);
    this.pressed = !!(m?.pressed || this.p.pressed);
    this.alt = m ? m.alt : !!this.p.secondary && !last.secondary;
    this.middle = m ? m.middle && !this.middleDown : !!this.p.middle && !last.middle;
    this.middleDown = !!m?.middle;
    this.released = !!(this.p.released || (this.held && !(m?.left || this.p.down)));
    this.held = !!(m?.left || this.p.down);
    this.right = !!(m?.right || this.p.secondary);
    this.wheel = this.p.scroll ?? 0;
  }
}
