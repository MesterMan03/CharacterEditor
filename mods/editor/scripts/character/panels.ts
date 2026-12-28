import { trianglePicker } from "../model/picking.ts";
import type { Vec, Vertex } from "../model/sheet.ts";
import type { SuitPanel } from "@mods/fur";
import { clamp, rgb, smooth, mix } from "../math.ts";
import { moods, openShell, option, type Body } from "./catalog.ts";
import { type Builder, plush, velvet, matte, tint, packed, combine } from "./geometry.ts";
import type { Cage } from "./cage.ts";

type Role = SuitPanel["role"];
// Identify actual cut edges once in the undeformed pattern. Adjacent
// fabric pieces can duplicate positions to store different colors or combs.
const seams = new WeakMap<
  object,
  { rim: Vec[][]; lip: Vec[]; lower: Set<string>; upper: Set<string> }
>();
function boundaries(panels: SuitPanel[]) {
  const cached = seams.get(panels);
  if (cached) return cached;
  const points = (a: number[], i: number): Vec => [a[i * 8], a[i * 8 + 1], a[i * 8 + 2]];
  const lower = new Set<string>(),
    upper = new Set<string>(),
    ear = new Set<string>();
  for (const p of panels) {
    const set =
      p.role === "jaw" ? lower : p.role === "upper" ? upper : p.role === "ear" ? ear : null;
    if (!set) continue;
    for (let i = 0; i < p.points.length; i += 8) {
      const [x, y, z] = points(p.points, i / 8);
      set.add([x, y, z].join());
      if (p.mirror) set.add([-x, y, z].join());
    }
  }
  const rim: Vec[][] = [];
  for (const p of panels) {
    if (p.role !== "crown" && p.role !== "forehead") continue;
    const edges = new Map<number, Vec[]>();
    for (let i = 0; i < p.indices.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = p.indices[i + k],
          b = p.indices[i + ((k + 1) % 3)];
        const key = Math.min(a, b) * 65536 + Math.max(a, b);
        if (edges.delete(key)) continue;
        const from = points(p.points, a),
          to = points(p.points, b);
        if (ear.has(from.join()) && ear.has(to.join())) edges.set(key, [to, from]);
      }
    // Both ears may be cut from one unsymmetrical forehead panel. The
    // builder already mirrors each replacement. Keep one socket here.
    for (const pair of edges.values()) if (pair[0][0] + pair[1][0] > 0) rim.push(pair);
  }
  const lip = Array.from(upper)
    .filter((k) => lower.has(k))
    .map((k) => k.split(",").map(Number) as Vec)
    .sort((a, b) => a[0] - b[0]);
  const result = { rim, lip, lower, upper };
  seams.set(panels, result);
  return result;
}
// Panels are fitted in the same frame as a procedural head. Each role is
// optional. Choosing another style releases just the matching fabric insert.
export function inserts(b: Body, h: Cage["head"]) {
  const head = option("head", b.parts.head.style);
  const pattern = head.pattern;
  const seams = pattern ? boundaries(pattern.panels) : undefined;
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
    (changes
      ? ([1.54, 1.31, 1.48, 1.987, 1.81, 1.46][f.muzzle] ?? (kitten ? 1.48 : 1.83)) -
        (kitten ? 1.48 : 1.83)
      : 0) +
    ((f.muzzleDepth ?? 0) * 0.002) / h.depth;
  const width =
    (changes ? ([1.14, 0.897, 1.234, 0.907, 1.02, 0.92][f.muzzle] ?? 1) : 1) +
    ((f.muzzleWidth ?? 0) * 0.002) / h.width;
  function snout(x: number, y: number, z: number): [number, number, number] {
    // A single monotone deformation in pattern space. An edge shared by
    // cheek, bridge, lip and jaw must follow exactly the same transform.
    const side = Math.abs(x);
    // Carry the entire nasal pad together. Fade behind the bridge,
    // tapering away from the sockets before reaching the eye rim.
    const travel = clamp((z - 0.63) / (kitten ? 0.8 : 1.1));
    const k = travel * smooth((z - 0.995) * 4);
    const depthWeight = clamp((z - 1) / (kitten ? 0.46 : 0.81));
    const q =
      source?.cheeks === f.cheeks ? 0 : ([0.092, -0.105, -0.217, 0.133, 0.054][f.cheeks] ?? 0);
    const gather =
      smooth((side - 0.353) * 1.77) * smooth((-0.14 - y) * 5) * smooth((y + 1.12) * 3.4);
    const reach = clamp(length, kitten ? -0.31 : -0.55, 0.81);
    const nose =
      source?.nose === f.nose
        ? 0
        : smooth((z - (kitten ? 1.03 : 1.23)) * 2.85) *
          smooth((0.48 - side) * 4) *
          smooth((y + 0.69) * 5.8);
    const center = kitten ? 0.298 : 0.348;
    return [
      x * (1 + (width - 1) * k + nose * (f.nose === 1 ? -0.376 : f.nose === 2 ? 0.108 : -0.022)) +
        Math.sign(x) * q * gather,
      y +
        q * gather * (0.6 + 1.46 * y) +
        corner * smooth((side - 0.12) * 3.9) * smooth((-0.25 - y) * 4) * smooth((z - 0.55) * 3) +
        nose * (y + center) * (f.nose === 1 ? -0.101 : 0.045),
      z +
        depthWeight * reach +
        (((f.cheekDepth ?? 0) * 0.002) / h.depth - q * 0.41) * gather * smooth((z + 0.4) * 1.16) +
        (f.nose === 1 ? nose * 0.048 : 0),
    ];
  }
  if (pattern) {
    for (let i = 0; i < 5; i++) {
      const base = rgb(pattern.palette[i]);
      scales.push(rgb(b.colors[i]).map((v, k) => v / Math.max(1, base[k])));
    }
    const styles = pattern.styles;
    for (const p of pattern.panels) {
      if (openShell(b) && ["forehead", "temple", "crown"].includes(p.role)) continue;
      const key = p.role === "ear" ? "ears" : p.role === "brow" ? "brows" : null;
      if (key && styles[key] !== undefined && b.face[key] !== styles[key]) continue;

      if (f.muzzle >= 6 && ["upper", "bridge", "jaw", "lining", "tongue", "nose"].includes(p.role))
        continue;
      if ((f.cheeks >= 5 || (f.cheeks === 2 && openShell(b)) || f.visor) && p.role === "cheek")
        continue;
      if (f.nose >= 3 && p.role === "nose") continue;
      if (p.role === "tongue" && (!open || mouth === 4)) continue;
      if (!groups.has(p.role)) groups.set(p.role, []);
      groups.get(p.role)!.push(p);
    }
  }
  let seat: ReturnType<typeof trianglePicker> | undefined;
  function browSeat(x: number, y: number) {
    if (!pattern) return;
    if (!seat) {
      const vertices: Vertex[] = [],
        indices: number[] = [];
      for (const p of pattern.panels) {
        if (p.role !== "forehead" && p.role !== "temple") continue;
        const start = vertices.length,
          a = p.points;
        for (let i = 0; i < a.length; i += 8)
          vertices.push([a[i] * 0.001, a[i + 1] * 0.001, a[i + 2] * 0.001, 0, 0, 0, 0, 1]);
        for (const i of p.indices) indices.push(start + i);
      }
      seat = trianglePicker({ vertices, indices }, (x, y, z) => [x, y, z], 100000);
    }
    const depth = seat.hit(x, y)?.[2];
    if (depth !== undefined) return depth + 0.02;
  }
  const pivot = (x: number, z: number) =>
    smooth((z - 0.976) * 2.1) * smooth((0.51 - Math.abs(x)) * 6);
  function closeMouth(g: Builder) {
    if (!seams || groups.has("lining") || !open || seams.lip.length < 8) return;
    const top: number[] = [],
      bottom: number[] = [];
    for (const pt of seams.lip) {
      const [x, y, z] = pt.map((v) => v * 0.001);
      const [u, v, w] = snout(x, y, z);
      top.push(g.vertex(u, v, w, "#351821", matte));
      bottom.push(g.vertex(u, v - angle * pivot(x, z), w, "#451b26", matte));
    }
    g.band(top, bottom, false);
  }
  // The original nose and cheeks supply part of the skin on a sewn
  // pattern. When either is removed, keep its cut edge and recess the
  // exposed foam. This also supplies a bed for a smaller replacement.
  function backing(g: Builder, role: "cheek" | "nose", side: number) {
    if (!pattern || openShell(b)) return;
    const nasal = role === "nose";
    for (const panel of pattern.panels) {
      if (panel.role !== role || (!panel.mirror && side < 0)) continue;
      const { points: a, indices } = panel;
      let first = 0;
      g.pile(nasal ? 4 : 8, [0.44, -0.77, -0.358]);
      for (let i = 0; i < a.length; i += 8) {
        let x = a[i] * 0.001,
          y = a[i + 1] * 0.001,
          z = a[i + 2] * 0.001;
        if (nasal) {
          const plate = kitten ? 1.415 - 0.296 * (y + 0.258) : 1.652 - 0.551 * (y + 0.298);
          const excess = Math.max(0, z - plate);
          const shared = seams!.upper.has([a[i], a[i + 1], a[i + 2]].join());
          if (!shared) z -= excess * 0.86;
        } else {
          const side = smooth((Math.abs(x) - 0.58) / 0.38);
          const weight = smooth((y + 0.915) * 4.8) * smooth((0.229 - y) * 5.92);
          x -= Math.sign(x) * 0.154 * side * weight;
          z -= 0.138 * side * weight * smooth((z + 0.196) / 0.654);
        }
        const low = smooth((-(nasal ? 0.34 : 0.31) - y) * 9 + 0.354);
        const fabric = combine(b.colors[0], b.colors[1], low);
        const id = g.vertex(...snout(x, y, z), fabric, plush);
        if (!i) first = id;
      }
      for (let i = 0; i < indices.length; i += 3)
        g.face(first + indices[i], first + indices[i + 1], first + indices[i + 2]);
      g.pile(0);
    }
  }
  function capEar(g: Builder) {
    if (!seams || seams.rim.length < 5) return false;
    const center: Vec = [0, 0, 0];
    for (const pair of seams.rim)
      for (const p of pair)
        for (let j = 0; j < 3; j++) center[j] += (p[j] * 0.0005) / seams.rim.length;
    const vertices = new Map<string, number>();
    g.pile(12, [0.6, -0.45, -1]);
    const vertex = (p: Vec) => {
      const key = p.join();
      let i = vertices.get(key);
      if (i === undefined) {
        i = g.vertex(...p, b.colors[0], plush);
        vertices.set(key, i);
      }
      return i;
    };
    const ring = (p: Vec, t: number): Vec => [
      mix(0.001 * p[0], center[0], t) + 0.137 * t * (2 - t),
      mix(0.001 * p[1], center[1], t) + 0.136 * t * (2 - t),
      mix(0.001 * p[2], center[2], t),
    ];
    for (const [a, b] of seams.rim) {
      let l = vertex(ring(a, 0)),
        r = vertex(ring(b, 0));
      for (let j = 1; j <= 6; j++) {
        const u = vertex(ring(a, j / 6)),
          v = vertex(ring(b, j / 6));
        g.face(l, r, u);
        if (u !== v) g.face(u, r, v);
        l = u;
        r = v;
      }
    }
    g.pile(0);
    return true;
  }
  // Back the actual cut edge of an imported lens. A few panels share a
  // position only at the ends of a seam and leave an opening into the head
  // between the eye, cheek and nose. Copy the edge into a recessed cloth
  // flange so even a shaved head has a continuous surface at oblique angles.
  function socket(g: Builder, side: number) {
    for (const lens of groups.get("lens") ?? []) {
      if (!lens.mirror && side < 0) continue;
      const { points: a, indices } = lens;
      const edges = new Map<string, [number, number]>();
      const point = (i: number): Vec => [
        a[8 * i] * 0.001,
        a[8 * i + 1] * 0.001,
        a[8 * i + 2] * 0.001,
      ];
      const keys = Array.from({ length: a.length / 8 }, (_, i) => point(i).join());
      for (let j = 0; j < indices.length; j += 3)
        for (let k = 0; k < 3; k++) {
          const i = indices[j + k],
            n = indices[j + ((k + 1) % 3)];
          const key = keys[i] < keys[n] ? keys[i] + "/" + keys[n] : keys[n] + "/" + keys[i];
          if (!edges.delete(key)) edges.set(key, [i, n]);
        }
      if (!edges.size) continue;
      let x = 0,
        y = 0;
      for (const [i] of edges.values()) {
        const q = point(i);
        x += q[0] / edges.size;
        y += q[1] / edges.size;
      }
      // Borrow the dyed cloth next to each corner, excluding lash piping.
      const clothPanels = (groups.get("temple") ?? []).filter((p) => p.fabric === "pile");
      function backing(x: number, y: number, z: number) {
        let near = Infinity,
          shade = packed(b.colors[0]);
        for (const { points: p } of clothPanels)
          for (let k = 0; k < p.length; k += 8) {
            const d =
              (p[k] - 1000 * x) ** 2 + (p[k + 1] - 1000 * y) ** 2 + (p[k + 2] - 1000 * z) ** 2;
            if (d >= near) continue;
            near = d;
            const gain = scales[p[k + 3]] ?? [1, 1, 1],
              c = p[k + 4];
            shade =
              (clamp(Math.round((c >> 16) * gain[0]), 0, 255) << 16) |
              (clamp(Math.round(((c >> 8) & 255) * gain[1]), 0, 255) << 8) |
              clamp(Math.round((c & 255) * gain[2]), 0, 255);
          }
        return shade;
      }
      const rows = new Map<number, number[]>();
      function row(i: number) {
        let ring = rows.get(i);
        if (ring) return ring;
        const [u, v, z] = point(i);
        const scale = 1 / Math.max(0.035, Math.hypot(u - x, v - y));
        const dx = (u - x) * scale,
          dy = (v - y) * scale;
        const shade = backing(u, v, z);
        const outer = smooth((u - x + 0.01) * 9);
        ring = [0, 0.013, 0.024, 0.094, 0.17].map((span, n) => {
          const r = span * (1 - 0.59 * outer);
          const px = u + dx * r,
            py = v + dy * r;
          const depth =
            z - r * (0.52 * dx + 0.26 * dy) - [0, 0.001, 0.005, 0.016, 0.083][n] - r * outer * 0.98;
          const cloth = n > 1;
          g.pile(cloth ? 4 : 0, [dx * 0.37, -0.7, 0.1]);
          return g.vertex(
            ...snout(px, py, depth),
            cloth ? shade : "#181618",
            cloth ? plush : matte,
          );
        });
        rows.set(i, ring);
        return ring;
      }
      for (const [i, n] of edges.values()) {
        const l = row(i),
          r = row(n);
        for (let j = 0; j + 1 < l.length; j++) {
          g.face(r[j], l[j], l[j + 1]);
          g.face(r[j], l[j + 1], r[j + 1]);
        }
      }
      g.pile(0);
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
        if (role !== "brow" && role !== "ear") {
          const weight = pivot(x, z);
          const hinge =
            role === "tongue"
              ? 0.8
              : role === "jaw"
                ? 1
                : role === "lining"
                  ? seams?.lower.has([a[i], a[i + 1], a[i + 2]].join())
                    ? 1
                    : seams?.upper.has([a[i], a[i + 1], a[i + 2]].join())
                      ? 0
                      : smooth((-y - 0.53) * 6)
                  : 0;
          [x, y, z] = snout(x, y, z);
          y -= angle * weight * hinge;
        }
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
  return {
    backing,
    capEar,
    socket,
    closeMouth,
    sew,
    snout,
    browSeat,
    has: (role: Role) => groups.has(role),
    styles: pattern?.styles,
  };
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
