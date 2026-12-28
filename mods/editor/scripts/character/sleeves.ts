import type { Node } from "./cage.ts";
import type { Rings } from "./chain.ts";
import { profile, type Body, type Profile } from "./catalog.ts";
import { clamp, mix, smooth, rad } from "../math.ts";
import { cross, dot, sub, unit, type Vec } from "../model/sheet.ts";

function centroid(points: Vec[]): Vec {
  const c: Vec = [0, 0, 0];
  for (const p of points) for (let k = 0; k < 3; k++) c[k] += p[k] / points.length;
  return c;
}

// Shortest rotation between the cut's normal and the joint axis.
// Retain the authored roll of the glove, including asymmetric turns.
function align(row: Vec[], c: Vec, axis: Vec, side: number, gain = 1, min = 0) {
  const n = unit(cross(sub(row[0], row[6]), sub(row[3], row[9])), axis);
  const normal: Vec = [n[0] * side, n[1] * side, n[2] * side];
  const cos = dot(normal, axis);
  const w = gain * Math.max(min, smooth((0.962 - cos) / 0.238));
  if (!w || cos < -0.998) return;
  const spin = cross(normal, axis);
  for (const p of row) {
    const u = cross(spin, sub(p, c)),
      v = cross(spin, u);
    for (let k = 0; k < 3; k++) p[k] += w * (u[k] + v[k] / (1 + cos));
  }
}

// A thick sleeve can double back over its own elbow, even with a
// perfectly legal joint angle. Fold the inside shorter than the outside.
function fold(rows: Vec[][], side: number, final = false) {
  const path = rows.map(centroid);
  const c = path[4];
  const a = unit(sub(c, path[2]), [0, -1, 0]);
  const b = unit(sub(path[6], c), a);
  const t = final ? smooth((0.916 - dot(a, b)) / 0.42) : smooth((0.967 - dot(a, b)) / 0.347);
  if (!t) return;
  const bisect = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]], a);
  if (!final) {
    align(rows[4], c, bisect, side, t, 1);
    for (const j of [3, 5]) align(rows[j], path[j], j === 3 ? a : b, side, t, 0.68);
  }
  // Never fold the shoulder cap or the far side of the next joint.
  for (let j = 2; j <= (final ? 7 : 6); j++) {
    if (j === 4) continue;
    const dir = j < 4 ? -1 : 1;
    const dist = Math.abs(j - 4);
    const gap = (final ? 0.009 : 0.008) * dist;
    const ease = final ? 0 : 0.024;
    for (const p of rows[j]) {
      const x = dir * dot(sub(p, c), bisect);
      if (x >= gap + ease) continue;
      const lift = gap - x + (ease ? ease * Math.exp((x - gap - ease) / ease) : 0);
      for (let k = 0; k < 3; k++) p[k] += t * lift * bisect[k] * dir;
    }
  }
}

// Support planes of the actual cut, including padding and sculpt offsets.
// Correct at the elbow and cuff so a mitten stays rigid and the forearm
// moves progressively. Independent projection of each vertex flattens it.
function envelope(body: Vec[][]) {
  const center = body.map((row) => centroid(row)[1]);
  const hull = Array.from({ length: 24 }, (_, i) => {
    const x = Math.cos((i * Math.PI) / 12),
      z = Math.sin((i * Math.PI) / 12);
    const reach = body.map((row) => Math.max(...row.map((p) => x * p[0] + z * p[2])));
    return { x, z, reach };
  });
  return (rows: Vec[][]) => {
    const a = [0, 0],
      b = [0, 0];
    const weights = [0, 0, 0, 0, 0, 0.21, 0.44, 0.76, 1];
    for (let i = 4; i < rows.length; i++) {
      const v = weights[i] ?? 1,
        u = 1 - v;
      let d = -Infinity,
        nx = 0,
        nz = 0;
      const points = rows[i].map((p) => {
        let j = 0;
        while (j + 2 < body.length && center[j + 1] < p[1]) j++;
        const h = clamp((p[1] - center[j]) / (center[j + 1] - center[j] || 1));
        return { p, j, h };
      });
      for (const { x, z, reach } of hull) {
        let margin = Infinity;
        for (const { p, j, h } of points) {
          margin = Math.min(margin, p[0] * x + p[2] * z - mix(reach[j], reach[j + 1], h));
        }
        margin += x * (a[0] * u + b[0] * v) + z * (a[1] * u + b[1] * v);
        // A soft maximum avoids snapping when the nearest panel changes.
        const m = Math.max(d, margin),
          prev = Math.exp((d - m) * 170),
          w = Math.exp((margin - m) * 170);
        nx = nx * prev + w * x;
        nz = nz * prev + w * z;
        d = m;
      }
      const gap = 0.016 - d;
      if (gap <= 0) continue;
      const k = gap / ((u * u + 2 * v * v) * Math.max(0.5, Math.hypot(nx, nz)));
      a[0] += nx * k * u;
      a[1] += nz * k * u;
      b[0] += nx * k * v * 2;
      b[1] += nz * k * v * 2;
    }
    for (let i = 2; i < rows.length; i++) {
      const v = weights[i] ?? 1,
        u = i < 4 ? (i === 2 ? 0.21 : 0.63) : 1 - v;
      for (const p of rows[i]) {
        p[0] += a[0] * u + b[0] * v;
        p[2] += a[1] * u + b[1] * v;
      }
    }
  };
}

export function fitSleeves(nodes: Node[], rings: Rings, body: Body) {
  const trunk = [...rings.hips!, ...rings.waist!, ...rings.chest!, ...rings.neck!].map((row) =>
    row.keys.map((k) => nodes[k].p),
  );
  const thighs = rings.thighL!.map(({ keys }, i) =>
    [...keys, ...rings.thighR![i].keys].map((k) => nodes[k].p),
  );
  const clear = envelope([...thighs.reverse(), ...trunk]);
  // A fitted neck may carry the shoulder rise of a different chest.
  // Keep the collar below the jaw, even when their cuts are mixed.
  const [collar, jaw] = rings.neck!;
  for (let i = 0; i < collar.keys.length; i++) {
    const p = nodes[collar.keys[i]].p;
    p[1] = Math.min(p[1], nodes[jaw.keys[i]].p[1] - 0.005);
  }
  for (const side of [1, -1] as const) {
    const suffix = side > 0 ? "L" : "R";
    const sections = (part: "arm" | "forearm" | "hand" | "thigh" | "shin" | "foot") =>
      rings[`${part}${suffix}`]!.map((row) => row.keys.map((k) => nodes[k].p));
    // Leave the gusset itself welded. Gradually compress thick padding
    // near the inseam while keeping the outside line of the leg.
    for (const section of [...sections("thigh"), ...sections("shin"), ...sections("foot")]) {
      for (const p of section) {
        const x = p[0] * side;
        if (x < 0.03) p[0] = side * (0.003 + 0.027 * Math.exp((x - 0.03) / 0.027));
      }
    }
    const arm = sections("arm");
    const [seam, cap, sleeve] = arm;
    // The cut edge is part of the torso. Ease the underarm from this
    // edge to the bicep instead of starting it inside the chest wall.
    const pit = side * seam[2][0];
    for (const row of [sleeve, arm[3]]) {
      const shift = Math.max(0, pit + 0.019 - side * row[2][0]);
      for (let i = 0; i < row.length; i++) {
        const inner = 0.5 + 0.5 * Math.cos(((i - 2) * Math.PI) / 6);
        row[i][0] += side * shift * (0.38 + 0.62 * inner * inner);
      }
    }
    for (let i = 0; i < 5; i++) {
      const w = 1 - Math.abs(i - 2) * 0.16;
      for (let k = 0; k < 3; k++)
        cap[i][k] = mix(cap[i][k], mix(seam[i][k], sleeve[i][k], 0.44), w);
    }
    for (let i = 0; i < 5; i++) {
      const p = cap[i];
      let j = 0;
      while (j < 3 && seam[j + 1][2] > p[2]) j++;
      const a = seam[j],
        b = seam[j + 1];
      const x = mix(a[0], b[0], clamp((p[2] - a[2]) / (b[2] - a[2] || 1)));
      const below = trunk[5];
      const m = side === 1 ? 2 : 14;
      const edgeX = mix(
        below[m + side * j][0],
        below[m + side * (j + 1)][0],
        clamp((p[2] - a[2]) / (b[2] - a[2] || 1)),
      );
      p[0] = side * Math.max(p[0] * side, x * side + 0.013, edgeX * side + 0.017);
    }
    // Round the shoulder along the grain of the outer sleeve. Lower the
    // cap for relaxed poses without pressing a raised arm back down.
    const upper = profile(body, "arm", side);
    if (!upper.sculpt) {
      const mount = 1 - smooth(((upper.angle ?? 0) - 14) / 26);
      for (let i = 5; i < 12; i++) {
        const q = 1 - Math.abs(8 - i) / 4;
        cap[i][1] -= mount * q * (0.012 + Math.max(0, cap[i][1] - seam[i][1] + 0.01) * 0.82);
        sleeve[i][1] -= mount * q * 0.009;
        for (let j = 1; j <= 3; j++) {
          for (let k = 0; k < 3; k++) {
            const target = mix(arm[j - 1][i][k], arm[j + 1][i][k], j === 3 ? 0.57 : 0.44);
            arm[j][i][k] = mix(arm[j][i][k], target, (j === 1 ? 0.29 : 0.33) * q);
          }
        }
      }
      // A wide, padded bicep can raise the whole cap to collar height.
      // Measure the slope along the outside dart, then roll the excess
      // down towards the elbow. Leave the armpit and collar sewn in.
      const rise = sleeve[8][1] - seam[8][1] + 0.382 * side * (sleeve[8][0] - seam[8][0]);
      const ease =
        mount *
        (1 - smooth((Math.abs(upper.pitch ?? 0) - 18) / 37)) *
        Math.min(0.124, Math.max(0, rise)) *
        smooth(rise / 0.048);
      for (let i = 5; i < 12; i++) {
        const w = ease * (0.5 + 0.5 * Math.cos(((i - 8) * Math.PI) / 4));
        cap[i][0] -= side * w * 0.42;
        cap[i][1] -= w * 0.188;
        sleeve[i][0] -= side * w * 0.496;
        sleeve[i][1] -= w * 0.678;
        arm[3][i][0] -= side * w * 0.146;
        arm[3][i][1] -= w * 0.213;
        arm[4][i][0] += side * w * 0.226;
      }
    }
    const rows = [...arm, ...sections("forearm"), ...sections("hand")];
    clear(rows);
    fold(rows, side);
    // A strong twist and a tight bend can reverse one side of the cuff.
    // Align the ring planes before easing the compressed lines into it.
    const path = rows.map(centroid);
    const twist = smooth((Math.abs(profile(body, "hand", side).turn ?? 0) - 77) / 53);
    for (let j = 6; j <= 12; j++) {
      const ring = rows[j],
        c = path[j];
      const goal = unit(sub(path[j + 1], path[j - 1]), [0, -1, 0]);
      align(ring, c, goal, side, 1, twist);
    }
    for (let i = 0; i < 12; i++) {
      for (let j = 7; j <= 9; j++) {
        const a = rows[j - 1][i],
          b = rows[j][i],
          c = rows[j + 1][i];
        const t = smooth(
          (0.71 - dot(unit(sub(b, a), [0, -1, 0]), unit(sub(c, b), [0, -1, 0]))) / 0.82,
        );
        for (let k = 0; k < 3; k++)
          b[k] = mix(b[k], mix(a[k], c[k], j === 8 ? 0.57 : 0.47), t * 0.68);
      }
    }
    fold(rows.slice(4), side);
    // Turning a wide cuff back towards the shoulder can push the
    // forearm through the upper sleeve even after easing the wrist.
    fold(rows, side, true);
  }
}

export function fitTail(
  nodes: Node[],
  rings: Rings,
  edit: Profile,
  base: Profile,
  root: Vec,
  socket: number[],
) {
  const points = (indices: number[]) => indices.map((k) => nodes[k].p);
  const rows = rings.tail!.map((row) => points(row.keys));
  if (edit.sculpt) {
    const path = rows.map(centroid);
    // Scale along the measured spine. Scaling the original world offsets
    // along with the section radii pulls the curve apart on a short cut.
    const swing = (edit.swing ?? 0) * rad * 0.68;
    const lift = ((edit.angle ?? 0) * 0.82 - (edit.drape ?? 0) * 0.17) * rad;
    const length = edit.length / base.length;
    const size = edit.width / base.width,
      depth = edit.depth / base.depth;
    const seat = centroid(points(socket));
    const shift = Math.min(0, seat[2] - root[2]);
    for (const [j, row] of rows.entries()) {
      const c = path[j],
        t = (j + 1) / 10;
      const peak = (edit.peak ?? 45) * 0.01;
      const band = (t - peak) / (t < peak ? peak : 1 - peak);
      const k = 1 + (edit.volume ?? 0) * 0.01 * (1 - band * band) ** 2;
      const bend = smooth((t - 0.045) * 2);
      const sy = Math.sin(lift * bend),
        cy = Math.cos(lift * bend);
      const sx = Math.sin(swing * bend),
        cx = Math.cos(swing * bend);
      const span = mix(1, length, smooth(t * 2.7));
      for (const p of row) {
        const x = span * (c[0] - root[0]) + size * k * (p[0] - c[0]);
        const y = span * (c[1] - root[1]) + depth * k * (p[1] - c[1]);
        const z = span * (c[2] - root[2]) + depth * k * (p[2] - c[2]);
        const v = cy * y - sy * z;
        p[0] = root[0] + x * cx - v * sx;
        p[1] = root[1] + x * sx + v * cx;
        p[2] = root[2] + sy * y + cy * z + shift;
      }
    }
  }
  // The backs of the hocks can swing behind the seat in a long stride.
  // Push the curve as a whole away from the contact, leaving the seam fixed.
  let setback = 0;
  for (const station of [...rings.shinL!, ...rings.shinR!, ...rings.thighL!, ...rings.thighR!]) {
    const leg = points(station.keys);
    const c = centroid(leg);
    const rx = Math.max(...leg.map((p) => Math.abs(p[0] - c[0]))) + 0.013;
    const rz = c[2] - Math.min(...leg.map((p) => p[2])) + 0.016;
    if (c[2] - rz > root[2]) continue;
    for (let j = 2; j < rows.length; j++) {
      for (const p of rows[j]) {
        const d =
          ((p[0] - c[0]) / rx) ** 2 + Math.max(0, Math.abs(p[1] - c[1]) - 0.068) ** 2 / 0.004;
        if (d < 1)
          setback = Math.max(setback, (p[2] - c[2] + rz * Math.sqrt(1 - d)) / ((j + 1) * 0.1));
      }
    }
  }
  if (setback > 0)
    for (let j = 0; j < rows.length; j++) for (const p of rows[j]) p[2] -= setback * (j + 1) * 0.1;
  // Stagger the inside of a tight curl. Wide sections can overlap here
  // even with all of the centre points in the right order.
  const axis = rows.map(centroid);
  for (let j = 1; j < rows.length; j++) {
    const a = axis[j - 1],
      b = axis[j];
    const d = unit(sub(b, a), [0, 0, -1]);
    const gap = Math.min(0.003, 0.12 * dot(sub(b, a), d));
    const plane = (dot(a, d) + dot(b, d)) / 2;
    for (const dir of [-1, 1]) {
      const row = rows[dir === 1 ? j : j - 1];
      for (const p of row) {
        const lift = gap - dir * (dot(p, d) - plane);
        if (lift > 0) for (let k = 0; k < 3; k++) p[k] += lift * d[k] * dir;
      }
    }
  }
}
