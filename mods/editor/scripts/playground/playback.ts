import { BuiltInComponents as C, type Entity } from "@whatever-engine/api";
import type { ReviewView, Room } from "./room.ts";
import type { Actor } from "./actor.ts";
import { P, place, type JointPose } from "./space.ts";
import { Fitted } from "./skeleton.ts";
import { equip, propEntity } from "./shapes.ts";
import { type Data, type Span, sampleAt } from "./tape.ts";
type Replica = { entity: Entity; ref: string; scope: boolean };
// Both recordings and network snapshots sample immutable transforms. No
// local simulation, authority, editor data or weapon events are replayed.
export class Playback {
  private puppets = new Map<Actor, Fitted>();
  private gear = new Map<string, Replica>();
  readonly sample: ReviewView = { actors: new Set(), props: new Map() };

  constructor(readonly room: Room) {}
  draw(frame: Span, data: Pick<Data, "channels">, own = true) {
    this.drawActors(frame, data, own);
    this.drawGear(frame);
    return this.sample;
  }
  private drawActors(frame: Span, data: Pick<Data, "channels">, own: boolean) {
    for (const actor of this.puppets.keys())
      if (this.room.actors.get(actor.id) !== actor) this.puppets.delete(actor);
    const s = this.room,
      r = this.sample;
    r.actors.clear();
    r.props.clear();
    r.player = own ? frame.a.player : undefined;
    r.limb = frame.a.limb ?? "";
    r.scope = frame.a.gear.some((g) => g.id === r.player && g.scope);
    for (const a of s.actors.values()) a.preview = undefined;
    for (const o of s.objects.values()) {
      const ch = data.channels.get(o.id);
      if (!ch) continue;
      const t = sampleAt(ch, frame);
      if (!t || !t.visible) continue;
      if (o.kind === "prop" && !ch.bones) r.props.set(o.id, t);
      else if (o.kind === "actor" && t.local) {
        let f = this.puppets.get(o);
        if (!f) {
          f = new Fitted(o.shape);
          this.puppets.set(o, f);
        }
        const rig = f.rig.skeleton;
        const p = rig.pose();
        for (const [joint, q] of Object.entries(t.local.rotations)) {
          if (p[joint]) p[joint].rotation = P.combine(rig.rest[joint].rotation, q);
        }
        p.hips.position = P.plus(p.hips.position, t.local.hips);
        f.begin(p, t.root);
        o.preview = f;
        r.actors.add(o.id);
      }
    }
  }
  private drawGear(frame: Span) {
    const s = this.room;

    const used = new Set<string>();
    for (const g of frame.a.gear) {
      const weapon = s.mod.shelf.weapons.get(g.ref);
      if (!weapon || !this.sample.actors.has(g.id)) continue;
      const scoped = g.scope && g.id === this.sample.player;
      let model = this.gear.get(g.id);
      if (!model || model.ref !== g.ref) {
        model?.entity.destroy();
        const entity = propEntity();
        model = { ref: g.ref, entity, scope: false };
        this.gear.set(g.id, model);
        equip(
          entity,
          { ...weapon, shape: "box", size: [1, 1, 1], boundsOnly: true },
          { shine: 0.32 },
        );
      }
      if (scoped !== model.scope) {
        model.entity.editComponent(
          C.MeshRenderer,
          (m) => (m.visibility = scoped ? "camera" : "both"),
        );
        model.scope = scoped;
      }
      const next = frame.b.gear.find((q) => q.id === g.id && q.ref === g.ref);
      place(model.entity, next ? P.mix(g.at, next.at, frame.mix) : g.at);
      used.add(g.id);
    }
    for (const [k, m] of this.gear)
      if (!used.has(k)) {
        m.entity.destroy();
        this.gear.delete(k);
      }
  }
  resolve = (id: string, bone?: string): JointPose | undefined => {
    const f = this.room.actors.get(id)?.preview;
    return f ? (bone && f.world[bone]) || f.root : this.sample.props.get(id)?.root;
  };

  dispose() {
    for (const m of this.gear.values()) m.entity.destroy();
    this.gear.clear();
    for (const o of this.room.actors.values()) o.preview = undefined;
    for (const p of this.room.props.values()) p.endReview();
    this.puppets.clear();
  }
}
