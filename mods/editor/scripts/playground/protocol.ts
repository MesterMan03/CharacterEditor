import { Network, Type, Struct, type Infer } from "@whatever-engine/api";
import { check } from "./rules.ts";
import { modLimit } from "./mod-list.ts";
import { pieceSize, recipeLimit } from "./outfit-stream.ts";

// Host and guest use the same schema. The sender of a command comes from
// the connection, never from a payload. No script, path or native ID crosses.
const text = (maxLength: number) => Type.String.with({ maxLength });
const sequence = Type.VarInt.with({ min: 0 });
export const port = 41780;
const received = Network.Packet({ model: sequence, offset: sequence });
const outfit = Network.Packet({
  model: sequence,
  offset: sequence,
  total: Type.VarInt.with({ min: 1, max: recipeLimit }),
  content: text(pieceSize * 3),
});
const sync = Network.Packet({ mods: text(modLimit) });
const hello = Network.Packet({ name: text(384), family: text(384), catalog: text(4096) });
const update = Network.Packet({ name: text(384), revision: sequence });
const welcome = Network.Packet({
  session: text(128),
  actor: text(128),
  lease: sequence,
  index: sequence,
});
const message = Network.Packet({ text: text(640) });
const answer = Network.Packet({ id: sequence, allow: Type.Bool });
const drive = Network.Packet({
  session: text(128),
  actor: text(128),
  lease: sequence,
  revision: sequence,
  tick: sequence,
  serial: sequence,
  seen: sequence,
  across: Type.F64.with({ min: -1.001, max: 1.001 }),
  forward: Type.F64.with({ min: -1.001, max: 1.001 }),
  turn: Type.F64.with({ min: -180, max: 180 }),
  tilt: Type.F64.with({ min: -180, max: 180 }),
  sprint: Type.Bool,
  crouch: Type.Bool,
  aim: Type.Bool,
  fire: Type.Bool,
  slot: Type.Optional(Type.VarInt.with({ min: 0, max: 9 })),
  weapon: Type.Optional(text(160)),
  pointing: Type.Bool,
  press: Type.Array(text(12), { maxLength: 9 }),
});
const action = Network.Packet({
  serial: sequence,
  tick: sequence,
  revision: sequence,
  lease: sequence,
  op: text(24),
  sample: Type.Optional(sequence),
  slot: Type.Optional(Type.VarInt.with({ min: 1, max: 9 })),
  secondary: Type.Optional(Type.Bool),
  options: Type.Optional(text(640)),
  ref: Type.Optional(text(384)),
  target: Type.Optional(text(128)),
});
export type GuestAction = Infer<typeof action>;
export type Gesture = Pick<GuestAction, "op" | "ref" | "target">;
export const protocol = Network.Specification("editor:playground", {
  party: {
    serverbound: {
      sync,
      hello,
      update,
      outfit,
      received,
      answer,
      drive,
      action,
    },
    clientbound: {
      sync,
      accepted: Network.Packet({}),
      declined: message,
      welcome,
      outfit,
      received,
      message,
      roster: Network.Packet({ serial: sequence, body: text(768 * 1024) }),
      frame: Network.Packet({
        serial: sequence,
        tick: sequence,
        ack: sequence,
        sample: sequence,
        revision: sequence,
        body: text(768 * 1024),
      }),
    },
  },
});
const data = Struct({ ready: Type.Bool });
export const openServer = () =>
  Network.registerHost(protocol, { clientData: data, initialClientData: { ready: false } });
export const openGuest = () => Network.registerClient(protocol);
export type Server = Awaited<ReturnType<typeof openServer>>;
export type Guest = Awaited<ReturnType<typeof openGuest>>;
export type Peer = Network.Client<Infer<typeof data>>;
export type Hello = Infer<typeof hello>;
export type Welcome = Infer<typeof welcome>;
export type InputFrame = Infer<typeof drive>;
export type Piece = Infer<typeof outfit>;
export type BeginUpload = Infer<typeof update>;
export const messageOf = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 148);
export function remoteAddress(value: string) {
  const v = value.trim();
  const match = /^(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?$/i.exec(v);
  check(
    match && (!match[2] || (+match[2] > 0 && +match[2] <= 65535)),
    "Enter host or host and port",
  );
  return match[1] + ":" + (match[2] ?? port);
}
