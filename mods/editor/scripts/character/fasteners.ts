import { trianglePicker } from "../model/picking.ts";
import { nearest } from "./nearest.ts";
import type { FaceRegion } from "@mods/fur";
import { mix } from "../math.ts";
import { dot, type Vec, type Vertex } from "../model/sheet.ts";
import { faceRegion, type DetailMesh } from "./geometry.ts";
import type { Face } from "./catalog.ts";
import type { Inserts } from "./panels.ts";
import { tongueSeat } from "./features.ts";

export type Fastener = { start: number; end: number; n?: number };

// Record groups before a turn moves them across the centre line. The final
// contact is solved after shaping and through the real foam, so a change of
// muzzle cut cannot leave a row of teeth at the previous lip position.
export function fastenings(mesh: DetailMesh, face: Face, items: Fastener[], pieces: Inserts) {
  if (face.visor) return;
  const { vertices, indices } = mesh;
  type Pin = { points: Vertex[]; base?: Vertex; kind: FaceRegion };
  const pins: Pin[] = items.map(({ start, end, n }) => ({
    points: vertices.slice(start, end),
    base: n ? vertices[start + n] : undefined,
    kind: faceRegion.get(vertices[start])!,
  }));
  const bill = face.muzzle >= 9 && face.muzzle <= 11;
  const pair = bill || face.nose === 7;
  if (!(pieces.has("nose") && pieces.has("upper")) && face.nose !== 6) {
    const nose = vertices.filter((p) => faceRegion.get(p) === "nose");
    if (pair)
      for (const sign of [-1, 1]) {
        const points = nose.filter((p) => p[0] * sign > 0);
        if (points.length) pins.push({ points, kind: "nose" });
      }
    else if (nose.length) pins.push({ points: nose, kind: "nose" });
  }
  const tongue =
    face.muzzle >= 6 || pieces.has("tongue")
      ? []
      : vertices.filter((p) => faceRegion.get(p) === "tongue");
  if (!pins.length && !tongue.length) return;
  return () => {
    const top: number[] = [],
      lower: number[] = [];
    const freckles = new Set(pins.filter((p) => p.kind === "muzzle").flatMap((p) => p.points));
    for (let i = 0; i < indices.length; i += 3) {
      const point = vertices[indices[i]];
      const region = faceRegion.get(point);
      if (freckles.size && freckles.has(point)) continue;
      const dst =
        region === (face.muzzle === 13 ? "forehead" : "muzzle")
          ? top
          : region === "mouth"
            ? lower
            : null;
      if (dst) dst.push(indices[i], indices[i + 1], indices[i + 2]);
    }
    if (tongue.length && lower.length) {
      let bend: Vec = [0, 0, 0],
        distance = Infinity;
      for (const index of tongueSeat(face.mouth)) {
        const p = tongue[index];
        const d = nearest({ vertices, indices: lower }, [p[0], p[1], p[2]]).delta;
        if (dot(d, d) < distance) {
          bend = d;
          distance = dot(d, d);
        }
      }
      for (const p of tongue) for (let k = 0; k < 3; k++) p[k] += bend[k];
    }
    // A long muzzle can fully enclose the whisker roots. The nearest
    // point might be inside the mouth or under the pad. Cast from the
    // front through the finished pads first to preserve their spacing.
    const pads =
      face.whiskers && top.length
        ? trianglePicker({ vertices, indices: top }, (x, y, z) => [x, y, z], 100000)
        : null;
    for (const { points, base, kind } of pins) {
      const lowerTooth = kind === "teeth" && (face.teeth === 4 || face.teeth === 5);
      const root: Vec = [0, 0, 0];
      const solid = kind === "nose" && !pair;
      let margin = Infinity;
      for (let j = 0; j < 3; j++) {
        let lo = Infinity,
          hi = -Infinity;
        for (const p of points) {
          lo = Math.min(lo, p[j]);
          hi = Math.max(hi, p[j]);
        }
        // Sweeps supply the centre of their cap. Embed a little of the
        // shank, or the heel of a solid pad, on either side of the cloth.
        root[j] = base
          ? base[j]
          : kind === "teeth"
            ? mix(points[0][j], points.at(-1)![j], lowerTooth ? 0.236 : 0.7)
            : mix(lo, hi, solid && j === 2 ? 0.43 : 0.5);
        margin = Math.min(margin, hi - lo);
      }
      const seat = kind === "whiskers" ? pads?.hit(root[0], root[1]) : null;
      const delta = seat
        ? [0, 0, seat[2] - root[2]]
        : nearest({ vertices, indices: lowerTooth && lower.length ? lower : top }, root).delta;
      if (solid && Math.hypot(...delta) < margin * 0.19) continue;
      for (const p of points) for (let j = 0; j < 3; j++) p[j] += delta[j];
    }
  };
}
