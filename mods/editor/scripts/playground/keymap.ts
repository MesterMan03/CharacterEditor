// A binding has one physical key. Keys can only be shared between modes that
// never receive the same input frame. Scene chords require Ctrl in pointer mode.
export const bindings = {
  forward: "KeyW",
  back: "KeyS",
  left: "KeyA",
  right: "KeyD",
  sprint: "ShiftLeft",
  crouch: "ControlLeft",
  jump: "Space",
  use: "KeyE",
  punch: "KeyJ",
  kick: "KeyK",
  reload: "KeyR",
  ragdoll: "KeyL",
  release: "KeyX",
  possess: "KeyP",
  inventory: "KeyI",
  talk: "KeyN",
  up: "KeyE",
  down: "KeyQ",
  precise: "ControlLeft",
  fly: "KeyV",
  free: "KeyG",
  focus: "KeyF",
  camera: "KeyB",
  cycle: "KeyC",
  throw: "Space",
  rotateGrab: "AltLeft",
  tools: "Tab",
  wheel: "KeyZ",
  prevRow: "BracketLeft",
  nextRow: "BracketRight",
  stack: "KeyU",
  search: "F4",
  edit: "F5",
  remove: "Delete",
  hide: "KeyH",
  photo: "F9",
  pause: "KeyT",
  step: "Period",
  slow: "KeyY",
  record: "F7",
  replay: "F8",
  save: "KeyS",
  open: "KeyO",
  duplicate: "KeyD",
  selectAll: "KeyA",
  undo: "KeyZ",
  redo: "KeyY",
  find: "KeyF",
};
export type Binding = keyof typeof bindings;
export type Keymap = Record<Binding, string>;
export const actions = Object.keys(bindings) as Binding[];
export const labels: Record<Binding, string> = {
  forward: "Forward",
  back: "Backward",
  left: "Strafe left",
  right: "Strafe right",
  sprint: "Sprint / fast flight",
  crouch: "Crouch",
  jump: "Jump",
  use: "Interact with a prop",
  punch: "Punch",
  kick: "Kick",
  ragdoll: "Ragdoll / stand up",
  reload: "Reload",
  release: "Dismount",
  possess: "Take / release control",
  inventory: "Open inventory",
  talk: "Push to talk (Steam)",
  up: "Fly up",
  down: "Fly down",
  precise: "Precision flight",
  fly: "Lock / unlock freecam",
  free: "Return to freecam",
  focus: "Frame selection",
  camera: "Place camera",
  cycle: "Cycle cameras",
  throw: "Throw held object",
  rotateGrab: "Rotate held object",
  tools: "Toggle toolbar",
  wheel: "Quick wheel",
  prevRow: "Previous hotbar row",
  nextRow: "Next hotbar row",
  stack: "Expand / fold hotbar",
  search: "Search tools",
  edit: "Edit character",
  remove: "Remove selection",
  hide: "Clean view",
  photo: "Take photo",
  pause: "Pause time",
  step: "Step physics",
  slow: "Slow motion",
  record: "Start / stop recording",
  replay: "Review last take",
  save: "Save scene",
  open: "Open scene",
  duplicate: "Duplicate selection",
  selectAll: "Select all",
  undo: "Undo",
  redo: "Redo",
  find: "Search shortcut",
};
export const keyName = (s: string) =>
  s
    .replace(/^(Key|Digit)/, "")
    .replace(/^(Control|Shift|Alt)(Left|Right)$/, (_, k) => (k === "Control" ? "Ctrl" : k))
    .replace("Period", ".")
    .replace("Comma", ",")
    .replace("Minus", "-")
    .replace("Equal", "=")
    .replace("BracketLeft", "[")
    .replace("BracketRight", "]")
    .replace("Slash", "/")
    .replace("Arrow", "")
    .replace("Numpad", "Num ");
export function canonical(code: string) {
  return code.replace(/^(Control|Shift|Alt)Right$/, "$1Left");
}
const fps = 1,
  build = 2,
  chord = 4;
const modes: Record<Binding, number> = {
  forward: fps | build,
  back: fps | build,
  left: fps | build,
  right: fps | build,
  sprint: fps | build,
  crouch: fps,
  jump: fps,
  use: fps,
  punch: fps,
  kick: fps,
  reload: fps | build,
  ragdoll: fps | build,
  release: fps | build,
  possess: fps | build,
  inventory: fps,
  talk: fps | build,
  up: build,
  down: build,
  precise: build,
  fly: fps | build,
  free: fps | build,
  focus: build,
  camera: build,
  cycle: build,
  throw: build,
  rotateGrab: build,
  tools: fps | build,
  wheel: build,
  prevRow: build,
  nextRow: build,
  stack: build,
  search: build,
  edit: fps | build,
  remove: build,
  hide: fps | build,
  photo: fps | build,
  pause: fps | build,
  step: fps | build,
  slow: fps | build,
  record: fps | build,
  replay: fps | build,
  save: chord,
  open: chord,
  duplicate: chord,
  selectAll: chord,
  undo: chord,
  redo: chord,
  find: chord,
};
export const chords = actions.filter((k) => modes[k] === chord);
export const keyGroups = {
  "First person": [
    "forward",
    "back",
    "left",
    "right",
    "sprint",
    "crouch",
    "jump",
    "use",
    "talk",
    "punch",
    "kick",
    "reload",
    "ragdoll",
    "release",
    "possess",
    "inventory",
  ],
  Freecam: [
    "forward",
    "back",
    "left",
    "right",
    "sprint",
    "precise",
    "up",
    "down",
    "fly",
    "free",
    "focus",
    "camera",
    "cycle",
  ],
  Sandbox: [
    "tools",
    "wheel",
    "prevRow",
    "nextRow",
    "stack",
    "search",
    "edit",
    "throw",
    "rotateGrab",
    "remove",
    "hide",
    "photo",
    "pause",
    "step",
    "slow",
    "record",
    "replay",
    "ragdoll",
    "reload",
    "release",
    "possess",
  ],
  Shortcuts: chords,
} satisfies Record<string, Binding[]>;
export const nameFor = (keys: Keymap, k: Binding) =>
  (modes[k] === chord ? "Ctrl + " : "") + keyName(keys[k]);

export function reserved(k: Binding, code: string) {
  if (
    !/^(Key[A-Z]|F(?:[1-9]|1\d|2[0-4])|Numpad\w{1,15}|Arrow(Up|Down|Left|Right)|(?:Shift|Alt|Control)Left|Space|Tab|Enter|Delete|Backspace|Home|End|Insert|CapsLock|PageUp|PageDown|Minus|Equal|Period|Comma|Quote|Semicolon|(?:Back|IntlBack)?[sS]lash|BracketLeft|BracketRight|IntlRo|IntlYen)$/.test(
      code,
    )
  )
    return true;
  if (["F1", "F2", "F3", "F6", "F12"].includes(code)) return true;
  return (
    /^(Shift|Control|Alt)Left$/.test(code) &&
    !["crouch", "sprint", "precise", "rotateGrab"].includes(k)
  );
}
function clashes(keys: Keymap, k: Binding, code: string) {
  return actions.filter((a) => a !== k && !!(modes[k] & modes[a]) && keys[a] === code);
}
// Keep working custom assignments (including swaps) when loading old settings.
// Each pass restores at least one non-default key, even in a chain of collisions.
export function recoverKeys(input: unknown) {
  const keys = { ...bindings },
    repaired = new Set<Binding>();
  for (const k of actions) {
    const code = (input as Partial<Keymap> | null)?.[k];
    if (code === undefined) continue;
    if (typeof code !== "string" || reserved(k, canonical(code))) repaired.add(k);
    else keys[k] = canonical(code);
  }
  for (let pass = 0; pass < actions.length; pass++) {
    let changed = false;
    for (const k of actions) {
      if (keys[k] === bindings[k]) continue;
      const others = clashes(keys, k, keys[k]);
      if (!others.length) continue;
      // Default owners take priority, then the earliest custom assignment.
      if (others.some((a) => keys[a] === bindings[a] || actions.indexOf(a) < actions.indexOf(k))) {
        keys[k] = bindings[k];
        repaired.add(k);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return { keys, repaired: [...repaired] };
}
export function propose(keys: Keymap, k: Binding, raw: string) {
  const code = canonical(raw),
    conflicts = clashes(keys, k, code);
  const next = { ...keys, [k]: code };
  if (reserved(k, code)) return { code, conflicts: [], reason: "reserved" } as const;
  // A shared action can collide with two mutually exclusive actions. Only
  // offer a swap when every resulting binding works in all of its modes.
  for (const a of conflicts) next[a] = keys[k];
  if (conflicts.some((a) => reserved(a, next[a]) || clashes(next, a, next[a]).length))
    return { code, conflicts, reason: "occupied" } as const;
  return { code, conflicts, next, reason: "" } as const;
}
