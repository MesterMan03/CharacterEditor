import { Network } from "@whatever-engine/api";

// Invitations belong to the desktop process. Keep them through character
// selection, draft edits and scene changes, without joining behind the UI.
export class SteamAccess {
  status?: Network.SteamStatus;
  private refresh = 0;
  private checking = false;
  get invite() {
    return this.status?.invitation;
  }
  tick(dt: number) {
    this.refresh -= dt;
    if (this.checking || this.refresh > 0) return;
    this.checking = true;
    this.refresh = this.status && !this.status.available ? 15 : 1;
    Network.steamStatus()
      .then(
        (status) => {
          this.status = status;
        },
        () => {
          this.status = { available: false, online: false, overlay: false, invitation: null };
        },
      )
      .finally(() => {
        this.checking = false;
      });
  }
  dismiss() {
    const id = this.invite?.lobbyId;
    if (!this.status || !id) return;
    this.status = { ...this.status, invitation: null };
    Network.dismissSteamInvite(id).catch(() => {
      this.refresh = 0;
    });
  }
}
