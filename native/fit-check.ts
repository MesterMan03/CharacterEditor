import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { faceRegion } from "../mods/editor/scripts/character/geometry.ts";
import { headMesh, type HeadMesh } from "../mods/editor/scripts/character/head.ts";
import {
  bodyTypes,
  faceOptions,
  faceLimits,
  choices,
  newBody,
  option,
  validateBody,
  type Body,
  type FaceFeature,
} from "../mods/editor/scripts/character/catalog.ts";
import { fitRange } from "../mods/editor/scripts/character/placement.ts";
import { trianglePicker } from "../mods/editor/scripts/model/picking.ts";
import { axes } from "../mods/editor/scripts/math.ts";
import { loosePieces } from "./contact.ts";
import { buildSheet, square, type Surface } from "../mods/editor/scripts/model/sheet.ts";
import type { FaceRegion, FaceFit } from "../mods/fur/scripts/sdk.ts";

installCollections();
function disconnected(surface: Surface, head: HeadMesh) {
  return loosePieces(surface, head, ["neck", "head", "chest"], (i) => {
    // The points of light intentionally sit just above the glass.
    const material = head.rest[i][4];
    if (surface.shape.body?.face.visor && material < -3 && material >= -3.5) return;
    return faceRegion.get(head.rest[i]);
  });
}
const family = "fursuit:fursuit";
let count = 0;
const issues: string[] = [];
function check(body: Body, label: string) {
  validateBody(body);
  const surface = buildSheet({ ...square(), body });
  const head = headMesh(surface)!;
  assert(
    head.vertices.every((p) => p.every(Number.isFinite)),
    label,
  );
  const loose = disconnected(surface, head);
  if (loose.length) issues.push(label + " — " + loose.join(", "));
  count++;
}

const all = bodyTypes.get(family)!.examples!;
for (const example of [undefined, ...all]) {
  const body = newBody(family, example);

  const name = example?.name ?? "Starter";
  const f = body.face;
  const patch: Partial<Record<FaceRegion, FaceFit>> = {
    brows: { x: 52, y: 78, z: 41, roll: -52, width: 136, height: 144 },
    eyes: { x: 70, y: 54, z: 58, width: 146, height: 119, roll: 36, pitch: 32 },
    cheeks: { x: 83, y: -91, z: 98, width: 42, height: 52, depth: 53 },
    muzzle: { x: 45, y: -63, z: 91, width: 57, height: 68, pitch: 28 },
    nose: { z: 74, x: -25, y: 37 },
    mouth: { y: -65, x: 34, z: 65 },
  };
  check(body, name);
  if (body.face.visor) continue;
  check(
    { ...body, face: { ...f, fur: "bare", fit: { ...f.fit, ...patch } } },
    name + " legacy limits",
  );
  if (option("head", body.parts.head.style).pattern) {
    check(
      {
        ...body,
        face: {
          ...f,
          fur: "bare",
          muzzle: 7,
          nose: 4,
          forehead: 2,
          cheeks: 8,
          ears: 11,
          left: { eyes: { form: 8 }, brows: { form: 7 } },
          right: { eyes: { width: 125, y: -18 } },
        },
      },
      name + " half swap",
    );
    check(
      {
        ...body,
        face: {
          ...f,
          fur: "bare",
          fit: { cheeks: { padding: 0, x: 42, y: -53, width: 60, height: 138, roll: -34 } },
        },
      },
      name + " flat cheek",
    );
  }
}

// A connected component can still expose daylight at the socket, or
// turn edge-on under the forehead. Aim through the actual triangles.
function front(body: Body, yaw: number) {
  const surface = buildSheet({ ...square(), body });
  const m = headMesh(surface)!;
  const h = surface.body!.cage.head;
  const { r, u, v } = axes(yaw, 3);
  const all = {
    vertices: m.vertices.concat(surface.vertices),
    indices: m.indices.concat(surface.indices.map((i) => i + m.vertices.length)),
  };
  const picker = trianglePicker(
    all,
    (x, y, z) => {
      y -= h.chin + h.height / 2;
      z -= h.z;
      const project = ([a, b, c]: number[]) => a * x + b * y + c * z;
      return [(project(r) * 2) / h.width, (project(u) * 2) / h.height, project(v)];
    },
    100000,
  );
  return (x: number, y: number) => {
    const hit = picker.hit(x, y);
    return hit ? (faceRegion.get(m.rest[all.indices[hit[3]]]) ?? "body") : undefined;
  };
}
{
  const b = newBody(
    family,
    all.find((p) => p.id === "apex"),
  );
  b.face.fur = "bare";
  b.face.fit = {};
  const parts = [
    "eyes",
    "brows",
    "cheeks",
    "ears",
    "mouth",
    "muzzle",
    "nose",
    "tongue",
    "forehead",
    "teeth",
    "whiskers",
    "fringe",
    "crown",
    "ruff",
  ] as const;
  const dims = [
    "width",
    "depth",
    "height",
    "x",
    "y",
    "z",
    "roll",
    "pitch",
    "yaw",
    "curve",
    "taper",
  ] as const;
  for (const [i, part] of parts.entries())
    b.face.fit[part] = Object.fromEntries(dims.map((k, j) => [k, faceLimits[k][(i + j) % 2]]));
  const test = front(b, -16);
  for (let col = -75; col <= -45; col++) {
    let filled = false;
    for (let row = 111; row >= 71; row--) {
      const seen = !!test(col / 100, row / 100);
      assert(seen || !filled, "Daylight at the ear seam " + [col, row]);
      filled ||= seen;
    }
  }
}
{
  const b = newBody(family);
  b.face.fur = "bare";
  b.face.fit = { brows: { x: 52, y: 78, z: 41, roll: -52, width: 136, height: 144 } };
  const test = front(b, 0);
  for (const side of [-1, 1]) {
    let exposed = 0;
    for (let i = 1; i < 72; i++)
      for (let j = 12; j < 72; j++) if (test((side * i) / 72, j / 72) === "brows") exposed++;
    assert(exposed > 110, "Compressed eyebrow " + [side, exposed]);
  }
}

// A whisker spot can contact the inside of a hollow pad but be
// completely hidden, or emerge inside the mouth. Each spot should
// straddle the front surface on both sides of the River muzzle.
{
  const b = newBody(family);
  b.face = { ...b.face, fit: {}, muzzle: 19, nose: 9, whiskers: 4, fur: "bare" };
  const mesh = headMesh(buildSheet({ ...square(), body: b }))!;
  const top: number[] = [];
  for (let i = 0; i < mesh.indices.length; i += 3)
    if (faceRegion.get(mesh.rest[mesh.indices[i]]) === "muzzle")
      top.push(mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]);
  const pads = trianglePicker(
    { vertices: mesh.vertices, indices: top },
    (x, y, z) => [x, y, z],
    100000,
  );
  const pts = mesh.vertices.filter((_, i) => faceRegion.get(mesh.rest[i]) === "whiskers");
  assert(pts.length > 0 && pts.length % 6 === 0);
  const n = pts.length / 6;
  for (let i = 0; i < 6; i++) {
    const spot = pts.slice(i * n, (i + 1) * n);
    const [x, y, z] = [0, 1, 2].map((k) => {
      const v = spot.map((p) => p[k]);
      return (Math.min(...v) + Math.max(...v)) * 0.5;
    });
    const depth = pads.hit(x, y)?.[2];
    assert(depth !== undefined && Math.abs(z - depth) < 0.0001, "Hidden whisker spot " + i);
  }
}

// Small features can escape a one-sided override even on a connected
// skull. These combinations exposed separate attachment errors.
for (const [id, style, face] of [
  [
    "closed lid",
    "button",
    {
      muzzle: 3,
      eyes: 12,
      fit: { eyes: { width: 56, height: 50, lash: 15 } },
      left: { eyes: { form: 5, x: -41, roll: 56, width: 148 } },
      expression: 3,
    },
  ],
  [
    "paddle hinge",
    "streamline",
    {
      muzzle: 2,
      ears: 12,
      fit: {
        ears: {
          x: 40,
          y: -56,
          width: 59,
          height: 47,
          depth: 182,
          pitch: 57,
          roll: -72,
          taper: -9,
          fold: -165,
          hinge: 85,
        },
      },
      left: { ears: { form: 8 } },
    },
  ],
  [
    "freckles",
    "cub",
    {
      muzzle: 2,
      nose: 1,
      fit: {
        muzzle: { x: -31, z: 36, width: 61, height: 115, yaw: -25, roll: 1, taper: 37, curve: -13 },
      },
    },
  ],
] as const) {
  const b = newBody(family);
  b.parts.head = { style: "fursuit:head-" + style, pile: 0 };
  Object.assign(b.face, { fit: {}, fur: "bare" }, face);
  check(b, id);
}
for (let visor = 1; visor < faceOptions.visor.length; visor++) {
  const b = newBody(family);
  b.parts.head = { style: "fursuit:head-streamline", pile: 0, width: 22, length: 22, depth: 22 };
  Object.assign(b.face, { visor, fur: "bare", fit: { visor: { pixel: 7 } } });
  check(b, "visor " + visor);
  b.face.fit!.visor = {
    height: 77,
    width: 80,
    depth: 75,
    x: -28,
    z: 39,
    y: 34,
    pitch: 21,
    curve: 23,
    pixel: 5,
    hood: 19,
  };
  check(b, "compact visor " + visor);
}

// A fixed stream exercises the full style grid, one sided cuts and
// simultaneous endpoint edits. Use --stress to include short and tall skulls.
let seed = 2541905;
function dice(n: number) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((n * seed) / 4294967296);
}
const styles = choices(family, "head").filter((s) => s.startsWith("fursuit:"));
const slots = Object.keys(faceOptions) as FaceFeature[];
const knobs = [
  "x",
  "y",
  "z",
  "width",
  "height",
  "depth",
  "pitch",
  "yaw",
  "roll",
  "taper",
  "curve",
] as const;
for (let r = 0; r < (process.argv.includes("--stress") ? 10 : 3); r++) {
  for (let n = 0; n < faceOptions.muzzle.length; n++) {
    const b = newBody(family);
    const style =
      ["fursuit:head-vulpine", "fursuit:head-apple", "fursuit:head-wedge"][r % 5] ??
      styles[dice(styles.length)];
    const p = option("head", style);
    b.parts.head = { style, pile: 0 };
    if (r % 5 === 4)
      Object.assign(b.parts.head, {
        width: p.width * (n % 2 ? 0.65 : 1.4),
        length: p.length * (n % 2 ? 1.4 : 0.65),
        depth: p.depth * (n % 2 ? 0.7 : 1.25),
      });
    const f = b.face;
    for (const k of slots)
      f[k] = r % 5 >= 3 ? dice(faceOptions[k].length) : n % faceOptions[k].length;
    f.visor = 0;
    f.muzzle = n;
    f.expression = dice(8);
    f.eyes = (n + r * 3) % faceOptions.eyes.length;
    f.brows = (n + r * 5) % faceOptions.brows.length;
    f.fur = "bare";
    f.fit = {};
    if (r >= 5)
      for (const key of [
        "ears",
        "eyes",
        "brows",
        "cheeks",
        "tongue",
        "mouth",
        "muzzle",
        "forehead",
        "fringe",
        "whiskers",
        "nose",
        "crown",
        "ruff",
        "teeth",
      ] as const) {
        const g: FaceFit = {};
        const controls: (keyof typeof faceLimits)[] = [...knobs];
        if (key === "ears") controls.push("fold", "hinge");
        if (key === "cheeks" || key === "fringe") controls.push("padding");
        if (key === "eyes") controls.push("lash", "lashes", "slant", "lid");
        for (const k of controls) {
          if (dice(10) < 4) continue;
          const [min, max] = fitRange(key, k);
          g[k] = dice(3) ? [min, max][dice(2)] : min + dice(max - min);
        }
        f.fit[key] = g;
      }
    check(b, style + " " + r + "/" + n);
  }
}
assert.deepEqual(issues, [], "Detached head geometry\n" + issues.join("\n"));
console.log(count, "head assemblies checked for contact");
