import { File, Profiler } from "@whatever-engine/api";
import { type Asset, type Build, type Closet } from "./closet.ts";
import { type SceneFile, stageDefinition, rebuild } from "./scene.ts";
import { readScene } from "./scene-format.ts";
import type { Game } from "./game.ts";
import type { Content } from "./content.ts";
import { check } from "./rules.ts";

// Prepare in a hidden, stopped world and retain each distinct costume until
// the whole scene can be installed. The original session survives cancellation,
// a missing pack, a bad file, and allocation failures at any step.
export function loadScene(
  file: string,
  assets: Closet,
  mod: Content,
  create: () => Game,
  done: (game: Game) => void,
  failed: (e: unknown) => void,
  restoreView: () => void,
): Build {
  check(file.endsWith(".json") && !/[\\/:]/.test(file), "Invalid scene path");
  let raw: string | undefined, problem: unknown, data: SceneFile | undefined;
  const ready: Asset[] = [];
  let build: Build | undefined,
    staged: Game | undefined,
    rows: ReturnType<typeof rebuild> | undefined;
  let closed = false;
  File.read("playground/scenes/" + file).then(
    (text) => {
      if (!closed) raw = text;
    },
    (e) => {
      problem = e;
    },
  );
  function cleanup() {
    if (closed) return;
    closed = true;
    if (build) build.cancelled = true;
    rows?.return();
    if (staged) {
      staged.destroy();
      restoreView();
    }
    for (const a of ready) assets.release(a);
    ready.length = 0;
    raw = undefined;
  }
  const job: Build = {
    name: file.slice(0, -5),
    label: "Reading scene",
    steps: 0,
    elapsed: 0,
    get cancelled() {
      return closed;
    },
    set cancelled(on: boolean) {
      if (on) cleanup();
    },
    next(budget: number) {
      if (closed) return true;
      const start = Profiler.now();
      try {
        if (problem) throw problem;
        if (!data) {
          if (raw === undefined) return false;
          data = readScene(raw, mod);
          raw = undefined;
          job.name = data.name;
          job.steps = 3;
          return false;
        }
        const { costumes, scene } = data;
        if (ready.length < costumes.length) {
          const n = ready.length;
          build ??= assets.build(
            { name: scene.actors.find((a) => a.costume === n)!.name, file: costumes[n] },
            (a) => {
              ready.push(assets.retain(a));
            },
            (e) => {
              problem = e;
            },
          );
          const finished = build.next(budget);
          job.label = "Character " + (n + 1) + " of " + costumes.length + " · " + build.label;
          job.steps = 4 + Math.floor(((n + Math.min(1, build.steps / 120)) * 74) / costumes.length);
          if (finished) build = undefined;
          return false;
        }
        if (!staged || !rows) {
          staged = create();
          staged.show(false);
          restoreView();
          const s = staged.room;
          s.title = data.name;
          staged.journal.loaded(file);
          rows = rebuild(s, {
            assets: ready,
            definitions: new Map(),
            stage: stageDefinition(s, scene.stage),
            scene,
          });
          job.label = "Restoring the scene";
        }
        do {
          if (rows.next().done) {
            const game = staged;
            done(game);
            staged = undefined;
            rows = undefined;
            cleanup();
            return true;
          }
          job.steps++;
        } while (Profiler.now() - start < budget);
        return false;
      } catch (e) {
        cleanup();
        failed(e);
        return true;
      } finally {
        job.elapsed += Profiler.now() - start;
      }
    },
  };
  return job;
}
