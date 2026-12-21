import type { Attachment, Lock, MountPreset } from "@mods/playground";
import type { Point3 } from "@whatever-engine/api";

const hand = (s: string): Attachment => ({ joint: "hand" + s, fraction: 0.75 });
const shoulder = (s: string): Attachment => ({ joint: "arm" + s, offset: [0, 0.061, 0] });
const hands: Lock[] = ["L", "R"].map((s) => ({
  carrier: shoulder(s),
  rider: hand(s),
  influence: 0.08,
  strength: 0.97,
  priority: 3,
}));
const knees: Lock[] = ["L", "R"].map((s) => ({
  carrier: hand(s),
  rider: { joint: "shin" + s, fraction: 0.21 },
  influence: 0.92,
  strength: 0.98,
  priority: 2,
}));
const seated: Record<string, Point3> = {
  thighL: [-89, 12, 5],
  thighR: [-89, -12, -5],
  shinL: [91, 0, 0],
  shinR: [91, 0, 0],
};
const reach: Record<string, Point3> = {
  armL: [-33, 0, -37],
  armR: [-33, 0, 37],
  forearmL: [-59, 0, 0],
  forearmR: [-59, 0, 0],
};
export const mounts: MountPreset[] = [
  {
    id: "piggyback",
    name: "Piggyback",
    relative: true,
    offset: [0, 0.205, -0.149],
    riderPose: {
      ...seated,
      ...reach,
      thighL: [-82, 34, 11],
      thighR: [-82, -34, -11],
      waist: [13, 0, 0],
    },
    carrierPose: { waist: [8, 0, 0], armL: [4, 0, -26], armR: [4, 0, 26] },
    locks: [...hands, ...knees],
  },
  {
    id: "shoulders",
    name: "Shoulder ride",
    relative: true,
    offset: [0, 0.406, -0.069],
    carrierPose: { ...reach },
    riderPose: { ...seated, thighL: [-92, 21, 4], thighR: [-92, -21, -4] },
    locks: [
      ...knees,
      ...["L", "R"].map((s) => ({
        carrier: {
          joint: "head.2",
          fraction: 0.4,
          offset: [s === "L" ? 0.163 : -0.163, 0.031, 0.07] as Point3,
        },
        rider: hand(s),
        influence: 0.05,
      })),
    ],
  },
  {
    id: "cradle",
    name: "Cradle carry",
    relative: true,
    offset: [0.03, 0.169, 0.205],
    angles: [0, 0, 65],
    carrierPose: { ...reach },
    riderPose: {
      waist: [13, 0, -17],
      thighL: [-41, 7, -24],
      thighR: [-41, -7, -24],
      shinL: [61, 0, 0],
      shinR: [61, 0, 0],
    },
    locks: [
      {
        carrier: hand("L"),
        rider: { joint: "thighR", fraction: 0.7, offset: [0, 0, -0.094] },
        influence: 0.96,
      },
      { carrier: hand("R"), rider: { joint: "chest", offset: [0, 0, -0.108] }, influence: 0.96 },
    ],
  },
  {
    id: "rescue",
    name: "Fireman's carry",
    relative: true,
    offset: [0.033, 0.377, 0],
    angles: [-80, 0, 90],
    carrierPose: reach,
    locks: [
      { carrier: hand("L"), rider: { joint: "shinR" }, influence: 0.87 },
      { carrier: hand("R"), rider: hand("L"), influence: 0.48 },
    ],
  },
  {
    id: "pack",
    name: "Backpack",
    relative: true,
    offset: [0, 0.105, -0.18],
    angles: [0, 180, 0],
    riderPose: { ...seated, armL: [0, 0, 70], armR: [0, 0, -70] },
    locks: [
      {
        carrier: { joint: "chest", offset: [0, 0, -0.152] },
        rider: { joint: "waist.2", offset: [0, 0, -0.152] },
        influence: 0.2,
      },
    ],
  },
  {
    id: "holding",
    name: "Hold hands",
    relative: true,
    offset: [0.478, 0, 0],
    free: true,
    locks: [{ carrier: hand("L"), rider: hand("R"), influence: 0.5, slack: 0.013 }],
  },
  {
    id: "support",
    name: "Shoulder support",
    relative: true,
    offset: [0.282, 0, 0],
    free: true,
    riderPose: { armR: [0, 0, -53] },
    locks: [
      { carrier: shoulder("L"), rider: hand("R"), influence: 0.32 },
      { carrier: hand("L"), rider: { joint: "waist" }, influence: 0.92 },
    ],
  },
  {
    id: "hanging",
    name: "Hanging on",
    relative: true,
    offset: [0, 0.048, -0.168],
    riderPose: reach,
    locks: hands,
  },
  { id: "custom", name: "Custom", relative: true, offset: [0, 0.16, -0.18], locks: [] },
];
