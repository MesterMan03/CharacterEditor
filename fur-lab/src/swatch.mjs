import { clamp, mix, smooth, hex, rgb } from "./math.mjs";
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
  maxWork,
  touchCost,
  work,
  pointCount,
} from "./recipe.mjs";
import { initialize, makeRamp } from "./presets.mjs";

// The embedded VM has no DOM structuredClone. Recipes contain only JSON data.
const clone = (value) => typeof structuredClone === "function"
  ? structuredClone(value) : JSON.parse(JSON.stringify(value));

export function createSwatch(id = 0, layout = null) {
  const fiber = new Float32Array(count * stride),
    colors = new Uint8Array(count * slots * 4),
    groups = Array.from({ length: grid * grid }, () => []);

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
  const palette = {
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
  let preset,
    origF,
    origC,
    log = [],
    redo = [],
    current = null;
  let groomRevision = 0,
    dyeRevision = 0;
  function changed(kind) {
    if (kind !== "dye") groomRevision++;
    if (kind !== "groom") dyeRevision++;
  }
  function recipe(tool, fill = false) {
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
  function prep(op) {
    let t = op.tool,
      shade = rgb(op.pigment),
      lut = makeRamp(op.ramp),
      indices = [];
    for (let j = 0; j < slots; j++) {
      const u = (j / (slots - 1)) * 100,
        edge = (u, k) => (op.fade ? smooth((u - k) / op.fade + 0.5) : +(u >= k));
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
    return { op, lut, indices };
  }
  function hit(o, i, w, u, v, ax, az) {
    const r = o.op,
      t = r.tool,
      n = i * stride,
      f = fiber;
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
        const index = o.indices[h], j = index[0], a = w * index[1];
        const p = base + j, s = off + j;
        colors[p] = Math.round(mix(colors[p], from[s], a));
        colors[p + 1] = Math.round(mix(colors[p + 1], from[s + 1], a));
        colors[p + 2] = Math.round(mix(colors[p + 2], from[s + 2], a));
      }
      return;
    }
    const set = (k, z) => {
        f[n + k] = mix(f[n + k], z, w);
      },
      dir = (x, z) => {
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
  function stamp(o, p) {
    const [x, z, dx, dz, pr] = p,
      r = o.op,
      b = r.brush,
      R = b.size / 100,
      st = (b.strength / 100) * pr;
    if (r.fill) {
      layout?.all(r.kind);
      for (let i = 0; i < count; i++)
        if (!r.coat || fiber[i * stride + 3] === r.coat - 1) hit(o, i, st, 0, 0, 0, 1);
      return;
    }
    const index = (x) => clamp(Math.floor((x + 0.5) * grid), 0, grid - 1);
    for (const sx of b.mirrorX && Math.abs(x) > 1e-6 ? [1, -1] : [1])
      for (const sz of b.mirrorY && Math.abs(z) > 1e-6 ? [1, -1] : [1]) {
        const u = x * sx,
          v = z * sz,
          i0 = index(u - R),
          i1 = index(u + R),
          j0 = index(v - R),
          j1 = index(v + R);
        layout?.dirty(r.kind, i0, i1, j0, j1);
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
  // Keep a single replay checkpoint. It can be discarded without changing any saved data.
  let checkpoint = null;
  function remember(n) {
    if (!checkpoint)
      checkpoint = { f: new Float32Array(fiber.length), c: new Uint8Array(colors.length) };
    checkpoint.n = n;
    checkpoint.f.set(fiber);
    checkpoint.c.set(colors);
  }
  // The native VM can advance large imports or undo over multiple ticks.
  // The browser API drains the same iterator synchronously.
  function drain(it) {
    while (!it.next().done) {}
  }
  function* replay(ops) {
    layout?.all();
    const from = checkpoint && checkpoint.n <= ops.length ? checkpoint.n : 0;
    fiber.set(from ? checkpoint.f : origF);
    colors.set(from ? checkpoint.c : origC);
    let touches = 0;
    for (let i = from; i < ops.length; i++) {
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
      if (i === ops.length - 7 && i > 4) remember(i + 1);
    }
    if (checkpoint && ops.length < checkpoint.n) checkpoint = null;

    changed();
  }
  function commit(op) {
    if (!op.points.length) return;
    log.push(op);
    redo = [];
    if (log.length % 16 === 0) remember(log.length);
  }
  function reset(next) {
    if (!Number.isInteger(next) || next < 0 || next >= presets.length)
      throw RangeError("Unknown preset");
    preset = next;
    initialize(preset, fiber, colors, groups);
    layout?.arrange(fiber, colors, groups);
    origF = fiber.slice();
    origC = colors.slice();
    checkpoint = null;
    log = [];
    redo = [];
    current = null;
    Object.assign(scene, defaults(), {
      back: ["#533222", "#242329", "#a49b90", "#483126", "#224c4d", "#a39285"][preset],
    });
    changed();
  }
  function* undoSteps() {
    if (log.length && !current) {
      redo.push(log.pop());
      yield* replay(log);
    }
  }
  function apply(op) {
    const o = prep(op);
    for (const p of op.points) stamp(o, p);
    changed(op.kind);
  }
  function* redoSteps() {
    if (redo.length && !current) {
      const op = redo.pop();
      const step = touchCost(op);
      const paint = prep(op);
      let touches = 0;
      for (const point of op.points) {
        stamp(paint, point);
        touches += step;
        if (touches >= 50000) { yield; touches = 0; }
      }
      changed(op.kind);
      log.push(op);
    }
  }
  function sample(x, z) {
    const { coat, bandA } = palette;
    let dist = Infinity,
      index = -1;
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
  function checkBudget(op) {
    if (
      log.length >= 2000 ||
      op.points.length >= 2500 ||
      work(log) + touchCost(op) * (op.points.length + 1) > maxWork ||
      pointCount(log) + op.points.length >= 50000
    )
      throw RangeError("Editing limit reached. Save this swatch before starting another.");
  }
  function addPoint(x, z, dx, dz, pr) {
    const o = current.paint,
      b = o.op.brush;
    if (Math.max(Math.abs(x), Math.abs(z)) > 0.501 + b.size / 100) return;
    checkBudget(o.op);
    const p = [x, z, dx, dz, pr].map((v) => Math.round(v * 100000) / 100000);
    o.op.points.push(p);
    stamp(o, p);
    changed(o.op.kind);
  }
  function checkPointer(x, z, pressure) {
    if (![x, z, pressure].every(Number.isFinite) || pressure < 0 || pressure > 1)
      throw RangeError("Invalid brush point");
  }
  function beginStroke(tool, x, z, pressure = 1) {
    if (current) throw Error("Stroke in progress");
    checkPointer(x, z, pressure);
    const op = recipe(tool);
    checkBudget(op);
    current = { paint: prep(op), u: x, v: z };
    if (!["Comb", "Flatten", "Part"].includes(tool)) addPoint(x, z, 0, 1, pressure);
  }
  function* dragSteps(u, v, pressure = 1) {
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
  function endStroke(cancel = false) {
    if (!current) return;
    const op = current.paint.op;
    current = null;
    if (cancel) drain(replay(log));
    else commit(op);
  }
  function fill(tool) {
    if (current) throw Error("Stroke in progress");
    const op = recipe(tool, true);
    checkBudget(op);
    op.points.push([0, 0, 0, 1, 1]);
    apply(op);
    commit(op);
  }
  function save() {
    if (current) throw Error("End the active stroke before saving");
    return clone({
      format: "whatever-fur-swatch",
      version: 1,
      preset,
      scene,
      camera,
      brush,
      palette,
      strokes: log,
    });
  }
  function* loadSteps(data) {
    const p = clone(validate(data));
    reset(p.preset);
    yield 0;
    for (const [target, source] of [
      [scene, p.scene],
      [camera, p.camera],
      [brush, p.brush],
      [palette, p.palette],
    ]) {
      for (const k of Object.keys(target)) target[k] = source[k];
    }
    log = p.strokes;
    yield* replay(log);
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
    load: (data) => drain(loadSteps(data)),
    loadSteps,
    save,
    beginStroke,
    dragTo: (...args) => drain(dragSteps(...args)),
    dragSteps,
    endStroke,
    fill,
    sample,
    undo: () => drain(undoSteps()),
    undoSteps,
    redo: () => drain(redoSteps()),
    redoSteps,
  };
}
