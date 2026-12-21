import { Network, Type, Struct, type Infer } from "@whatever-engine/api";
import { check } from "./rules.ts";
import { modLimit } from "./mod-list.ts";
import { fromText } from "./wardrobe.ts";

// Host and guest use the same schema. The sender of a command comes from
// the connection, never from a payload. No script, path or native ID crosses.
const text = (maxLength: number) => Type.String.with({ maxLength });
const sequence = Type.VarInt.with({ min: 0 });
export const port = 41780;
const piece = 24576;
export const recipeLimit = 12 * 1024 * 1024;
const outfit = Network.Packet({
  model: sequence,
  offset: sequence,
  total: Type.VarInt.with({ min: 1, max: recipeLimit }),
  content: text(piece * 3),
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
  press: Type.Array(text(12), { maxLength: 9 }),
});
const action = Network.Packet({
  serial: sequence,
  tick: sequence,
  revision: sequence,
  lease: sequence,
  op: text(24),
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
// Stream one model at a time. Bounded chunks also keep UTF-8 conversion and
// script IPC work well below the native packet limit, including non-ASCII names.
export function* chunks(model: number, content: string): Generator<Piece> {
  const total = content.length;
  check(total > 0 && total <= recipeLimit, "Character is too large to share");
  for (let offset = 0; offset < total;) {
    let end = Math.min(total, offset + piece);
    if (
      end < total &&
      content.charCodeAt(end - 1) >= 0xd800 &&
      content.charCodeAt(end - 1) <= 0xdbff
    )
      end--;
    yield { model, offset, total, content: content.slice(offset, end) };
    offset = end;
  }
}
export class Incoming {
  private size = 0;
  private total = 0;
  private id = 0;
  private parts: string[] = [];
  take(p: Piece) {
    if (!this.size) {
      this.id = p.model;
      this.total = p.total;
    }
    const end = p.offset + p.content.length;
    check(
      p.model === this.id &&
        p.total === this.total &&
        p.total <= recipeLimit &&
        p.offset === this.size &&
        end <= p.total &&
        p.content.length > 0 &&
        p.content.length <= piece &&
        this.parts.length < 530,
      "Out-of-order character data",
    );
    this.size = end;
    this.parts.push(p.content);
    if (end !== this.total) return;
    const value = this.parts.join("");
    this.parts = [];
    this.size = 0;
    return fromText("Shared character", value);
  }
}
