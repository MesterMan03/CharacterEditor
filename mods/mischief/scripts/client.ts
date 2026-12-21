// Example for add-on authors. All gameplay runs through the public SDK.
// No dependency on editor files, render handles or internal actor classes.
import { registerPack, registerTool, registerItem } from "@mods/playground";

registerPack({
  props: [
    {
      id: "comet",
      name: "Comet",
      shape: "ball",
      size: [0.62, 0.62, 0.62],
      mass: 7,
      bounce: 0.94,
      color: "#f468ae",
      category: "Mischief",
    },
  ],
  settings: [{ key: "power", name: "Force multiplier", min: 0.25, max: 3, step: 0.25, value: 1 }],
});
registerItem(
  {
    id: "pop",
    item: { icon: "bolt", color: "#ffcf88", label: "Pop", secondary: "Pull objects inward" },
    guest: true,
    name: "Popcorn",
    category: "Mischief",
    hint: "Click near anything to launch it.",
    settings: [
      { key: "radius", name: "Blast radius", min: 1, max: 12, value: 5 },
      { key: "force", name: "Power", min: 1, max: 50, value: 15 },
    ],
  },
  ({ event, dispatch, settings }) => {
    if (event.kind !== "use") return;
    dispatch({
      op: "blast",
      at: event.hit.at,
      radius: Number(event.settings.radius),
      power: Number(event.settings.force) * Number(settings.power) * (event.hit.secondary ? -1 : 1),
    });
  },
);
registerTool(
  {
    id: "meteor",
    item: { icon: "spark", color: "#ff9ddc", label: "Rain" },
    guest: true,
    name: "Meteor shower",
    category: "Mischief",
    hint: "Click a target to rain bouncy comets.",
    settings: [{ key: "count", name: "Comets", min: 1, max: 12, step: 1, value: 6 }],
  },
  ({ event, dispatch }) => {
    if (event.kind !== "use") return;
    const [x, y, z] = event.hit.at;
    dispatch(
      ...Array.from({ length: Number(event.settings.count) }, (_, i) => ({
        op: "spawn" as const,
        prop: "comet",
        at: [x + Math.sin(i * 2.4) * 1.3, y + 6 + i * 0.62, z + Math.cos(i * 2.4) * 1.3] as [
          number,
          number,
          number,
        ],
        velocity: [0, -6, 0] as [number, number, number],
      })),
    );
  },
);
registerTool(
  {
    id: "disco",
    name: "Dance infection",
    category: "Mischief",
    hint: "Make nearby characters join a dance.",
    settings: [{ key: "radius", name: "Spread", min: 1, max: 20, value: 8 }],
  },
  ({ event, view, dispatch }) => {
    if (event.kind !== "use") return;
    const [x, , z] = event.hit.at;
    const actors = view.objects.filter(
      (o) =>
        o.kind === "actor" && Math.hypot(o.at[0] - x, o.at[2] - z) < Number(event.settings.radius),
    );
    dispatch(...actors.map((o) => ({ op: "animate" as const, id: o.id, clip: "dance" })), {
      op: "say",
      text: "Dancing · " + actors.length,
    });
  },
);
