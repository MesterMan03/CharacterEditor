import type { SuitPanel } from "@mods/fur";
import { clamp, rgb, smooth, mix } from "../math.ts";
import { moods, option, type Body } from "./catalog.ts";
import { type Builder, plush, velvet, matte, tint, packed } from "./geometry.ts";
import type { Cage } from "./cage.ts";

type Role = SuitPanel["role"];
// Panels are fitted in the same frame as a procedural head. Each role is
// optional. Choosing another style releases just the matching fabric insert.
export function inserts(b: Body, h: Cage["head"]) {
  const head = option("head", b.parts.head.style);
  const pattern = head.pattern;
  const groups = new Map<Role, SuitPanel[]>();
  const scales: number[][] = [];
  const factor = (b.parts.head.pile ?? head.pile) / Math.max(head.pile, 1);
  const mouth = b.face.mouth;
  const gaps = [0, 0.196, 0, 0, 0.142, 0.085];
  const open = gaps[mouth];
  const angle = open - gaps[pattern?.styles.mouth ?? 2];
  const corner = mouth === 3 ? -0.086 : mouth === 0 ? 0.084 : 0;
  const f = b.face;
  const source = pattern?.styles;
  const kitten = source?.muzzle === 5;
  const changes = source?.muzzle !== undefined && source.muzzle !== f.muzzle;
  const length =
    (changes ? [1.54, 1.31, 1.48, 1.987, 1.81, 1.46][f.muzzle] - (kitten ? 1.48 : 1.83) : 0) +
    ((f.muzzleDepth ?? 0) * 0.002) / h.depth;
  const width =
    (changes ? [1.14, 0.897, 1.234, 0.907, 1.02, 0.92][f.muzzle] : 1) +
    ((f.muzzleWidth ?? 0) * 0.002) / h.width;
  function snout(x: number, y: number, z: number): [number, number, number] {
    const k = smooth((z - 0.89) / (kitten ? 0.41 : 0.518));
    return [x * (1 + (width - 1) * k), y, z + k * length];
  }
  if (pattern) {
    for (let i = 0; i < 5; i++) {
      const base = rgb(pattern.palette[i]);
      scales.push(rgb(b.colors[i]).map((v, k) => v / Math.max(1, base[k])));
    }
    const styles = pattern.styles;
    for (const p of pattern.panels) {
      const key = p.role === "ear" ? "ears" : p.role === "brow" ? "brows" : null;
      if (key && styles[key] !== undefined && b.face[key] !== styles[key]) continue;

      if (p.role === "tongue" && (!open || mouth === 4)) continue;
      if (!groups.has(p.role)) groups.set(p.role, []);
      groups.get(p.role)!.push(p);
    }
  }
  function sew(g: Builder, role: Role, side = 1) {
    const list = groups.get(role);
    if (!list) return false;
    for (const panel of list) {
      if (!panel.mirror && side < 0) continue;
      const a = panel.points,
        indices = panel.indices;
      const mat = panel.fabric === "matte" ? matte : panel.fabric === "velvet" ? velvet : plush;
      let start = 0;
      g.pile(0);
      for (let i = 0; i < a.length; i += 8) {
        let x = a[i] * 0.001,
          z = a[i + 2] * 0.001;
        let y = a[i + 1] * 0.001;
        if (role === "jaw" || role === "lining" || role === "tongue" || role === "upper") {
          const pivot = smooth((z - 0.776) * 1.52);
          if (role !== "upper")
            y -= angle * pivot * (role === "tongue" ? 0.8 : role === "lining" ? 0.43 : 1);
          y += corner * smooth((Math.abs(x) - 0.12) * 3.9) * smooth((-0.25 - y) * 4);
        }
        if (role === "cheek") {
          const q =
            source?.cheeks === f.cheeks ? 0 : [0.092, -0.105, -0.217, 0.133, 0.054][f.cheeks];
          const gather = smooth((Math.abs(x) - 0.353) * 1.77);
          x += q * gather;
          z +=
            (((f.cheekDepth ?? 0) * 0.002) / h.depth - q * 0.41) *
            gather *
            smooth((z + 0.4) * 1.16);
          y += q * gather * (0.6 + 1.46 * y);
        }
        if (role === "nose" && source?.nose !== f.nose) {
          const k = f.nose === 1 ? 0.624 : f.nose === 2 ? 1.108 : 0.978;
          x *= k;
          y =
            (kitten ? -0.298 : -0.348) +
            (y + (kitten ? 0.298 : 0.348)) * (f.nose === 1 ? 0.899 : 1.045);
          z += f.nose === 1 ? 0.048 : 0;
        }
        if (["upper", "jaw", "tongue", "lining", "bridge", "nose"].includes(role))
          [x, y, z] = snout(x, y, z);
        if (role === "brow") {
          const baseline = moods[pattern?.styles.expression ?? 0];
          const expression = moods[b.face.expression];
          const up =
            (expression.brow - baseline.brow) * 0.103 +
            (baseline.slope - expression.slope) * (x - 0.44) * 0.48;
          y += up;
          z -= up * 0.294;
          if (b.face.expression === 5) y += side * 0.071;
        }
        if (role === "lens") {
          const u = clamp(Math.round((a[i + 5] * 73) / 64 + 256), 0, 511);
          const v = clamp(Math.round((a[i + 6] * 73) / 64 + 256), 0, 511);
          const code = -(8 + (b.face.eyes === 5 ? 3 : 2) * 262144 + u + 512 * v);
          const size = [0.57, 0.449, 0.649, 0.77][f.eyes];
          const generic =
            f.eyes < 4
              ? -(
                  8 +
                  clamp(Math.round(255.5 + size * a[i + 5] * 3.46), 0, 511) +
                  512 * clamp(Math.round(255.5 + size * a[i + 6] * 4.35), 0, 511)
                )
              : code;
          const id = g.vertex(x, y, z, b.face.iris, generic);
          if (!i) start = id;
          continue;
        }
        const k = scales[a[i + 3]];
        let c = a[i + 4];
        if (k)
          c =
            (clamp(Math.round((c >> 16) * k[0]), 0, 255) << 16) |
            (clamp(Math.round(((c >> 8) & 255) * k[1]), 0, 255) << 8) |
            clamp(Math.round((c & 255) * k[2]), 0, 255);
        if (role === "nose" && source?.nose !== f.nose)
          c = packed(f.nose === 2 ? "#ee8665" : f.nose === 1 ? "#3e2834" : "#302929");
        if (mat === plush && factor > 0) {
          const u = a[i + 5],
            v = a[i + 6],
            w = a[i + 7];
          const bloom =
            role === "cheek" && source?.cheeks !== f.cheeks
              ? [1.38, 0.63, 0.15, 1.35, 0.89][f.cheeks]
              : 1;
          const mm = Math.min(127, Math.hypot(u, v, w) * factor * bloom);
          g.pile(96 + mm, [u / h.width, v / h.height, w / h.depth]);
        }
        const id = g.vertex(x, y, z, c, mat);
        if (!i) start = id;
      }
      for (let i = 0; i < indices.length; i += 3)
        g.face(start + indices[i], start + indices[i + 1], start + indices[i + 2]);
      g.pile(0);
      if (role === "lens" && f.expression !== source?.expression) lids(g, panel, b, side);
    }
    return true;
  }
  return { sew, snout, has: (role: Role) => groups.has(role), styles: pattern?.styles };
}
export type Inserts = ReturnType<typeof inserts>;

// Clip a cloth eyelid to the actual aperture in the pattern. Lens and
// piping stay seated as the expression changes, including a closed wink.
function lids(g: Builder, panel: SuitPanel, b: Body, side: number) {
  const { expression } = b.face,
    m = moods[expression];
  const wink = expression === 3 && side === 1;
  if (!wink && m.lid < 0.05 && expression !== 5) return;
  const a = panel.points,
    tri = panel.indices;
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (let i = 0; i < a.length; i += 8) {
    left = Math.min(left, a[i]);
    right = Math.max(right, a[i]);
    bottom = Math.min(bottom, a[i + 1]);
    top = Math.max(top, a[i + 1]);
  }
  type V = [number, number, number, number];
  const points: V[] = [];
  for (let i = 0; i < a.length; i += 8) {
    const u = (2 * (a[i] - left)) / (right - left || 1) - 1;
    const fall = expression === 5 ? side * 0.14 : 0;
    const y = wink ? 0.563 - 0.258 * u * u : 1 - m.lid + fall - m.slope * u * 0.85 - 0.061 * u * u;
    points.push([
      a[i] * 0.001,
      a[i + 1] * 0.001,
      a[i + 2] * 0.001,
      (a[i + 1] - bottom) / (top - bottom || 1) - y,
    ]);
  }
  const cloth = tint(b.colors[0], 0.936);
  const trim = "#251d21";
  function clip(src: V[], bound: number, sign: number) {
    const out: V[] = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i],
        b = src[(i + 1) % src.length],
        inside = (a[3] - bound) * sign >= 0;
      if (inside) out.push(a);
      if (inside !== (b[3] - bound) * sign >= 0) {
        const t = (bound - a[3]) / (b[3] - a[3]);
        out.push([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), bound]);
      }
    }
    return out;
  }
  function patch(v: V[], color: string) {
    if (v.length < 3) return;
    const ids = v.map(([x, y, z]) => g.vertex(x, y, z + 0.014, color, matte));
    for (let i = 2; i < ids.length; i++) g.face(ids[0], ids[i - 1], ids[i]);
  }
  for (let i = 0; i < tri.length; i += 3) {
    const loop = [points[tri[i]], points[tri[i + 1]], points[tri[i + 2]]];
    const cap = clip(loop, 0.035, 1);
    patch(cap, cloth);
    if (wink) patch(clip(loop, -0.063, -1), cloth);
    patch(clip(clip(loop, 0.035, -1), -0.063, 1), trim);
  }
}
