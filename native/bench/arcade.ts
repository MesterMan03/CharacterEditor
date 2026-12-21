import { app, idle, info, run, shot, type Step } from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { collectReadouts, validReadouts } from "../../mods/editor/scripts/playground/readouts.ts";
import { packScene, serializeScene } from "../../mods/editor/scripts/playground/scene.ts";
import type { Round } from "@mods/playground";

run(
  "arcade",
  function* (): Generator<Step> {
    const g = app.game!,
      s = g.room,
      a = s.subject!,
      c = s.cameras;
    g.tools.sidebar = false;
    a.place([0, a.shape.ground + 0.2, 0]);
    c.free.pitch = -25;
    c.focus([0, 0.6, 0], 3);
    function* start(id: string): Generator<Step> {
      const tool = s.mod.shelf.tools.get(id + ":play");
      check(tool, "Missing " + id);
      s.extensions.use(tool, { at: [0, 0, 0], normal: [0, 1, 0], direction: [0, -1, 0] });
      yield* idle(15);
    }
    yield* start("popcorn");
    const round = (id: string) => s.state[id]?.round as Round | undefined;
    check(
      round("popcorn") && s.props.size === 1,
      "Pad did not spawn " + app.message + " " + JSON.stringify(s.state),
    );
    check(serializeScene(s) === JSON.stringify(packScene(s)), "Fast and regular save mismatch");
    const hud = collectReadouts(s);
    check(hud && hud.length === 3 && validReadouts(hud), "No scoreboard");
    s.paused = true;
    yield* shot("ready");
    s.paused = false;
    s.speed = 3;
    const began = round("popcorn")!.started;
    while (s.seconds - began < 6.2) yield;
    check(
      round("popcorn")?.scores[a.id] === 1 && a.velocity[1] > 1,
      "Launch or point failed " + JSON.stringify(s.state.popcorn) + a.velocity,
    );
    info.pop = round("popcorn");
    yield* shot("launch");
    while (round("popcorn") && s.seconds - began < 50) yield;
    check(
      !round("popcorn") && !s.props.size && String(s.state.popcorn.action).includes("wins"),
      "Ending " + JSON.stringify(s.state),
    );
    yield* start("popcorn");
    yield* start("popcorn");
    check(!round("popcorn") && !s.props.size, "Reset failed");
    s.speed = 1;
    a.place([4, a.shape.ground, 0]);
    yield* start("dodge");
    const apple = round("dodge")!;
    check(apple, "Missing apple");
    const b = s.props.get(apple.parts.ball)!;
    c.focus([0, 1.3, 0], 1.3);
    c.free.pitch = -9;
    s.paused = true;
    yield* shot("apple");
    s.paused = false;
    while (s.seconds < apple.started + 2.7) yield;
    const hit = {
      at: b.position,
      normal: [0, 1, 0] as [number, number, number],
      direction: [-1, 0, 0] as [number, number, number],
      id: b.id,
    };
    s.event({
      kind: "shot",
      weapon: "blasters:zip",
      shooter: a.id,
      hits: [hit],
      origin: a.position,
      direction: hit.direction,
    });
    yield* idle(7);
    check(
      Number(round("dodge")?.scores[a.id]) >= 4 && String(s.state.dodge.action).includes("Parry"),
      "Missing parry " + JSON.stringify(s.state.dodge),
    );
    info.parry = round("dodge");
    while (s.seconds < apple.started + 12 && !String(s.state.dodge.action).includes("Bonk")) yield;
    check(
      String(s.state.dodge.action).includes("Bonk"),
      "Missed homing hit " + JSON.stringify([s.state.dodge, a.position, b.position]),
    );
    info.hit = round("dodge");
    yield* start("dodge");
    check(!round("dodge") && !s.props.size && !collectReadouts(s), "Cleanup failed");
  },
  4900,
);
