// The whole pack is portable. No privileged editor imports or hard-coded
// gun IDs in the sandbox. Model parts are in grip-local metres.
import { Audio, type Point3 } from "@whatever-engine/api";
import { registerPack, onPlayground, type Part, type Weapon } from "@mods/playground";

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
    support: long ? [0, 0.017, 0.237] : undefined,
  };
}

const weapons: Weapon[] = [
  {
    id: "zip",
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
];
registerPack({
  weapons,
  events: ["shot", "reload"],
  settings: [{ key: "volume", name: "Sound effects", min: 0, max: 1, step: 0.05, value: 0.35 }],
});
onPlayground(({ event, settings }) => {
  if ((event.kind !== "shot" && event.kind !== "reload") || !event.weapon.startsWith("blasters:"))
    return;
  const id = event.weapon.slice("blasters:".length);
  if (!weapons.some((w) => w.id === id) || !Number(settings.volume)) return;
  const sample = event.kind === "reload" ? "click" : id;
  Audio.play({
    path: "blasters://sounds/" + sample + ".wav",
    volume: Number(settings.volume),
    speed: 0.97 + Math.random() * 0.06,
  });
});
