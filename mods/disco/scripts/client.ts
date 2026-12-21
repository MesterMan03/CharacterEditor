import { registerActivity, registerPack, type Part } from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";

const mint = "#46ffd5",
  stop = "#ff395d",
  amber = "#ffbe40",
  ink = "#201833";
const rim = Array.from({ length: 16 }, (_, i): Part => {
  const a = (i * Math.PI) / 8;
  return {
    shape: "box",
    size: [0.12, 0.12, 0.32],
    position: [0.98 * Math.cos(a), 0, 0.98 * Math.sin(a)],
    angles: [0, -22.5 * i, 0],
    color: i % 2 ? "#f985ff" : "#84f7ff",
  };
});
registerPack({
  props: [
    {
      id: "saucer",
      name: "Disco bouncer",
      category: "Arcade",
      item: false,
      shape: "cylinder",
      size: [1.86, 0.55, 1.86],
      fixed: true,
      color: mint,
      parts: [
        ...rim,
        { shape: "ball", size: [1.38, 1.21, 1.38], position: [0, 0.24, 0], color: "#736af3" },
        { shape: "cylinder", size: [1.53, 0.14, 1.53], position: [0, -0.27, 0], color: ink },
        ...[-1, 1].flatMap((k): Part[] => [
          {
            shape: "box",
            size: [0.48, 0.21, 0.12],
            position: [0.24 * k, 0.47, 0.58],
            angles: [0, 0, k * 14],
            color: ink,
          },
          {
            shape: "box",
            size: [0.21, 0.048, 0.14],
            position: [0.25 * k, 0.49, 0.59],
            angles: [0, 0, k * 14],
            color: mint,
          },
        ]),
      ],
    },
  ],
});

// Each green period has a different length. The amber grace period lets
// people brake, so honest network delay doesn't count as moving on red.
const beats = [5.7, 3.8, 4.7, 3.3, 4.4, 2.9];
registerActivity({
  provider: "disco",
  color: mint,
  duration: 44,
  tool: {
    id: "play",
    name: "Disco Panic",
    target: "surface",
    item: { label: "Disco" },
    hint: "Click the floor to call a UFO. Travel two metres on green. Brake on amber, freeze on red. A clean stop scores two. Move on red and the UFO boots you skyward.",
  },
  plan: { parts: [{ id: "dj", prop: "saucer", at: [0, 2.6, 0] }] },
  play({ view, round: r, object, actors, hint, send, points, label, finish }) {
    const dj = object("dj")!,
      data = r.data,
      now = view.seconds;
    const i = Number(data.turn ?? 0),
      since = now - Number(data.start ?? r.started);
    const run = beats[i],
      stopAt = run + 0.9,
      end = stopAt + 1.85;
    const phase = since < run ? "Run" : since < stopAt ? "Brake" : "Freeze";
    if (data.phase !== phase) {
      data.phase = phase;
      send({
        op: "paint",
        id: dj.id,
        color: phase === "Run" ? mint : phase === "Brake" ? amber : stop,
      });
    }
    // Low-frequency commands keep an animated stage prop inexpensive over a link.
    const step = Math.floor(since * 6);
    if (data.step !== step) {
      data.step = step;
      const [x, y, z] = r.origin;
      const t = (now - r.started) * 1.6;
      send({
        op: "move",
        id: dj.id,
        at: [x, y + 2.6 + 0.16 * Math.sin(2 * t), z],
        angles: [0, 28 * Math.sin(t), phase === "Run" ? Math.sin(4 * t) * 9 : 0],
      });
    }
    const distance = (v: Point3, w: Point3) => Math.hypot(v[0] - w[0], v[2] - w[2]);
    for (const a of actors) {
      const key = "p_" + a.id;
      const record = (data[key] ??= { from: a.at, ran: false, caught: false }) as {
        from: Point3;
        ran: boolean;
        caught: boolean;
        anchor?: Point3;
      };
      if (!Object.hasOwn(r.scores, a.id)) points(a, 0);
      if (phase !== "Freeze") {
        if (distance(record.from, a.at) >= 2) record.ran = true;
        continue;
      }
      record.anchor ??= a.at;
      if (!record.caught && distance(record.anchor, a.at) > 0.21) {
        record.caught = true;
        data.bounced = label(a);
        points(a, -1);
        // A small physical pulse also works on guest-controlled participants.
        // Leave their control claims and their own input stream intact.
        send({ op: "blast", at: [a.at[0], a.at[1] - 0.18, a.at[2]], radius: 0.54, power: 13.5 });
      }
      if (since >= end && record.ran && !record.caught) points(a, 2);
    }
    if (since >= end) {
      if (i === beats.length - 1) finish();
      else r.data = { turn: i + 1, start: now };
      return;
    }
    hint(
      phase === "Run"
        ? "Go  ·  2 m  ·  " + Math.ceil(run - since)
        : phase === "Brake"
          ? "Brake!"
          : data.bounced
            ? String(data.bounced) + " bounced!"
            : "Freeze!",
    );
  },
});
