import { registerPack, registerActivity, type Part } from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";

const butter = "#ffcf51",
  pink = "#ff5789",
  plum = "#432855";
const rim = Array.from({ length: 16 }, (_, i): Part => {
  const a = (i * Math.PI) / 8;
  return {
    shape: "box",
    size: [0.11, 0.03, 0.43],
    position: [1.37 * Math.cos(a), 0.078, 1.37 * Math.sin(a)],
    angles: [0, -22.5 * i, 0],
    color: i % 2 ? pink : butter,
  };
});
registerPack({
  props: [
    {
      id: "pad",
      name: "Popcorn pad",
      shape: "cylinder",
      size: [3, 0.13, 3],
      fixed: true,
      color: plum,
      item: false,
      parts: [
        ...rim,
        { shape: "cylinder", size: [2.46, 0.04, 2.46], position: [0, 0.074, 0], color: butter },
        ...[-1, 1].map((k): Part => ({
          shape: "box",
          size: [0.24, 0.035, 1.06],
          position: [0.28 * k, 0.1, 0],
          angles: [0, 34 * k, 0],
          color: plum,
        })),
      ],
    },
  ],
});
const destinations = [
  [0, 0],
  [4, 2],
  [-2, 4],
  [-4, -2],
  [2, -3],
  [0, 2],
  [4, -1],
  [-3, 0],
  [1, -4],
];
registerActivity({
  provider: "popcorn",
  color: butter,
  duration: 46,
  tool: {
    id: "play",
    name: "Popcorn",
    target: "surface",
    item: { label: "Pop!" },
    hint: "Click open floor. Race onto the yellow pad before the countdown hits zero. Everyone on it scores and gets launched! Click again to clear.",
  },
  plan: { parts: [{ id: "goal", prop: "pad", at: [0, 0.065, 0] }] },
  play({ view, round: r, actors, object, points, send, hint, finish }) {
    const pad = object("goal")!;
    const n = Number(r.data.index ?? 0),
      until = Number(r.data.due ?? r.started + 6);
    const [x, y, z] = pad.at;
    const near = actors.filter(
      (a) => Math.abs(a.at[1] - y) < 1.9 && Math.hypot(a.at[0] - x, a.at[2] - z) < 1.62,
    );
    const wait = until - view.seconds;
    const seconds = Math.max(0, Math.ceil(wait));
    if (wait > 0) {
      hint((near.length ? "Hold on!" : "Get on yellow") + "  ·  " + seconds);
      if (wait < 1.1 && !r.data.lit) {
        r.data.lit = true;
        send({ op: "paint", id: pad.id, color: pink });
      }
      return;
    }
    for (const a of near) points(a, n >= 6 ? 2 : 1);
    send({ op: "blast", at: [x, y - 0.65, z], radius: 3.4, power: 18 + n });
    if (n + 1 === destinations.length) {
      finish();
      return;
    }
    const next = destinations[n + 1],
      o = r.origin;
    const at: Point3 = [o[0] + next[0], o[1] + 0.065, o[2] + next[1]];
    send({ op: "move", id: pad.id, at }, { op: "paint", id: pad.id, color: plum });
    r.data = { index: n + 1, due: view.seconds + (n >= 4 ? 3.6 : 5), lit: false };
    hint(n >= 5 ? "Double points!" : "Find yellow!");
  },
});
