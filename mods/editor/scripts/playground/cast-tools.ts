import type { Toolbox } from "./toolbox.ts";
import { cyan, honey, fmt, type List, short, accent } from "./ui.ts";
import type { Actor, Director } from "./actor.ts";
import { rename, field, subject, rowItem } from "./widgets.ts";
import { title } from "./motion.ts";
import { check } from "./rules.ts";
export function castTools(b: Toolbox) {
  const s = b.s;
  let tab = "Cast",
    run = false,
    stopDistance = 1.5;
  const follow = (a: Actor, g: Director) => {
    if (a.doll) s.recover(a);
    if (a.frozen) a.freeze(false);
    a.goal = g;
  };
  for (const [id, name, icon, hint] of [
    ["walk", "Walk to", "pin", "Click a destination · Shift to run"],
    ["follow", "Follow", "cast", "Click the character or prop to follow"],
    ["look", "Look at", "eye", "Click an object or a spot to look at"],
    ["patrol", "Patrol", "path", "Click to add waypoints · The route loops"],
  ] as const)
    b.add({
      page: "Cast",
      id,
      name,
      icon,
      hint,
      use: ({ hit, i }) => {
        const a = s.subject,
          target = hit.object;
        check(a, "Choose a character");
        check(!a.riding || id === "look", "Dismount before walking");
        if (id === "follow") check(target && target !== a, "Choose another object to follow");
        s.edit("direct " + a.name, () => {
          const g: Director = { mode: id, run: run || i.shift };
          if (id === "patrol") {
            const points = a.goal?.mode === "patrol" ? (a.goal.points ?? []) : [];
            check(points.length < 1024, "Waypoint limit reached");
            g.points = [...points, [...hit.at]];
            g.step = a.goal?.step ?? 0;
          } else if (id === "walk") g.at = [...hit.at];
          else if (target && a !== target) {
            g.target = target.id;
            if (id === "follow") g.distance = stopDistance;
          } else g.at = [...hit.at];
          follow(a, g);
        });
      },
    });
  b.add({
    page: "Cast",
    id: "possess",
    name: "Take control",
    icon: "target",
    hint: "Click a character to play in first person",
    use: ({ hit }) => {
      if (hit.object?.kind === "actor") b.game.play.take(hit.object);
    },
  });
  function director(l: List, a: Actor) {
    const g = a.goal;
    l.header("Director", g ? title(g.mode) : "Off");
    b.grid(l, ["walk", "patrol", "look", "follow", "select", "possess"], 2);
    l.note(b.active.hint, cyan);
    l.toggle("Run", g?.run ?? run, (v) => {
      run = v;
      if (g) s.edit("pace", () => (g.run = v));
    });
    l.slider(
      "Follow distance",
      g?.distance ?? stopDistance,
      0.25,
      8,
      0.05,
      (n) => {
        stopDistance = n;
        if (g?.mode === "follow") s.edit("follow distance", () => (g.distance = n));
      },
      " m",
    );
    if (g) {
      if (g.target) l.note("Target   ·   " + (s.objects.get(g.target)?.name ?? "Missing"));
      if (g.points?.length) {
        l.note(g.points.length + " waypoints   ·   heading to " + ((g.step ?? 0) + 1));
        l.button("Remove last waypoint", () =>
          s.edit("shorten path", () => {
            g.points!.pop();
            g.step = 0;
            if (!g.points!.length) a.goal = undefined;
          }),
        );
      }
    }
    l.row([
      ["Stop", g ? () => s.issue({ op: "direct", id: a.id, mode: "stop" }) : null],
      [
        "Stop all",
        () =>
          s.edit("stop cast", () => {
            for (const t of s.actors.values()) t.goal = undefined;
          }),
      ],
    ]);
    const mods = s.mod.shelf.behaviors;
    if (mods.size) {
      l.rule();
      l.header("Mod behavior");
      field(l, "Script", mods.get(a.behavior ?? "")?.name ?? "Off", () =>
        b.dialogs.choose("Behavior", [
          { label: "Off", run: () => s.edit("clear behavior", () => (a.behavior = undefined)) },
          ...[...mods.values()].map((m) => ({
            label: m.name,
            detail: m.description ?? m.provider,
            run: () => s.edit("behavior", () => (a.behavior = m.ref)),
          })),
        ]),
      );
    }
  }
  b.install({
    page: "Cast",
    draw: (l) => {
      const i = l.ui.input;
      l.row([
        ["Cast", () => (tab = "Cast"), tab === "Cast" ? "on" : ""],
        ["Direct", () => (tab = "Direct"), tab === "Direct" ? "on" : ""],
        ["Details", () => (tab = "Details"), tab === "Details" ? "on" : ""],
      ]);
      l.space(3);
      const a = s.subject;
      if (tab === "Cast") {
        l.header("In this scene", s.actors.size + " / 27");
        for (const o of s.actors.values()) {
          const rider = s.mounts.find(o.id),
            host = rider ? s.actors.get(rider.carrier)?.name : "";
          const caption =
            (s.possessed === o.id ? "First person" : host ? "With " + host : o.status) +
            "  ·  " +
            fmt(o.shape.height) +
            " m";
          rowItem(
            l,
            o.name,
            caption,
            () => s.choose(o.id, i.shift),
            o.riding ? "mount" : o.doll ? "pose" : "cast",
            s.selected === o.id || s.multi.has(o.id),
            s.possessed === o.id ? cyan : o.doll ? honey : accent,
            "Select " + o.name + " · Shift to add",
          );
        }
        l.button("+   Add character", b.game.nav.add, "", 31);
        l.button(
          b.game.net.host ? "Server open   ·   Manage" : "Multiplayer   ·   Host / Join",
          b.multiplayer!,
          b.game.net.host ? "go" : "on",
          31,
        );
      } else if (a) subject(l, s, b.dialogs);
      if (!a) return;
      if (tab === "Direct") {
        director(l, a);
        return;
      }
      const claim = s.authority.claims.get(a.id);
      if (tab === "Details") {
        l.header("Character", a.id);
        l.note("Owner   ·   " + claim?.owner + "     Revision   ·   " + (claim?.revision ?? 0));
        l.row([
          ["Rename", () => rename(b.dialogs, s, a)],
          ["Frame", () => b.frame(a)],
        ]);
        l.slider(
          "Body mass",
          a.mass,
          2,
          250,
          1,
          (v) => s.edit("body mass", () => a.setMass(v)),
          " kg",
        );
        l.slider(
          "Fur density",
          a.quality,
          0.1,
          2,
          0.05,
          (v) => s.edit("density", () => (a.quality = v)),
          "×",
        );
        l.toggle("Show character", a.visible, (v) =>
          s.edit("visibility", () => {
            a.visible = v;
            a.show(v);
          }),
        );
        l.toggle(
          "Allow others to control",
          !!claim?.public,
          (v) => {
            if (claim) claim.public = v;
          },
          "The current controller keeps control until release",
        );
        l.button("Move or rotate", () => b.arm("move", true));
        l.button(
          "Place on floor",
          a.riding
            ? null
            : () =>
                s.edit("place on floor", () =>
                  a.place([a.position[0], a.shape.ground + 0.02, a.position[2]]),
                ),
        );
        l.button(
          "Remove from scene",
          () =>
            b.dialogs.ask(
              "Remove " + a.name + "?",
              "This also releases their mounts and pins.",
              "Remove",
              () => s.issue({ op: "remove", id: a.id }),
            ),
          "danger",
        );
        return;
      }
      l.rule();
      l.header(
        short(a.name, 166, 13.5, true),
        a.riding ? "Mounted" : a.doll ? "Ragdoll" : "Selected",
      );
      l.button(
        "First person     " + i.label("possess"),
        () => b.game.play.take(a),
        "accent",
        35,
        "Walk, jump, kick, pick things up and use the number keys for blasters",
      );
      l.button(
        "Edit character     " + i.label("edit"),
        s.authority.canEdit(s.authority.host, a.id) ? () => b.game.nav.editActor(a.id) : null,
        "on",
        32,
        "Keep this session open while editing a private draft",
      );
      l.row([
        ["Frame", () => b.frame(a)],
        ["Duplicate", () => b.game.add(a.asset, a.name, i)],
        ["Rename", () => rename(b.dialogs, s, a)],
      ]);
      l.row([
        [
          a.doll ? "Recover" : "Ragdoll",
          () => s.issue({ op: a.doll ? "recover" : "ragdoll", id: a.id }),
        ],
        [
          a.frozen ? "Unfreeze" : "Freeze",
          () => s.issue({ op: "freeze", id: a.id, enabled: !a.frozen }),
        ],
        [
          "Move",
          () => {
            s.choose(a.id);
            b.arm("move", true);
          },
        ],
      ]);
      l.row([
        [
          "Pose",
          () => {
            s.choose(a.id);
            b.open("Pose");
          },
        ],
        [
          "Mount",
          () => {
            s.choose(a.id);
            b.open("Mount");
          },
        ],
        [
          "Animate",
          () => {
            s.choose(a.id);
            b.open("Motion");
          },
        ],
      ]);
      if (s.mounts.related(a.id).length)
        l.button("Release mounts     " + i.label("release"), () =>
          s.issue({ op: "unmount", id: a.id }),
        );
      if (s.prefs.values.hints)
        l.note(
          "Right drag to look. Use " +
            i.flyKeys +
            " to fly, " +
            i.label("down") +
            " / " +
            i.label("up") +
            " for height and " +
            i.label("sprint") +
            " to boost.",
        );
    },
    guide: (g) => {
      if (tab !== "Direct") return;
      const a = s.subject;
      const goal = a?.goal;
      if (!a || !goal) return;
      const path = goal.points;
      if (path) {
        for (let k = 0; k < Math.min(path.length, 100); k++) {
          const p = path[k];
          g.line(p, path[(k + 1) % path.length], cyan, 1.3);
          g.dot(p, k === goal.step ? honey : cyan);
          g.label(p, String(k + 1));
        }
      } else {
        const p = goal.target ? s.objects.get(goal.target)?.position : goal.at;
        if (p) {
          g.line(a.position, p, cyan);
          g.dot(p, cyan, 5);
        }
      }
    },
  });
}
