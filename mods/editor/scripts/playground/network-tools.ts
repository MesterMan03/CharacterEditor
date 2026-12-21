import type { Toolbox } from "./toolbox.ts";
import { port, remoteAddress } from "./protocol.ts";
import { type UI, type List, short, ink, mute, bar, cyan, accent } from "./ui.ts";

export function connectionTools(b: Toolbox, l: List) {
  const game = b.game,
    m = game.net,
    s = game.room,
    h = m.host;
  if (m.busy) {
    l.header(m.busy);
    l.button("Cancel", () => m.leave());
    return;
  }
  if (h) {
    const addr = h.server.listener?.address ?? "";
    l.header(h.lan ? "LAN server" : "This computer", 1 + game.party.seats.size + " / 4");
    l.note(
      h.lan
        ? "Share this computer’s LAN address and port " +
            addr.split(":").at(-1) +
            " with trusted players."
        : "Run Character Editor again. In the second Playground choose Join this PC.",
      ink,
      13,
    );
    l.note(h.lan ? "Listening on " + addr : "Join address   " + addr, cyan);
    for (const t of h.links.values()) {
      if (!t.hello || t.left) continue;
      const u = t.upload;
      const name = t.seat?.play.actor?.name ?? t.hello.name;
      l.header(
        short(name, 159, 13, true),
        t.seat ? "P" + t.seat.index : u ? "Joining…" : "Request",
      );
      if (!t.seat && !u) {
        l.note(t.hello.family + "   ·   " + Math.ceil(t.timeout) + " s");
        l.row([
          ["Accept", () => h.accept(t.peer.id), "go"],
          ["Decline", () => h.accept(t.peer.id, false), "danger"],
        ]);
      } else {
        if (u) l.note(u.job?.label ?? "Receiving character…");
        l.row([
          [
            "Find",
            t.actor
              ? () => {
                  s.choose(t.actor);
                  b.frame();
                }
              : null,
          ],
          ["Disconnect", () => h.remove(t), "danger"],
        ]);
      }
    }
    l.toggle("Allow guest building", h.tools, (v) => (h.tools = v));
    l.note(
      "Everyone gets their own view. Press P to take control of your character. The host runs the simulation.",
    );
    l.button(
      "Stop server",
      () =>
        b.dialogs.ask(
          "Stop hosting?",
          "Connected players will return to their own scenes.",
          "Stop server",
          () => m.leave(),
        ),
      "danger",
    );
    return;
  }
  if (m.problem) {
    l.note(m.problem, "#ffadaf", 14);
    if (m.mismatch.length) {
      for (const reason of m.mismatch) l.note(reason, ink, 12.5);
      l.note("Match the host’s mod names and versions, then retry. No files have been downloaded.");
      l.row([
        ["Installed mods", game.nav.mods],
        ["Retry", () => void m.join(m.target, m.address), "go"],
      ]);
      l.rule();
    }
  }
  l.header("Host this scene", "Up to 4 players");
  l.button("Host on this PC", () => void m.listen(), "accent", 36);
  l.button("Open to LAN", () =>
    b.dialogs.ask(
      "Open this scene to LAN?",
      "Listen on all network interfaces on UDP port " +
        port +
        ". Only accept players you trust. They will receive the characters in this scene.",
      "Open to LAN",
      () => void m.listen(true),
    ),
  );
  l.note(
    "Leave the host running. Open another copy of Character Editor here, or on another PC for LAN.",
  );
  l.rule();
  l.header("Join a server");
  const actors = [...s.actors.keys()];
  if (!actors.includes(m.target)) m.target = s.subject?.id ?? "";
  l.select(
    "Bring",
    actors,
    m.target,
    (v) => (m.target = v),
    (id) => s.actors.get(id)?.name ?? "Choose",
  );
  const canJoin = !!m.target && !s.shared;
  if (!canJoin)
    l.note(s.shared ? "End your current party before joining." : "Add a character first.");
  const connect = (route: string) => {
    const address = remoteAddress(route);
    void m.join(m.target, address);
  };
  l.button("Join this PC", canJoin ? () => connect("127.0.0.1:" + port) : null, "go", 36);
  l.button(
    "Join by address",
    canJoin
      ? () =>
          b.dialogs.name(
            "Join a server",
            m.address,
            "Connect",
            connect,
            "Enter the host's address, e.g. 192.168.1.20:" + port + ". Only join a host you trust.",
            128,
            /[^a-zA-Z0-9.\[\]:-]/g,
          )
      : null,
  );
  l.note(
    "Joining shares this character once accepted. Match the host’s mod packs. Your private scene stays here.",
  );
  l.note("The first connection remembers the host’s identity. Future connections check it.", mute);
}
export function invitations(b: Toolbox, ui: UI) {
  const m = b.game.net,
    h = m.host,
    p = h?.pending;
  if (!h || !p?.hello || b.game.party.pending?.waiting.has(b.game.room.authority.host)) return;
  const w = ui.w,
    mid = Math.min(ui.width - 202, (ui.width + (b.game.play.active ? 0 : b.width)) * 0.5),
    x = mid - 197;
  w.box(x, 123, 394, 80, bar, 12, 0, 0.98);
  w.box(x, 123, 394, 80, accent, 12, 1, 0.45);
  w.text(short(p.hello.name + " wants to join", 297, 15, true), x + 15, 144, 15, ink, true);
  w.text(Math.ceil(p.timeout) + " s", x + 376, 144, 12, mute, false, 1);
  ui.button(x + 12, 161, 182, 32, "Enter    ·    Accept", () => h.accept(p.peer.id), "go");
  ui.button(x + 199, 161, 182, 32, "Backspace    ·    Decline", () => h.accept(p.peer.id, false));
}
