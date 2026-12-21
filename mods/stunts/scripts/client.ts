import { registerPack, type Clip } from "@mods/playground";
import { PoseMath as P, type Point3 } from "@whatever-engine/api";
import { props, stages } from "./props.ts";
import { mounts } from "./mounts.ts";

// Ordinary data extensions. Local references in stage, animation and menu
// definitions are resolved relative to this pack by the Playground.
function loop(id: string, name: string, duration: number, keys: Record<string, Point3[]>): Clip {
  return {
    id,
    name,
    duration,
    loop: true,
    tracks: Object.fromEntries(
      Object.entries(keys).map(([joint, angles]) => [
        joint,
        angles.map((v, i) => ({
          time: (i / (angles.length - 1)) * duration,
          rotation: P.euler(...v),
        })),
      ]),
    ),
  };
}
registerPack({
  props,
  stages,
  mounts,
  animations: [
    loop("stretch", "Morning stretch", 3.7, {
      armL: [
        [0, 0, 0],
        [-13, 0, 102],
        [-8, 0, 120],
        [0, 0, 0],
      ],
      armR: [
        [0, 0, 0],
        [-13, 0, -102],
        [-8, 0, -120],
        [0, 0, 0],
      ],
      chest: [
        [0, 0, 0],
        [-10, 0, -5],
        [-10, 0, 5],
        [0, 0, 0],
      ],
      neck: [
        [0, 0, 0],
        [-21, 0, 0],
        [0, 0, 0],
      ],
    }),
    loop("shuffle", "Side shuffle", 1.56, {
      waist: [
        [0, 0, 0],
        [0, 12, 14],
        [0, 0, 0],
        [0, -12, -14],
        [0, 0, 0],
      ],
      armL: [
        [-22, 0, -29],
        [-57, 0, 48],
        [-22, 0, -29],
      ],
      armR: [
        [-57, 0, -48],
        [-22, 0, 29],
        [-57, 0, -48],
      ],
      head: [
        [0, 0, 12],
        [0, 0, -12],
        [0, 0, 12],
      ],
    }),
    loop("salute", "Salute", 2.4, {
      armL: [
        [0, 0, 0],
        [-25, 12, 65],
        [-25, 12, 65],
        [0, 0, 0],
      ],
      forearmL: [
        [0, 0, 0],
        [-17, -10, 107],
        [-17, -10, 107],
        [0, 0, 0],
      ],
      neck: [
        [0, 0, 0],
        [15, 11, -7],
        [0, 0, 0],
      ],
    }),
    loop("wiggle", "Tail wiggle", 0.79, {
      tail: [
        [0, -22, 0],
        [0, 22, 0],
        [0, -22, 0],
      ],
      "tail.4": [
        [15, 13, 0],
        [-14, -13, 0],
        [15, 13, 0],
      ],
    }),
  ],
  scenarios: [
    { id: "wave", name: "Hello there", action: "wave", duration: 9 },
    { id: "fall", name: "Bad landing", action: "fall", duration: 10 },
    { id: "orbit", name: "Showcase", action: "orbit", duration: 12 },
    { id: "disco", name: "Dance break", action: "dance", duration: 10, animation: "shuffle" },
    {
      id: "float",
      name: "Gravity failure",
      action: "float",
      duration: 12,
      props: [
        { prop: "cube", at: [-0.93, 0.56, 0.2] },
        { prop: "ball", at: [0.87, 1.36, -0.14] },
      ],
    },
    {
      id: "kick",
      name: "Target practice",
      action: "kick",
      duration: 10,
      props: [{ prop: "ball", at: [0.2, 0.27, 0.68] }],
    },
    { id: "jump", name: "On the bounce", action: "jump", duration: 9 },
    { id: "turn", name: "Warm-up", action: "turn", duration: 11, animation: "stretch" },
  ],
});
