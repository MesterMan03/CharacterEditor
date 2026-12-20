import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import {
  bodyTypes,
  newBody,
  replacePart,
  option,
} from "../mods/editor/scripts/character/catalog.ts";
import { randomBody } from "../mods/editor/scripts/character/random.ts";
import { faceRegion } from "../mods/editor/scripts/character/geometry.ts";
import { headMesh } from "../mods/editor/scripts/character/head.ts";
import { buildSheet, square } from "../mods/editor/scripts/model/sheet.ts";

installCollections();
const family = "fursuit:fursuit";
const mesh = (body: ReturnType<typeof newBody>) => headMesh(buildSheet({ ...square(), body }))!;
const role = (id: string) => id.split("/")[1];
type Corner = { part: string; index: number };
for (const example of bodyTypes.get(family)!.examples!) {
  const base = newBody(family, example);
  const pattern = mesh(base);
  const style = base.parts.head.style;
  const profile = option("head", style);
  if (base.face.visor || base.face.muzzle === 13) {
    // No jaw seam on an open face. Check that the entire visor is finite
    // and that moving its shell also moves every signal vertex exactly.
    const delta = 18;
    const shifted = mesh({
      ...base,
      face: {
        ...base.face,
        fit: { ...base.face.fit, visor: { ...base.face.fit?.visor, z: delta } },
      },
    });
    let lights = 0,
      mask = 0;
    for (const [k, p] of pattern.rest.entries()) {
      assert(p.every(Number.isFinite));
      const key = faceRegion.get(p);
      if (key === "forehead") mask++;
      if (base.face.visor && key && ["visor", "eyes", "brows", "nose", "mouth"].includes(key)) {
        assert(Math.abs(shifted.rest[k][2] - p[2] - delta * 0.001) < 1e-6);
        if (key !== "visor") lights++;
      }
      assert.notEqual(key, "muzzle");
    }
    assert(base.face.visor ? lights > 100 : mask > 100, example.name);
    console.log(example.name, lights, "attached signals and", mask, "mask vertices checked");
    continue;
  }
  if (!profile.pattern) {
    // A lofted lip and jaw share a ring instead of storing coincident
    // borders in separate pattern pieces. Test both sides of that ring.
    let seams = 0;
    for (let i = 0; i < 6; i++) {
      const fitted = {
        ...base,
        face: {
          ...base.face,
          mouth: i,
          fit: {
            ...base.face.fit,
            mouth: { width: 88 + 4 * i, height: 116, curve: 7 },
            muzzle: { depth: 109 },
          },
        },
      };
      const r = mesh(fitted),
        part = r.sections.find((s) => role(s.id) === "snout")!;
      const adjacent = new Map<number, number>();
      for (let j = part.first; j < part.last; j += 3)
        for (let k = 0; k < 3; k++) {
          const a = r.indices[j + k],
            b = r.indices[j + ((k + 1) % 3)];
          const A = faceRegion.get(r.rest[a]),
            B = faceRegion.get(r.rest[b]);
          if (!((A === "muzzle" && B === "mouth") || (A === "mouth" && B === "muzzle"))) continue;
          const id = Math.min(a, b) * 131072 + Math.max(a, b);
          adjacent.set(id, (adjacent.get(id) ?? 0) + 1);
        }
      assert(r.rest.every((p) => p.every(Number.isFinite)));
      assert(
        adjacent.size > 20 && Array.from(adjacent.values()).every((v) => v === 2),
        "Open edge between muzzle and mandible",
      );
      seams += adjacent.size;
    }
    console.log(example.name, seams, "shared edges checked");
    continue;
  }
  for (const sample of bodyTypes.get(family)!.examples!.filter((e) => e.face?.visor)) {
    const mask = newBody(family, sample).face;
    const swapped = mesh({ ...base, face: mask });
    const same = mesh({ ...base, face: { ...mask, eyes: 1, expression: 3, mouth: 5 } });
    const screen = (m: typeof pattern) =>
      m.sections.find((s) => role(s.id) === "display" + mask.visor)!;
    assert(screen(swapped));
    assert.equal(screen(swapped).id, screen(same).id, "LED changes replaced the supporting shell");
    for (const s of swapped.sections)
      assert(!/^[+-]?1(temple|cheek|upper|bridge|nose|lens|jaw)$/.test(role(s.id)), s.id);
    assert(swapped.rest.every((v) => v.every(Number.isFinite)));
    const back = mesh({ ...base, face: { ...base.face, visor: 0 } });
    assert.deepEqual(back.sections, pattern.sections);
  }
  // Find duplicate seam positions in the authored fit, before any sliders
  // move. The jaw may separate from the lip, with a lining between them.
  const positions = new Map<string, Corner[]>();
  const pairs: [Corner, Corner][] = [];
  for (const s of pattern.sections) {
    const part = role(s.id);
    if (
      !/^-?1(cheek|crown|forehead|temple|lens|bridge|nose|upper|jaw|lining|collar|ear\d+)$/.test(
        part,
      )
    )
      continue;
    for (let i = s.start; i < s.end; i++) {
      const key = pattern.vertices[i]
        .slice(0, 3)
        .map((x) => Math.round(x * 1e7))
        .join();
      const others = positions.get(key) ?? [];
      const current = { part, index: i - s.start };
      for (const other of others) {
        if (other.part === part) continue;
        if (/jaw/.test(part + other.part) && /upper/.test(part + other.part)) continue;
        pairs.push([other, current]);
      }
      others.push(current);
      positions.set(key, others);
    }
  }
  assert(pairs.length > 100);
  const gaps = new Map<string, number>();
  let total = 0;
  for (let i = 0; i < 32; i++) {
    const seed = 7019 * (1 + i);
    const b = replacePart(randomBody(family, seed), "head", 0, false, {
      style,
      width: profile.width * (i % 2 ? 0.65 : 1.4),
      length: profile.length * (i % 2 ? 1.4 : 0.65),
      pile: 0,
    });
    Object.assign(b.face, {
      // A visor intentionally replaces the temple and muzzle. This loop
      // exercises the original fitted mask under all its deformations.
      visor: 0,
      eyes: base.face.eyes,
      mouth: i % 6,
      muzzle: (i >> 1) % 6,
      nose: i % 3,
      cheeks: i % 5,
      ears: i % 3 ? base.face.ears : i % 6,
      cheekDepth: i % 2 ? 35 : -35,
      muzzleDepth: i % 4 < 2 ? 35 : -35,
      muzzleWidth: i % 2 ? -35 : 35,
    });
    const result = mesh(b);
    const byName = new Map(result.sections.map((s) => [role(s.id), s]));
    for (const [a, c] of pairs) {
      const l = byName.get(a.part),
        r = byName.get(c.part);
      if (!l || !r) {
        assert(/ear/.test(a.part + c.part), [i, style, !l && a.part, !r && c.part].join(":"));
        continue;
      }
      const p = result.vertices[l.start + a.index],
        q = result.vertices[r.start + c.index];
      const gap = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const name = a.part + "/" + c.part;
      if (!(gap < 0.000001)) gaps.set(name, Math.max(gap, gaps.get(name) ?? 0));
      total++;
    }
  }
  console.log(example.name, total, "seam comparisons", Object.fromEntries(gaps));
  if (gaps.size) process.exitCode = 1;
}
