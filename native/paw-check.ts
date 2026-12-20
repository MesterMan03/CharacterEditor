import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import {
  newBody,
  choices,
  option,
  profile,
  replacePart,
  validateBody,
} from "../mods/editor/scripts/character/catalog.ts";
import { paws } from "../mods/editor/scripts/character/paws.ts";
import { velvet } from "../mods/editor/scripts/character/geometry.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";

installCollections();
const family = "fursuit:fursuit",
  lab = createSwatch(5, tiledLayout());
let gloves = 0,
  checked = 0;
for (const style of choices(family, "hand")) {
  const paw = option("hand", style).paw;
  const glove = paw?.kind && ["web", "tapered", "round"].includes(paw.kind);
  const character = newBody(family);
  character.colors[4] = "#00ff00";
  const make = (curl: number, turn = 0, lengths?: number[]) => {
    const b = replacePart(character, "hand", 1, true, {
      style,
      turn,
      ...(glove ? { paw: { pads: 100, curl, clawMm: 16, ...(lengths ? { lengths } : {}) } } : {}),
    });
    validateBody(b);
    lab.character(b);
    const v = paws(lab.surface).vertices;
    assert(v.every((q) => q.every(Number.isFinite)));
    const joints = lab.surface.body!.cage.sockets;
    const hand = profile(b, "hand", 1);
    return joints.hands.map(([x, y, z], i) => {
      const s = i ? -1 : 1;
      const pads = v.filter(
        (p) =>
          p[4] === velvet &&
          p[3] >> 16 === 0 &&
          (p[3] & 255) === 0 &&
          p[3] > 0 &&
          Math.abs(p[0] - x) < 0.27 &&
          Math.abs(p[1] - y) < 0.28,
      );
      return pads.map((p) => [
        (s * (p[0] - x) * 100) / hand.depth,
        ((p[1] - y) * 100) / hand.length,
        ((p[2] - z) * 100) / hand.width,
      ]);
    });
  };
  const [left, right] = make(0);
  checked++;
  if (!glove) continue;
  assert(left.length > 90 && left.length === right.length, style);
  for (let i = 0; i < left.length; i++)
    for (let k = 0; k < 3; k++) assert(Math.abs(left[i][k] - right[i][k]) < 1e-6);
  const mean = (q: number[][], n: number) => q.reduce((t, p) => t + p[n], 0) / q.length;
  const palm = left.filter((p) => p[1] > 0.19);
  const fingers = left.filter((p) => p[1] < 0);
  const thumb = left.filter((p) => p[1] > 0.1 && p[2] > 0.235);
  assert(mean(palm, 0) < -0.16 && mean(fingers, 0) < -0.095, style + " faces away from the thigh");
  assert(thumb.length && mean(thumb, 2) > 0.28, style + " thumb is behind the wrist");
  // An explicit palms-out pose has thumbs on the outside of each hand.
  const [turned] = make(0, 112);
  assert(mean(turned, 2) > 0.06);
  assert(
    mean(
      turned.filter((p) => p[1] > 0.08 && p[1] < 0.29),
      0,
    ) > 0,
  );
  const [bent] = make(1.3);
  assert(
    mean(bent, 1) > mean(left, 1) && mean(bent, 0) < mean(left, 0),
    style + " bends away from the palm",
  );
  const [longer, mirrored] = make(0, 0, [145]);
  assert.equal(longer.length, left.length);
  const changed = longer.filter((p, i) => p[1] < left[i][1] - 0.01);
  assert.ok(
    changed.length > 20 && changed.length < left.length / 2,
    style + " changes only one pad",
  );
  assert.ok(longer.every((p, i) => Math.abs(p[1] - mirrored[i][1]) < 1e-6));
  gloves++;
}
assert(gloves >= 8);
console.log(
  "PASS",
  checked,
  "hand cuts,",
  gloves,
  "gloves with inward palms, leading thumbs, paired symmetry, palm-out turn and curl",
);
