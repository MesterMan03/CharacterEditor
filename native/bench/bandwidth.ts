import { app, idle, info, run, type Step } from "./driver.ts";
import {
  SceneStream,
  readFrame,
  readRoster,
  type Roster,
} from "../../mods/editor/scripts/playground/net-state.ts";
import { expand } from "../../mods/editor/scripts/playground/motion-wire.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";

// Compare the old full transform snapshots and the new motion encoding on
// precisely the same poses. These are JSON sizes before transport compression.
run("bandwidth", function* (): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!;
  g.play.take(a);
  for (let i = 0; i < 3; i++)
    g.party.invite("peer" + i, s.actor(a.asset, [3 + i * 2, a.shape.ground + 0.014, 0]));
  const seat = g.party.seats.get("peer0")!;
  yield* idle(5);
  const stream = new SceneStream(g);
  let roster: Roster | undefined,
    serial = 0;
  let prior = "";
  for (const name of ["cast", "park"]) {
    if (name === "park") {
      for (let i = 0; i < 120; i++)
        s.spawn(
          "stunts:block",
          [(i % 12) * 1.5 - 9, 0.51, -5 - Math.floor(i / 12) * 1.5],
          undefined,
          { fixed: true },
        );
      for (let i = 0; i < 8; i++)
        s.spawn("stunts:ball", [i * 1.5 - 7, 5 + i, 4], undefined, { size: [0.6, 0.6, 0.6] });
      yield* idle(2);
    }
    let full = 0,
      motion = 0,
      setup = 0;
    const count = 36;
    for (let i = 0; i < count; i++) {
      const move = {
        keys: new Set([name === "cast" ? "KeyW" : "KeyS", i === 9 ? "Space" : "KeyD"]),
      };
      yield move;
      yield move;
      const frame = stream.capture(1 / 30);
      if (serial !== stream.serial) {
        serial = stream.serial;
        roster = readRoster(stream.text, s);
        setup += JSON.stringify(roster.initial).length;
      }
      const raw = stream.frame(frame, seat, true);
      const {
        frame: { changes, ...rest },
        hud,
      } = JSON.parse(raw);
      const old = JSON.stringify({
        hud,
        frame: { ...rest, rows: expand(roster!.initial, changes) },
      });
      full += old.length;
      motion += raw.length;
      if (i % 4 === 0 || i === count - 1) {
        const { data } = readFrame(raw, roster!, seat.play.actor!.id);
        const row = data.frames[0].rows.get(a.id)!;
        check(
          data.frames[0].rows.size === s.objects.size &&
            a.position.every((x, j) => Math.abs(x - row[j + 1]) < 0.001),
          "Skipped packet lost a pose",
        );
      }
      prior = raw;
    }
    info[name] = {
      full: Math.round(full / count),
      motion: Math.round(motion / count),
      initial: setup,
      savedPercent: Math.round((1 - motion / full) * 100),
      includingSetup: Math.round((1 - (motion + setup) / full) * 100),
    };
    check(
      motion + setup < full && (name !== "park" || motion < full * 0.6),
      "Expected smaller motion sample " + JSON.stringify(info),
    );
  }
  const old = [...s.props.values()][0].id;
  s.forget(old);
  const added = s.spawn("stunts:block", [-50, 0.5, -50], undefined, { fixed: true });
  const sample = stream.capture(1 / 30);
  check(serial !== stream.serial, "Replaced object did not refresh roster");
  const { data } = readFrame(
    stream.frame(sample, seat, true),
    readRoster(stream.text, s),
    seat.play.actor!.id,
  );
  check(
    !data.channels.has(old) && data.channels.has(added.id) && prior.length > 0,
    "Stale channel on replace",
  );
  info.rosterChanges = stream.serial;
});
