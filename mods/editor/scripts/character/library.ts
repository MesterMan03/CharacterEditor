import type { CharacterPack, CoatTexture } from "@mods/fur";
import {
  adornments,
  catalog,
  parts,
  markings,
  bodyTypes,
  models,
  textures,
  families,
  libraries,
  expressions,
  faceOptions,
  type FaceFeature,
} from "./catalog.ts";
import { clamp, rgb } from "../math.ts";

function requireValue(ok: unknown) {
  if (!ok) throw Error("Malformed character pack");
}
const within = (n: number, a: number, b: number) => Number.isFinite(n) && n >= a && n <= b;
const isColor = (s: string) => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
const validName = (s: string) => typeof s === "string" && s.trim().length > 0 && s.length <= 64;
const local = (s: string) => typeof s === "string" && /^[a-z][a-z0-9_-]{0,47}$/.test(s);
const bases = ["Human", "Furry", "Fursuit"];
// Process the full message before mutating the visible catalog. A malformed
// extension may not replace a built-in, or a different provider's entry.
export function installPack(source: string, data: CharacterPack) {
  requireValue(/^[a-zA-Z0-9_-]+$/.test(source));
  const old = libraries.get(source);
  if (old && JSON.stringify(old) === JSON.stringify(data)) return false;
  const namespaced = (id: string) => source + ":" + id;
  const required = ["bodyTypes", "textures", "components", "attachments"] as const;
  for (const field of required) {
    const seen = new Set<string>();
    const list = data[field];
    requireValue(Array.isArray(list));
    for (const item of list) {
      requireValue(local(item.id) && validName(item.name) && !seen.has(item.id));
      seen.add(item.id);
    }
    // Updates can append entries. They cannot change the meaning of a saved ID.
    if (old)
      for (let i = 0; i < old[field].length; i++)
        requireValue(JSON.stringify(old[field][i]) === JSON.stringify(list[i]));
  }
  for (const t of data.textures) {
    requireValue(Array.isArray(t.rows) && t.rows.length > 0 && t.rows.length <= 1024);
    requireValue(
      t.rows.every(
        (r) =>
          typeof r === "string" &&
          r.length === t.rows[0].length &&
          r.length <= 1024 &&
          /^[0-9a-f]+$/i.test(r),
      ),
    );
    requireValue(t.kind === "mask" || t.kind === "coat");
    if (t.repeat !== undefined) requireValue(within(t.repeat, 1, 128));
    if (t.kind === "coat") {
      const colors = t.palette;
      requireValue(
        Array.isArray(colors) &&
          colors.length > 0 &&
          colors.length <= 16 &&
          colors.every(isColor) &&
          t.rows.every((r) => Array.from(r).every((v) => parseInt(v, 16) < colors.length)),
      );
    }
  }
  function validTexture(s: string | undefined) {
    return s === undefined || data.textures.some((t) => t.kind === "coat" && t.id === s);
  }
  for (const b of data.bodyTypes) {
    requireValue(
      bases.includes(b.base) && typeof b.description === "string" && b.description.length <= 200,
    );
    requireValue(
      Array.isArray(b.colors) &&
        b.colors.length === 5 &&
        b.colors.every(isColor) &&
        validTexture(b.texture),
    );
    if (b.order !== undefined) requireValue(Number.isFinite(b.order));
    if (b.palettes)
      requireValue(
        Array.isArray(b.palettes) &&
          b.palettes.every((row) => Array.isArray(row) && row.length === 5 && row.every(isColor)),
      );
    if (b.marking !== undefined)
      requireValue(Number.isInteger(b.marking) && within(b.marking, 0, markings.length - 1));
    if (b.portrait !== undefined) requireValue(local(b.portrait));
    const names = new Set<string>();
    for (const v of [...(b.starter ? [b.starter] : []), ...(b.examples ?? [])]) {
      requireValue(local(v.id) && validName(v.name) && !names.has(v.id));
      if (v.portrait !== undefined) requireValue(local(v.portrait));
      if (v.description !== undefined) requireValue(validName(v.description));
      if (v.project !== undefined)
        requireValue(
          typeof v.project === "string" &&
            v.project.length > 0 &&
            v.project.length <= 8 * 1024 * 1024,
        );
      names.add(v.id);
      for (const [p, c] of Object.entries(v.parts ?? {}))
        requireValue(data.components.some((item) => item.id === c.style && item.slot === p));
      for (const a of v.stamps ?? [])
        requireValue(data.textures.some((t) => t.id === a.mask && t.kind === "mask"));
    }
    for (const [p, ids] of Object.entries(b.defaults ?? {})) {
      requireValue(
        parts.some((x) => x === p) &&
          Array.isArray(ids) &&
          ids.every(
            (id) =>
              data.components.some((c) => c.slot === p && c.id === id) ||
              catalog[p as keyof typeof catalog].some((c) => !c.id.includes(":") && c.id === id),
          ),
      );
    }
  }
  for (const c of data.components) {
    if (c.paw !== undefined) {
      requireValue(
        (c.slot === "hand" || c.slot === "foot") &&
          c.paw &&
          isColor(c.paw.claw) &&
          within(c.paw.clawMm, 0, 60) &&
          within(c.paw.curl ?? 1, 0, 1.6) &&
          (c.paw.curls === undefined ||
            (Array.isArray(c.paw.curls) &&
              c.paw.curls.length <= 7 &&
              c.paw.curls.every((v) => within(v, -1.6, 1.6)))) &&
          (c.paw.lengths === undefined ||
            (Array.isArray(c.paw.lengths) &&
              c.paw.lengths.length <= 7 &&
              c.paw.lengths.every((v) => within(v, 65, 155)))) &&
          (c.paw.padColor === undefined || isColor(c.paw.padColor)) &&
          (c.paw.outsole === undefined ||
            (c.slot === "foot" && typeof c.paw.outsole === "boolean")) &&
          (!c.paw.kind || ["round", "tapered", "split", "fan", "web"].includes(c.paw.kind)) &&
          within(c.paw.spread ?? 100, 50, 175) &&
          within(c.paw.pads ?? 100, 0, 145) &&
          Number.isInteger(c.paw.digits ?? 3) &&
          within(c.paw.digits ?? 3, 2, 7) &&
          (c.paw.contrast === undefined ||
            (Number.isInteger(c.paw.contrast) && within(c.paw.contrast, -1, 4))),
      );
    }
    if (c.lining || c.guideMap) {
      const n = {
        hips: 28,
        waist: 32,
        chest: 64,
        neck: 32,
        head: 120,
        thigh: 48,
        shin: 60,
        foot: 54,
        arm: 48,
        forearm: 48,
        hand: 54,
        tail: 76,
      }[c.slot];
      if (c.guideMap)
        requireValue(
          Array.isArray(c.guideMap) &&
            c.guideMap.length === n &&
            c.guideMap.every(
              (t) => typeof t === "string" && t.length === 256 && /^[A-Za-z0-9+/]+$/.test(t),
            ),
        );
      if (c.lining)
        requireValue(
          Number.isInteger(c.lining.marking) &&
            within(c.lining.marking, 0, markings.length - 1) &&
            Array.isArray(c.lining.charts) &&
            c.lining.charts.length === n &&
            c.lining.charts.every(
              (t) =>
                typeof t === "string" &&
                (t.length === 1 || t.length === 64) &&
                /^[01234]+$/.test(t),
            ),
        );
    }
    if (c.groom || c.sculpt) {
      const n = {
        hips: 45,
        waist: 48,
        chest: 90,
        neck: 48,
        head: 129,
        thigh: 60,
        shin: 72,
        foot: 61,
        arm: 60,
        forearm: 60,
        hand: 61,
        tail: 81,
      }[c.slot];
      if (c.groom)
        requireValue(
          Array.isArray(c.groom) &&
            c.groom.length === 3 * n &&
            c.groom.every((v) => within(v, -300, 300)),
        );
      if (c.sculpt)
        requireValue(
          Array.isArray(c.sculpt) &&
            c.sculpt.length === 3 * n &&
            c.sculpt.every((v) => within(v, -3000, 3000)),
        );
    }
    if (c.pattern) {
      const { styles, panels, palette } = c.pattern;
      requireValue(
        c.slot === "head" &&
          Array.isArray(palette) &&
          palette.length === 5 &&
          palette.every(isColor),
      );
      for (const [key, value] of Object.entries(styles)) {
        const n =
          key === "expression" ? expressions.length : faceOptions[key as FaceFeature]?.length;
        requireValue(Number.isInteger(value) && within(value, 0, n - 1));
      }
      requireValue(Array.isArray(panels));
      let vertices = 0,
        indices = 0;
      for (const p of panels) {
        requireValue(
          [
            "cheek",
            "lens",
            "temple",
            "ear",
            "forehead",
            "crown",
            "bridge",
            "upper",
            "jaw",
            "nose",
            "tongue",
            "lining",
            "brow",
            "collar",
          ].includes(p.role) &&
            ["pile", "velvet", "matte"].includes(p.fabric ?? "pile") &&
            (p.mirror === undefined || typeof p.mirror === "boolean"),
        );
        const a = p.points;
        requireValue(
          Array.isArray(a) &&
            a.length >= 24 &&
            a.length % 8 === 0 &&
            Array.isArray(p.indices) &&
            p.indices.length > 0 &&
            p.indices.length % 3 === 0,
        );
        vertices += (a.length / 8) * (p.mirror ? 2 : 1);
        indices += p.indices.length * (p.mirror ? 2 : 1);
        requireValue(vertices <= 24000 && indices <= 144000);
        for (let k = 0; k < a.length; k += 8) {
          requireValue(
            within(a[k], -4000, 4000) &&
              within(a[k + 1], -4000, 4000) &&
              within(a[k + 2], -4000, 4000) &&
              Number.isInteger(a[k + 3]) &&
              within(a[k + 3], -1, 4) &&
              Number.isInteger(a[k + 4]) &&
              within(a[k + 4], 0, 0xffffff) &&
              within(a[k + 5], -200, 200) &&
              within(a[k + 6], -200, 200) &&
              within(a[k + 7], -200, 200),
          );
        }
        requireValue(p.indices.every((i) => Number.isInteger(i) && within(i, 0, a.length / 8 - 1)));
      }
    }
    if (c.stance !== undefined) requireValue(["plantigrade", "digitigrade"].includes(c.stance));
    requireValue(
      parts.includes(c.slot) &&
        (bases.includes(c.family) || data.bodyTypes.some((b) => b.id === c.family)) &&
        validTexture(c.texture),
    );
    const flush =
      c.slot === "tail" &&
      !c.length &&
      !c.width &&
      !c.depth &&
      c.length === 0 &&
      c.width === 0 &&
      c.depth === 0;
    requireValue(
      (flush ||
        (within(c.width, 2, 75) &&
          within(c.depth, 2, 70) &&
          within(c.length, 2, c.slot === "tail" ? 150 : 65))) &&
        within(c.pile, 0, 120) &&
        within(c.bias ?? 0, -0.6, 0.6) &&
        within(c.bend ?? 0, -60, 90) &&
        within(c.end ?? 1, 0.3, 2),
    );
    if (c.contour !== undefined) {
      requireValue(
        ["hips", "waist", "chest", "neck"].includes(c.slot) &&
          Array.isArray(c.contour) &&
          c.contour.length === 4 &&
          within(c.contour[0], -50, 100) &&
          c.contour.slice(1).every((n) => within(n, -20, 25)),
      );
    }
    if (c.sections) {
      let previous = -1;
      requireValue(Array.isArray(c.sections));
      for (const row of c.sections) {
        requireValue(
          Array.isArray(row) &&
            row.length === 5 &&
            row[0] > previous &&
            within(row[0], 0, 1) &&
            within(row[1], 0.3, 2) &&
            within(row[2], 0.3, 2) &&
            within(row[3], -30, 30) &&
            within(row[4], -30, 30),
        );
        previous = row[0];
      }
    }
  }
  for (const a of data.attachments) {
    requireValue(isColor(a.color) && within(a.size, 1, 70));
    if (a.shape) {
      requireValue(adornments.includes(a.shape));
      continue;
    }
    if (!Array.isArray(a.vertices) || !Array.isArray(a.triangles))
      throw Error("Missing accessory geometry");
    requireValue(
      a.vertices.length >= 3 &&
        a.vertices.length <= 12000 &&
        a.triangles.length > 0 &&
        a.triangles.length <= 10000,
    );
    for (const v of a.vertices)
      requireValue(Array.isArray(v) && v.length === 3 && v.every((x) => within(x, -4, 4)));
    for (const t of a.triangles)
      requireValue(
        Array.isArray(t) &&
          (t.length === 3 || t.length === 4) &&
          new Set(t.slice(0, 3)).size === 3 &&
          t
            .slice(0, 3)
            .every(
              (i) =>
                typeof i === "number" &&
                Number.isInteger(i) &&
                within(i, 0, a.vertices!.length - 1),
            ) &&
          (t[3] === undefined || isColor(t[3])),
      );
  }
  const copy: CharacterPack = JSON.parse(JSON.stringify(data));
  for (const t of copy.textures.slice(old?.textures.length ?? 0))
    textures.set(namespaced(t.id), { ...t, id: namespaced(t.id) });
  for (const c of copy.components.slice(old?.components.length ?? 0)) {
    catalog[c.slot].push({
      ...c,
      id: namespaced(c.id),
      family: bases.includes(c.family) ? c.family : namespaced(c.family),
      texture: c.texture ? namespaced(c.texture) : undefined,
      bias: c.bias ?? 0,
      bend: c.bend ?? 0,
      end: c.end ?? 1,
    });
  }
  for (const b of copy.bodyTypes.slice(old?.bodyTypes.length ?? 0)) {
    const id = namespaced(b.id);
    const defaults = Object.fromEntries(
      Object.entries(b.defaults ?? {}).map(([p, ids]) => [
        p,
        ids.map((k) =>
          copy.components.some((c) => c.id === k && c.slot === p) ? namespaced(k) : k,
        ),
      ]),
    );
    const bind = (v: NonNullable<typeof b.starter>) => ({
      ...v,
      parts: Object.fromEntries(
        Object.entries(v.parts ?? {}).map(([p, a]) => [p, { ...a, style: namespaced(a.style) }]),
      ),
      stamps: v.stamps?.map((t) => ({ ...t, mask: namespaced(t.mask) })),
    });
    const examples = b.examples?.map(bind);
    families.push(id);
    bodyTypes.set(id, {
      ...b,
      id,
      defaults,
      starter: b.starter ? bind(b.starter) : undefined,
      examples,
      texture: b.texture ? namespaced(b.texture) : undefined,
    });
  }
  for (const a of copy.attachments.slice(old?.attachments.length ?? 0))
    models.set(namespaced(a.id), { ...a, id: namespaced(a.id) });
  libraries.set(source, copy);
  // The order of asynchronous IPC delivery must not affect random seeds.
  families.sort(
    (a, b) =>
      (bodyTypes.get(a)?.order ?? 100) - (bodyTypes.get(b)?.order ?? 100) || (a < b ? -1 : 1),
  );
  for (const p of parts)
    catalog[p].sort((a, b) => {
      const x = a.id.includes(":"),
        y = b.id.includes(":");
      const l = a.id.split(":")[0],
        r = b.id.split(":")[0];
      return x && y ? (l < r ? -1 : l > r ? 1 : 0) : Number(x) - Number(y);
    });
  return true;
}
export function texel(texture: CoatTexture, u: number, v: number) {
  const { rows } = texture;
  return parseInt(
    rows[Math.floor(clamp(v, 0, 0.999999) * rows.length)][
      Math.floor(clamp(u, 0, 0.999999) * rows[0].length)
    ],
    16,
  );
}
const paletteCache = new WeakMap<CoatTexture, number[][]>();
export function textureColor(texture: CoatTexture, u: number, v: number) {
  const k = texture.repeat ?? 1;
  if (!paletteCache.has(texture)) paletteCache.set(texture, texture.palette!.map(rgb));
  return paletteCache.get(texture)![
    texel(texture, u * k - Math.floor(u * k), v * k - Math.floor(v * k))
  ];
}
