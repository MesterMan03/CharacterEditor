// The whole pack is portable. No privileged editor imports or hard-coded
// gun IDs in the sandbox. Model parts are in grip-local metres.
import { Audio, type Point3 } from "@whatever-engine/api";
import { registerPack, onWeaponCue, type Part, type Weapon } from "@mods/playground";

const shell = "#ecebf4",
  grip = "#353247",
  ink = "#201f33",
  rail = "#77748c",
  black = "#111328";
function box(position: Point3, size: Point3, color: string, angles?: Point3): Part {
  return { shape: "box", position, size, color, angles };
}
function tube(x: number, y: number, z: number, r: number, length: number, color: string): Part {
  return {
    shape: "cylinder",
    size: [r, length, r],
    position: [x, y, z],
    angles: [90, 0, 0],
    color,
  };
}
function model(
  color: string,
  length: number,
  style: "sidearm" | "pump" | "repeater" | "scope" | "coil" | "sucker",
): Pick<Weapon, "parts" | "muzzle" | "support"> {
  const long = style !== "sidearm";
  const l = long ? 0.26 : 0.17;
  const parts: Part[] = [
    box([0, -0.013, -0.012], [0.057, 0.195, 0.078], grip, [15, 0, 0]),
    box([0, -0.09, -0.033], [0.066, 0.046, 0.09], color, [15, 0, 0]),
    box([0, 0.086, 0.055], [0.096, 0.089, l], shell),
    box([0, 0.129, 0.054], [0.074, 0.026, l + 0.004], grip),
    box([0, 0.116, 0.062], [0.099, 0.02, l * 0.77], color),
    box([0, 0.043, 0.071], [0.088, 0.025, l * 0.85], rail),
    tube(0, 0.086, (length + 0.08) * 0.5, 0.063, length - 0.08, grip),
    tube(0, 0.086, length - 0.028, 0.081, 0.069, color),
    tube(0, 0.086, length + 0.009, 0.05, 0.009, black),
    tube(0, 0.086, length + 0.014, 0.02, 0.004, shell),
    box([0, 0.15, -0.017], [0.038, 0.017, 0.031], ink),
    box([0, 0.16, -0.02], [0.015, 0.009, 0.015], color),
    box([0, 0.143, 0.126], [0.012, 0.025, 0.014], color),
  ];
  for (const sign of [-1, 1])
    for (let i = 0; i < 4; i++)
      parts.push(
        box([sign * 0.049, 0.084, 0.013 + i * 0.029], [0.009, 0.033, 0.014], grip, [24, 0, 0]),
      );
  if (long) {
    parts.push(
      box([0, 0.071, -0.127], [0.07, 0.071, 0.134], grip),
      box([0, 0.066, -0.165], [0.086, 0.092, 0.047], color),
    );
    parts.push(box([0, 0.022, 0.197], [0.082, 0.041, 0.134], ink));
  }
  switch (style) {
    case "sidearm":
      parts.push(tube(0, 0.09, 0.171, 0.097, 0.039, rail));
      break;
    case "pump":
      parts.push(
        tube(0, 0.011, 0.317, 0.063, 0.364, rail),
        tube(0, 0.006, 0.269, 0.093, 0.162, color),
        tube(0, 0.011, 0.505, 0.06, 0.021, ink),
      );
      for (let i = 0; i < 6; i++) parts.push(tube(0, 0.006, 0.205 + i * 0.024, 0.095, 0.006, grip));
      break;
    case "repeater":
      parts.push(
        box([0, 0.001, 0.12], [0.069, 0.2, 0.08], color, [-12, 0, 0]),
        box([0, -0.084, 0.138], [0.068, 0.046, 0.094], grip, [-12, 0, 0]),
      );
      for (let i = 0; i < 4; i++) parts.push(tube(0, 0.086, 0.196 + i * 0.03, 0.085, 0.014, rail));
      break;
    case "scope":
      parts.push(
        box([0, 0.146, 0.075], [0.052, 0.065, 0.132], rail),
        tube(0, 0.184, 0.076, 0.067, 0.261, ink),
        tube(0, 0.184, 0.18, 0.093, 0.081, color),
        tube(0, 0.184, -0.04, 0.081, 0.061, rail),
        tube(0, 0.184, -0.073, 0.063, 0.008, "#3d626e"),
        tube(0, 0.184, -0.078, 0.047, 0.005, "#91eeff"),
        tube(0, 0.086, 0.273, 0.087, 0.194, shell),
      );
      for (let i = 0; i < 3; i++)
        parts.push(tube(0, 0.086, 0.462 + i * 0.061, 0.076, 0.017, color));
      break;
    case "coil":
      for (let i = 0; i < 6; i++)
        parts.push(
          tube(0, 0.086, 0.19 + i * 0.038, 0.133 - i * 0.009, 0.02, i % 2 ? color : shell),
        );
      break;
    case "sucker":
      parts.push(tube(0, 0.086, 0.265, 0.147, 0.175, shell));
      for (let i = 0; i < 6; i++)
        parts.push(
          tube(0, 0.086, 0.31 + i * 0.023, 0.139 + i * 0.022, 0.028, i % 2 ? color : grip),
        );
      parts.push(
        tube(0, 0.086, 0.451, 0.201, 0.012, ink),
        tube(0, 0.086, 0.46, 0.136, 0.011, color),
      );
      break;
  }
  return {
    parts,
    muzzle: [0, 0.086, length + 0.026],
    support: long
      ? [
          0,
          style === "sucker" ? -0.009 : 0.006,
          style === "pump" ? 0.205 : style === "repeater" ? 0.152 : 0.174,
        ]
      : undefined,
  };
}

const flare = "#ff7448",
  foam = "#ffbd51",
  blue = "#244459";
function launcher(): Weapon {
  const parts: Part[] = [
    box([0, -0.01, -0.006], [0.064, 0.2, 0.08], grip, [15, 0, 0]),
    box([0, -0.084, -0.026], [0.077, 0.05, 0.094], foam, [15, 0, 0]),
    box([0, 0.061, 0.122], [0.104, 0.092, 0.37], blue),
    box([0, 0.01, 0.213], [0.08, 0.141, 0.094], grip, [-14, 0, 0]),
    box([0, -0.043, 0.204], [0.088, 0.041, 0.107], flare, [-14, 0, 0]),
    tube(0, 0.132, 0.118, 0.177, 0.756, blue),
    tube(0, 0.132, -0.196, 0.218, 0.107, grip),
    tube(0, 0.132, -0.23, 0.226, 0.043, flare),
    tube(0, 0.132, -0.264, 0.135, 0.018, ink),
    tube(0, 0.132, -0.277, 0.097, 0.01, foam),
    tube(0, 0.132, 0.057, 0.196, 0.346, shell),
    tube(0, 0.132, -0.096, 0.202, 0.058, flare),
    tube(0, 0.132, 0.22, 0.213, 0.054, flare),
    tube(0, 0.132, 0.384, 0.187, 0.238, ink),
    tube(0, 0.132, 0.5, 0.239, 0.169, flare),
    tube(0, 0.132, 0.564, 0.251, 0.06, foam),
    tube(0, 0.132, 0.593, 0.174, 0.008, black),
    tube(0, 0.132, 0.601, 0.117, 0.013, blue),
    { shape: "ball", size: [0.117, 0.117, 0.147], position: [0, 0.132, 0.612], color: flare },
    box([0, 0.224, 0.074], [0.07, 0.05, 0.137], blue),
    box([0, 0.249, 0.042], [0.045, 0.019, 0.071], "#65fcd1"),
  ];
  for (let i = 0; i < 5; i++) {
    parts.push(tube(0, 0.132, 0.274 + i * 0.033, 0.208, 0.013, rail));
    for (const sign of [-1, 1])
      parts.push(
        box(
          [sign * 0.096, 0.132, -0.026 + i * 0.042],
          [0.013, 0.079, 0.021],
          i === 4 ? flare : blue,
          [-30, 0, 0],
        ),
      );
  }
  return {
    id: "rocket",
    item: { slot: 7, label: "RPG", icon: "rocket" },
    name: "Rocket launcher",
    description:
      "Fire at your feet to rocket jump. Aim behind you to boost forward. Direct hits make characters go floppy.",
    color: foam,
    parts,
    muzzle: [0, 0.132, 0.681],
    support: [0, -0.013, 0.187],
    grip: {
      rest: [-0.218, -0.336, 0.277],
      aim: [-0.103, -0.279, 0.316],
      palm: 49,
      roll: 7,
      reload: [0.048, 0.16, -0.138],
    },
    interval: 0.72,
    magazine: 3,
    reload: 1.75,
    range: 96,
    impulse: 23,
    lift: 3,
    hits: 1,
    seconds: 2.4,
    recoil: 8.1,
    zoom: 1.23,
    projectile: {
      speed: 24,
      radius: 5.8,
      power: 21,
      kick: 13.6,
      self: 0.25,
      parts: [
        { shape: "ball", size: [0.156, 0.156, 0.19], position: [0, 0, -0.094], color: flare },
        tube(0, 0, -0.202, 0.145, 0.223, shell),
        tube(0, 0, -0.133, 0.157, 0.039, foam),
        tube(0, 0, -0.28, 0.158, 0.078, blue),
        box([0, 0, -0.284], [0.024, 0.265, 0.092], flare),
        box([0, 0, -0.284], [0.265, 0.024, 0.092], flare),
        tube(0, 0, -0.332, 0.102, 0.034, foam),
      ],
    },
  };
}
const weapons: Weapon[] = [
  {
    id: "zip",
    grip: { rest: [-0.149, -0.225, 0.403], aim: [0, -0.166, 0.404], roll: -13 },
    item: { slot: 1, label: "Zip", icon: "gun" },
    name: "Zip pistol",
    description: "A precise pop with a quick reset. Three hits disable a limb.",
    color: "#ff9360",
    ...model("#ff9360", 0.24, "sidearm"),
    interval: 0.22,
    magazine: 10,
    reload: 0.81,
    impulse: 5,
    hits: 3,
    seconds: 4.5,
    recoil: 1.55,
    zoom: 1.6,
  },
  {
    id: "soda",
    grip: {
      rest: [-0.196, -0.27, 0.297],
      aim: [0, -0.165, 0.338],
      roll: -7,
      palm: 53,
      reload: [0.025, -0.199, 0.132],
    },
    item: { slot: 2, label: "Soda", icon: "gun" },
    name: "Soda sprayer",
    description: "Hold to shower a target. A little less accurate at a distance.",
    color: "#63edbb",
    ...model("#63edbb", 0.37, "repeater"),
    automatic: true,
    interval: 0.084,
    spread: 1.8,
    magazine: 32,
    reload: 1.22,
    impulse: 2,
    hits: 4,
    seconds: 3.8,
    recoil: 0.81,
    zoom: 1.45,
  },
  {
    id: "confetti",
    grip: {
      rest: [-0.181, -0.284, 0.27],
      aim: [0, -0.171, 0.305],
      roll: 3,
      palm: 85,
      reload: [0, -0.034, 0.137],
    },
    item: { slot: 3, label: "Pop", icon: "blast" },
    name: "Confetti cannon",
    description: "Twelve pellets in a fan. Can hit more than one limb per shot.",
    color: "#ff76b5",
    ...model("#ff76b5", 0.525, "pump"),
    interval: 0.79,
    spread: 8.5,
    pellets: 12,
    magazine: 5,
    reload: 1.41,
    impulse: 21,
    hits: 2,
    seconds: 3.6,
    recoil: 5.7,
    zoom: 1.3,
  },
  {
    id: "needle",
    grip: {
      rest: [-0.177, -0.301, 0.32],
      aim: [0, -0.196, 0.29],
      palm: 67,
      roll: -2,
      reload: [0.074, 0.042, 0.098],
    },
    item: { slot: 4, label: "Star", icon: "target" },
    name: "Stargazer",
    description: "Pinpoint pulse with a scope. Hold aim for 4× magnification.",
    color: "#6bd7ff",
    ...model("#6bd7ff", 0.71, "scope"),
    interval: 0.96,
    range: 340,
    magazine: 4,
    reload: 1.7,
    impulse: 16,
    hits: 2,
    seconds: 6,
    recoil: 4.6,
    zoom: 4,
  },
  {
    id: "skip",
    grip: {
      rest: [-0.205, -0.269, 0.317],
      aim: [0, -0.183, 0.343],
      palm: 37,
      roll: -17,
      reload: [0.076, 0.016, 0.218],
    },
    item: { slot: 5, label: "Skip", icon: "path" },
    name: "Skip shot",
    description: "Bounces three times. Bank a shot off the floor or the mirror.",
    color: "#edcf59",
    ...model("#edcf59", 0.469, "coil"),
    bounces: 3,
    interval: 0.285,
    automatic: true,
    magazine: 14,
    reload: 1.06,
    impulse: 8,
    hits: 3,
    seconds: 4.7,
    recoil: 1.9,
    zoom: 1.8,
  },
  {
    id: "hoover",
    grip: {
      rest: [-0.224, -0.315, 0.266],
      aim: [-0.066, -0.216, 0.316],
      palm: 81,
      roll: 12,
      reload: [0.097, -0.094, 0.25],
    },
    item: { slot: 6, label: "Pull", icon: "wind" },
    name: "Backdraft",
    description: "Pull loose objects toward you and launch them upward.",
    color: "#ba8fff",
    ...model("#ba8fff", 0.479, "sucker"),
    interval: 0.48,
    automatic: true,
    range: 36,
    magazine: 8,
    reload: 1.16,
    impulse: -15,
    lift: 10,
    hits: 2,
    seconds: 3.2,
    recoil: 3.4,
    zoom: 1.4,
  },
  launcher(),
];
registerPack({
  weapons,
  settings: [{ key: "volume", name: "Sound effects", min: 0, max: 1, step: 0.05, value: 0.35 }],
});
onWeaponCue((event, settings) => {
  const id = event.weapon.slice("blasters:".length);
  if (!weapons.some((w) => w.id === id) || !Number(settings.volume)) return;
  const sample = event.kind === "reload" ? "click" : event.kind === "detonate" ? "boom" : id;
  Audio.play({
    path: "blasters://sounds/" + sample + ".wav",
    volume: Number(settings.volume),
    speed: 0.97 + Math.random() * 0.06,
  });
});
