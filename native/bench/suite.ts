import { makeView, levels } from "../../mods/editor/scripts/render/view.ts";
type Case = {
  name: string;
  kind: string;
  quality: number;
  width: number;
  height: number;
  warmup: number;
  frames: number;
  crowd?: number;
  preview?: boolean;
  reference?: boolean;
};
const cases: Case[] = [];
for (const [quality, kind] of [
  [0, "orbit"],
  [1, "orbit"],
  [2, "orbit"],
  [1, "light"],
  [1, "groom"],
  [1, "dye"],
] as const) {
  const { width, height } = makeView({ yaw: 23, tilt: 43, x: 0, y: 0, zoom: 1 }, 1024, 800, {
    quality,
  });
  cases.push({
    name: levels[quality].name + "-" + kind,
    kind,
    quality,
    width,
    height,
    warmup: 6,
    frames: 60,
  });
}
for (const test of cases.slice())
  cases.push({ ...test, name: "Matched-" + test.name, reference: true });
for (const [name, kind, crowd] of [
  ["Red-fox-Studio", "still", 0],
  ["Moonrise", "moon", 0],
  ["Close", "close", 0],
  ["Distant", "far", 0],
  ["Crowd-100", "crowd", 10],
  ["Crowd-400", "crowd", 20],
  ["Crowd-400-relit", "relight", 20],
] as const) {
  const timing = kind !== "moon";
  cases.push({
    name,
    kind,
    quality: 1,
    width: 1024,
    height: 800,
    crowd,
    warmup: kind === "moon" ? 140 : timing ? 6 : 1,
    frames: timing ? 60 : 1,
  });
}
export default cases;
for (const kind of ["orbit", "light", "groom", "dye", "restore"]) {
  cases.push({
    name: "Preview-" + kind,
    kind,
    preview: true,
    quality: 1,
    width: 1024,
    height: 800,
    warmup: 6,
    frames: 60,
  });
}
