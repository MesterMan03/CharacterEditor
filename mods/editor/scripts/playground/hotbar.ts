// Keep the first nine cells at their original offsets. A missing pack must
// never shift another tool onto a number the user expects to be harmless.
export const hotbars = [
  [
    "select",
    "grab",
    "move",
    "freeze",
    "ragdoll",
    "blast",
    "prop-stunts:mirror",
    "link",
    "remove",
    "use",
  ],
  [
    "move",
    "rotate",
    "scale",
    "paint",
    "prop-stunts:block",
    "prop-stunts:plank",
    "prop-stunts:pad",
    "link",
    "wire",
    "unlink",
  ],
  ["grab", "push", "pull", "field", "limp", "stand", "pin", "pose-joint", "camera", "possess"],
  [
    "gun-blasters:zip",
    "gun-blasters:soda",
    "gun-blasters:confetti",
    "gun-blasters:needle",
    "gun-blasters:skip",
    "gun-blasters:hoover",
    "prop-stunts:ball",
    "prop-stunts:crate",
    "prop-stunts:barrel",
    "stand",
  ],
] as const;
export const rowLetters = ["A", "B", "C", "D"] as const;
export const hotkeys = "1234567890";
export const cell = (row: number, n: number) => row * hotkeys.length + n;
export const wrap = (row: number) => (row + hotbars.length) % hotbars.length;
export function restoreSlots(slots: unknown) {
  if (!Array.isArray(slots)) return [];
  return slots
    .slice(0, hotkeys.length * hotbars.length)
    .map((x) =>
      typeof x === "string" && /^[A-Za-z0-9_-]{1,72}(:[A-Za-z0-9_-]{1,64})?$/.test(x) ? x : "",
    );
}
