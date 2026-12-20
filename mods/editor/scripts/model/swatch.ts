import { coverageRate, falloff, isContinuous, radiusAt, radiusStep, trimRate } from "./brush.ts";
import { headMesh } from "../character/head.ts";
import { headBrush, sampleHead, type HeadTarget } from "./headBrush.ts";
import { projectedIndex, projectedIndexSteps } from "./projected.ts";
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
import { initializeSteps, makeRamp } from "./presets.ts";
import { history } from "./history.ts";
import { changePile, buildSheet, buildSheetSteps, flat, square, type Sheet } from "./sheet.ts";
import {
  baseOf,
  validateBody,
  openShell,
  textures,
  sockets,
  type Body,
} from "../character/catalog.ts";
import { chartAt } from "../character/surface.ts";
import { buildCage } from "../character/cage.ts";
import { stampMask } from "../character/pattern.ts";
import { dressSteps } from "../character/coat.ts";
import { decodeEdits, encodeEdits } from "../character/edits.ts";

// The embedded VM has no DOM structuredClone. Recipes contain only JSON data.
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function createSwatch(id = 0, layout: TiledLayout, initialize = true) {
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
    tuftLength: 80,
    spread: 12,
    pattern: "",
    angle: 0,
    spacing: 0,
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
    clip: 96,
  };
  let preset = id,
    origF: Float32Array,
    origC: Uint8Array;
  const changes = history(layout, fiber, colors);
  type Entry =
    | (ReturnType<typeof changes.finish> & { head?: Sheet["headEdits"] })
    | { sheet: Sheet }
    | { character: Recipe };
  let surface = buildSheet(square());
  function* applyDefaults(batch = Infinity) {
    yield* dressSteps(
      surface.shape.body!,
      surface.body!.cage,
      fiber,
      colors,
      origF,
      origC,
      changes.painted,
      undefined,
      batch,
    );
    layout.all();
    cached = undefined;
    changed();
  }
  function setShape(next: Sheet) {
    const old = surface.shape,
      prev = old.body,
      b = next.body;
    if (!b || !prev) {
      surface = buildSheet(next, surface);
      return;
    }
    const sameCap = openShell(b) === openShell(prev);
    const same = b.parts === prev.parts && b.family === prev.family && sameCap;
    const sameSkin =
      sameCap &&
      b.face.fur === prev.face.fur &&
      !!b.face.visor === !!prev.face.visor &&
      b.stamps === prev.stamps &&
      b.colors === prev.colors &&
      b.texture === prev.texture &&
      b.marking === prev.marking &&
      b.markingFit === prev.markingFit &&
      b.seed === prev.seed &&
      b.family === prev.family;
    const sameSculpt = old.offsets === next.offsets && old.levels === next.levels;
    if (
      !same &&
      sameSkin &&
      sameSculpt &&
      sockets.every((k) => {
        const a = b.parts[k],
          c = prev.parts[k];
        return (
          a === c ||
          (a.style === c.style &&
            a.width === c.width &&
            a.length === c.length &&
            a.depth === c.depth &&
            a.volume === c.volume &&
            a.peak === c.peak &&
            a.links === c.links &&
            a.pitch === c.pitch &&
            a.turn === c.turn &&
            a.angle === c.angle &&
            a.swing === c.swing &&
            a.drape === c.drape &&
            a.paw === c.paw &&
            a.fabricColor === c.fabricColor)
        );
      })
    ) {
      const body = surface.body!;
      const cage = buildCage(b);
      surface = changePile(surface, next, cage);
      dressSteps(b, cage, fiber, colors, origF, origC, changes.painted, {
        body: prev,
        cage: body.cage,
        dirty: (x, y) => layout.markRoot("groom", x, y),
      }).next();
      cached = undefined;
      changed("groom");
      return;
    }
    if (same && sameSculpt) surface = { ...surface, shape: next };
    else surface = buildSheet(next, surface);
    if (
      !sameSkin ||
      (!same &&
        sockets.some(
          (k) =>
            b.parts[k].style !== prev.parts[k].style ||
            b.parts[k].fabricColor !== prev.parts[k].fabricColor ||
            b.parts[k].pile !== prev.parts[k].pile,
        ))
    )
      applyDefaults().next();
  }
  let before: Sheet | undefined;
  // One undo record for an entire slider drag or sculpt gesture. An edit
  // replaces the shape and shares untouched displacement records.
  function shape(patch: Partial<Sheet>) {
    const s = surface.shape;
    if ((Object.keys(patch) as (keyof Sheet)[]).every((k) => patch[k] === s[k])) return;
    before ??= s;
    setShape({ ...s, ...patch });
  }
  function finishShape(cancel = false) {
    if (!before) return;
    if (cancel) setShape(before);
    else if (JSON.stringify(surface.shape) !== JSON.stringify(before)) {
      log.push({ sheet: before });
      redo.length = 0;
    }
    before = undefined;
  }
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
    if (kind !== "dye" || fill || !options.pattern) {
      delete options.pattern;
      delete options.angle;
      delete options.spacing;
    }
    // Guide lengths use 25 as the reference value in the preset stream.
    if (tool !== "Tuft") {
      delete options.tuftLength;
      delete options.spread;
    }
    const limit = surface.body && tool === "Grow" ? (options.growLimit ?? 80) : options.clip;
    options.clip = (limit * 25) / scene.lengthMm;
    const physical = tool === "Roots" || tool === "Tips" || tool === "Band";
    return {
      tool,
      kind,
      brush: { ...brush },
      ...clone(options),
      fill,
      points: [],
      ...(physical ? { mmPerUnit: scene.lengthMm / 25 } : {}),
    };
  }
  let cached:
    | {
        sheet?: Sheet;
        key: string;
        steps: ReturnType<typeof projectedIndexSteps>;
        index?: ReturnType<typeof projectedIndex>;
      }
    | undefined;
  function picking(projection: Projection, coat: number) {
    const { sheet, ...camera } = projection;
    const key = JSON.stringify([groomRevision, camera, coat]);
    if (cached?.key !== key || cached.sheet !== sheet)
      cached = { key, sheet, steps: projectedIndexSteps(fiber, projection, coat, surface) };
    return cached;
  }
  function advancePick(entry: NonNullable<typeof cached>) {
    const step = entry.steps.next();
    if (step.done) entry.index = step.value;
  }
  function pick(projection: Projection, coat: number) {
    const entry = picking(projection, coat);
    while (!entry.index) advancePick(entry);
    return entry.index;
  }
  // Prepare only immutable projection data. A press can finish the same
  // work synchronously, so even a click during a camera change is exact.
  function prepareBrush(tool: Tool, projection: Projection) {
    const p = tool === "Tuft" ? { ...projection, tip: 0, height: 0 } : projection;
    const entry = picking(p, palette.coat);
    if (!entry.index) advancePick(entry);
    return !!entry.index;
  }
  function prep(op: Stroke) {
    let t = op.tool,
      shade = rgb(op.pigment),
      lut = makeRamp(op.ramp),
      indices: [number, number][] = [];
    // The dye texture has 32 samples per hair. For a physical mask the
    // position of each sample in mm depends on the length of this guide.
    if (op.mmPerUnit) {
      for (let j = 0; j < slots; j++) lut.set(shade, j * 4);
    } else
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
    if (!op.mmPerUnit && !indices.length && t === "Band")
      indices.push([Math.round(0.005 * (op.bandA + op.bandB) * (slots - 1)) * 4, 1]);
    const mask = op.pattern ? stampMask(textures.get(op.pattern)!, op.angle ?? 0) : null;
    const index = op.projection ? pick(op.projection, op.coat) : null;
    const mesh = op.fill ? headMesh(surface) : index?.getHead();
    const shell = mesh ? headBrush(mesh, index, op) : undefined;
    // The scalp and neck are welded to the body rather than being
    // separate facial panels. Use the same filter for flood and stroke.
    const region = op.faceMask;
    const backing =
      region === "head" || region === "crown" ? "head" : region === "ruff" ? "neck" : null;
    const onBody = !region || !!backing;
    const accepts = (i: number) =>
      !backing ||
      surface.body?.cage.faces[chartAt(fiber[i * stride], fiber[i * stride + 1])]?.part === backing;
    return {
      op,
      lut,
      indices,
      mask,
      index,
      shell,
      onBody,
      accepts,
      bodyTouched: false,
      initial: surface.shape.headEdits,
    };
  }
  function changeHead(headEdits: Sheet["headEdits"]) {
    if (headEdits !== surface.shape.headEdits) setShape({ ...surface.shape, headEdits });
  }
  function hit(
    o: ReturnType<typeof prep>,
    i: number,
    w: number,
    u: number,
    v: number,
    ax: number,
    az: number,
    head?: HeadTarget,
  ) {
    const r = o.op,
      t = r.tool,
      n = i * stride,
      f = head?.f ?? fiber,
      dye = head?.dye ?? colors,
      baseF = head?.original ?? origF,
      baseC = head?.base ?? origC;
    if (t === "Speckle" && f[n + 18] > r.pepper / 100) return;
    if (surface.body && isContinuous(t)) {
      // For flow tools w includes the time spent under this dab. Only the
      // stop is absolute. Never lengthen a short hair while trimming it.
      const cutting = t === "Cut",
        thinning = t === "Thin";
      const length = cutting || t === "Grow";
      const sign = cutting || thinning ? -1 : 1;
      const field = n + (length ? 2 : 13);
      const old = f[field];
      const limit = length
        ? r.clip
        : (thinning ? (r.thinLimit ?? 0) : (r.thickenLimit ?? 100)) / 100;
      const speed = length ? (trimRate * 25) / scene.lengthMm : coverageRate;
      const remaining = sign * (limit - old);
      if (remaining <= 0) return;
      const next = Math.fround(old + sign * Math.min(remaining, speed * w));
      if (next === old) return;
      if (!head) {
        changes.capture(i, "groom");
        o.bodyTouched = true;
      }
      f[field] = next;
      return;
    }
    if (!head) {
      o.bodyTouched = true;
      changes.capture(i, r.kind);
    }
    if (r.kind === "dye") {
      const base = i * slots * 4,
        from = t === "Restore" ? baseC : o.lut,
        off = t === "Restore" ? base : 0;
      if (w > 0.9999 && (t === "Ramp" || t === "Solid" || t === "Restore" || t === "Speckle")) {
        dye.set(from.subarray(off, off + slots * 4), base);
        return;
      }
      if (r.mmPerUnit) {
        const length = f[n + 2] * r.mmPerUnit;
        const pitch = length / (slots - 1);
        const edge = (d: number) => (r.fade ? smooth(0.5 + d / r.fade) : +(d >= 0));
        let painted = false;
        for (let j = 0; j < slots; j++) {
          const pos = j * pitch;
          const blend =
            w *
            (t === "Roots" ? 1 : edge(pos - r.bandA)) *
            (t === "Tips" ? 1 : 1 - edge(pos - r.bandB));
          if (!blend) continue;
          painted = true;
          const at = base + j * 4;
          for (let c = 0; c < 3; c++) dye[at + c] = Math.round(mix(dye[at + c], from[c], blend));
        }
        // A band narrower than a dye texel still touches the nearest texel.
        if (!painted && t === "Band" && length >= r.bandA && pitch > 0) {
          const at =
            base + 4 * Math.min(slots - 1, Math.round(((r.bandA + r.bandB) * 0.5) / pitch));
          for (let c = 0; c < 3; c++) dye[at + c] = Math.round(mix(dye[at + c], from[c], w));
        }
        return;
      }
      for (let h = 0; h < o.indices.length; ++h) {
        const index = o.indices[h],
          j = index[0],
          a = w * index[1];
        const p = base + j,
          s = off + j;
        dye[p] = Math.round(mix(dye[p], from[s], a));
        dye[p + 1] = Math.round(mix(dye[p + 1], from[s + 1], a));
        dye[p + 2] = Math.round(mix(dye[p + 2], from[s + 2], a));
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
    if (t === "Comb") {
      dir(ax * 1.5 + f[n + 16] * 0.28, az * 1.5 + f[n + 17] * 0.28);
      if (surface.body) {
        set(6, 0);
        set(7, 0);
        set(8, 0);
      }
    }
    if (t === "Uncurl") set(6, 0);
    if (t === "Tame") set(7, 0);
    if (t === "Direction") dir(baseF[n + 4], baseF[n + 5]);
    if (t === "Length") set(2, baseF[n + 2]);
    if (t === "Density") set(13, baseF[n + 13]);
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
      set(6, surface.body ? 0 : 0.015);
      set(7, surface.body ? 0 : 0.015);
      set(8, surface.body ? 0 : 0.05);
    }
    if (t === "Thin" || t === "Thicken") set(13, t === "Thin" ? 0 : 1.55);
    if (t === "Grow" || t === "Cut") set(2, (t === "Grow" ? Math.max : Math.min)(f[n + 2], r.clip));
    if (t === "Reset") for (let k of [2, 4, 5, 6, 7, 8, 13]) set(k, baseF[n + k]);
  }
  function stamp(o: ReturnType<typeof prep>, p: Point) {
    const [x, z, dx, dz, pr] = p,
      r = o.op,
      b = r.brush,
      R = b.size / 100,
      reach = o.mask ? R * Math.SQRT2 : R,
      st = (b.strength / 100) * pr;
    if (r.fill) {
      layout.all(r.kind);
      if (o.shell)
        changeHead(
          o.shell(
            surface.shape,
            0,
            0,
            0,
            0,
            1,
            () => st,
            (target, w) => hit(o, 0, w, 0, 0, 0, 1, target),
          ),
        );
      if (!o.onBody) return;
      for (let i = 0; i < count; i++)
        if ((!r.coat || fiber[i * stride + 3] === r.coat - 1) && o.accepts(i))
          hit(o, i, st, 0, 0, 0, 1);
      return;
    }
    if (o.index) {
      const index = o.index;
      const flatDirection = r.projection!.sheet ? null : index.local(0, dx, dz);
      const centers = index.centers(x, z, b);
      for (const [j, [cx, cy, sx, sz]] of centers.entries()) {
        // Treat mirrored copies as a single brush. In the overlap apply
        // only the nearer disk, so the centerline is never cut twice.
        const owns = (rx: number, ry: number) => {
          if (centers.length < 2 || !surface.body || o.mask) return true;
          const other = centers[1 - j];
          if (!other) return true;
          const d = (cx + rx - other[0]) ** 2 + (cy + ry - other[1]) ** 2 - rx * rx - ry * ry;
          return j ? d > 1e-14 : d >= -1e-14;
        };
        if (o.shell) {
          let dirX = dx * sx,
            dirY = dz * sz;
          const pose = surface.body?.cage.pose;
          if (pose && sx < 0) {
            // Reflect drag in the projected head midline. A head tilt
            // rotates this line independently of the camera horizon.
            const up = pose.vector(0, 1, 0);
            const a = up.reduce((s, x, i) => s + x * index.r[i], 0),
              b = up.reduce((s, x, i) => s + x * index.u[i], 0);
            const f = (2 * (a * dx + b * dz)) / Math.max(1e-8, a * a + b * b);
            dirX = f * a - dx;
            dirY = f * b - dz;
          }
          const root = r.tool === "Tuft" && index.facePoint(cx, cy);
          const aim = root && tuftTarget(root, r, dirX, dirY, index.r, index.u);
          let d = 0;
          changeHead(
            o.shell(
              surface.shape,
              cx,
              cy,
              reach,
              dirX,
              dirY,
              (rx, ry, frame) => {
                if (!owns(rx, ry)) return 0;
                if (root) {
                  d = Math.hypot(frame[0] - root[0], frame[1] - root[1], frame[2] - root[2]) / R;
                  return (
                    st *
                    (surface.body
                      ? falloff(d, b.hard)
                      : smooth((1 - d) / Math.max(0.12, 0.52 - b.hard * 0.004)))
                  );
                }
                if (r.tool === "Tuft") return 0;
                return (
                  st *
                  (o.mask
                    ? o.mask((rx * sx) / R, (ry * sz) / R)
                    : falloff(Math.hypot(rx, ry) / R, b.hard))
                );
              },
              (t, w, u, v, ax, az, frame) => {
                if (aim) tuft(0, frame, aim, w, d, r, t);
                else hit(o, 0, w, u, v, ax, az, t);
              },
            ),
          );
        }
        if (!o.onBody) continue;
        const [u, v] = index.plane(cx, cy, r.projection!.height);
        const mesh = index.surface();
        const lock = r.tool === "Tuft";
        const origin = lock ? (mesh ? mesh.sample(u, v) : [u, 0, v, 0, 1, 0]) : null;
        const target = origin && tuftTarget(origin, r, dx * sx, dz * sz, index.r, index.u);
        const basis: number[] = [];
        index.visit(
          cx,
          cy,
          reach,
          (i, q, rx, ry) => {
            if (!owns(rx, ry) || !o.accepts(i)) return;
            if (target && origin) {
              const k = i * stride;
              const frame = mesh
                ? mesh.sample(fiber[k], fiber[k + 1], basis)
                : [fiber[k], 0, fiber[k + 1], 0, 1, 0, 1, 0, 0, 0, 0, 1];
              const d =
                Math.hypot(frame[0] - origin[0], frame[1] - origin[1], frame[2] - origin[2]) / R;
              if (d >= 1) return;
              const weight =
                st *
                (surface.body
                  ? falloff(d, b.hard)
                  : smooth((1 - d) / Math.max(0.12, 0.52 - b.hard * 0.004)));
              tuft(i, frame, target, weight, d, r);
              return;
            }
            const w =
              st *
              (o.mask ? o.mask((rx * sx) / R, (ry * sz) / R) : falloff(Math.sqrt(q) / R, b.hard));
            if (w <= 0) return;
            layout.markRoot(r.kind, fiber[i * stride], fiber[i * stride + 1]);
            const [ax, az] = flatDirection ?? index.local(i, dx * sx, dz * sz);
            if (r.projection?.sheet?.body && ["Whorl", "Part", "Pinch"].includes(r.tool)) {
              // These brushes need a local offset, not the difference between
              // two chart addresses on opposite sides of a socket.
              const [a, b] = index.local(i, rx, ry);
              hit(
                o,
                i,
                w,
                fiber[i * stride] - a * Math.sqrt(q),
                fiber[i * stride + 1] - b * Math.sqrt(q),
                ax,
                az,
              );
              return;
            }
            // Across a closed seam the material coordinates 0 and 1 coincide.
            const center = r.projection!.sheet?.closed ? u + Math.round(fiber[i * stride] - u) : u;
            hit(o, i, w, center, v, flatDirection ? ax * sx : ax, flatDirection ? az * sz : az);
          },
          !o.mask && !lock,
        );
      }
      return;
    }
    const index = (x: number) => clamp(Math.floor((x + 0.5) * grid), 0, grid - 1);
    for (const sx of b.mirrorX && Math.abs(x) > 1e-6 ? [1, -1] : [1])
      for (const sz of b.mirrorY && Math.abs(z) > 1e-6 ? [1, -1] : [1]) {
        const u = x * sx,
          v = z * sz,
          i0 = index(u - reach),
          i1 = index(u + reach),
          j0 = index(v - reach),
          j1 = index(v + reach);
        layout.dirty(r.kind, i0, i1, j0, j1);
        for (let j = j0; j <= j1; j++)
          for (let k = i0; k <= i1; k++)
            for (let i of groups[j * grid + k]) {
              const n = i * stride;
              if (r.coat && fiber[n + 3] !== r.coat - 1) continue;
              const q = (fiber[n] - u) ** 2 + (fiber[n + 1] - v) ** 2;
              if (q >= reach * reach) continue;
              const w =
                st *
                (o.mask
                  ? o.mask(((fiber[n] - u) * sx) / R, ((v - fiber[n + 1]) * sz) / R)
                  : falloff(Math.sqrt(q) / R, b.hard));
              if (w > 0) hit(o, i, w, u, v, dx * sx, dz * sz);
            }
      }
  }
  function tuftTarget(
    root: number[],
    op: Stroke,
    dx: number,
    dy: number,
    right: number[],
    up: number[],
  ) {
    const length = (op.tuftLength ?? 80) * 0.001;
    const local = root.slice(0, 3).map((_, i) => dx * right[i] + dy * up[i]);
    const normal = local.reduce((d, v, i) => d + v * root[i + 3], 0);
    const tangent = local.map((v, i) => v - normal * root[i + 3]);
    const aim = Math.hypot(...tangent);
    const angle = Math.min(1.31, Math.atan2(aim, length * 0.45));
    return [
      ...tangent.map(
        (v, i) => length * (Math.cos(angle) * root[i + 3] + (Math.sin(angle) * v) / (aim || 1)),
      ),
      ...root.slice(0, 3),
    ];
  }
  function tuft(
    i: number,
    frame: number[],
    target: number[],
    weight: number,
    d: number,
    r: Stroke,
    head?: HeadTarget,
  ) {
    const f = head?.f ?? fiber,
      k = i * stride,
      scatter = (r.spread ?? 12) * 0.01;
    const scale = r.projection!.lengthScale;
    const taper = 1 - 0.28 * d * d + 0.068 * f[k + 16];
    let x = 0,
      y = 0,
      z = 0;
    for (let j = 0; j < 3; j++) {
      const dir = target[j] * taper + (target[j + 3] - frame[j]) * (1 - scatter);
      x += dir * frame[j + 6];
      y += dir * frame[j + 3];
      z += dir * frame[j + 9];
    }
    y = Math.max(y, 0.12 * Math.hypot(x, z), 0.0005);
    if (!head) {
      changes.capture(i, "groom");
      layout.markRoot("groom", f[k], f[k + 1]);
    }
    const set = (field: number, value: number) => (f[k + field] = mix(f[k + field], value, weight));
    set(2, Math.min(0.54, Math.hypot(x, y, z)) / Math.max(0.00004, scale));
    set(4, clamp(x / y + 0.16 * scatter * f[k + 16], -6, 6));
    set(5, clamp(z / y + 0.16 * scatter * f[k + 17], -6, 6));
    set(6, 0.013 + scatter * 0.04);
    set(7, 0.018 + 0.09 * scatter);
    set(8, 0);
    set(13, 1);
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
  function commit(op: Stroke, head?: Sheet["headEdits"]) {
    if (!op.points.length) return;
    const delta = changes.finish(op);
    if (surface.body && !delta.words.length && head === surface.shape.headEdits) return;
    log.push({ ...delta, head });
    redo.length = 0;
  }
  function* resetSteps(next: number, batch = Infinity) {
    if (!Number.isInteger(next) || next < 0 || next >= presets.length)
      throw RangeError("Unknown preset");
    cached = undefined;
    if (surface.body) surface = buildSheet(square());
    preset = next;
    yield* initializeSteps(preset, fiber, colors, groups, batch);
    if (batch !== Infinity) yield;
    yield* layout.arrangeSteps(fiber, colors, groups, batch);
    origF = fiber.slice();
    origC = colors.slice();
    changes.painted.fill(0);
    changes.clear();
    log.length = redo.length = 0;
    before = undefined;
    current = null;
    Object.assign(scene, defaults(), {
      back: ["#533222", "#242329", "#a49b90", "#483126", "#224c4d", "#a39285"][preset],
    });
    changed();
  }
  function reset(next: number) {
    resetSteps(next).next();
  }
  function* characterSteps(b: Body, remember = false, batch = Infinity) {
    validateBody(b);
    delete palette.faceMask;
    delete palette.faceSide;
    const next = yield* buildSheetSteps({ ...square(), body: b }, undefined, batch);
    if (batch !== Infinity) yield;
    const suit = baseOf(b.family) === "Fursuit";
    if (remember && surface.body) {
      log.push({ character: save() });
      redo.length = 0;
      changes.painted.fill(0);
    } else yield* resetSteps(5, batch);
    if (batch !== Infinity) yield;
    surface = next;
    Object.assign(scene, defaults(), {
      lengthMm: 25,
      diameterUm: suit ? 3980 : 760,
      tipUm: suit ? 16 : 110,
      bundle: suit ? 74 : 0,
      variation: suit ? 47 : 54,
      guides: count,
      rough: suit ? 81 : 63,
      sheen: suit ? 26 : 49,
      trans: suit ? 12 : 23,
      back: b.colors[0],
      bg: "#393745",
      az: -34,
      alt: 35,
      tint: "#fff4ec",
      rim: 112,
      power: 137,
      fill: 21,
      shadow: 91,
      lamp: 185,
    });
    Object.assign(camera, { yaw: 12, tilt: 4, zoom: 0.43, x: 0, y: 0 });
    Object.assign(brush, { size: 4, hard: 45, strength: 65, mirrorY: false });
    Object.assign(palette, {
      pattern: "",
      spacing: 0,
      angle: 0,
      dye: "Solid",
      pigment: b.colors[1],
      clip: 1,
      growLimit: 80,
      thinLimit: 0,
      thickenLimit: 100,
      bandA: 10,
      bandB: 21,
      fade: 2,
      coat: 0,
      faceMask: undefined,
      faceSide: 0,
    });
    yield* applyDefaults(batch);
  }
  function character(b: Body, remember = false) {
    characterSteps(b, remember).next();
  }
  function* restoreCharacter(p: Recipe, batch: number) {
    delete palette.faceMask;
    delete palette.faceSide;
    surface = yield* buildSheetSteps(p.sheet!, surface, batch);
    changes.painted.fill(0);
    for (const [target, source] of [
      [scene, p.scene],
      [camera, p.camera],
      [brush, p.brush],
      [palette, p.palette],
    ])
      Object.assign(target, source);
    if (batch !== Infinity) yield;
    // Older character saves had a 45 cm slider and a shared cut/grow target.
    brush.size = radiusAt(radiusStep(brush.size));
    brush.mirrorY = false;
    palette.growLimit = p.palette.growLimit ?? 80;
    palette.thinLimit = p.palette.thinLimit ?? 0;
    palette.thickenLimit = p.palette.thickenLimit ?? 100;
    palette.clip = clamp(palette.clip, 0, 450);
    yield* applyDefaults(batch);
    if (batch !== Infinity) yield;
    decodeEdits(p.edits ?? "", changes.painted, fiber, colors);
  }
  function* travel(from: Entry[], to: Entry[], batch: number) {
    finishShape();
    if (current || !from.length) return;
    const entry = from.pop()!;
    if ("character" in entry) {
      to.push({ character: save() });
      yield* restoreCharacter(entry.character, batch);
      return;
    }
    if ("sheet" in entry) {
      to.push({ sheet: surface.shape });
      setShape(entry.sheet);
      return;
    }
    if (surface.body) {
      const prior = surface.shape.headEdits;
      changeHead(entry.head);
      entry.head = prior;
    }
    changes.swap(entry);
    to.push(entry);
    changed(entry.op.kind);
  }
  function undoSteps(batch = Infinity) {
    return travel(log, redo, batch);
  }
  function redoSteps(batch = Infinity) {
    return travel(redo, log, batch);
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
      const picker = pick(projection, coat);
      const color = sampleHead(picker, surface.shape, x, z, (bandA * 25) / scene.lengthMm, coat);
      if (color) return color;
      picker.visit(x, z, 0.05, (i, d) => {
        if (d < dist && picker.active(i)) {
          dist = d;
          index = i;
        }
      });
    } else
      for (let i = 0; i < count; i++) {
        const j = i * stride;
        if (
          (coat && fiber[j + 3] !== coat - 1) ||
          Math.min(1, fiber[j + 13] * (scene.guides / count)) *
            surface.areaAt(fiber[j], fiber[j + 1]) <=
            fiber[j + 14]
        )
          continue;
        const d = (x - fiber[j]) ** 2 + (z - fiber[j + 1]) ** 2;
        if (d < dist) {
          dist = d;
          index = i;
        }
      }

    if (index < 0 || dist > 0.0025) return null;
    const mm = (fiber[index * stride + 2] * scene.lengthMm) / 25;
    const offset =
      (index * slots + Math.round(Math.min(1, bandA / Math.max(0.00001, mm)) * (slots - 1))) * 4;

    return hex(colors.slice(offset, offset + 3));
  }
  function addPoint(x: number, z: number, dx: number, dz: number, pr: number) {
    const o = current!.paint,
      b = o.op.brush;
    if (Math.max(Math.abs(x), Math.abs(z)) > (o.op.projection ? 3 : 0.501) + b.size / 100) return;
    const p: Point = surface.body
      ? [x, z, dx, dz, pr]
      : ([x, z, dx, dz, pr].map((v) => Math.round(v * 100000) / 100000) as Point);
    // Character history stores exact guide deltas, so long holds need one marker only.
    if (!surface.body || !o.op.points.length) o.op.points.push(p);
    o.bodyTouched = false;
    stamp(o, p);
    if (o.bodyTouched || !surface.body || o.op.tool === "Tuft") changed(o.op.kind);
  }
  function checkPointer(x: number, z: number, pressure: number) {
    if (![x, z, pressure].every(Number.isFinite) || pressure < 0 || pressure > 1)
      throw RangeError("Invalid brush point");
  }
  function beginStroke(tool: Tool, x: number, z: number, pressure = 1, projection?: Projection) {
    if (current) throw Error("Stroke in progress");
    checkPointer(x, z, pressure);
    const op = recipe(tool);
    if (tool === "Tuft") {
      projection = {
        yaw: 0,
        tilt: 90,
        ox: 0,
        oy: 0,
        distance: 400,
        density: 1,
        lengthScale: scene.lengthMm / 25000,
        ...projection,
        tip: 0,
        height: 0,
        ...(surface.body ? { sheet: surface.shape } : {}),
      };
    }
    if (projection) op.projection = projection;
    current = { paint: prep(op), u: x, v: z };
    if (!["Comb", "Flatten", "Part"].includes(tool))
      addPoint(
        x,
        z,
        0,
        tool === "Tuft" ? 0 : 1,
        surface.body && isContinuous(tool) ? pressure / 30 : pressure,
      );
  }
  function* dragSteps(u: number, v: number, pressure = 1, seconds = 1 / 60) {
    if (!current) throw Error("No active stroke");
    checkPointer(u, v, pressure);
    const a = current;
    if (surface.body && isContinuous(a.paint.op.tool)) {
      // Distribute a frame's elapsed time over the swept segment. Dropped
      // frames and a motionless pointer must give the same total at rest.
      const dt = clamp(seconds, 0, 0.12);
      if (!(dt > 0)) return;
      const span = Math.hypot(u - a.u, v - a.v);
      const steps = clamp(Math.ceil(span / (a.paint.op.brush.size * 0.004)), 1, 32);
      for (let j = 0; j < steps; j++) {
        const t = (j + 0.5) / steps;
        addPoint(mix(a.u, u, t), mix(a.v, v, t), 0, 1, (pressure * dt) / steps);
      }
      a.u = u;
      a.v = v;
      return;
    }
    if (a.paint.op.tool === "Tuft") {
      const op = a.paint.op;
      changeHead(a.paint.initial);
      changes.swap(changes.finish(op));
      op.points.length = 0;
      addPoint(a.u, a.v, clamp(u - a.u, -1, 1), clamp(v - a.v, -1, 1), pressure);
      return;
    }
    if (a.paint.mask && !a.paint.op.spacing) return;
    const d = Math.hypot(u - a.u, v - a.v),
      delta = a.paint.mask
        ? Math.max(0.002, (a.paint.op.spacing ?? 0) * 0.01)
        : Math.max(surface.body ? 0.00025 : 0.002, Math.min(0.025, a.paint.op.brush.size * 0.0021));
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
    const { op, initial } = current.paint;
    current = null;
    if (cancel) {
      changeHead(initial);
      changes.swap(changes.finish(op));
      changed(op.kind);
    } else commit(op, initial);
  }
  function fill(tool: Palette["dye"]) {
    if (current) throw Error("Stroke in progress");
    const op = recipe(tool, true);
    op.points.push([0, 0, 0, 1, 1]);
    const initial = surface.shape.headEdits;
    apply(op);
    commit(op, initial);
  }
  function save(): Recipe {
    if (current) throw Error("End the active stroke before saving");
    if (surface.body)
      return clone<Recipe>({
        format: "whatever-character",
        version: 1,
        preset: 5,
        scene,
        camera,
        brush,
        palette,
        sheet: surface.shape,
        edits: encodeEdits(changes.painted, fiber, colors),
        strokes: [],
      });
    // Share a sculpted surface across all the brush strokes that used it.
    // No shape undo records or unused intermediate drags go into the file.
    const brushSheets: Sheet[] = [];
    const ids = new Map<Sheet, number>([[surface.shape, 0]]);
    const strokes: Stroke[] = [];
    for (const entry of log) {
      if (!("op" in entry)) continue;
      const { op } = entry;
      if (!op.projection?.sheet) {
        strokes.push(op);
        continue;
      }
      const { sheet, ...projection } = op.projection;
      let sheetIndex = ids.get(sheet);
      if (sheetIndex === undefined) {
        sheetIndex = brushSheets.push(sheet);
        ids.set(sheet, sheetIndex);
      }
      strokes.push({ ...op, projection: { ...projection, sheetIndex } });
    }
    return clone<Recipe>({
      format: "whatever-fur-swatch",
      version: 2,
      preset,
      scene,
      camera,
      brush,
      palette,
      ...(!flat(surface.shape) ? { sheet: surface.shape } : {}),
      ...(brushSheets.length ? { brushSheets } : {}),
      strokes,
    });
  }
  function* loadSteps(data: unknown, batch = Infinity) {
    const p = clone(validate(data));
    if (batch !== Infinity) yield;
    yield* resetSteps(p.preset, batch);
    if (p.format === "whatever-character") {
      yield 0;
      yield* restoreCharacter(p, batch);
      return;
    }
    surface = yield* buildSheetSteps(p.sheet ?? square(), undefined, batch);
    for (const { projection } of p.strokes) {
      if (projection?.sheetIndex === undefined) continue;
      projection.sheet = projection.sheetIndex
        ? p.brushSheets![projection.sheetIndex - 1]
        : surface.shape;
      delete projection.sheetIndex;
    }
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
  if (initialize) reset(id);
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
    get shaping() {
      return !!before;
    },
    get surface() {
      return surface;
    },
    shape,
    character,
    characterSteps,
    painted: changes.painted,
    finishShape,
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
    resetSteps,
    loadSteps,
    save,
    prepareBrush,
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
