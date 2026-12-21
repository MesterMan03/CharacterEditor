import { lobbyCode, lobbyId, steamRoute } from "../mods/editor/scripts/playground/lobby-code.ts";
import { modList, modDifferences } from "../mods/editor/scripts/playground/mod-list.ts";
import {
  padButtons,
  buttons,
  padActions,
  swapPad,
  recoverPad,
} from "../mods/editor/scripts/playground/padmap.ts";
import { blueprints, dominoes } from "../mods/midway/scripts/plans.ts";
import { ControlStream, neutral, pad } from "../mods/editor/scripts/playground/drive.ts";
import assert from "node:assert/strict";
import {
  actions,
  bindings,
  keyGroups,
  propose,
  recoverKeys,
  reserved,
} from "../mods/editor/scripts/playground/keymap.ts";
import { Authority } from "../mods/editor/scripts/playground/authority.ts";
import { Content, fields } from "../mods/editor/scripts/playground/content.ts";
import { checkCommand, checkMount } from "../mods/editor/scripts/playground/rules.ts";
import { props, stages } from "../mods/stunts/scripts/props.ts";
import { mounts } from "../mods/stunts/scripts/mounts.ts";
import type { Command, Mount, Pack } from "../mods/playground/scripts/sdk.ts";

for (const id of [
  "109775241012345678",
  "109212290963734528",
  "109775245211762687",
  "18446744073709551615",
  "109212295258701823",
]) {
  const code = lobbyCode(id);
  assert.equal(lobbyId(code), id);
  assert.equal(lobbyId(code.toLowerCase().replace("-", " ")), id);
  assert.equal(lobbyId(steamRoute(code)), id);
}
for (const invalid of ["", "SZZZ-ZZZZ", "100", "-", "18446744073709551616", "steam://oops"])
  assert.throws(() => lobbyId(invalid));
const addon = { id: "zoo", name: "Zoë 🦊", version: "0.3.12" };
const loader = { id: "box", name: "Boxes", version: "0.1.0" };
const installed = modList([addon, loader], new Set());
assert.deepEqual(modDifferences(installed, modList([loader, addon], new Set())), []);
assert.match(modDifferences(installed, modList([loader], new Set()))[0], /^Extra.*Zoë/);
assert.match(modDifferences(modList([loader], new Set()), installed)[0], /^Missing.*Zoë/);
assert.match(
  modDifferences(modList([loader, { ...addon, version: "0.3.11" }], new Set()), installed)[0],
  /^Version.*0\.3\.11.*0\.3\.12/,
);
assert.match(
  modDifferences(modList([loader, { ...addon, name: "Zoo" }], new Set()), installed)[0],
  /^Name.*Zoo.*Zoë/,
);
assert.match(
  modDifferences(modList([loader, addon], new Set(["box"])), installed)[0],
  /^Enable.*Boxes/,
);
assert.throws(() => modList([addon, addon], new Set()));
assert.throws(() => modDifferences(installed, JSON.stringify([{ id: "bad" }])));

// Include every editable action on a Controls page, reject engine keys and
// check both old layouts and all one-key swaps for overlapping actions.
assert.deepEqual(new Set(Object.values(keyGroups).flat()), new Set(actions));
for (const k of actions) {
  assert.equal(reserved(k, bindings[k]), false);
  for (const key of [
    "Escape",
    "F1",
    "F2",
    "F3",
    "F6",
    "Digit1",
    "Digit0",
    "SuperLeft",
    "Backquote",
  ])
    assert.equal(reserved(k, key), true);
  for (const other of actions) {
    const proposal = propose(bindings, k, bindings[other]);
    if (proposal.next) assert.deepEqual(recoverKeys(proposal.next).keys, proposal.next);
    const invalid = { ...bindings, [k]: bindings[other] };
    const repaired = recoverKeys(invalid);
    assert.deepEqual(recoverKeys(repaired.keys).repaired, []);
    if (proposal.conflicts.length) assert.deepEqual(repaired.keys, bindings);
  }
}
assert.deepEqual(recoverKeys({ ragdoll: "KeyR", wheel: "KeyQ", kick: "KeyU" }).keys, {
  ...bindings,
  kick: "KeyU",
});
assert.deepEqual(
  recoverKeys({
    up: "KeyE",
    use: "KeyE",
    crouch: "ControlRight",
    precise: "ControlLeft",
    reload: "KeyL",
    ragdoll: "KeyR",
  }).keys,
  { ...bindings, reload: "KeyL", ragdoll: "KeyR" },
);
assert.deepEqual(recoverKeys({ reload: "KeyL", ragdoll: "KeyK", kick: "Digit9" }).keys, bindings);
assert.equal(propose(bindings, "jump", "KeyQ").conflicts.length, 0);
assert.deepEqual(propose(bindings, "reload", "KeyE").conflicts.sort(), ["up", "use"]);
const catalog = new Content();
const models = new Content();
const launcher = {
  id: "squash",
  name: "Squash",
  muzzle: [0, 0, 0.2],
  color: "#ffaa44",
  parts: [{ shape: "box", size: [0.1, 0.1, 0.2], color: "#ffaa44" }],
  interval: 1,
  reload: 1,
  magazine: 1,
  hits: 2,
  seconds: 2,
  impulse: 12,
  projectile: { speed: 30, radius: 6, power: 20, kick: 14 },
};
const armory = new Content();
armory.publish("lab", { weapons: [launcher] } as Pack);
for (const overrides of [
  { pellets: 2 },
  { bounces: 1 },
  { projectile: null },
  ...[{ speed: 0 }, { radius: Infinity }, { kick: 41 }, { power: -100 }, { self: 4 }].map((o) => ({
    projectile: { ...launcher.projectile, ...o },
  })),
])
  assert.throws(() => armory.publish("lab", { weapons: [{ ...launcher, ...overrides }] } as Pack));
assert.equal(armory.shelf.weapons.get("lab:squash")?.projectile?.kick, 14);
const part = { id: "gear", name: "Gear", size: [1, 1, 1], color: "#ffffff", shape: "box" };
for (const mesh of [
  "another://file.glb",
  "/secret.glb",
  "assets/../file.glb",
  "bad\\file.obj",
  "bad.ts",
  "a//b.glb",
]) {
  assert.throws(() => models.publish("lab", { props: [{ ...part, model: { mesh } }] } as Pack));
}
models.publish("lab", {
  props: [
    {
      ...part,
      model: { mesh: "models/Gear.glb", collider: "lab://physics/gear.obj", scene: "one" },
    },
  ],
} as Pack);
assert.equal(models.shelf.props.get("lab:gear")?.model?.mesh, "lab://models/Gear.glb");
assert.equal(models.shelf.props.get("lab:gear")?.model?.collider, "lab://physics/gear.obj");
assert.throws(() =>
  models.publish("lab", {
    props: [{ ...part, model: { mesh: "base.glb", collider: "other://shape.glb" } }],
  } as Pack),
);
assert.equal(models.shelf.props.size, 1);
catalog.publish("stunts", { props, stages, mounts });
assert.equal(catalog.shelf.stages.get("stunts:yard")?.objects?.[0].prop, "stunts:crate");
catalog.publish("other", { props: [props[0]] });
assert.equal(catalog.shelf.props.size, props.length + 1);
catalog.enable("stunts", false);
assert.equal(catalog.shelf.props.size, 1);
catalog.enable("stunts", true);
for (const p of [
  { props: [props[1], props[1]] },
  { props: [{ ...props[1], size: [NaN, 1, -1] }] },
  { tools: [{ id: "bad:key", name: "bad" }] },
  { mounts: [{ ...mounts[0], offset: [1, Infinity, 3] }] },
]) {
  assert.throws(() => catalog.publish("stunts", p as Pack));
  assert.equal(catalog.shelf.props.size, props.length + 1);
}
assert.equal(
  fields([{ key: "test", name: "Slider", min: 0, max: 3, value: 1 }], { test: 42 }).test,
  1,
);
const attachment = (carrier: string, rider: string): Mount => ({
  offset: [0, 0, 0],
  locks: [{ carrier: { joint: carrier }, rider: { joint: rider } }],
});
for (const leg of ["shinL", "footR.2", "thighL.3"]) {
  assert.throws(() => checkMount(attachment(leg, "head")));
  checkMount(attachment("handL", leg));
}
assert.throws(() => checkCommand({ op: "spawn", prop: "p", at: [Infinity, 1, 1] }));
assert.throws(() => checkCommand({ op: "impulse", vector: [0, 1, 0] } as Command));
for (const a of padActions)
  for (const b of buttons) {
    const { next } = swapPad(padButtons, a, b);
    assert.equal(next[a], b);
    assert.equal(new Set(Object.values(next)).size, padActions.length);
    assert.deepEqual(recoverPad(next), next);
  }
assert.equal(
  new Set(Object.values(recoverPad({ jump: "north", use: "north", punch: "select" as never })))
    .size,
  padActions.length,
);
const fixtures = new Content();
fixtures.publish("midway", { blueprints });
assert.equal(fixtures.shelf.blueprints.size, blueprints.length);
const build: Command = { op: "build", plan: dominoes(19, -4), at: [3, 2, 1], yaw: 95 };
checkCommand(build);
assert.throws(() => checkCommand({ ...build, plan: { parts: [] } }));
assert.throws(() => checkCommand({ ...build, plan: dominoes(129, 2) }));
assert.throws(() =>
  checkCommand({
    ...build,
    plan: { ...dominoes(3, 2), joints: [{ kind: "ball", a: "tile-0", b: "actor-1" }] },
  }),
);
assert.throws(() =>
  checkCommand({
    ...build,
    plan: {
      ...dominoes(3, 2),
      signals: [{ source: "tile-1", target: "tile-2", gate: "missing", action: "blast" }],
    },
  }),
);
assert.throws(() =>
  checkCommand({
    ...build,
    plan: {
      ...dominoes(3, 2),
      fields: [{ attach: "tile-0", mode: "wind", radius: -1, strength: 22 }],
    },
  }),
);
assert.throws(() =>
  checkCommand({ op: "spawn", prop: "p", at: [1, 2, 3], options: { size: [1, 0, 2] } }),
);
assert.throws(() => checkCommand({ op: "count", key: "test", by: NaN }));
assert.throws(() =>
  fixtures.publish("midway", { readouts: [{ id: "bad", name: "Bad", key: "test", color: "red" }] }),
);
assert.equal(fixtures.shelf.blueprints.size, blueprints.length);
const authority = new Authority();
const peer = "friend";
authority.claim("a-1", { owner: "local" });
authority.claim("a-2", { owner: peer });
assert.equal(authority.id("a"), "a-3");
authority.possess(peer, "a-2");
assert.throws(() => authority.possess("other", "a-2"));
const commands: Command[] = [
  { op: "mount", carrier: "a-1", rider: "a-2", preset: "stunts:piggyback" },
];
const request = { session: authority.session, serial: 1, tick: 0, commands };
let applied = 0;
const run = () =>
  authority.submit({ peer }, request, () => {
    ++applied;
  });
assert.throws(run);
authority.allowMount("local", "a-1", "a-2", true);
run();
assert.throws(run);
assert.equal(applied, 1);
request.serial++;
assert.throws(run);
request.commands = [{ op: "remove", id: "a-1" }];
assert.throws(run);
request.commands = [{ op: "remove", id: "a-2" }];
request.session = "old";
assert.throws(run);
request.session = authority.session;
authority.tick = 500;
assert.throws(run);
assert.throws(() => authority.beginEdit("other", "a-2"));
const ticket = authority.beginEdit(peer, "a-2");
assert.throws(() => authority.beginEdit(peer, "a-2"));
assert.throws(() => authority.commitEdit(peer, { ...ticket, revision: 1 }, () => {}));
assert.throws(() => authority.commitEdit("other", ticket, () => {}));
assert.throws(() =>
  authority.commitEdit(peer, ticket, () => {
    throw Error("failed bake");
  }),
);
assert.equal(authority.snapshot().editing.length, 1);
const receipt = authority.commitEdit(peer, ticket, () => applied++);
assert.equal(receipt.nextRevision, 1);
assert.equal(applied, 2);
assert.equal(authority.claims.get("a-2")?.controller, peer);
assert.throws(() => authority.commitEdit(peer, ticket, () => {}));
const pending = authority.beginEdit(peer, "a-2");
assert.deepEqual(authority.disconnect(peer), ["a-2"]);
assert.throws(() => authority.commitEdit(peer, pending, () => {}));
assert.equal(authority.snapshot().editing.length, 0);
const fire: Command = { op: "fire", direction: [0, 0, -1], origin: [0, 0, 0], shooter: "a-1" };
assert.throws(() => checkCommand({ ...fire, direction: [0, 0, 0] }));
assert.throws(() => checkCommand({ op: "limb", id: "a-1", joint: "forearmR", seconds: 1e6 }));
assert.throws(() => checkCommand({ op: "limb", id: "a-1", joint: "../hi", seconds: 1 }));
assert.throws(() => checkCommand({ op: "equip", weapon: "//other" }));
assert.throws(() => catalog.publish("x", { weapons: [{ id: "bad", name: "Bad" }] as never }));
const gunAction = (cmd: Command) =>
  authority.submit(
    { peer },
    { tick: 500, session: authority.session, serial: authority.next({ peer }), commands: [cmd] },
    () => applied++,
  );
assert.throws(() => gunAction(fire));
assert.throws(() => gunAction({ ...fire, shooter: undefined }));
authority.claim("a-2", { owner: peer });
authority.possess(peer, "a-2");
gunAction({ ...fire, shooter: "a-2" });
assert.throws(() => gunAction({ op: "limb", id: "a-1", joint: "handL", seconds: 1 }));
const host = new Authority();
host.claim("p1", { owner: host.host });
host.claim("p2", { owner: host.host });
host.assign(host.host, "one", "p1");
host.assign(host.host, "two", "p2");
assert.throws(() => host.assign("two", "one", "p1"));
const stream = new ControlStream(host, "one", "p1", 3);
const intent = {
  ...neutral(),
  across: -0.711,
  forward: 0.4,
  turn: 5,
  fire: true,
  press: ["jump" as const, "jump" as const],
  slot: 2,
};
const m = stream.packet(intent),
  send = (packet: typeof m) => stream.receive("one", packet);
assert.throws(() => stream.receive("two", m));
assert.throws(() => send({ ...m, lease: 2 }));
assert.throws(() => send({ ...m, tick: 99 }));
assert.throws(() => send({ ...m, actor: "p2" }));
assert.throws(() => send({ ...m, input: { ...neutral(), turn: Infinity } }));
assert.throws(() => send({ ...m, input: { ...neutral(), forward: NaN } }));
assert.throws(() => send({ ...m, input: { ...neutral(), slot: 42 } }));
assert.throws(() => send({ ...m, input: { ...neutral(), press: ["remove" as never] } }));
send(m);
assert.throws(() => send(m));
send(stream.packet({ ...neutral(), forward: 0.9, turn: -1, fire: true }));
const first = stream.drain(0.012);
assert.deepEqual(first.press, ["jump", "trigger"]);
assert.equal(first.turn, 4);
assert.equal(first.forward, 0.9);
assert.equal(first.slot, 2);
assert.deepEqual(stream.drain(0.22), { ...neutral(), forward: 0.9, fire: true, slot: undefined });
assert.deepEqual(stream.drain(0.016), neutral());
const before = stream.packet(intent);
const mount: Command = { op: "mount", carrier: "p1", rider: "p2", preset: "stunts:piggyback" };
const mountRequest = (n = 1) =>
  host.submit(
    { peer: host.host },
    {
      commands: Array(n).fill(mount),
      serial: host.next({ peer: host.host }),
      tick: host.tick,
      session: host.session,
    },
    () => {},
  );
assert.throws(() => mountRequest());
host.allowMount("one", "p1", "p2", true);
assert.throws(() => mountRequest());
host.allowMount("two", "p1", "p2", true);
assert.throws(() => mountRequest(2));
host.commitEdit("one", host.beginEdit("one", "p1"), () => {});
assert.throws(() => send(before));
assert.throws(() => mountRequest());
host.allowMount("one", "p1", "p2", true);
host.allowMount("two", "p1", "p2", true);
mountRequest();
assert.throws(() => mountRequest());
send(stream.packet(intent));
host.possess("one");
assert.deepEqual(stream.drain(0.01), neutral());
assert.throws(() => send(stream.packet(intent)));
const localPad = {
  isDown: () => false,
  wasPressed: (b: string) => b === "dpadLeft",
  leftStick: [0.03, 0.01],
  rightStick: [0, 1],
  leftTrigger: 0,
  rightTrigger: 0.5,
};
const analog = pad(
  localPad as never,
  0.1,
  { padLook: 120, deadzone: 0.14, padInvert: false },
  0,
  6,
);
assert.equal(Math.abs(analog.across), 0);
assert.equal(analog.forward, 0);
assert.equal(analog.slot, 6);
assert.equal(analog.tilt, -12);
assert(analog.fire);
console.log(
  "Playground catalog, mounting, fire commands, remote ownership and input leases passed",
);
