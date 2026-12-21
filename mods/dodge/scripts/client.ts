import { registerActivity, registerPack, type Part, type Subject } from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";

const red = "#fd4c57",
  cream = "#ffffcd",
  ink = "#37223e";
function eye(k: number): Part[] {
  return [
    { shape: "ball", size: [0.22, 0.25, 0.19], position: [k * 0.16, 0.056, 0.355], color: cream },
    { shape: "ball", size: [0.118, 0.127, 0.1], position: [k * 0.137, 0.071, 0.438], color: ink },
    {
      shape: "box",
      size: [0.266, 0.057, 0.091],
      position: [k * 0.145, 0.161, 0.428],
      angles: [0, 0, k * 23],
      color: ink,
    },
  ];
}
registerPack({
  props: [
    {
      id: "fruit",
      name: "Angry fruit",
      category: "Arcade",
      shape: "ball",
      size: [0.86, 0.86, 0.86],
      color: red,
      mass: 2.5,
      bounce: 0.73,
      parts: [
        ...eye(-1),
        ...eye(1),
        {
          shape: "box",
          size: [0.073, 0.245, 0.073],
          position: [0.034, 0.444, 0],
          angles: [0, 0, -12],
          color: ink,
        },
        {
          shape: "ball",
          size: [0.31, 0.119, 0.168],
          position: [-0.1, 0.509, 0.007],
          angles: [0, 0, -22],
          color: "#8cdd55",
        },
        { shape: "box", size: [0.23, 0.041, 0.087], position: [0, -0.116, 0.387], color: ink },
      ],
    },
  ],
});
const limit = (n: number, s: number) => Math.min(s, Math.max(-s, n));
const chest = (a: Subject): Point3 => [a.at[0], a.at[1] + 0.86, a.at[2]];
registerActivity({
  provider: "dodge",
  color: red,
  duration: 60,
  events: ["shot", "detonate"],
  tool: {
    id: "play",
    name: "Bad Apple",
    target: "surface",
    item: { label: "Dodge" },
    hint: "Click ground, then switch to a blaster. Shoot the angry apple to send it after a friend. Survive for points. A hit costs five. Click the game again to end.",
  },
  plan: {
    parts: [
      { id: "ball", prop: "fruit", at: [0, 1.45, 0], options: { gravity: 0, friction: 0.2 } },
    ],
  },
  play({ round: r, view, actors, object, label, send, hint, points, event: e }) {
    const ball = object("ball")!,
      time = view.seconds,
      age = time - r.started;
    const delta = (to: Point3) => to.map((c, i) => c - ball.at[i]) as Point3;
    const range = (a: Subject) => Math.hypot(...delta(chest(a)));
    const everybody = actors.filter((a) => Number.isFinite(range(a)));
    if (!everybody.length) return;
    const alternate = (previous?: string) =>
      everybody
        .filter((a) => a.id !== previous)
        .sort((a, b) => (r.scores[b.id] ?? 0) - (r.scores[a.id] ?? 0) || range(a) - range(b))[0] ??
      everybody[0];
    const redirect = (a: Subject, amount: number) => {
      const next = alternate(a.id);
      const dir = delta(chest(a)),
        len = Math.max(0.2, Math.hypot(...dir));
      const impulse = dir.map(
        (v, i) => ball.mass * ((i === 1 ? 2 : 0) - (v * 8) / len - ball.velocity[i]),
      ) as Point3;
      send({ op: "impulse", id: ball.id, vector: impulse });
      points(a, amount);
      r.data.target = next.id;
      r.data.safe = time + 1.15;
      hint((amount > 0 ? "Parry!  +2" : "Bonk!  −5") + "  ·  " + label(a));
    };
    const safe = Number(r.data.safe ?? r.started + 2.5);
    if (e.kind === "shot" || e.kind === "detonate") {
      const shooter = everybody.find((a) => a.id === e.shooter);
      const hit =
        e.kind === "shot"
          ? e.hits.some((h) => h.id === ball.id)
          : Math.hypot(...delta(e.at)) < e.radius;
      if (shooter && hit && time >= safe) redirect(shooter, 2);
      return;
    }
    const second = Math.floor(age);
    if (second !== r.data.second) {
      r.data.second = second;
      for (const a of everybody) points(a, second ? 1 : 0);
    }
    if (time < safe) {
      if (age < 2.5) hint("Shoot the apple!  ·  " + Math.ceil(2.5 - age));
      return;
    }
    const victim = everybody.find((a) => range(a) < 1.05);
    if (victim) {
      send({ op: "blast", at: ball.at, radius: 3.7, power: 17 });
      redirect(victim, -5);
      return;
    }
    const target = everybody.find((a) => a.id === r.data.target) ?? alternate();
    r.data.target = target.id;
    const d = delta(chest(target)),
      dist = Math.hypot(...d);
    if (dist > 23 || ball.at[1] < -3 || ball.fixed) {
      if (ball.fixed) send({ op: "freeze", id: ball.id, enabled: false });
      send({
        op: "move",
        id: ball.id,
        at: [target.at[0] + 3, target.at[1] + 2.5, target.at[2] + 3],
      });
      r.data.safe = time + 1;
      return;
    }
    const speed = Math.min(11, 3.8 + age * 0.12);
    const vector = d.map(
      (n, i) => ball.mass * limit(((n * speed) / dist - ball.velocity[i]) * 0.62, 6),
    ) as Point3;
    send({ op: "impulse", id: ball.id, vector });
    hint("Hunting " + label(target) + "   ·   " + Math.round(dist) + " m");
  },
});
