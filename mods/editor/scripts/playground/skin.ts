import { maxJoints } from "./rules.ts";
import { pileLimit } from "./view-mesh.ts";
import { pileLod } from "./pile-lod.ts";
import { CastDraws } from "./draw-batch.ts";
import {
  Graphics as G,
  type AnimationPose,
  type JointPose,
  type Point3,
} from "@whatever-engine/api";
import { coatDraws, coatLod, dimensions, ribbonPipeline } from "@mods/fur";
import type { Suit } from "./wardrobe.ts";

// Passes outlive their creator and retain their inputs. Release in reverse
// dependency order, including when a mod exceeds the graphics memory budget.
function resources<T>(
  build: (
    own: <U extends { destroy(): void }>(item: U) => U,
    buffer: (data: ArrayBufferView | number) => G.Buffer,
  ) => T,
) {
  const owned: { destroy(): void }[] = [];
  function own<U extends { destroy(): void }>(item: U) {
    owned.push(item);
    return item;
  }
  function buffer(data: ArrayBufferView | number) {
    return own(
      typeof data === "number"
        ? G.createBuffer({ size: data })
        : data.byteLength
          ? G.createBuffer({ size: data.byteLength, data })
          : G.createBuffer({ size: 4 }),
    );
  }
  function destroy() {
    while (owned.length) owned.pop()!.destroy();
  }
  try {
    return { ...build(own, buffer), destroy };
  } catch (e) {
    destroy();
    throw e;
  }
}

const material = "fur://shaders/character.wgsl",
  kernel = "fur://shaders/skin.wgsl";
const threads = (count: number): [number, number, number] => [Math.ceil(count / 64), 1, 1];
export function actorPipelines() {
  return resources((own) => ({
    draws: new CastDraws(
      own(G.createRenderPass({ draws: [] })),
      own(G.createRenderPass({ draws: [], visibility: "camera" })),
    ),
    bind: own(
      G.createComputePipeline({
        shader: "fur://shaders/anchor.wgsl",
        entry: "bindGuides",
        bindings: ["uniform", "storage", "storage", "writeStorage"],
      }),
    ),
    skin: own(
      G.createComputePipeline({
        shader: kernel,
        entry: "skin",
        bindings: ["uniform", "storage", "writeStorage", "writeStorage"],
      }),
    ),
    attach: own(
      G.createComputePipeline({
        shader: kernel,
        entry: "attach",
        bindings: ["storage", "storage", "writeStorage"],
      }),
    ),
    mesh: own(
      G.createPipeline({
        shader: material,
        vertex: "actorSheet",
        bindings: ["uniform"],
        buffers: [
          {
            stride: 48,
            attributes: [
              { location: 0, offset: 0, format: "float32x3" },
              { location: 1, offset: 12, format: "float32x2" },
              { location: 2, offset: 20, format: "float32x3" },
            ],
          },
        ],
      }),
    ),
    coat: own(
      ribbonPipeline("worldStrand", "worldShade", [
        "uniform",
        "storage",
        "storage",
        "storage",
        "depth",
        "texture",
        "storage",
        "uniform",
      ]),
    ),
    pile: own(
      G.createPipeline({
        shader: material,
        vertex: "worldPile",
        bindings: ["uniform", "uniform", "storage"],
        depthCompare: "less-equal",
      }),
    ),
    limbPile: own(
      G.createPipeline({
        shader: material,
        vertex: "limbPile",
        bindings: ["uniform", "uniform", "storage", "storage"],
        depthCompare: "less-equal",
      }),
    ),
    // The gameplay strand shader uses scene lighting. Don't allocate two
    // full-size strand shadow maps and two shadow passes per moving actor.
    depth: own(G.createRenderTarget({ width: 1, height: 1, format: "depth32float" })),
    mass: own(G.createTexture({ width: 1, height: 1 })),
  }));
}
type Programs = ReturnType<typeof actorPipelines>;
export function uploadSuit(p: Programs, s: Suit) {
  return resources((own, buffer) => {
    const count = s.roots.length / 20,
      roots = buffer(s.roots),
      bindings = buffer(count * 32);
    const d = dimensions(s.recipe.scene, 131072);
    const grid = new Uint32Array([s.columns, s.rows, 0, count, 0, 0, 0, 0]);
    new Float32Array(grid.buffer)[4] = d.scale;
    // Manual means once, including if several simulation ticks pass before
    // the render thread consumes the first snapshot.
    own(
      G.createComputePass({
        pipeline: p.bind,
        bindings: [buffer(grid), buffer(s.surface), roots, bindings],
        groups: threads(count),
        update: "manual",
      }),
    );
    return {
      model: s.model,
      name: s.name,
      recipe: s.recipe,
      sections: s.sections,
      indices: buffer(s.indices),
      rest: buffer(s.vertices),
      limbs: buffer(s.limbs),
      roots,
      bindings,
      order: buffer(s.order),
      dye: buffer(s.dye),
      count,
      d,
      vertexCount: s.vertices.length / 12,
      indexCount: s.indices.length,
      maximum: s.order.length,
      pile: s.pile,
      pileVertices: s.pileVertices,
      base: -s.surface[3],
    };
  });
}
export type Costume = ReturnType<typeof uploadSuit>;

function matrix(out: Float32Array, at: number, t: JointPose, origin?: Point3) {
  const [x, y, z, w] = t.rotation,
    [a, b, c] = t.scale;
  out[at] = (1 - 2 * (y * y + z * z)) * a;
  out[at + 1] = 2 * (x * y + w * z) * a;
  out[at + 2] = 2 * (x * z - w * y) * a;
  out[at + 4] = 2 * (x * y - w * z) * b;
  out[at + 5] = (1 - 2 * (x * x + z * z)) * b;
  out[at + 6] = 2 * (y * z + w * x) * b;
  out[at + 8] = 2 * (x * z + w * y) * c;
  out[at + 9] = 2 * (y * z - w * x) * c;
  out[at + 10] = (1 - 2 * (x * x + y * y)) * c;
  for (let k = 0; k < 3; k++) {
    const i = at + k;
    out[i + 12] =
      t.position[k] -
      (origin ? out[i] * origin[0] + out[i + 4] * origin[1] + out[i + 8] * origin[2] : 0);
  }
  out[at + 15] = 1;
}
const changed = (a: Float32Array, b: Float32Array) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true;
  return false;
};
export function skinInstance(p: Programs, s: Costume) {
  return resources((own, buffer) => {
    const palette = new Float32Array(maxJoints * 16 + 4),
      prev = palette.slice(),
      world = new Float32Array(16),
      oldWorld = world.slice();
    new Uint32Array(palette.buffer, maxJoints * 64).set([
      s.base,
      s.pile?.detailed ? 98304 : 49152,
      s.base + (s.pile ? s.pileVertices : 0),
      0,
    ]);
    const bones = buffer(palette.byteLength),
      object = buffer(64),
      armObject = buffer(64),
      prevArm = world.slice();
    const vertices = buffer(s.rest.size),
      pile = buffer(s.pile?.data ?? 4);
    const frame = buffer(320),
      scale = buffer(32);
    const skin = own(
      G.createComputePass({
        pipeline: p.skin,
        bindings: [bones, s.rest, vertices, pile],
        groups: threads(s.vertexCount),
        update: "manual",
      }),
    );
    const slot = p.draws.slot();
    let attach: G.ComputePass | undefined, frames: G.Buffer | undefined;
    let capacity = 0,
      underused = 0;
    own({
      destroy() {
        slot.destroy();
        attach?.destroy();
        frames?.destroy();
      },
    });
    // prepareSuit assigns IDs in order of first use. All unique anchors in
    // the first n draws are therefore below n, even with repeated siblings.
    // Grow immediately and shrink after sustained distance to avoid churn.
    function reserve(n: number) {
      const size = n ? Math.min(s.count, 2 ** Math.ceil(Math.log2(Math.max(4096, n)))) : 0;
      if (size < capacity && size * 2 <= capacity) underused++;
      else underused = 0;
      if (size <= capacity && underused < 96) return true;
      if (size) {
        const { bytes, limit } = G.memoryUsage();
        if (bytes + size * 64 > limit) return size <= capacity;
      }
      const next = size ? G.createBuffer({ size: size * 64 }) : undefined;
      let nextPass: G.ComputePass | undefined;
      try {
        if (next)
          nextPass = G.createComputePass({
            pipeline: p.attach,
            bindings: [vertices, s.bindings, next],
            groups: threads(size),
            update: "manual",
          });
      } catch (e) {
        next?.destroy();
        throw e;
      }
      attach?.destroy();
      if (frames) p.draws.retire(frames);
      frames = next;
      attach = nextPass;
      capacity = size;
      mainKey = feedKey = "unset";
      stale = true;
      underused = 0;
      return true;
    }
    const sheet = (source: G.Buffer, count: number, first = 0, model = object): G.Draw => ({
      pipeline: p.mesh,
      bindings: [model],
      buffers: [vertices],
      indices: { buffer: source, count, first },
    });
    const full = sheet(s.indices, s.indexCount);
    const m = s.recipe.scene,
      d = s.d;
    const u = new Float32Array(80);
    u.set([
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      1,
      0,
      0,
      1,
      0,
      1,
      0,
      d.scale,
      0,
      1,
      0,
      d.density,
      1,
      1,
      1,
      d.taper,
    ]);
    u[35] = 2 ** (m.exposure / 100);
    u[36] = u[37] = 1;
    u.set([m.sheen * 0.01, m.rough * 0.01, m.trans * 0.01, m.variation * 0.01, 1, 1, 1, 1], 44);
    u.set([1, 1, 0, 2048], 56);
    u[78] = (m.bundle ?? 0) * 0.01;
    let mainKey = "",
      feedKey = "",
      settings = "",
      stale = true;
    function drawList(n: number, steps: number, hairs: number) {
      const draws: G.Draw[] = [full];
      if (n)
        draws.push(
          ...coatDraws(
            p.coat,
            [frame, s.roots, frames!, s.dye, p.depth, p.mass, object],
            s.order,
            n,
            steps,
            1,
          ),
        );
      if (hairs && s.pile) {
        const detail = Math.round(hairs * s.pile.detailed);
        const bindings = [scale, object, pile];
        if (detail < hairs)
          draws.push({ pipeline: p.pile, bindings, vertexCount: 3, instanceCount: hairs - detail });
        if (detail)
          draws.push({
            pipeline: p.pile,
            bindings,
            firstVertex: 3,
            vertexCount: 48,
            instanceCount: detail,
          });
      }
      return draws;
    }
    function firstView(part: string, steps: number, includeCoat: boolean): G.Draw[] {
      if (part === "limbs")
        return [...firstView("arms", steps, includeCoat), ...firstView("legs", steps, includeCoat)];
      const model = part.startsWith("arm") ? armObject : object;
      const area = s.sections;
      const [first, count] = area.mesh[part];
      const draws: G.Draw[] = count ? [sheet(s.limbs, count, first, model)] : [];
      const [at, n] = area.coat[part];
      if (n && includeCoat) {
        const fibers = coatDraws(
          p.coat,
          [frame, s.roots, frames!, s.dye, p.depth, p.mass, model],
          s.limbs,
          n,
          steps,
          1,
        );
        for (const draw of fibers)
          draws.push({ ...draw, firstInstance: at + (draw.firstInstance ?? 0) });
      }
      if (s.pile) {
        const bindings = [scale, model, pile, s.limbs];
        for (const [layer, firstVertex, vertexCount] of [
          [area.basic, 0, 3],
          [area.detail, 3, 48],
        ] as const) {
          const [firstInstance, instanceCount] = layer[part];
          if (instanceCount)
            draws.push({
              pipeline: p.limbPile,
              bindings,
              firstInstance,
              instanceCount,
              firstVertex,
              vertexCount,
            });
        }
      }
      return draws;
    }
    function present(
      joints: AnimationPose,
      transform: JointPose,
      span: number,
      quality: number,
      firstPerson?: string,
      reflected = false,
      arms?: JointPose,
    ) {
      // Quantise draw counts so camera motion doesn't recreate bind groups every frame.
      const size = Math.max(0, Math.round(span / 12) * 12);
      const lod = coatLod(size * quality);
      let n = Math.min(s.maximum, lod.n);
      const steps = Math.min(6, lod.steps);
      const hairs = s.pile ? pileLod(span, quality, s.pile.area, pileLimit) : 0;
      const body = firstPerson === undefined && span > 0;
      const part = firstPerson && s.sections.mesh[firstPerson] ? firstPerson : "";
      // Filtered first-person orders can reference the last anchor even
      // when only a handful of hairs are visible on one hand.
      const close = !!part && !!s.sections.coat[part][1];
      const required = close ? s.count : body ? n : reflected ? Math.min(n, 32768) : 0;
      if (!reserve(required)) n = Math.min(n, capacity);
      const id = [n, steps, hairs].join();
      const closeCoat = close && capacity >= s.count;
      const near = body ? id : part + ":" + steps + ":" + closeCoat;
      if (mainKey !== near) {
        slot.main(body ? drawList(n, steps, hairs) : part ? firstView(part, steps, closeCoat) : []);
        mainKey = near;
      }
      const feed = reflected ? id : "off";
      if (feedKey !== feed) {
        slot.camera(reflected ? drawList(Math.min(n, 32768), steps, Math.min(hairs, 24576)) : []);
        feedKey = feed;
      }
      if (!body && !reflected && !firstPerson) return;
      const nextSettings = [size, quality, closeCoat, n, hairs].join();
      if (settings !== nextSettings) {
        settings = nextSettings;
        u[3] = Math.max(1, size);
        u[7] = steps;
        u[31] = d.width * lod.widthScale;
        u.set(
          [
            closeCoat ? s.maximum : Math.min(n, lod.guides),
            Math.min(steps, lod.segments),
            1,
            closeCoat ? s.maximum : n,
          ],
          52,
        );
        frame.write(u);
        scale.write(
          new Float32Array([
            Math.max(18, Math.round(span)),
            d.scale * 1000,
            d.density,
            0,
            0,
            d.width / 0.00398,
            d.taper,
            u[78],
          ]),
        );
      }
      matrix(world, 0, transform);
      if (changed(world, oldWorld)) {
        object.write(world);
        oldWorld.set(world);
      }
      if (part) {
        if (arms) matrix(world, 0, arms);
        if (changed(world, prevArm)) {
          armObject.write(world);
          prevArm.set(world);
        }
      }
      for (let i = 0; i < s.model.links.length; i++) {
        const l = s.model.links[i];
        matrix(palette, 16 * i, joints[l.name], l.origin);
      }
      if (changed(palette, prev)) {
        bones.write(palette);
        prev.set(palette);
        skin.invalidate();
        stale = true;
      }
      if (stale && (closeCoat || (n && (body || reflected)))) {
        attach!.invalidate();
        stale = false;
      }
    }
    return { present };
  });
}
export type Skin = ReturnType<typeof skinInstance>;
