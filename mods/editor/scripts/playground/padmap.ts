import type { PadButton, GamepadSnapshot } from "@whatever-engine/api";
export type Button = Exclude<PadButton, "start" | "select">;
export const padLabels = {
  jump: "Jump",
  use: "Interact / carry",
  crouch: "Crouch",
  sprint: "Sprint",
  boost: "Alternate sprint",
  fire: "Fire / throw",
  aim: "Aim",
  punch: "Punch",
  kick: "Kick",
  reload: "Reload",
  previous: "Previous weapon",
  next: "Next weapon",
  ragdoll: "Ragdoll / stand",
  release: "Dismount",
};
export type PadAction = keyof typeof padLabels;
export type PadLayout = Record<PadAction, Button>;
export const padButtons: PadLayout = {
  jump: "south",
  use: "west",
  crouch: "east",
  sprint: "leftBumper",
  boost: "leftThumb",
  fire: "rightTrigger",
  aim: "leftTrigger",
  punch: "rightThumb",
  kick: "rightBumper",
  reload: "north",
  previous: "dpadLeft",
  next: "dpadRight",
  ragdoll: "dpadDown",
  release: "dpadUp",
};
export const padNames: Record<Button, string> = {
  south: "A",
  west: "X",
  east: "B",
  north: "Y",
  leftTrigger: "LT",
  rightTrigger: "RT",
  leftThumb: "L3",
  rightThumb: "R3",
  leftBumper: "LB",
  rightBumper: "RB",
  dpadLeft: "D-pad left",
  dpadRight: "D-pad right",
  dpadDown: "D-pad down",
  dpadUp: "D-pad up",
};
export const padActions = Object.keys(padButtons) as PadAction[];
export const buttons = Object.keys(padNames) as Button[];
export function swapPad(layout: PadLayout, action: PadAction, button: Button) {
  const conflict = padActions.find((k) => layout[k] === button && k !== action);
  const next = { ...layout, [action]: button };
  if (conflict) next[conflict] = layout[action];
  return { next, conflict };
}
export function recoverPad(saved?: Partial<PadLayout>) {
  let map = { ...padButtons };
  const used = new Set<Button>();
  for (const action of padActions) {
    const button = saved?.[action];
    if (button && buttons.includes(button) && !used.has(button)) {
      map = swapPad(map, action, button).next;
      used.add(button);
    }
  }
  return map;
}
export function pressedPad(p: GamepadSnapshot, b: Button) {
  return (
    p.isDown(b) ||
    (b === "leftTrigger" && p.leftTrigger > 0.36) ||
    (b === "rightTrigger" && p.rightTrigger > 0.36)
  );
}
