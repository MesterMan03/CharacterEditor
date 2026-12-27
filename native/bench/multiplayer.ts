import { propAt } from "../../mods/editor/scripts/playground/fps-placement.ts";
import { fromText } from "../../mods/editor/scripts/playground/wardrobe.ts";
import { lobbyCode, steamRoute } from "../../mods/editor/scripts/playground/lobby-code.ts";
import { Engine, File } from "@whatever-engine/api";
import {
  app,
  info,
  run,
  type Step,
  idle,
  press,
  shot,
  tick,
  click,
  type as typeText,
} from "./driver.ts";
import { check } from "../../mods/editor/scripts/playground/rules.ts";
import { rotateView } from "../../mods/editor/scripts/playground/camera.ts";
import { P, distance, type Point3 } from "../../mods/editor/scripts/playground/space.ts";
const log = (s: string) => Engine.log("info", "Multiplayer " + tick + " " + s);
const mouse = (dx: number, dy = 0, left = false) => ({
  dx,
  dy,
  left,
  right: false,
  middle: false,
  pressed: left,
  alt: false,
});
function* wait(what: string, ready: () => boolean, budget = 1800): Generator<Step> {
  const start = tick;
  log("waiting for " + what);
  while (!ready()) {
    const n = app.game!.net;
    if ((tick - start) % 180 === 179)
      log(
        JSON.stringify({
          what,
          t: n.client?.tick,
          received: n.client?.received,
          clock: app.game!.room.authority.tick,
          acks: n.host ? [...n.host.links.values()].map((l) => l.ack) : undefined,
          report: app.message,
        }),
      );
    if (n.problem || tick - start > budget)
      throw Error(what + " " + (n.problem || app.message || n.client?.status || "timeout"));
    yield;
  }
}
// A single signed-in account in two processes gets Steam's process-local
// loopback, not a second Steam identity. Exercise the private lobby UI and
// the failure path, then run the full party over the documented local route.
function* sameAccount(index: number): Generator<Step> {
  const g = app.game!,
    net = g.net;
  yield* wait("Steam", () => !!app.steam.status?.online, 240);
  info.overlay = app.steam.status?.overlay;
  g.tools.multiplayer!();
  if (!index) {
    check(app.steam.invite?.accepted, "Missing launch invitation");
    yield* shot("invitation");
    app.home();
    yield* idle(3);
    yield* click(app.ui.width - 252, 84);
    check(app.overlay === "connect" && app.steam.invite, "Invitation lost at home");
    yield* shot("quick-invite");
    yield* press("Escape");
    app.resume();
    g.tools.multiplayer!();
    app.steam.dismiss();
    yield* idle(8);
    yield* shot("steam");
    void net.listen(false, 0, "private");
    yield* wait("private lobby", () => !!net.host);
    const lobby = net.host!.server.listener!.lobbyId;
    check(lobby && net.host!.server.listener!.visibility === "private", "Not a private lobby");
    check(steamRoute(lobbyCode(lobby)) === "steam://" + lobby, "Short code mismatch");
    info.privateLobby = true;
    yield* idle(3);
    const voice = net.voice.state;
    check(
      voice?.available && !voice.granted && !voice.transmitting && !voice.monitoring,
      "Steam Voice should start in listen-only mode",
    );
    info.steamVoice = "Listen only";
    yield* shot("steam-host");
    yield* press("KeyP");
    check(g.play.active && g.room.player, "Steam host has no voice seat");
    for (let frame = 0; frame < 5; frame++) yield { keys: new Set(["KeyN"]) };
    check(net.voice.state?.available && !net.voice.state.transmitting, "Unapproved mic activated");
    yield* press("Escape");
    g.tools.multiplayer!();
    void File.writeAtomic("probe.txt", lobbyCode(lobby));
    let done = false;
    for (let i = 0; i < 600 && !done; i++) {
      File.read("done.txt").then(
        () => (done = true),
        () => {},
      );
      yield* idle(8);
    }
    check(done, "Guest probe did not finish");
    net.leave();
    yield* idle(32);
  } else {
    let code = "";
    for (let i = 0; i < 600 && !code; i++) {
      File.read("probe.txt").then(
        (s) => (code = s),
        () => {},
      );
      yield* idle(8);
    }
    check(code, "Steam code missing");
    void net.join(g.room.subject!.id, steamRoute(code));
    for (let i = 0; i < 3000 && !net.problem; i++) yield;
    check(
      !net.active && net.problem.includes("Steam account") && g.room.onscreen,
      "Unexpected same-account outcome " + net.problem,
    );
    info.sameAccount = net.problem;
    yield* shot("same-account");
    void File.writeAtomic("done.txt", "verified");
  }
  net.mode = "Local";
  net.modeChosen = true;
  net.problem = "";
}
function* host(players: number, steam: boolean): Generator<Step> {
  const g = app.game!,
    s = g.room,
    b = g.tools,
    p = g.party,
    net = g.net,
    a = s.subject!;
  const mirror = s.spawn("stunts:mirror", [0.6, 1.3, 4.7], [0, 180, 0], {
    fixed: true,
    size: [5.6, 2.6, 0.12],
  });
  const block = s.spawn("stunts:block", [-1.2, 0.36, 1.55], undefined, { fixed: true });
  // Simulate a long solo session before the first guest requests the roster.
  const fallen = s.spawn("mischief:comet", [112, -112163, 32]);
  const launched = s.spawn("stunts:crate", [10001, 1, 0]);
  const wire = s.circuit.connect({ source: block.id, target: fallen.id, action: "activate" });
  yield* idle(2);
  check(
    !s.objects.has(fallen.id) &&
      !s.authority.claims.has(fallen.id) &&
      !s.circuit.wires.has(wire.id) &&
      !s.objects.has(launched.id) &&
      s.props.has(block.id),
    "Runaway props or their connections survived before hosting",
  );
  s.spawn("modelbox:circuit", [6, 1.71, 0], [0, 20, 0], {
    fixed: true,
    collision: "auto",
    color: "#c8efff",
  });
  b.multiplayer!();
  if (steam) yield* sameAccount(0);
  void net.listen(false, 0);
  yield* wait("server", () => !!net.host);
  check(!net.voice.state, "Local games must not activate Steam Voice");
  const h = net.host!,
    addr = h.server.listener!.address;
  check(addr.startsWith("127.0.0.1:"), "Wrong transport");
  info.transport = "QUIC";
  log("listening " + info.transport);
  const receive = p.receive.bind(p);
  p.receive = (peer, m) => {
    if (m.input.press.includes("release")) info.releaseTicks = s.authority.tick - m.tick;
    return receive(peer, m);
  };
  void File.writeAtomic("address.txt", addr);
  yield* shot("hosting");
  for (let n = 1; n < players; n++) {
    yield* wait("request " + n, () => !!h.pending, 4600);
    check(p.seats.size === n - 1, "Assigned before acceptance");
    if (n === 1) yield* shot("request");
    yield* press("Enter");
    yield* wait("seat " + n, () => p.seats.size === n);
  }
  check(
    s.shared && s.actors.size === players && h.links.size === players - 1,
    "Player count mismatch",
  );
  g.play.take(a);
  yield* idle(3);
  const started = s.seconds;
  for (let n = 0; n < 6; n++) yield { focused: false, keys: new Set(["KeyP"]) };
  check(
    g.play.active && s.player === a && s.seconds > started,
    "Host blur dropped a seat or paused the shared scene",
  );
  yield;
  info.hostFocus = true;
  const guests = [...p.seats.values()];
  const one = guests.find((t) => t.play.actor?.name === "Guest 1")!;
  check(one, "Missing first guest");
  const actor = one.play.actor!,
    origin = [...actor.position] as Point3;
  const hostAt = [...a.position] as Point3;
  log("accepted " + guests.length);
  for (let k = 0; k < 15; k++) yield { keys: new Set(["KeyS"]), mouse: mouse(-3) };
  check(
    g.play.active && distance(hostAt, a.position) > 0.12 && s.player === a,
    "Keyboard slot lost",
  );
  yield* shot("host-fps");
  const shotsFired = () => s.weapons.get(actor.id)?.shots ?? 0;
  yield* wait("remote shot", () => shotsFired() > 0);
  info.travel = distance(origin, actor.position);
  info.yaw = one.play.yaw;
  info.shots = shotsFired();
  info.ack = [...h.links.values()].map((l) => l.ack);
  check(
    Number(info.travel) > 0.05 &&
      one.view &&
      Math.abs(one.view.yaw - s.cameras.active.yaw) > 6 &&
      mirror.feed &&
      !s.weapons.get(a.id),
    "Unexpected remote input " + JSON.stringify(info),
  );
  // The owner reuses its local bake. Other players may still be receiving
  // that same large file, so don't trigger a rebake until all have seen it.
  yield* wait("other players saw initial rig", () =>
    guests.every((t) => t === one || s.weapons.get(t.play.actor!.id)?.ref === "blasters:confetti"),
  );
  s.state.midway = { score: 37, internal: "private value" };
  const disco = () =>
    s.extensions.use(s.mod.shelf.tools.get("disco:play")!, {
      at: [3, 0, 7],
      normal: [0, 1, 0],
      direction: [0, -1, 0],
    });
  disco();
  yield* wait("live disco", () => !!s.state.disco?.round);
  s.issue({ op: "resize", id: block.id, size: [1.32, 0.82, 0.96] });
  yield* wait("new appearance", () => s.authority.claims.get(actor.id)?.revision === 1);
  check(
    one.play.actor !== actor && one.play.actor!.name === "Visor guest" && g.play.active,
    "Seat lost on edit",
  );
  disco();
  yield* wait(
    "disco cleanup",
    () => !s.state.disco?.round && ![...s.props.values()].some((t) => t.type === "disco:saucer"),
  );
  // Spectators draw their second blaster only after the new rig is on screen.
  yield* wait("other players saw new rig", () =>
    guests.every((t) => t === one || s.weapons.get(t.play.actor!.id)?.ref === "blasters:soda"),
  );
  info.edits = s.authority.edits.length;
  yield* shot("host-rebake");
  const preset = [...s.mod.shelf.mounts.keys()][0];
  const request = () =>
    s.requestMount!(a.id, actor.id, () =>
      s.issue({ op: "mount", carrier: a.id, rider: actor.id, preset }),
    );
  request();
  check(p.pending && !one.play.actor!.riding, "Mounted without consent");
  yield* wait("declined", () => !p.pending);
  check(!one.play.actor!.riding, "Decline ignored");
  yield* idle(12);
  request();
  yield* wait("mounted", () => one.play.actor!.riding);
  info.mount = true;
  yield* shot("host-mount");
  yield* wait("released", () => !one.play.actor!.riding);
  const first = [...h.links.values()].find((l) => l.seat === one)!;
  h.tools = false;
  yield* wait("denied tool", () => first.action > 0);
  check(s.props.size === 3 && !s.props.has("spoof"), "Guest bypassed host building setting");
  h.tools = true;
  yield* wait("guest ball", () =>
    [...s.props.values()].some(
      (t) => t.type === "stunts:ball" && s.authority.claims.get(t.id)?.owner === one.peer,
    ),
  );
  const owned = [...s.props.values()].find((t) => t.type === "stunts:ball")!;
  check(
    owned.frozen && owned.color === "#ffb469" && Math.abs(owned.size[0] - 0.49 * 1.25) < 0.001,
    "Ignored guest settings",
  );
  info.guestBuilding = true;
  yield* wait("guest proposal", () => !!p.pending?.waiting.has(s.authority.host));
  check(!one.play.actor!.riding, "Guest skipped host consent");
  yield* shot("guest-request");
  yield* press("Enter");
  yield* wait("guest rode", () => one.play.actor!.riding);
  yield* wait("guest released", () => !one.play.actor!.riding);
  yield* wait("guest mod", () => [...s.props.values()].some((t) => t.type === "mischief:comet"));
  info.guestTools = s.props.size;
  // In a crowded spawn the downward ray can hit another player's arm
  // immediately, producing a counteracting overhead blast. Use open ground.
  for (const seat of guests)
    if (seat !== one) seat.play.actor!.place([6 + seat.index, seat.play.actor!.shape.ground, 5]);
  yield* wait("remote launcher", () => s.weapons.get(actor.id)?.ref === "blasters:rocket");
  const guest = one.play.actor!;
  const floor = guest.position[1];
  yield* wait("remote rocket jump", () => guest.position[1] > floor + 3);
  info.rocket = guest.position[1] - floor;
  yield* wait("disconnect", () => !h.links.size && !p.seats.size);
  check(s.authority.claims.get(owned.id)?.owner === s.authority.host, "Guest prop orphaned");
  check(
    s.actors.size === 1 && !s.shared && !s.mounts.pairs.size && s.player === a,
    "Guest cleanup failed",
  );
  net.leave();
  yield* idle(15);
  info.players = players;
  info.host = true;
  info.tick = tick;
}
function* visitor(): Generator<Step> {
  let text = "",
    error = "";
  File.read("visitor.json").then(
    (raw) => (text = raw),
    (e) => (error = String(e)),
  );
  while (!text && !error) yield;
  check(!error, error);
  const s = app.game!.room;
  const ticket = s.beginEdit(s.subject!.id);
  const job = s.assets.build(
    fromText("Guest 1", text),
    (asset) => {
      info.visitorSize = JSON.stringify(asset.costume.recipe).length;
      s.commitEdit(ticket, asset, "Guest 1");
    },
    (e) => (error = String(e)),
  );
  while (!job.next(8)) yield;
  check(!error, error);
  log("custom recipe " + info.visitorSize);
}
function* guest(index: number, players: number): Generator<Step> {
  const g = app.game!,
    s = g.room,
    a = s.subject!;
  let net = g.net;
  let route = "";
  a.name = "Guest " + index;
  for (let tries = 0; !route && tries < 720; tries++) {
    File.read("address.txt").then(
      (x) => (route = x.trim()),
      () => {},
    );
    yield* idle(6);
  }
  check(route, "Host never started");
  log("joining " + (route.startsWith("steam:") ? "Steam" : "QUIC"));
  const solo = s.spawn("stunts:ball", [1, 1, 1]);
  if (index === 1) {
    s.mod.enable("mischief", false);
    log("returning to main menu");
    app.home();
    yield;
    log("home page ready");
    yield* idle(5);
    yield* shot("home");
    yield* click(149, 476);
    const mid = app.ui.width / 2;
    check(
      app.overlay === "connect" && app.quick.selection?.name === a.name,
      "Quick Connect missed the solo player",
    );
    yield* shot("quick");
    yield* click(mid, 274);
    check(app.quick.dialogs.visible, "Cannot change character");
    yield* shot("quick-characters");
    yield* press("Escape");
    check(
      app.overlay === "connect" && !app.quick.dialogs.visible,
      "Character cancel left Quick Connect",
    );
    yield* click(mid + 108, app.steam.status?.online ? 437 : 470);
    check(app.quick.dialogs.visible, "Missing LAN prompt");
    yield* typeText(route);
    yield* shot("quick-address");
    yield* press("Enter");
    for (let k = 0; k < 1100 && !app.quick.problem; k++) yield;
    check(
      app.overlay === "connect" &&
        app.game === g &&
        !g.net.active &&
        app.quick.mismatch.some((t) => t.includes("mischief")) &&
        !s.onscreen,
      "Failed mod check " + app.quick.problem,
    );
    yield* shot("mismatch");
    info.mismatch = app.quick.mismatch[0];
    s.mod.enable("mischief", true);
    yield* press("Escape");
    yield* press("KeyJ");
    yield* click(mid, 307);
    yield* wait("reconnect", () => app.game !== g);
    net = app.game!.net;
    info.quick = true;
  } else if (index === 2) {
    // Exercise a launch from the title screen with only a saved character
    // and no resumable stage. Use the same on-disk format as the editor.
    let ready = false;
    void File.writeAtomic("swatches/Guest 2.json", JSON.stringify(a.asset.costume.recipe)).then(
      () => (ready = true),
    );
    yield* wait("saved character", () => ready);
    app.home();
    yield* idle(4);
    app.game = undefined;
    const current = () => app.game;
    const mid = app.ui.width / 2;
    yield* press("KeyJ");
    for (let i = 0; i < 200 && !app.picker.files.includes("Guest 2.json"); i++) yield;
    yield* click(mid, 274);
    yield* typeText("Guest 2");
    yield* shot("saved");
    yield* press("Enter");
    for (let i = 0; i < 300 && app.picker.opening; i++) yield;
    check(
      app.quick.selection?.name === "Guest 2" && app.quick.detail === "Saved character",
      "Cannot select a saved character " + app.quick.problem,
    );
    yield* click(mid + 108, app.steam.status?.online ? 437 : 470);
    yield* typeText(route);
    yield* press("Enter");
    for (let i = 0; i < 800 && !current(); i++) yield;
    check(current(), "Direct launch failed " + app.quick.problem);
    net = current()!.net;
    info.cold = true;
  } else void net.join(a.id, route);
  yield* wait("first sample", () => !!net.client?.live);
  const client = net.client!,
    room = client.replica!,
    world = room.room;
  yield* wait("actors", () => world.actors.size === players);
  const id = client.welcome!.actor;
  info.owned = room.roster!.ownRevision ?? -1;
  check(
    room.roster!.ownRevision === 0 && world.actors.get(id)?.asset === client.source?.asset,
    "Client did not reuse own bake " + info.owned,
  );
  const cues: string[] = [];
  const onCue = app.ext.cue.bind(app.ext);
  app.ext.cue = (cue) => {
    if (cue.weapon === "blasters:rocket" && cue.shooter === id) cues.push(cue.kind);
    onCue(cue);
  };
  check(
    !s.onscreen &&
      s.actors.size === 1 &&
      room.player.sample.player === id &&
      s.props.size === 1 &&
      world.actors.get(id)?.preview,
    "Incorrect replica",
  );
  check(world.actors.size === players && world.props.size === 3, "Missing world");
  check(
    [...world.props.values()].some(
      (t) => t.type === "modelbox:circuit" && t.collision === "auto" && t.color === "#c8efff",
    ),
    "Missing model prop on guest",
  );
  yield* shot("guest-fps");
  yield { focused: false };
  yield;
  check(client.fps && client.live && !client.menu, "Guest lost FPS on focus change");
  info.guestFocus = true;
  if (index > 1) {
    for (let k = 0; k < 15; k++) yield { keys: new Set(["KeyD"]), mouse: mouse(4) };
    const visitor = [...world.actors.values()].find((t) => t.name === "Guest 1")!;
    check(visitor, "Missing visitor");
    yield* press("Digit3");
    yield* wait("other change", () => {
      const current = world.actors.get(visitor.id);
      check(current?.preview, "Character disappeared during rebake");
      return current !== visitor && current.name === "Visor guest" && room.remaining === 0;
    });
    yield* shot("remote-change");
    yield* press("Digit2");
    yield* wait("first guest left", () => world.actors.size < players);
  } else {
    for (let k = 0; k < 23; k++) yield { keys: new Set(["KeyW"]), mouse: mouse(4) };
    yield* press("Digit1");
    yield* wait("weapon", () => !!room.hud?.gun);
    const ammo = room.hud!.gun!.rounds;
    yield { mouse: mouse(0, 0, true) };
    yield;
    yield* wait("ammo", () => room.hud!.gun!.rounds === ammo - 1);
    yield* wait("resized collider", () =>
      [...world.props.values()].some((p) => p.size[0] === 1.32),
    );
    check(
      room.latest!.gear.some((t) => t.id === id),
      "Missing weapon pose",
    );
    yield* wait(
      "scoreboard",
      () => !!room.hud?.readings?.some(([name, v]) => name === "Bullseyes" && v === "37"),
    );
    check(!JSON.stringify(room.hud).includes("private value"), "Guest received private state");
    yield* wait(
      "Disco Panic on guest",
      () =>
        !!room.hud?.readings?.some(([name]) => name === "Disco Panic") &&
        [...world.props.values()].some((t) => t.type === "disco:saucer"),
    );
    info.disco = true;
    yield* idle(42);
    const turning: Point3[] = [];
    for (let n = 0; n < 36; n++) {
      yield { mouse: mouse(n < 18 ? 43 : -43, n < 18 ? -2 : 2) };
      const lens = world.cameras.active,
        gear = room.player.equipped;
      check(gear && room.player.sample.arms, "Missing predicted arms or weapon");
      turning.push(P.rotate(P.inverse(rotateView(lens)), P.minus(gear.position, lens.at)));
    }
    const drift = Math.max(...turning.map((v) => distance(v, turning[0])));
    info.turnDrift = drift;
    check(drift < 0.04, "Guest weapon drift " + drift);
    yield* shot("armed");
    yield* press("KeyP");
    check(!client.fps && !room.player.sample.player, "Private freecam");
    yield* press("KeyB");
    yield* press("KeyC");
    check(world.cameras.current && world.cameras.shots.length === 1, "Private camera switch");
    yield* press("KeyP");
    yield* press("Escape");
    check(client.menu, "Party menu");
    yield* shot("menu");
    yield* press("Escape");
    yield* press("F5");
    yield* wait("draft", () => !!app.editing && !app.editing.draft.editor.job);
    check(!s.onscreen && !world.onscreen, "Editor leaked a scene");
    const e = app.editing!.draft.editor;
    e.characters.face({ visor: 1 });
    e.customName = "Visor guest";
    const before = client.tick;
    yield* idle(20);
    check(client.tick > before, "Host stopped during edit");
    yield* shot("editing");
    e.navigation!.play();
    yield;
    yield* wait(
      "outfit",
      () => client.revision === 1 && world.actors.get(id)?.name === "Visor guest",
    );
    check(
      world.onscreen && client.welcome!.actor === id && room.hud?.gun?.rounds === ammo - 1,
      "Rebake lost player identity",
    );
    check(
      Number(room.roster!.ownRevision) === 1 &&
        world.actors.get(id)?.asset === client.source?.asset,
      "Rebake was not shared locally",
    );
    yield* wait("first request", () => !!room.hud?.request);
    const first = room.hud!.request!.id;
    yield* shot("request");
    yield* press("Backspace");
    yield* wait("second request", () => !!room.hud?.request && room.hud.request.id > first);
    yield* press("Enter");
    yield* wait("riding", () => room.hud?.status === "Riding");
    yield* shot("riding");
    yield* press("KeyX");
    yield* wait("dismount", () => room.hud?.status !== "Riding");
    info.shots = ammo - room.hud!.gun!.rounds;
    yield* wait("host lock", () => room.hud?.tools === false);
    client.action({ op: "spawn", ref: "stunts:ball" });
    yield* wait("host unlock", () => !!room.hud?.tools);
    yield* press("Tab");
    check(client.menu, "Tab did not open guest tools");
    client.tab = "Tools";
    yield* shot("tools");
    client.equip({ name: "Ball", op: "spawn", ref: "stunts:ball" });
    yield* idle(8);
    yield* press("KeyI");
    check(client.inventory.open, "Inventory did not open on guest");
    Object.assign(client.inventory.belt.options, {
      fixed: "Fixed",
      color: "#ffb469",
      paint: true,
      scale: 1.25,
      yaw: 30,
      lift: 0.2,
    });
    yield* shot("guest-inventory");
    yield* press("KeyI");
    yield* wait(
      "placement preview",
      () => client.inventory.preview.visible === 1 && !!room.hud?.aim,
    );
    yield* shot("guest-preview");
    const goal = propAt(
      s.mod.shelf.props.get("stunts:ball")!,
      room.hud!.aim!,
      client.inventory.belt.options,
      true,
    ).at;
    yield { mouse: mouse(0, 0, true) };
    yield;
    yield* wait("shared ball", () =>
      [...world.props.values()].some((t) => t.type === "stunts:ball"),
    );
    yield* idle(12);
    const ball = [...world.props.values()].find((t) => t.type === "stunts:ball")!;
    const placed = room.player.sample.props.get(ball.id)!;
    info.placementError = distance(goal, placed.root.position);
    check(
      Number(info.placementError) < 0.002,
      "Guest preview differs from placement by " + info.placementError,
    );
    yield* press("Escape");
    client.tab = "Mount";
    yield* shot("mount-tools");
    const host = room.roster!.actors.find((t) => t.player === 1)!;
    check(host, "Host no longer in first person");
    client.action({ op: "ride", target: host.id, ref: [...s.mod.shelf.mounts.keys()][0] });
    yield* press("Escape");
    yield* wait("accepted by host", () => room.hud?.status === "Riding");
    yield* press("KeyX");
    yield* wait("released guest request", () => room.hud?.status !== "Riding");
    client.action({ op: "mod", ref: "mischief:meteor" });
    yield* wait("meteors", () =>
      [...world.props.values()].some((t) => t.type === "mischief:comet"),
    );
    yield* shot("meteor");
    // Let the passenger land and the meteor shower clear before taking a floor reference.
    yield* idle(95);
    yield* press("Digit7");
    yield* wait("guest launcher", () => room.hud?.gun?.ref === "blasters:rocket");
    for (let i = 0; i < 8; i++) yield { mouse: mouse(0, 94) };
    yield* wait("aim at floor", () => room.latest!.view.pitch < -79);
    const y = room.latest!.view.at[1];
    yield { mouse: mouse(0, 0, true) };
    yield;
    yield* wait("remote blast", () => !!room.latest?.flashes.some((f) => f.shock));
    yield* wait("rocket jump", () => room.latest!.view.at[1] > y + 4);
    yield* shot("guest-jump");
    info.jump = room.latest!.view.at[1] - y;
    info.cues = cues;
    check(cues.join(",") === "shot,detonate", "Wrong remote weapon cues " + cues.join(","));
    info.edited = client.revision;
  }
  info.seat = client.index;
  info.frames = client.received;
  check(
    client.inputDelay.ms !== undefined && client.inputDelay.ms >= 0,
    "Never timed an input acknowledgement",
  );
  info.responseMs = Math.round(client.inputDelay.ms);
  info.tick = tick;
  net.leave();
  yield* idle(15);
  if (index === 1) {
    check(
      app.page === "home" && app.game === g && app.quick.selection?.name === "Visor guest",
      "Quick Connect lost the scene or visitor",
    );
    check(s.subject === a && a.name === "Guest 1", "Guest edit leaked into solo game");
    app.resume();
    yield* idle(4);
  } else if (index === 2) {
    check(app.page === "home" && !app.game, "Quick Connect left a blank resumable scene");
    app.game = g;
    app.resume();
    yield* idle(4);
  }
  check(
    !net.active &&
      s.onscreen &&
      s.props.get(solo.id) === solo &&
      !world.alive &&
      s.actors.size === 1,
    "Solo game damaged",
  );
  log("returned to private scene");
}
run(
  "multiplayer",
  function* (): Generator<Step> {
    let setup: { index: number; players: number; steam: boolean; custom: boolean } | undefined;
    File.read("role.json").then((raw) => (setup = JSON.parse(raw)));
    while (!setup) yield;
    app.preferences.values.quality = 0.36;
    if (!setup.index) yield* host(setup.players, setup.steam);
    else {
      if (setup.steam) yield* sameAccount(setup.index);
      if (setup.custom) yield* visitor();
      yield* guest(setup.index, setup.players);
    }
  },
  9000,
);
