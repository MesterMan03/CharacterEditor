import type { Node } from "./cage.ts";
import type { Rings } from "./chain.ts";
import type { Profile } from "./catalog.ts";
import { clamp, mix } from "../math.ts";

// Rows are the existing sewing rings. Work along each meridian separately,
// so adding a chest pad doesn't also push out the spine or the arm holes.
export function tailorTrunk(
  nodes: Node[],
  rings: number[][],
  hips: Profile,
  waist: Profile,
  chest: Profile,
  neck: Profile,
) {
  const panel = [hips, hips, hips, waist, waist, chest, chest, chest, chest, chest, neck, neck];
  const weight = [0.35, 1, 0.6, 1, 0.65, 0.42, 0.94, 1, 0.46, 0.12, 1, 0.52];
  for (let i = 0; i < rings[0].length; i++) {
    const line = rings.map((row) => nodes[row[i]]);
    const { lateral: x, front: z } = line[0];
    const ax = Math.abs(x),
      az = Math.abs(z);
    const spine = Math.exp(-19 * x * x);
    for (let j = 0; j < line.length; j++) {
      const part = panel[j];
      if (!part.contour || part.sculpt) continue;
      const [square, front, back, dart] = part.contour;
      const p = line[j].p;
      const w = weight[j];
      const amplitude = part.depth * 0.0001 * w;
      // Round the corners of a boxier rib cage, keeping the major diameters.
      const k = square * 0.003 * w;
      p[0] *= 1 + k * z * z;
      p[2] += k * part.depth * 0.005 * z * x * x;
      const chestFront = part === chest && z > 0;
      const fold = part === hips && z > 0 ? 0 : spine * dart;
      p[2] += amplitude * z * ((z > 0 ? front : back) * az - fold);
      if (chestFront) {
        // Sweep up at the armhole and down towards the centre of the bib.
        p[1] += amplitude * Math.min(9, Math.max(0, front)) * (ax - 0.31) * z;
      }
    }
    if (!waist.sculpt) {
      // The belly spans both seams. Move its apex along the grain without
      // changing the length of the spine or creating a belt-shaped ledge.
      const fullness = (waist.volume ?? 0) * 0.01;
      const center = 1.45 + 1.93 * (waist.peak ?? 45) * 0.01;
      for (let j = 1; j <= 6; j++) {
        if (panel[j].sculpt) continue;
        const w = Math.exp(-(((j - center) / 1.82) ** 2));
        const p = line[j].p;
        p[0] *= 1 + fullness * w * 0.68;
        p[2] += waist.depth * 0.005 * fullness * w * z * (z > 0 ? 1.12 : 0.39);
      }
    }
    // Fair adjacent cuts before subdivision. A large contrast between two
    // sizes spreads over several rings instead of leaving a sharp step.
    // Keep fitted pattern boundaries and the sewn leg/arm openings fixed.
    for (const axis of [0, 2]) {
      const p = line.map((n) => n.p[axis]);
      for (let j = 1; j <= 6; j++) {
        if (panel[j].sculpt) continue;
        const a = line[j - 1].p[1],
          b = line[j + 1].p[1];
        const f = clamp((line[j].p[1] - a) / (b - a || 1), 0.18, 0.82);
        const mid = mix(p[j - 1], p[j + 1], f);
        const delta = Math.abs(p[j] - mid);
        const fair = j === 2 || j === 4 ? 0.57 : j === 3 ? 0.39 : 0.22;
        line[j].p[axis] = mix(p[j], mid, fair + 0.21 * clamp((delta - 0.015) / 0.07));
      }
    }
  }
}
// Carry the outer line of each haunch from the side seam down to the
// knee. A rounded hip and a stuffed thigh need a shared padding curve.
export function tailorLeg(nodes: Node[], rings: Rings, side: 1 | -1) {
  const leg = rings[side > 0 ? "thighL" : "thighR"]!;
  const hip = rings.hips!;
  for (let i = 2; i <= 6; i++) {
    const j = (16 + i * side) % 16;
    const line = [
      hip[2].keys[j],
      hip[1].keys[j],
      hip[0].keys[j],
      leg[0].keys[i],
      leg[1].keys[i],
      leg[2].keys[i],
    ].map((k) => nodes[k].p);
    const blend = [0, 0.28, 0.87, 0.67, 0.3];
    for (const axis of [0, 2]) {
      for (let pass = 0; pass < 2; pass++) {
        const old = line.map((p) => p[axis]);
        for (let k = 1; k < 5; k++) {
          const a = line[k - 1][1],
            b = line[k + 1][1];
          const target = mix(
            old[k - 1],
            old[k + 1],
            clamp((line[k][1] - a) / (b - a || 1), 0.17, 0.83),
          );
          const move = blend[k] * (axis === 0 ? 1 : 0.66) * (1 - 0.18 * Math.abs(i - 4));
          line[k][axis] = mix(old[k], target, move);
        }
      }
    }
  }
}
