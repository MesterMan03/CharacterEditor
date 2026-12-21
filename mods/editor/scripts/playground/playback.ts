import { BuiltInComponents as C, type Entity } from "@whatever-engine/api";
import type { ReviewView, Room } from "./room.ts";
import type { Actor } from "./actor.ts";
import { P, place, pose, relative, type JointPose } from "./space.ts";
import { Fitted } from "./skeleton.ts";
import { equip, propEntity } from "./shapes.ts";
import { type Data, type Span, sampleAt, rootAt } from "./tape.ts";
import { rotateView, type Lens } from "./camera.ts";
type Replica = { entity: Entity; ref: string; scope: boolean; local?: Entity };
function eye(v: Lens) {
  return pose(v.at, rotateView(v));
}
// Transform both endpoints before blending. Interpolating a world-space
// muzzle first cuts across the turn and pulls it into the camera.
export function firstPose(f: Span, a: JointPose, b?: JointPose) {
  const before = relative(eye(f.a.view), a);
  return P.compose(eye(f.view), b ? P.mix(before, relative(eye(f.b.view), b), f.mix) : before);
}
// Both recordings and network snapshots sample immutable transforms. No
// local simulation, authority, editor data or weapon events are replayed.
export class Playback {
  private puppets = new Map<Actor, Fitted>();
  private gear = new Map<string, Replica>();
  readonly sample: ReviewView = { actors: new Set(), props: new Map() };

  constructor(readonly room: Room) {}
  equipped?: JointPose;
  draw(frame: Span, data: Pick<Data, "channels">, own = true, predict = false) {
    this.drawActors(frame, data, own);
    this.sample.arms = undefined;
    const ch = predict && own && frame.a.player ? data.channels.get(frame.a.player) : undefined;
    if (ch) {
      const a = rootAt(ch, frame.a),
        b = rootAt(ch, frame.b);
      if (a) this.sample.arms = firstPose(frame, a, b);
    }
    this.drawGear(frame, predict);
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
  private drawGear(frame: Span, predict: boolean) {
    this.equipped = undefined;
    const s = this.room;

    const used = new Set<string>();
    for (const g of frame.a.gear) {
      const weapon = s.mod.shelf.weapons.get(g.ref);
      if (!weapon || !this.sample.actors.has(g.id)) continue;
      const scoped = g.scope && g.id === this.sample.player;
      let model = this.gear.get(g.id);
      if (!model || model.ref !== g.ref) {
        model?.local?.destroy();
        model?.entity.destroy();
        const entity = propEntity().setInterpolation(false);
        model = { ref: g.ref, entity, scope: false };
        this.gear.set(g.id, model);
        equip(
          entity,
          { ...weapon, shape: "box", size: [1, 1, 1], boundsOnly: true },
          { shine: 0.32 },
        );
      }
      const local = predict && g.id === this.sample.player && !scoped;
      if (local && !model.local) {
        model.local = propEntity().setInterpolation(false);
        equip(
          model.local,
          { ...weapon, shape: "box", size: [1, 1, 1], boundsOnly: true },
          { shine: 0.32 },
        );
        model.local.editComponent(C.MeshRenderer, (m) => (m.visibility = "main"));
      }
      if (!local && model.local) {
        model.local.destroy();
        model.local = undefined;
      }
      const mirrorOnly = local || scoped;
      if (mirrorOnly !== model.scope) {
        model.entity.editComponent(
          C.MeshRenderer,
          (m) => (m.visibility = mirrorOnly ? "camera" : "both"),
        );
        model.scope = mirrorOnly;
      }
      const next = frame.b.gear.find((q) => q.id === g.id && q.ref === g.ref);
      place(model.entity, next ? P.mix(g.at, next.at, frame.mix) : g.at);
      if (model.local) {
        this.equipped = firstPose(frame, g.at, next?.at);
        place(model.local, this.equipped);
      }
      used.add(g.id);
    }
    for (const [k, m] of this.gear)
      if (!used.has(k)) {
        m.local?.destroy();
        m.entity.destroy();
        this.gear.delete(k);
      }
  }
  resolve = (id: string, bone?: string): JointPose | undefined => {
    const f = this.room.actors.get(id)?.preview;
    return f ? (bone && f.world[bone]) || f.root : this.sample.props.get(id)?.root;
  };

  dispose() {
    for (const m of this.gear.values()) {
      m.local?.destroy();
      m.entity.destroy();
    }
    this.gear.clear();
    for (const o of this.room.actors.values()) o.preview = undefined;
    for (const p of this.room.props.values()) p.endReview();
    this.puppets.clear();
  }
}
