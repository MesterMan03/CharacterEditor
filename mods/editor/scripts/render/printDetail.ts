// The engine counts *all* draws against 32 Mi vertices per pass. The
// standalone coat budget cannot predict how many indices and extra
// strands will be needed by a fitted face, hands and mounted accessories.
// Shorten strips for the print pass only. Keep the roots, details and dye.
export function printSteps(guides: number, copies: number, requested: number, reserved: number) {
  const budget = (32 << 20) - reserved;
  for (let steps = requested; steps >= 1; steps--) {
    const children = (copies - 1) * (Math.min(steps, 5) + 1);
    if (2 * guides * (steps + 1 + children) <= budget) return steps;
  }
  throw Error("The visible mesh and pile exceed the PNG vertex limit.");
}
