import type { RigLink } from "@mods/fur";
import type { Toolbox } from "./toolbox.ts";
import type { Actor } from "./actor.ts";
import type { List } from "./ui.ts";
import { sideChange, jointLabel } from "./skeleton.ts";
import {
  handSigns,
  footSigns,
  poseDigit,
  gesture,
  flexValues,
  type Gesture,
  type Flex,
} from "./digits.ts";
import { check } from "./rules.ts";
import { P } from "./space.ts";

const label = (l: RigLink) => {
  const d = l.digit!;
  return d.index ? d.kind[0].toUpperCase() + d.kind.slice(1) + " " + d.index : "Thumb";
};
export class DigitTools {
  owner = "handR";
  index = 1;
  mirror = false;
  get selected() {
    return (
      (this.index ? (this.owner.startsWith("foot") ? "toe" : "finger") + this.index : "thumb") +
      this.owner.slice(-1)
    );
  }
  choose(link: RigLink) {
    this.owner = link.owner;
    this.index = link.digit!.index;
  }
  draw(l: List, b: Toolbox, a: Actor, ready: (a: Actor) => void) {
    const s = b.s,
      f = a.fit,
      groups = f.digits.paws,
      owners = [...groups.keys()].sort().reverse();
    if (!owners.length) return l.note("This rig has no individual digits.");
    if (!groups.has(this.owner)) this.owner = owners[0];
    const m = a.motion.state,
      fingers = groups.get(this.owner)!;
    const foot = this.owner.startsWith("foot");
    const root = fingers.find((q) => q.digit!.index === this.index) ?? fingers[0];
    this.choose(root);
    const other = groups.get(sideChange(this.owner));
    const apply = (links: RigLink[], value?: Gesture | Flex) => {
      ready(a);
      const next = { ...m.pose };
      const targets = this.mirror && other ? [fingers, other] : [fingers];
      for (const row of targets) {
        const count = row.filter((r) => r.digit!.index).length;
        for (const link of row) {
          if (links !== fingers && !links.some((d) => d.digit!.index === link.digit!.index))
            continue;
          if (value)
            poseDigit(
              f,
              link,
              typeof value === "string" ? gesture(link.digit!, value, count) : value,
              next,
            );
          else {
            delete next[link.name];
            delete next[link.name + ".2"];
          }
        }
      }
      s.issue({ op: "pose", id: a.id, rotations: next, weight: m.poseWeight });
    };
    const closeUp = () => {
      const at = f.segment(root);
      b.game.party.free();
      s.cameras.focus(
        P.lerp(at.start, at.end, 0.5),
        Math.max(0.13, f.bones.get(this.owner)!.radius * 2.6),
        b.width,
      );
    };
    l.options(owners, this.owner, (k) => (this.owner = k), 2, jointLabel);
    if (other) l.toggle("Both " + (foot ? "feet" : "hands"), this.mirror, (v) => (this.mirror = v));
    l.row([
      ["Close-up", closeUp],
      ["Pick in scene", () => b.arm("pose-digit"), b.tool === "pose-digit" ? "on" : ""],
    ]);
    l.header(foot ? "Toe poses" : "Hand signs");
    const signs: readonly Gesture[] = foot ? footSigns : handSigns;
    l.options<Gesture | "">(
      signs,
      "",
      (v) => {
        if (v) apply(fingers, v);
      },
      foot ? 2 : 3,
    );
    const current = flexValues(f, root, m.pose);
    l.select("Digit", fingers, root, (v) => this.choose(v), label);
    const edit = (k: keyof Flex, title: string, min: number, max: number) =>
      l.slider(title, current[k], min, max, 1, (t) => apply([root], { ...current, [k]: t }), "°");
    edit("base", "Curl", -80, 105);
    edit("tip", "Tip bend", -80, 105);
    edit("spread", "Spread", -65, 65);
    l.row([
      ["Release digit", () => apply([root])],
      ["Release " + (foot ? "foot" : "hand"), () => apply(fingers)],
    ]);
    l.note("Bend gives both links full rotation. Release to let actions pose them again.");
  }
  pick(link?: RigLink) {
    check(link?.digit, "Pick a finger or toe");
    this.choose(link);
  }
}
