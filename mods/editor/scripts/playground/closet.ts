import { Graphics, Profiler } from "@whatever-engine/api";
import { prepareSuit, type Source } from "./wardrobe.ts";
import { actorPipelines, uploadSuit, skinInstance, type Costume } from "./skin.ts";

// The immutable bake already has a normalized recipe string in the cache.
// Reuse it for each recipient instead of stringifying a multi-MB suit again.
export type Asset = { costume: Costume; users: number; key: string; recipeText: string };
export type Build = {
  name: string;
  label: string;
  steps: number;
  elapsed: number;
  cancelled: boolean;
  next: (budget: number) => boolean;
};
export const memory = () => {
  const { bytes, limit } = Graphics.memoryUsage();
  return { bytes, room: limit - bytes, limit };
};
export const mebibyte = 1024 * 1024;
export class Closet {
  private programs?: ReturnType<typeof actorPipelines>;
  private cache = new Map<string, Asset>();
  private get pipes() {
    return (this.programs ??= actorPipelines());
  }
  flush() {
    this.programs?.draws.flush();
  }
  skin(a: Asset) {
    return skinInstance(this.pipes, a.costume);
  }
  retain(a: Asset) {
    a.users++;
    return a;
  }
  release(a: Asset) {
    if (--a.users === 0) {
      for (const [k, v] of this.cache) if (v === a) this.cache.delete(k);
      a.costume.destroy();
    }
  }
  get size() {
    return new Set(this.cache.values()).size;
  }
  build(source: Source, done: (asset: Asset) => void, failed: (e: unknown) => void): Build {
    const key = JSON.stringify("file" in source ? source.file : source.body);
    let load: ReturnType<typeof prepareSuit> | undefined;
    const job: Build = {
      name: source.name,
      label: "Reading pattern",
      steps: 0,
      cancelled: false,
      elapsed: 0,
      next: (budget) => {
        if (job.cancelled) return true;
        const start = Profiler.now();
        try {
          let asset = this.cache.get(key);
          if (!asset) {
            if (!load && memory().room < 48 * mebibyte)
              throw Error("Graphics memory is full. Remove a character first.");
            load ??= prepareSuit(source);
            do {
              const step = load.next();
              job.steps++;
              if (step.done) {
                const normalized = JSON.stringify(step.value.recipe);
                asset = this.cache.get(normalized) ?? {
                  costume: uploadSuit(this.pipes, step.value),
                  key,
                  users: 0,
                  recipeText: normalized,
                };
                this.cache.set(key, asset);
                this.cache.set(normalized, asset);
                load = undefined;
                break;
              }
              job.label = step.value;
            } while (Profiler.now() - start < budget);
            if (!asset) return false;
          }
          // The callback retains the asset only if creation succeeds. Any
          // thrown errors release all uploads owned by this preparation job.
          this.retain(asset);
          try {
            done(asset);
          } finally {
            this.release(asset);
          }
          return true;
        } catch (e) {
          load = undefined;
          failed(e);
          return true;
        } finally {
          job.elapsed += Profiler.now() - start;
        }
      },
    };
    return job;
  }
  destroy() {
    for (const a of new Set(this.cache.values())) a.costume.destroy();
    this.cache.clear();
    this.programs?.destroy();
    this.programs = undefined;
  }
}
