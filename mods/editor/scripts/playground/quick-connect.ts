import { bodyTypes } from "../character/catalog.ts";
import { Dialogs, type Choice } from "./dialogs.ts";
import type { Picker } from "./menu.ts";
import { lobbyCode, steamRoute, routeLabel } from "./lobby-code.ts";
import { port, remoteAddress, messageOf } from "./protocol.ts";
import type { Preferences } from "./preferences.ts";
import type { SteamAccess } from "./steam.ts";
import { accent, bar, cyan, ink, mute, rose, short, icon, type UI } from "./ui.ts";
import { example, type Source } from "./wardrobe.ts";

type Destination = (character: Source, address: string) => void;
type Candidate = { name: string; detail: string; read: () => Source };
export class QuickConnect {
  readonly dialogs: Dialogs;
  private candidates: Candidate[] = [];
  selection?: Source;
  detail = "";
  address = "";
  code = "";
  problem = "";
  mismatch: string[] = [];
  private recent?: string;
  private resetScroll = false;
  constructor(
    prefs: Preferences,
    readonly picker: Picker,
    readonly steam: SteamAccess,
  ) {
    this.dialogs = new Dialogs(prefs, () => {});
  }
  begin(candidates: Candidate[]) {
    this.problem = "";
    this.mismatch = [];
    this.resetScroll = true;
    this.picker.refresh();
    this.candidates = candidates;
    if (!this.selection) {
      // A returning player can go straight back with their previous look.
      const first = candidates[0];
      if (first) this.select(first.read(), first.detail);
      else
        for (const [family, body] of bodyTypes) {
          const preset = body.examples?.[0];
          if (!preset) continue;
          this.select(example(family, preset), body.name + " example");
          break;
        }
    }
  }
  select(s: Source, detail: string) {
    this.selection = s;
    this.detail = detail;
    this.problem = "";
  }
  failed = (e: unknown) => {
    this.resetScroll = true;
    this.problem = messageOf(e);
  };
  close() {
    this.picker.cancel();
    this.dialogs.close();
  }
  private choose() {
    const items: Choice[] = this.candidates.map((c) => ({
      label: c.name,
      detail: c.detail,
      icon: "cast",
      group: "Recent",
      run: () => this.select(c.read(), c.detail),
    }));
    for (const file of this.picker.files)
      items.push({
        label: file.slice(0, -5),
        detail: "Saved character",
        icon: "open",
        group: "Saved",
        run: () => this.picker.load(file, (s) => this.select(s, "Saved character"), this.failed),
      });
    for (const [family, d] of bodyTypes)
      for (const preset of d.examples ?? [])
        items.push({
          label: preset.name,
          detail: d.name + " example",
          icon: "anatomy",
          group: "Examples",
          run: () => this.select(example(family, preset), d.name + " example"),
        });
    if (!items.length) {
      this.problem = "Create a character or enable a pack with examples.";
      return;
    }
    this.dialogs.choose("Bring a character", items, true);
  }
  draw(ui: UI, connect: Destination, close: () => void, mods: () => void) {
    if (this.dialogs.visible) {
      this.dialogs.draw(ui);
      return;
    }
    ui.modal();
    if (this.resetScroll) {
      ui.scroll("quick-connect");
      this.resetScroll = false;
    }
    const height = this.problem ? 590 : this.steam.invite || this.recent ? 506 : 462;
    const top = 360 - height / 2;
    const w = ui.w,
      x = ui.width * 0.5 - 244;
    w.box(0, 0, ui.width, 720, "#0a0813", 0, 0, 0.68);
    w.box(x, top, 488, height, bar, 18);
    w.box(x, top, 488, height, ink, 18, 1, 0.14);
    icon(w, "multiplayer", x + 43, top + 43, 27, cyan);
    w.text("Quick Connect", x + 72, top + 43, 25, ink, true);
    ui.symbol(x + 426, top + 23, 39, 39, "close", close, "Back to menu");
    const l = ui.list("quick-connect", x + 30, top + 79, 428, top + height - 21);
    const selection = this.selection;
    const join = (address: string) => {
      if (!selection || this.picker.opening) return;
      this.problem = "";
      this.mismatch = [];
      this.recent = address;
      try {
        connect(selection, address);
      } catch (e) {
        this.failed(e);
      }
    };
    const ready = !!selection && !this.picker.opening;
    l.header("Bring a character");
    const label = this.picker.opening ? "Opening…" : (selection?.name ?? "Choose a character");
    const y = l.space(68);
    if (l.visible) {
      const hot = ui.hit(l.x, y, l.width, 58, () => this.choose(), false, label);
      w.box(l.x, y, l.width, 58, hot ? "#4f4460" : "#343040", 10);
      icon(w, "cast", l.x + 26, y + 29, 21, accent);
      w.text(short(label, l.width - 145, 15, true), l.x + 51, y + 19, 15, ink, true);
      w.text(
        short(this.detail || "Saved files and examples", l.width - 145, 12),
        l.x + 51,
        y + 39,
        12,
        mute,
      );
      w.text("Change", l.right - 17, y + 29, 13, accent, true, 1);
    }
    const invite = this.steam.invite;
    const online = this.steam.status?.online;
    if (this.problem) {
      l.note(this.problem, rose, 13);
      for (const why of this.mismatch) l.note(why, ink);
      if (this.mismatch.length) l.button("Manage mods", mods);
    }
    if (this.recent && !invite) {
      const last = this.recent;
      l.button("Reconnect   ·   " + routeLabel(last), ready ? () => join(last) : null, "go", 34);
    }
    l.header(
      "Steam",
      online ? "Online" : this.steam.status ? "Offline" : "Checking…",
      online ? cyan : mute,
    );
    if (invite) {
      l.row(
        [
          [
            "Accept invite  ·  " + lobbyCode(invite.lobbyId),
            online && ready ? () => join(steamRoute(invite.lobbyId)) : null,
            "go",
          ],
          ["Dismiss", () => this.steam.dismiss()],
        ],
        35,
      );
    }
    l.button(
      "Join with a Steam code",
      online && ready
        ? () =>
            this.dialogs.name(
              "Join a Steam lobby",
              this.code,
              "Join",
              (value) => {
                const route = steamRoute(value);
                this.code = lobbyCode(route.slice(8));
                join(route);
              },
              "Enter a friend’s lobby code or full lobby ID.",
              24,
              /[^a-zA-Z0-9 -]/g,
            )
        : null,
      "accent",
      38,
    );
    if (!online) l.note("Sign in to Steam and launch the Steam build to play with friends.");
    l.header("Local network");
    l.row(
      [
        ["Join this PC", ready ? () => join("127.0.0.1:" + port) : null, "on"],
        [
          "Join by address",
          ready
            ? () =>
                this.dialogs.name(
                  "Join a LAN server",
                  this.address,
                  "Join",
                  (value) => {
                    this.address = remoteAddress(value);
                    join(this.address);
                  },
                  "Enter a host name or IP address, optionally with a port.",
                  128,
                  /[^a-zA-Z0-9.\[\]:-]/g,
                )
            : null,
          "on",
        ],
      ],
      38,
    );
    l.space(8);
    l.note(
      "Join only hosts you trust. Your character is shared after the host accepts. Match their mods and model files. Your own scene stays here.",
      mute,
      13,
    );
    l.finish();
  }
}
