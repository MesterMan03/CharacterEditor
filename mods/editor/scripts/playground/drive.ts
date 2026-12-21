import { padButtons, pressedPad, type PadLayout } from "./padmap.ts";
import type { GamepadSnapshot } from "@whatever-engine/api";
import type { Controls } from "./input.ts";
import type { Authority } from "./authority.ts";
import { check, number, key } from "./rules.ts";

// Device adapters submit intent rather than destinations, velocities, hit IDs
// or client-side time steps. The host steps the same motor for every player.
const presses = [
  "jump",
  "use",
  "reload",
  "ragdoll",
  "release",
  "punch",
  "kick",
  "trigger",
  "secondary",
] as const;
export type Press = (typeof presses)[number];
export type Drive = {
  across: number;
  forward: number;
  turn: number;
  tilt: number;
  sprint: boolean;
  crouch: boolean;
  aim: boolean;
  fire: boolean;
  slot?: number;
  weapon?: string;
  press: Press[];
};
export const neutral = (): Drive => ({
  across: 0,
  forward: 0,
  turn: 0,
  tilt: 0,
  sprint: false,
  crouch: false,
  aim: false,
  fire: false,
  press: [],
});
export function keyboard(i: Controls, sensitivity: number, invert: boolean, swap = false) {
  const d = neutral();
  d.across = +i.down("left") - +i.down("right");
  d.forward = +i.down("forward") - +i.down("back");
  d.turn = i.dx * sensitivity;
  d.tilt = i.dy * sensitivity * (invert ? -1 : 1);
  d.sprint = i.down("sprint");
  d.crouch = i.down("crouch");
  d.aim = swap ? i.held : i.right;
  d.fire = swap ? i.right : i.held;
  for (const k of presses)
    if (
      k === "trigger"
        ? swap
          ? i.alt
          : i.pressed
        : k === "secondary"
          ? swap
            ? i.pressed
            : i.alt
          : i.tap(k)
    )
      d.press.push(k);

  for (let j = 0; j <= 9; j++) if (i.edge("Digit" + j)) d.slot = j;
  return d;
}
export type PadOptions = { deadzone: number; padLook: number; padInvert: boolean };
export function pad(
  p: GamepadSnapshot,
  dt: number,
  opts: PadOptions,
  current: number,
  count: number,
  blocked = false,
  buttons: PadLayout = padButtons,
) {
  const d = neutral();
  if (blocked) return d;
  const pair = (v: readonly number[]) => {
    const n = Math.hypot(v[0], v[1]),
      m = opts.deadzone;
    const k = n <= m ? 0 : (Math.min(1, n) - m) / (1 - m) / n;
    return [v[0] * k, v[1] * k];
  };
  const [mx, my] = pair(p.leftStick),
    [x, y] = pair(p.rightStick);
  d.across = -mx;
  d.forward = my;
  d.turn = x * opts.padLook * dt;
  d.tilt = y * opts.padLook * dt * (opts.padInvert ? 1 : -1);
  d.sprint = pressedPad(p, buttons.sprint) || pressedPad(p, buttons.boost);
  d.crouch = pressedPad(p, buttons.crouch);
  d.fire = pressedPad(p, buttons.fire);
  d.aim = pressedPad(p, buttons.aim);
  for (const k of ["jump", "use", "reload", "kick", "punch", "ragdoll", "release"] as const) {
    if (p.wasPressed(buttons[k])) d.press.push(k);
  }
  if (p.wasPressed(buttons.fire)) d.press.push("trigger");
  if (p.wasPressed(buttons.previous)) d.slot = (current + count) % (count + 1);
  else if (p.wasPressed(buttons.next)) d.slot = (current + 1) % (count + 1);
  return d;
}
export interface ControlPacket {
  session: string;
  actor: string;
  lease: number;
  revision: number;
  serial: number;
  tick: number;
  input: Drive;
}
const sane = (d: Drive) =>
  d &&
  number(d.across, -1.001, 1.001) &&
  number(d.forward, -1.001, 1.001) &&
  number(d.turn, -180, 180) &&
  number(d.tilt, -180, 180) &&
  [d.sprint, d.crouch, d.aim, d.fire].every((k) => typeof k === "boolean") &&
  (d.slot === undefined || (Number.isInteger(d.slot) && number(d.slot, 0, 9))) &&
  (d.weapon === undefined || (!!d.slot && key(d.weapon))) &&
  Array.isArray(d.press) &&
  d.press.length <= presses.length &&
  d.press.every((k) => presses.includes(k));
// Scope sequence numbers to one possession. A successful appearance swap
// keeps the lease and rejects in-flight frames for the previous rig.
export class ControlStream {
  private serial = 0;
  private latest = neutral();
  private age = 1;
  private revision = -1;
  private trigger = false;
  constructor(
    readonly host: Authority,
    readonly peer: string,
    readonly actor: string,
    readonly lease: number,
  ) {}
  packet(input: Drive): ControlPacket {
    const a = this.host;
    return {
      session: a.session,
      actor: this.actor,
      lease: this.lease,
      revision: a.claims.get(this.actor)?.revision ?? 0,
      serial: this.serial + 1,
      tick: a.tick,
      input,
    };
  }
  receive(peer: string, m: ControlPacket) {
    const a = this.host,
      c = a.claims.get(this.actor);
    check(
      m &&
        a.session === m.session &&
        peer === this.peer &&
        m.actor === this.actor &&
        this.lease === m.lease &&
        c?.controller === peer,
      "Player no longer controls this character",
    );
    check(m.revision === (c.revision ?? 0), "Character was rebaked");
    check(
      Number.isSafeInteger(m.serial) &&
        m.serial > this.serial &&
        Number.isSafeInteger(m.tick) &&
        number(m.tick, a.tick - 30, a.tick + 2),
      "Stale control frame",
    );
    const d = m.input;
    check(sane(d), "Invalid control frame");
    if (this.revision !== m.revision) this.reset();
    const press = [...new Set([...this.latest.press, ...d.press])];
    if (d.fire && !this.trigger && !press.includes("trigger")) press.push("trigger");
    this.trigger = d.fire;
    this.latest = {
      ...d,
      slot: d.slot ?? this.latest.slot,
      weapon: d.slot === undefined ? this.latest.weapon : d.weapon,
      turn: Math.max(-180, Math.min(180, this.latest.turn + d.turn)),
      tilt: Math.max(-180, Math.min(180, this.latest.tilt + d.tilt)),
      press,
    };
    this.age = 0;
    this.serial = m.serial;
    this.revision = m.revision;
  }
  reset() {
    this.latest = neutral();
    this.trigger = false;
    this.age = 1;
  }
  drain(seconds: number) {
    const c = this.host.claims.get(this.actor);
    if (this.age > 0.2 || !c || c.controller !== this.peer || (c.revision ?? 0) !== this.revision)
      this.reset();
    const d = this.latest;
    this.latest = { ...d, turn: 0, tilt: 0, slot: undefined, press: [] };
    delete this.latest.weapon;
    this.age += seconds;
    return d;
  }
}
