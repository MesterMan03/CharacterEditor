import type { Prop, PropOptions } from "@mods/playground";
import type { Entity } from "@whatever-engine/api";
import { P, clamp, place, pose, turn, worldPoint, type Point3, type JointPose } from "./space.ts";
import { rotateView, type Lens } from "./camera.ts";
import { propEntity, equip } from "./shapes.ts";
import { number, key, vector, qualified } from "./rules.ts";
import type { Room } from "./room.ts";
import type { Entry } from "./content.ts";
import { placement, type Item, type BuildOptions } from "./fps-items.ts";
import type { Session } from "./session.ts";

export type Aim = {
  at: Point3;
  normal: Point3;
  yaw: number;
  surface: boolean;
  id?: string;
  own?: boolean;
};
// Replicas do not simulate the host's colliders. Share the actual ray contact
// so curved props, arbitrary meshes and moving surfaces preview consistently.
export function trace(s: Session, view: Lens, actor: string, peer: string) {
  const direction = P.rotate(rotateView(view), [0, 0, -1]);
  const hit = s.pick({ origin: view.at, direction }, 18, actor);
  const { at, normal, surface } = hit;
  const id = hit.object?.id;
  const aim: Aim = {
    at,
    normal,
    surface,
    yaw: Math.round(view.yaw / 15) * 15,
    id,
    own:
      id !== undefined &&
      hit.object?.kind === "prop" &&
      (peer === s.authority.host || s.authority.claims.get(id)?.owner === peer),
  };
  return { aim, direction, anchor: hit.anchor };
}
export type Contact = ReturnType<typeof trace>;
export function validAim(h: Aim) {
  return (
    h &&
    vector(h.at) &&
    vector(h.normal, 1.001) &&
    number(h.yaw, -1e9, 1e9) &&
    typeof h.surface === "boolean" &&
    (h.id === undefined || key(h.id)) &&
    (h.own === undefined || typeof h.own === "boolean")
  );
}
function offset(hit: Aim, o: BuildOptions, lift: number) {
  const at = P.plus(hit.at, hit.normal, lift + o.lift);
  if (o.snap) {
    // Snap only tangent axes so a raised platform never sinks into the grid.
    const major = hit.normal.map(Math.abs);
    const axis = major.indexOf(Math.max(...major));
    for (let j = 0; j < 3; j++) if (j !== axis) at[j] = Math.round(at[j] / o.snap) * o.snap;
  }
  return at;
}
export function planAt(hit: Aim, o: BuildOptions) {
  return { at: offset(hit, o, 0), yaw: (hit.yaw + o.yaw) % 360 };
}
export function propAt(d: Prop, hit: Aim, o: BuildOptions, guest: boolean) {
  const angles: Point3 = [o.pitch, (hit.yaw + o.yaw) % 360, o.roll];
  const n = P.rotate(P.inverse(P.euler(...angles)), hit.normal);
  const factor = clamp(
    o.scale,
    0.01 / Math.min(...d.size),
    (guest ? 16 : 100) / Math.max(...d.size),
  );
  const size = d.size.map((v) => clamp(v * factor, 0.01, guest ? 16 : 100)) as Point3;
  const lift = size.reduce((v, k, j) => v + Math.abs(n[j]) * k * 0.5, 0);
  const at = offset(hit, o, hit.surface ? lift + 0.015 : 0);
  const options: PropOptions = {
    size,
    fixed: o.fixed === "Default" ? undefined : o.fixed === "Fixed",
    color: o.paint ? o.color : undefined,
    ...(o.physics ? { bounce: o.bounce, friction: o.friction, gravity: o.gravity } : {}),
  };
  return { at, angles, options };
}
type Ghost = { entity: Entity; key: string; local: JointPose };
export class BuildPreview {
  private objects: Ghost[] = [];
  private count = 0;
  private object(s: Room, d: Entry<Prop>, root: JointPose, opts: PropOptions) {
    const dims = opts.size ?? d.size;
    const key = d.ref + "/" + dims.join() + "/" + s.mod.revision + "/" + (opts.color ?? "");
    let g = this.objects[this.count];
    if (!g || g.key !== key) {
      if (g) g.entity.destroy();
      const entity = propEntity(true);
      const local = equip(entity, d, { ghost: true, size: dims, color: opts.color });
      g = this.objects[this.count] = { entity, key, local };
    }
    this.count++;
    place(g.entity, pose(worldPoint(root, g.local.position), root.rotation, g.local.scale));
  }
  get visible() {
    return this.objects.length;
  }
  show(s: Room, item: Item | undefined, hit: Aim | undefined, o: BuildOptions, guest: boolean) {
    this.count = 0;
    const ref = item?.ref;
    if (ref && hit && placement(item)) {
      if (item!.op === "spawn") {
        const d = s.mod.shelf.props.get(ref);
        if (d) {
          const t = propAt(d, hit, o, guest);
          this.object(s, d, pose(t.at, P.euler(...t.angles)), t.options);
        }
      } else {
        const p = s.mod.shelf.blueprints.get(ref);
        if (p) {
          const t = planAt(hit, o);
          const root = pose(t.at, turn(t.yaw));
          for (const part of p.parts) {
            const d = s.mod.shelf.props.get(qualified(p.provider, part.prop));
            if (!d) continue;
            const rot = part.angles
              ? P.combine(root.rotation, P.euler(...part.angles))
              : root.rotation;
            this.object(s, d, pose(worldPoint(root, part.at), rot), part.options ?? {});
          }
        }
      }
    }
    while (this.objects.length > this.count) this.objects.pop()!.entity.destroy();
  }
  clear() {
    for (const g of this.objects) g.entity.destroy();
    this.objects = [];
    this.count = 0;
  }
}
