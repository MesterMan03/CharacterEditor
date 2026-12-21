// Every feature in this pack runs in this mod's VM. The only contracts
// it consumes are published SDK types, messages and Stunt Workshop prop IDs.
import {
  registerPack,
  registerTool,
  registerBehavior,
  onPlayground,
  type Part,
  type Subject,
} from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";
import { blueprints, dominoes } from "./plans.ts";
const navy = "#33324f",
  mint = "#76e3d3",
  blush = "#fa6380",
  gold = "#ffcd5f",
  white = "#fff2db";
const ball = (size: number, position: Point3, color: string): Part => ({
  shape: "ball",
  size: [size, size, size],
  position,
  color,
});
const disc = (d: number, z: number, color: string): Part => ({
  shape: "cylinder",
  size: [d, 0.018, d],
  angles: [90, 0, 0],
  position: [0, 0.018, z],
  color,
});
registerPack({
  blueprints,
  props: [
    {
      id: "boom",
      name: "Candy bar",
      category: "Midway",
      shape: "box",
      color: blush,
      size: [6.5, 0.24, 0.31],
      parts: [
        ...Array.from({ length: 11 }, (_, n): Part => ({
          shape: "box",
          size: [0.16, 0.258, 0.33],
          color: white,
          position: [(n - 5) * 0.57, 0, 0],
        })),
        ball(0.38, [-3.14, 0, 0], gold),
        ball(0.38, [3.14, 0, 0], gold),
      ],
    },
    {
      id: "target",
      name: "Bullseye",
      category: "Midway",
      shape: "box",
      size: [0.62, 0.73, 0.265],
      color: mint,
      boundsOnly: true,
      mass: 1.6,
      parts: [
        { shape: "box", size: [0.56, 0.07, 0.29], position: [0, -0.329, 0], color: gold },
        { shape: "box", size: [0.122, 0.16, 0.126], position: [0, -0.265, 0], color: navy },
        disc(0.616, 0, navy),
        disc(0.56, 0.014, blush),
        disc(0.406, 0.027, white),
        disc(0.25, 0.04, blush),
        disc(0.115, 0.053, gold),
      ],
    },
    {
      id: "buddy",
      name: "Bounce buddy",
      shape: "ball",
      category: "Midway",
      size: [0.66, 0.66, 0.66],
      color: mint,
      bounce: 0.75,
      mass: 1.6,
      parts: [
        ...[-1, 1].flatMap((k) => [
          ball(0.2, [k * 0.122, 0.11, 0.25], white),
          ball(0.094, [k * 0.122, 0.107, 0.323], navy),
          ball(0.084, [k * 0.196, -0.016, 0.26], blush),
        ]),
        { shape: "box", size: [0.074, 0.042, 0.044], position: [0, -0.036, 0.314], color: navy },
        ball(0.137, [0, 0.314, 0], gold),
      ],
    },
  ],
  events: ["shot", "built", "remove"],
  readouts: [{ id: "targets", name: "Bullseyes", key: "score", color: gold }],
});
onPlayground(({ view, event, state, dispatch }) => {
  if (event.kind === "built" && event.plan === "midway:gallery" && typeof state.score !== "number")
    dispatch({ op: "set", key: "score", value: 0 });
  if (
    event.kind === "remove" &&
    typeof state.score === "number" &&
    !view.objects.some((o) => o.type === "midway:target")
  )
    dispatch({ op: "set", key: "score", value: null });
  if (event.kind !== "shot") return;
  const ids = new Set(event.hits.map((t) => t.id));
  const hits = view.objects.filter((o) => o.type === "midway:target" && ids.has(o.id));
  if (!hits.length) return;
  dispatch(
    { op: "count", key: "score", by: hits.length },
    ...hits.map((o) => ({ op: "impulse" as const, id: o.id, vector: [0, 5, 0] as Point3 })),
  );
});
registerBehavior(
  {
    id: "fetch",
    name: "Fetch a friend",
    target: "dynamic",
    interval: 0.18,
    description:
      "Attach to a loose prop, like a ball. Walk within 18 m and it hops after the nearest character. It slows down about a metre away. Increase Speed to make it chase faster.",
    settings: [{ key: "speed", name: "Speed", value: 2.9, min: 0.5, max: 9, step: 0.1 }],
  },
  ({ view, event, dispatch }) => {
    if (event.kind !== "think") return;
    const me = view.objects.find((o) => o.id === event.id);
    if (!me || me.kind !== "prop" || me.fixed) return;
    let best: Subject | undefined,
      range = 18;
    for (const a of view.objects) {
      if (a.kind !== "actor") continue;
      const d = Math.hypot(me.at[0] - a.at[0], me.at[2] - a.at[2]);
      if (d < range) {
        best = a;
        range = d;
      }
    }
    if (!best) return;
    const speed =
      Math.min(Number(event.settings.speed), Math.max(0, (range - 0.88) * 3)) /
      Math.max(0.001, range);
    const impulse = (k: number) =>
      Math.max(
        -18,
        Math.min(18, ((best!.at[k] - me.at[k]) * speed - me.velocity[k]) * me.mass * 0.42),
      );
    dispatch({
      op: "impulse",
      id: me.id,
      vector: [
        impulse(0),
        Math.abs(me.velocity[1]) < 0.24 && range > 1 ? Math.min(8, me.mass * 2.8) : 0,
        impulse(2),
      ],
    });
  },
);
registerTool(
  {
    id: "trail",
    name: "Domino printer",
    category: "Midway",
    hint: "Click a surface to lay a curved run. Push the first tile.",
    settings: [
      { key: "pieces", name: "Number of tiles", value: 22, min: 3, max: 56, step: 1 },
      { key: "arc", name: "Turn per tile", value: 7, min: -14, max: 14, step: 0.5 },
    ],
  },
  ({ event, dispatch }) => {
    if (event.kind !== "use") return;
    const [x, , z] = event.hit.direction;
    dispatch({
      op: "build",
      plan: dominoes(Math.round(Number(event.settings.pieces)), Number(event.settings.arc)),
      at: event.hit.at,
      yaw: (Math.atan2(x, z) * 180) / Math.PI,
    });
  },
);
