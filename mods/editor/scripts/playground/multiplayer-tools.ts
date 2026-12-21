import type { Toolbox } from "./toolbox.ts";
import { type List, mute, accent } from "./ui.ts";
import { padNames, type PadAction } from "./padmap.ts";
import { connectionTools } from "./network-tools.ts";

export function multiplayerTools(b: Toolbox) {
  const s = b.s,
    g = b.game;
  let controllers = false;
  b.multiplayer = () => {
    b.open("Multiplayer");
    controllers = false;
  };
  b.party = () => {
    b.open("Multiplayer");
    controllers = true;
  };
  b.additional.add(() => [
    {
      label: "Host or join a game",
      detail: "Steam friends, LAN or a second window",
      icon: "multiplayer",
      run: b.multiplayer!,
    },
    {
      label: "Local party",
      detail: "Gamepads, guests and shared camera",
      icon: "cast",
      run: b.party!,
    },
  ]);
  function party(l: List) {
    l.row([
      ["Host / Join", () => (controllers = false), !controllers ? "on" : ""],
      ["Controllers", () => (controllers = true), controllers ? "on" : ""],
    ]);
    if (!controllers) return connectionTools(b, l);
    const p = g.party,
      prefs = s.prefs,
      v = prefs.values;
    l.header("Local party", 1 + p.seats.size + " / 4");
    l.note("Keep the keyboard and mouse for P1. Invite up to three friends on controllers.");
    l.button(
      p.open ? "Stop accepting players" : "Invite players",
      () => (p.open = !p.open),
      p.open ? "on" : "accent",
      34,
    );
    const pads = l.ui.input.pads.length;
    l.note(
      (pads
        ? pads + " controller" + (pads > 1 ? "s" : "") + " connected. "
        : "No controller detected. ") +
        (p.open
          ? "Press Start to join. Press Back to leave."
          : "Open invitations to let a controller join."),
    );
    if (p.open) {
      const free = p.available();
      const names = ["", ...free.map((a) => a.id)];
      if (!names.includes(p.prefer)) p.prefer = "";
      l.select(
        "Next player",
        names,
        p.prefer,
        (k) => (p.prefer = k),
        (k) => s.actors.get(k)?.name ?? "Auto",
      );
      l.note("Auto keeps a character free for P1 and makes a copy when needed.");
    }
    for (const seat of p.seats.values()) {
      if (!seat.device) continue;
      const a = seat.play.actor!;
      l.header("P" + seat.index + "   ·   " + a.name);
      l.row([
        [
          "Find",
          () => {
            s.choose(a.id);
            b.frame(a);
          },
        ],
        ["Inventory", () => g.inventory.show(seat.play.belt)],
        ["Disconnect", () => p.leave(seat.peer)],
      ]);
    }
    if (p.pending) l.button("Cancel mount request", () => (p.pending = undefined));
    l.header("View");
    l.toggle("Frame the group", p.group, (k) => (p.group = k));
    if (p.group) l.toggle("Keep group view while playing", p.together, (k) => (p.together = k));
    l.toggle("Player labels & aim", p.labels, (k) => (p.labels = k));
    l.note(
      "While the keyboard player is in first person, enable group view while playing to show everyone. Placed cameras override group framing.",
    );
    l.header("Controller");
    l.button("Change controller bindings", g.nav.gamepad);
    const label = (k: PadAction) => padNames[prefs.padKeys[k]];
    l.slider(
      "Look speed",
      v.padLook,
      30,
      450,
      5,
      (k) => {
        v.padLook = k;
        prefs.changed();
      },
      "°/s",
    );
    l.slider("Stick deadzone", v.deadzone, 0.05, 0.48, 0.01, (k) => {
      v.deadzone = k;
      prefs.changed();
    });
    l.toggle("Invert Y", v.padInvert, (k) => {
      v.padInvert = k;
      prefs.changed();
    });
    for (const [name, keys] of [
      ["Move / look", "Left / right stick"],
      ["Sprint / crouch", label("sprint") + " or " + label("boost") + " / " + label("crouch")],
      ["Jump / use", label("jump") + " / " + label("use")],
      ["Fire or throw / aim", label("fire") + " / " + label("aim")],
      ["Punch / kick", label("punch") + " / " + label("kick")],
      ["Reload", label("reload")],
      ["Change weapon", label("previous") + " / " + label("next")],
      ["Ragdoll / stand", label("ragdoll")],
      ["Leave mount", label("release")],
      ["Approve / decline", "Y  /  B"],
      ["Join / leave", "Start  /  Back"],
    ]) {
      if (l.visible) {
        l.w.text(name, l.x + 1, l.y + 11.5, 12.5, mute);
        l.w.text(keys, l.right - 1, l.y + 11.5, 12.5, accent, true, 1);
      }
      l.space(24);
    }
    if ([...p.seats.values()].some((t) => t.device))
      l.button("End controller party", () => {
        p.open = false;
        for (const seat of p.seats.values()) if (seat.device) p.leave(seat.peer);
      });
  }

  b.install({
    page: "Multiplayer",
    draw: party,
    enter: () => {
      controllers = false;
    },
  });
}
