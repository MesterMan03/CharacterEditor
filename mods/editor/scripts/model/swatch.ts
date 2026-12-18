import { projectedIndex } from "./projected.ts";
import type { Projection, Recipe, Palette, Stroke, Tool, Point } from "./recipe.ts";
import type { TiledLayout } from "../render/layout.ts";
import { clamp, mix, smooth, hex, rgb } from "../math.ts";
import {
  count,
  stride,
  slots,
  grid,
  defaults,
  ramp1,
  presets,
  gtools,
  ctools,
  validate,
  touchCost,
} from "./recipe.ts";
import { initialize, makeRamp } from "./presets.ts";
import { history } from "./history.ts";

// The embedded VM has no DOM structuredClone. Recipes contain only JSON data.
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function createSwatch(id = 0, layout: TiledLayout) {
  const fiber = new Float32Array(count * stride),
    colors = new Uint8Array(count * slots * 4),
    groups: number[][] = Array.from({ length: grid * grid }, () => []);

  const scene = defaults(),
    camera = { yaw: 23, tilt: 43, zoom: 1, x: 0, y: 0 };
  const brush = {
    size: 12,
    strength: 68,
    hard: 40,
    mirrorX: false,
    mirrorY: false,
    pressure: true,
  };
  const palette: Palette = {
    pigment: "#fff1d1",
    ramp: clone(ramp1),
    bandA: 58,
    bandB: 78,
    fade: 4,
    pepper: 30,
    coat: 0,
    groom: "Comb",
    dye: "Ramp",
    dragAngle: 22,
    clip: 24,
  };
  let preset: number, origF: Float32Array, origC: Uint8Array;
  const changes = history(layout, fiber, colors);
  type Entry = ReturnType<typeof changes.finish>;
  const log: Entry[] = [],
    redo: Entry[] = [];
  let current: { paint: ReturnType<typeof prep>; u: number; v: number } | null = null;
  let groomRevision = 0,
    dyeRevision = 0;
  function changed(kind?: Stroke["kind"]) {
    if (kind !== "dye") groomRevision++;
    if (kind !== "groom") dyeRevision++;
  }
  function recipe(tool: Tool, fill = false): Stroke {
    const kind = Object.hasOwn(gtools, tool)
      ? "groom"
      : Object.hasOwn(ctools, tool) && tool !== "Sample"
        ? "dye"
        : null;
    if (!kind || (fill && kind !== "dye")) throw RangeError("Invalid brush tool");
    if (tool === "Band" && palette.bandA >= palette.bandB) throw RangeError("Invalid band");
    const { groom, dye, ...options } = palette;
    return { tool, kind, brush: { ...brush }, ...clone(options), fill, points: [] };
  }
  let cached: { key: string; index: ReturnType<typeof projectedIndex> } | undefined;
  function pick(projection: Projection, coat: number) {
    const key = JSON.stringify([groomRevision, projection, coat]);
    if (cached?.key !== key) cached = { key, index: projectedIndex(fiber, projection, coat) };
    return cached.index;
  }
  function prep(op: Stroke) {
    let t = op.tool,
      shade = rgb(op.pigment),
      lut = makeRamp(op.ramp),
      indices: [number, number][] = [];
    for (let j = 0; j < slots; j++) {
      const u = (j / (slots - 1)) * 100,
        edge = (u: number, k: number) => (op.fade ? smooth((u - k) / op.fade + 0.5) : +(u >= k));
      let w =
        t === "Band"
          ? edge(u, op.bandA) * (op.bandB === 100 ? 1 : 1 - edge(u, op.bandB))
          : t === "Tips"
            ? edge(u, op.bandA)
            : t === "Roots"
              ? 1 - edge(u, op.bandB)
              : 1;
      if (w > 0) indices.push([j * 4, w]);
      if (t !== "Ramp") lut.set(shade, j * 4);
    }
    if (!indices.length && t === "Band")
      indices.push([Math.round(0.005 * (op.bandA + op.bandB) * (slots - 1)) * 4, 1]);
    return { op, lut, indices, index: op.projection ? pick(op.projection, op.coat) : null };
  }
  function hit(
    o: ReturnType<typeof prep>,
    i: number,
    w: number,
    u: number,
    v: number,
    ax: number,
    az: number,
  ) {
    const r = o.op,
      t = r.tool,
      n = i * stride,
      f = fiber;
    changes.capture(i, r.kind);
    if (r.kind === "dye") {
      if (t === "Speckle" && f[n + 18] > r.pepper / 100) return;
      const base = i * slots * 4,
        from = t === "Restore" ? origC : o.lut,
        off = t === "Restore" ? base : 0;
      if (w > 0.9999 && (t === "Ramp" || t === "Solid" || t === "Restore" || t === "Speckle")) {
        colors.set(from.subarray(off, off + slots * 4), base);
        return;
      }
      for (let h = 0; h < o.indices.length; ++h) {
        const index = o.indices[h],
          j = index[0],
          a = w * index[1];
        const p = base + j,
          s = off + j;
        colors[p] = Math.round(mix(colors[p], from[s], a));
        colors[p + 1] = Math.round(mix(colors[p + 1], from[s + 1], a));
        colors[p + 2] = Math.round(mix(colors[p + 2], from[s + 2], a));
      }
      return;
    }
    const set = (k: number, z: number) => {
        f[n + k] = mix(f[n + k], z, w);
      },
      dir = (x: number, z: number) => {
        set(4, x);
        set(5, z);
      };
    if (t === "Comb") dir(ax * 1.5 + f[n + 16] * 0.28, az * 1.5 + f[n + 17] * 0.28);
    if (t === "Flatten") dir(ax * 5 + f[n + 16] * 0.45, az * 5 + f[n + 17] * 0.45);
    if (t === "Lift") dir(f[n + 16] * 0.17, f[n + 17] * 0.17);
    if (t === "Part") {
      const side = (f[n] - u) * az - (f[n + 1] - v) * ax > 0 ? 1 : -1;
      dir(az * side * 2.9 + ax * 0.26, -ax * side * 2.9 + az * 0.26);
    }
    if (t === "Pinch" || t === "Whorl") {
      const x = u - f[n],
        z = v - f[n + 1],
        m = 1.8 / Math.max(0.003, Math.hypot(x, z)),
        k = r.dragAngle / 40;
      if (t === "Pinch") dir(x * m, z * m);
      else dir(z * m * k, -x * m * k);
    }
    if (t === "Clump" || t === "Separate") set(8, t === "Clump" ? 1.45 : 0);
    if (t === "Curl") set(6, 0.92);
    if (t === "Frizz") set(7, 1);
    if (t === "Smooth") {
      set(6, 0.015);
      set(7, 0.015);
      set(8, 0.05);
    }
    if (t === "Thin" || t === "Thicken") set(13, t === "Thin" ? 0 : 1.55);
    if (t === "Grow" || t === "Cut") set(2, (t === "Grow" ? Math.max : Math.min)(f[n + 2], r.clip));
    if (t === "Reset") for (let k of [2, 4, 5, 6, 7, 8, 13]) set(k, origF[n + k]);
  }
  function stamp(o: ReturnType<typeof prep>, p: Point) {
    const [x, z, dx, dz, pr] = p,
      r = o.op,
      b = r.brush,
      R = b.size / 100,
      st = (b.strength / 100) * pr;
    if (r.fill) {
      layout.all(r.kind);
      for (let i = 0; i < count; i++)
        if (!r.coat || fiber[i * stride + 3] === r.coat - 1) hit(o, i, st, 0, 0, 0, 1);
      return;
    }
    if (o.index) {
      const index = o.index;
      const ax = index.r[0] * dx + index.u[0] * dz,
        az = index.r[2] * dx + index.u[2] * dz;
      const norm = Math.hypot(ax, az) || 1;
      for (const [cx, cy, sx, sz] of index.centers(x, z, b)) {
        const [u, v] = index.plane(cx, cy, r.projection!.height);
        index.visit(cx, cy, R, (i, q) => {
          const w = st * smooth((1 - Math.sqrt(q) / R) / Math.max(0.001, 1 - b.hard * 0.01));
          if (w <= 0) return;
          layout.markRoot(r.kind, fiber[i * stride], fiber[i * stride + 1]);
          hit(o, i, w, u, v, (ax * sx) / norm, (az * sz) / norm);
        });
      }
      return;
    }
    const index = (x: number) => clamp(Math.floor((x + 0.5) * grid), 0, grid - 1);
    for (const sx of b.mirrorX && Math.abs(x) > 1e-6 ? [1, -1] : [1])
      for (const sz of b.mirrorY && Math.abs(z) > 1e-6 ? [1, -1] : [1]) {
        const u = x * sx,
          v = z * sz,
          i0 = index(u - R),
          i1 = index(u + R),
          j0 = index(v - R),
          j1 = index(v + R);
        layout.dirty(r.kind, i0, i1, j0, j1);
        for (let j = j0; j <= j1; j++)
          for (let k = i0; k <= i1; k++)
            for (let i of groups[j * grid + k]) {
              const n = i * stride;
              if (r.coat && fiber[n + 3] !== r.coat - 1) continue;
              const q = (fiber[n] - u) ** 2 + (fiber[n + 1] - v) ** 2;
              if (q >= R * R) continue;
              const w = st * smooth((1 - Math.sqrt(q) / R) / Math.max(0.001, 1 - b.hard * 0.01));
              if (w > 0) hit(o, i, w, u, v, dx * sx, dz * sz);
            }
      }
  }
  // Stop between bounded chunks so a large recipe does not block the simulation worker.
  function* replay(ops: Stroke[]) {
    let touches = 0;
    for (let i = 0; i < ops.length; i++) {
      let o = prep(ops[i]);
      const step = touchCost(o.op);
      for (const p of o.op.points) {
        stamp(o, p);
        touches += step;
        if (touches >= 50000) {
          yield i;
          touches = 0;
        }
      }
      commit(ops[i]);
      if (ops[i].kind === "groom") cached = undefined;
      if (ops[i].projection) {
        yield i;
        touches = 0;
      }
    }

    changed();
  }
  function commit(op: Stroke) {
    if (!op.points.length) return;
    log.push(changes.finish(op));
    redo.length = 0;
  }
  function reset(next: number) {
    if (!Number.isInteger(next) || next < 0 || next >= presets.length)
      throw RangeError("Unknown preset");
    cached = undefined;
    preset = next;
    initialize(preset, fiber, colors, groups);
    layout.arrange(fiber, colors, groups);
    origF = fiber.slice();
    origC = colors.slice();
    changes.clear();
    log.length = redo.length = 0;
    current = null;
    Object.assign(scene, defaults(), {
      back: ["#533222", "#242329", "#a49b90", "#483126", "#224c4d", "#a39285"][preset],
    });
    changed();
  }
  function travel(from: Entry[], to: Entry[]) {
    if (current || !from.length) return;
    const entry = from.pop()!;
    changes.swap(entry);
    to.push(entry);
    changed(entry.op.kind);
  }
  function* undoSteps() {
    travel(log, redo);
  }
  function* redoSteps() {
    travel(redo, log);
  }
  function apply(op: Stroke) {
    const o = prep(op);
    for (const p of op.points) stamp(o, p);
    changed(op.kind);
  }
  function sample(x: number, z: number, projection?: Projection) {
    const { coat, bandA } = palette;
    let dist = Infinity,
      index = -1;
    if (projection) {
      pick(projection, coat).visit(x, z, 0.05, (i, d) => {
        if (d < dist && fiber[i * stride + 13] * projection.density >= fiber[i * stride + 14]) {
          dist = d;
          index = i;
        }
      });
    } else
      for (let i = 0; i < count; i++) {
        const j = i * stride;
        if (
          (coat && fiber[j + 3] !== coat - 1) ||
          fiber[j + 13] * scene.density * 0.01 < fiber[j + 14]
        )
          continue;
        const d = (x - fiber[j]) ** 2 + (z - fiber[j + 1]) ** 2;
        if (d < dist) {
          dist = d;
          index = i;
        }
      }

    if (index < 0 || dist > 0.0025) return null;
    const offset = (index * slots + Math.round((bandA / 100) * 31)) * 4;

    return hex(colors.slice(offset, offset + 3));
  }
  function addPoint(x: number, z: number, dx: number, dz: number, pr: number) {
    const o = current!.paint,
      b = o.op.brush;
    if (Math.max(Math.abs(x), Math.abs(z)) > (o.op.projection ? 3 : 0.501) + b.size / 100) return;
    const p = [x, z, dx, dz, pr].map((v) => Math.round(v * 100000) / 100000) as Point;
    o.op.points.push(p);
    stamp(o, p);
    changed(o.op.kind);
  }
  function checkPointer(x: number, z: number, pressure: number) {
    if (![x, z, pressure].every(Number.isFinite) || pressure < 0 || pressure > 1)
      throw RangeError("Invalid brush point");
  }
  function beginStroke(tool: Tool, x: number, z: number, pressure = 1, projection?: Projection) {
    if (current) throw Error("Stroke in progress");
    checkPointer(x, z, pressure);
    const op = recipe(tool);
    if (projection) op.projection = projection;
    current = { paint: prep(op), u: x, v: z };
    if (!["Comb", "Flatten", "Part"].includes(tool)) addPoint(x, z, 0, 1, pressure);
  }
  function* dragSteps(u: number, v: number, pressure = 1) {
    if (!current) throw Error("No active stroke");
    checkPointer(u, v, pressure);
    const a = current;
    const d = Math.hypot(u - a.u, v - a.v),
      delta = Math.max(0.002, Math.min(0.025, a.paint.op.brush.size * 0.0021));
    if (d >= delta || (!a.paint.op.points.length && d > 0.001)) {
      const n = Math.min(80, Math.max(1, Math.floor(d / delta))),
        ax = (u - a.u) / d,
        az = (v - a.v) / d;
      const batch = Math.max(1, Math.floor(50000 / touchCost(a.paint.op)));
      for (let j = 1; j <= n; j++) {
        addPoint(mix(a.u, u, j / n), mix(a.v, v, j / n), ax, az, pressure);
        if (j < n && j % batch === 0) yield;
      }
      a.u = u;
      a.v = v;
    }
  }
  function endStroke() {
    if (!current) return;
    const op = current.paint.op;
    current = null;
    commit(op);
  }
  function fill(tool: Palette["dye"]) {
    if (current) throw Error("Stroke in progress");
    const op = recipe(tool, true);
    op.points.push([0, 0, 0, 1, 1]);
    apply(op);
    commit(op);
  }
  function save(): Recipe {
    if (current) throw Error("End the active stroke before saving");
    return clone<Recipe>({
      format: "whatever-fur-swatch",
      version: 1,
      preset,
      scene,
      camera,
      brush,
      palette,
      strokes: log.map((entry) => entry.op),
    });
  }
  function* loadSteps(data: unknown) {
    const p = clone(validate(data));
    reset(p.preset);
    yield 0;
    function restore<T extends object>(target: T, source: T) {
      for (const k of Object.keys(target) as (keyof T)[]) target[k] = source[k];
    }
    restore(scene, p.scene);
    restore(camera, p.camera);
    restore(brush, p.brush);
    restore(palette, p.palette);
    yield* replay(p.strokes);
  }
  reset(id);
  return {
    fiber,
    colors,
    scene,
    camera,
    brush,
    palette,
    get preset() {
      return preset;
    },
    get groomRevision() {
      return groomRevision;
    },
    get dyeRevision() {
      return dyeRevision;
    },
    get strokeCount() {
      return log.length;
    },
    get redoCount() {
      return redo.length;
    },
    get pendingPoints() {
      return current?.paint.op.points.length ?? 0;
    },
    reset,
    loadSteps,
    save,
    beginStroke,
    dragSteps,
    endStroke,
    fill,
    sample,
    undoSteps,
    redoSteps,
  };
}

export type Swatch = ReturnType<typeof createSwatch>;
