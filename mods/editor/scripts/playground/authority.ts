import type { Command, Id } from "@mods/playground";
import { check, checkCommand, key, number } from "./rules.ts";

// Local and future network adapters submit the same ordered intents. The
// transport supplies peer and extension identity separately from the packet.
export interface Request {
  session: Id;
  serial: number;
  tick: number;
  commands: Command[];
}
export type Origin = { peer: Id; mod?: string };
export type Accepted = Request & Origin & { applied: number };
export type Claim = { owner: Id; controller?: Id; public?: boolean; revision?: number };
// A draft is private to the editor. Only the host grants revision tickets
// and accepts a prepared replacement at a simulation boundary.
export type EditTicket = { session: Id; id: Id; peer: Id; revision: number; serial: number };
export type EditReceipt = EditTicket & { applied: number; nextRevision: number };
let nextSession = 0;
export class Authority {
  session = "room-" + ++nextSession;
  tick = 0;
  readonly claims = new Map<Id, Claim>();
  readonly history: Accepted[] = [];
  readonly edits: EditReceipt[] = [];
  private drafting = new Map<string, EditTicket>();
  private editSerial = 0;
  private sequence = new Map<string, number>();
  private permits = new Set<string>();
  private serial = 0;
  constructor(public host = "local") {}
  id(prefix: string) {
    return prefix + "-" + ++this.serial;
  }
  reserve(id: string) {
    const n = Number(id.split("-").at(-1));
    if (Number.isSafeInteger(n) && n > 0 && n < 1e12) this.serial = Math.max(this.serial, n);
  }
  private revokeMounts(id: string) {
    for (const k of this.permits) {
      const [carrier, rider] = k.split("/");
      if (carrier === id || rider === id) this.permits.delete(k);
    }
  }
  claim(id: string, claim: Claim) {
    check(key(id) && key(claim.owner), "Invalid claim");
    this.reserve(id);
    this.revokeMounts(id);
    this.drafting.delete(id);
    this.claims.set(id, { ...claim });
  }
  canEdit(peer: Id, id: Id) {
    const c = this.claims.get(id);
    return !!c && (c.controller ?? c.owner) === peer;
  }
  beginEdit(peer: Id, id: Id): EditTicket {
    check(
      this.canEdit(peer, id),
      "Only the owner or the current controller can edit this character",
    );
    check(!this.drafting.has(id), "This character is already being edited");
    const ticket = {
      session: this.session,
      id,
      peer,
      revision: this.claims.get(id)?.revision ?? 0,
      serial: ++this.editSerial,
    };
    this.drafting.set(id, ticket);
    return { ...ticket };
  }
  private editMatches(peer: Id, t: EditTicket) {
    const current = this.drafting.get(t.id);
    return (
      !!current &&
      t.session === this.session &&
      t.serial === current.serial &&
      t.peer === peer &&
      current.peer === peer &&
      t.revision === current.revision
    );
  }
  cancelEdit(peer: Id, t: EditTicket) {
    if (this.editMatches(peer, t)) this.drafting.delete(t.id);
  }
  commitEdit(peer: Id, t: EditTicket, apply: () => void): EditReceipt {
    const claim = this.claims.get(t.id);
    check(
      this.editMatches(peer, t) &&
        claim &&
        this.canEdit(peer, t.id) &&
        t.revision === (claim.revision ?? 0),
      "This draft is out of date or control changed",
    );
    apply();
    this.revokeMounts(t.id);
    claim.revision = t.revision + 1;
    this.drafting.delete(t.id);
    const result = { ...t, applied: this.tick, nextRevision: claim.revision };
    this.edits.push(result);
    if (this.edits.length > 128) this.edits.shift();
    return { ...result };
  }
  forget(id: string) {
    this.drafting.delete(id);
    this.claims.delete(id);
    this.revokeMounts(id);
  }
  possess(peer: Id, id?: Id) {
    this.assign(peer, peer, id);
  }
  // The host can lend a private actor to an invited player without changing
  // its owner or making it available for unrelated command requests.
  assign(by: Id, peer: Id, id?: Id) {
    check(
      key(peer) && (by === this.host || by === peer),
      "Cannot assign another player's controller",
    );
    const c = id ? this.claims.get(id) : undefined;
    if (id)
      check(
        c &&
          (!c.controller || c.controller === peer) &&
          (c.public || c.owner === peer || by === this.host),
        "Character in use",
      );
    if (id)
      check(
        !this.drafting.has(id) || this.drafting.get(id)?.peer === peer,
        "Character is being edited",
      );
    if (id && c?.controller !== peer) this.revokeMounts(id);
    for (const [key, claim] of this.claims)
      if (claim.controller === peer) {
        delete claim.controller;
        if (key !== id) this.revokeMounts(key);
        if (key !== id && claim.owner !== peer) this.drafting.delete(key);
      }
    if (c) c.controller = peer;
  }
  allowMount(owner: Id, carrier: Id, rider: Id, enabled: boolean) {
    const a = this.claims.get(carrier),
      b = this.claims.get(rider);
    check(
      a && b && [a.controller ?? a.owner, b.controller ?? b.owner].includes(owner),
      "Only a participant can approve a mount",
    );
    const k = carrier + "/" + rider + "/" + owner;
    if (enabled) this.permits.add(k);
    else this.permits.delete(k);
  }
  disconnect(peer: Id) {
    const release: Id[] = [];
    for (const [id, t] of this.drafting) if (t.peer === peer) this.drafting.delete(id);
    for (const [id, c] of this.claims) {
      if (c.controller === peer) {
        delete c.controller;
        release.push(id);
      }
      if (c.owner === peer) {
        c.owner = this.host;
        if (!release.includes(id)) release.push(id);
      }
    }
    for (const k of this.sequence.keys()) if (k.startsWith(peer + "/")) this.sequence.delete(k);
    for (const k of this.permits) {
      const [carrier, rider, owner] = k.split("/");
      if (owner === peer || release.includes(carrier) || release.includes(rider))
        this.permits.delete(k);
    }
    return release;
  }
  private permit(peer: Id, c: Command) {
    const controls = (id: Id) => {
      const claim = this.claims.get(id);
      return (
        !!claim &&
        (claim.controller === peer ||
          (!claim.controller && (claim.owner === peer || peer === this.host || claim.public)))
      );
    };
    if (c.op === "fire" || c.op === "reload" || c.op === "equip") {
      check(
        c.shooter
          ? controls(c.shooter) &&
              (peer === this.host || this.claims.get(c.shooter)?.controller === peer)
          : peer === this.host,
        "No control of that shooter",
      );
    } else if (c.op === "mount") {
      const a = this.claims.get(c.carrier),
        b = this.claims.get(c.rider);
      check(
        a && b && (peer === this.host || controls(c.carrier) || controls(c.rider)),
        "Needs a participant",
      );
      for (const who of [a.controller ?? a.owner, b.controller ?? b.owner]) {
        if (who !== peer)
          check(
            this.permits.has(c.carrier + "/" + c.rider + "/" + who),
            "Waiting for mount approval",
          );
      }
    } else if (c.op === "link")
      check(controls(c.joint.a) && controls(c.joint.b), "Joint permission denied");
    else if (c.op === "wire")
      check(controls(c.wire.source) && controls(c.wire.target), "Wiring permission denied");
    else if ("id" in c) check(controls(c.id), "No control of that object");
    else if (["clock", "gravity", "set", "count", "blast", "camera"].includes(c.op))
      check(peer === this.host, "Host only");
  }
  next(origin: Origin) {
    return 1 + (this.sequence.get(origin.peer + "/" + (origin.mod ?? "")) ?? 0);
  }
  submit(origin: Origin, r: Request, apply: (commands: Command[]) => void) {
    check(
      key(origin.peer) && (!origin.mod || key(origin.mod)) && r.session === this.session,
      "Stale session",
    );
    check(Number.isSafeInteger(r.serial) && r.serial === this.next(origin), "Out-of-order command");
    check(
      Number.isSafeInteger(r.tick) && number(r.tick, this.tick - 180, this.tick + 2),
      "Stale command",
    );
    check(
      Array.isArray(r.commands) && r.commands.length > 0 && r.commands.length <= 64,
      "Invalid command count",
    );
    const commands = r.commands;
    const mounts = new Set<string>();
    for (const c of commands) {
      checkCommand(c);
      if (c.op === "mount") {
        const k = c.carrier + "/" + c.rider;
        check(!mounts.has(k), "One mount per pair and request");
        mounts.add(k);
      }
      this.permit(origin.peer, c);
    }
    this.sequence.set(origin.peer + "/" + (origin.mod ?? ""), r.serial);
    apply(commands);
    for (const c of commands)
      if (c.op === "mount") {
        const pair = c.carrier + "/" + c.rider + "/";
        for (const k of this.permits) if (k.startsWith(pair)) this.permits.delete(k);
      }
    this.history.push({
      ...origin,
      ...r,
      commands: JSON.parse(JSON.stringify(commands)),
      applied: this.tick,
    });
    if (this.history.length > 256) this.history.shift();
  }
  snapshot() {
    return {
      session: this.session,
      tick: this.tick,
      claims: [...this.claims].map(([id, c]) => ({ id, ...c })),
      editing: [...this.drafting.values()].map(({ id, peer, revision }) => ({
        id,
        peer,
        revision,
      })),
    };
  }
}
