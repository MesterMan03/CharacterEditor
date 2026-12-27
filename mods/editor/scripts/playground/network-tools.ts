import { lobbyCode, steamRoute, steamAddress } from "./lobby-code.ts";
import type { Toolbox } from "./toolbox.ts";
import { port, remoteAddress } from "./protocol.ts";
import { type UI, type List, short, ink, mute, bar, cyan, accent } from "./ui.ts";

export function connectionTools(b: Toolbox, l: List) {
  const game = b.game,
    m = game.net,
    s = game.room,
    h = m.host,
    steam = game.nav.steam,
    status = steam.status;
  if (m.busy) {
    l.header(m.busy);
    l.button("Cancel", () => m.leave());
    return;
  }
  if (h) {
    const addr = h.server.listener?.address ?? "";
    const lobby = h.server.listener?.lobbyId;
    if (lobby) {
      const privateRoom = h.server.listener?.visibility === "private";
      l.header(privateRoom ? "Invite only" : "Steam friends", 1 + game.party.seats.size + " / 4");
      if (!privateRoom) {
        l.note("Lobby code", mute);
        l.note(lobbyCode(lobby), cyan, 23);
        l.note(
          "Share this code with Steam friends. They can enter it in Quick Connect on the main menu.",
        );
      }
      l.button("Invite via Steam", status?.overlay ? () => m.invite() : null, "accent", 35);
      if (!status?.overlay)
        l.note(
          privateRoom
            ? "The Steam overlay is off. Reopen this scene for friends to let them join with a code."
            : "Steam overlay off. Your friends can still join by code.",
        );
      if (m.problem) l.note(m.problem, "#ffadaf", 13);
      m.voice.settings(l);
      l.rule();
    } else {
      l.header(h.lan ? "LAN server" : "This computer", 1 + game.party.seats.size + " / 4");
      l.note(
        h.lan
          ? "Share this computer’s LAN address and port " +
              addr.split(":").at(-1) +
              " with trusted players."
          : "Run Character Editor again. Choose Quick Connect → Join this PC on the main menu.",
        ink,
        13,
      );
      l.note(h.lan ? "Listening on " + addr : "Join address   " + addr, cyan);
    }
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
        if (u)
          l.note(
            u.job?.label ?? "Receiving character · " + Math.floor(u.data.progress * 100) + "%",
          );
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
  if (!m.modeChosen && status) m.mode = status.online ? "Steam" : "Local";
  const setMode = (mode: "Steam" | "Local") => {
    m.mode = mode;
    m.modeChosen = true;
  };
  l.row([
    ["Steam", () => setMode("Steam"), m.mode === "Steam" ? "on" : ""],
    ["This PC / LAN", () => setMode("Local"), m.mode === "Local" ? "on" : ""],
  ]);
  const actors = [...s.actors.keys()];
  if (!actors.includes(m.target)) m.target = s.subject?.id ?? "";
  const bring = () =>
    l.select(
      "Bring",
      actors,
      m.target,
      (v) => (m.target = v),
      (id) => s.actors.get(id)?.name ?? "Choose",
    );
  const canJoin = !!m.target && !s.shared;
  const explain = () => {
    if (!canJoin)
      l.note(s.shared ? "End your current party before joining." : "Add a character first.");
  };
  if (m.mode === "Steam") {
    if (!status?.online) {
      l.header("Steam", !status ? "Checking…" : status.available ? "Offline" : "Unavailable");
      l.note(
        !status
          ? "Checking for a signed-in Steam client…"
          : status.available
            ? "Connect Steam to the internet to play with friends."
            : "Sign in to Steam, then restart the Steam build of Character Editor. Local and LAN sessions work offline.",
        ink,
        13,
      );
      l.button("This PC / LAN", () => setMode("Local"), "on");
      return;
    }
    const invite = steam.invite;
    const join = (id: string) => {
      const route = steamRoute(id);
      m.steamCode = lobbyCode(route.slice(8));
      void m.join(m.target, route);
    };
    if (invite) {
      l.header("Steam invitation", lobbyCode(invite.lobbyId));
      bring();
      explain();
      l.row(
        [
          ["Join lobby", canJoin ? () => join(invite.lobbyId) : null, "go"],
          ["Dismiss", () => steam.dismiss()],
        ],
        35,
      );
      l.note("The host checks your mods and approves your character before it is shared.");
      l.rule();
    }
    l.header("Host this scene", "Up to 4 players");
    const privateRoom = m.visibility === "private" && status.overlay;
    if (status.overlay)
      l.row([
        ["Invite only", () => (m.visibility = "private"), privateRoom ? "on" : ""],
        ["Friends", () => (m.visibility = "friends"), !privateRoom ? "on" : ""],
      ]);
    l.button(
      privateRoom ? "Host invite-only lobby" : "Host for Steam friends",
      () => void m.listen(false, port, privateRoom ? "private" : "friends"),
      "accent",
      36,
    );
    l.note(
      privateRoom
        ? "Use the overlay to invite friends. You approve each character."
        : (status.overlay ? "" : "Overlay off. ") +
            "Friends can join with a code. You approve each character.",
    );
    l.rule();
    l.header("Join a friend");
    if (!invite) {
      bring();
      explain();
    }
    l.button(
      "Enter Steam code",
      canJoin
        ? () =>
            b.dialogs.name(
              "Join a Steam lobby",
              m.steamCode,
              "Connect",
              join,
              "Enter a lobby code or Steam lobby ID.",
              24,
              /[^a-zA-Z0-9 -]/g,
            )
        : null,
      "go",
      35,
    );
    l.note(
      "Both players should open this build before accepting an invitation. Joining shares your selected character after approval.",
    );
    l.note("Steam test app   ·   Spacewar 480", mute);
    return;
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
    "Leave this window running. Players can use Quick Connect from the main menu of another copy.",
  );
  l.rule();
  l.header("Join a server");
  bring();
  explain();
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
            steamAddress(m.address) ? "" : m.address,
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
  const steam = b.game.nav.steam;
  if (
    !m.active &&
    steam.invite &&
    !b.game.play.active &&
    !b.flying &&
    !b.dialogs.visible &&
    b.page !== "Play"
  ) {
    const x = ui.width - 270;
    ui.w.box(x, 118, 253, 80, bar, 12, 0, 0.98);
    ui.w.text("Steam invitation", x + 13, 138, 14, ink, true);
    ui.button(
      x + 12,
      154,
      125,
      32,
      "Review",
      () => {
        m.mode = "Steam";
        m.modeChosen = true;
        b.multiplayer?.();
      },
      "go",
    );
    ui.button(x + 144, 154, 97, 32, "Dismiss", () => steam.dismiss());
    return;
  }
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
