# Desktop Playground tests

Run from the CharacterEditor project root with Bun and PowerShell. Use [the sibling engine build](../README.md#run-on-windows-x64) including the Windows player, JavaScriptCore runtime, launcher and wmod. The native runners default to `../Whatever/target/character-editor/debug`. Pass `-Bin` to choose another complete kit.

## Fast checks

```powershell
../Whatever/target/character-editor/debug/wmod.exe project bind-sdk .
bun ../Whatever/node_modules/typescript/bin/tsc --noEmit --pretty false
bun run format:check
bun native/playground-check.ts
bun native/motion-wire-check.ts
bun native/transfer-check.ts
```

The catalog test covers contribution validation, mounts, firing, authority and input leases. The motion test compares reconstructed samples with their originals and exercises timing under varied delivery conditions. The transfer test checks bounded progress, slow receivers, Unicode and bad receipts. Give it a saved character path as its final argument to exercise that file too.

## Native player

```powershell
./native/playground.ps1 -Case inventory -Validate
./native/playground.ps1 -Case arcade
./native/playground.ps1 -Case carries
```

The runner stages a separate project under `.local/split/<case>`, sets private storage, runs the player and prints the final report directory. Each case gets its own storage folder. Run a particular case once at a time because its staged project and logs are shared. Check the exit status, report, PNGs, stdout and stderr. An unavailable Steam redistributable in ordinary local fixtures is expected.

| Cases | What to check |
| --- | --- |
| `controls`, `hotbar`, `inventory` | Binding conflicts, focus changes, captured input, inventory swaps, saved slots, placement, Gravity Gun, force previews, desktop modes |
| `mounting`, `carries` | Private previews, contact distances, protected walking chains, guest consent in the party suite, move arrows, rings, undo and chained mounts |
| `arcade`, `midway` | Points, timing, deflection, guest controller claims, undo count during animation, owned cleanup and scoreboard expiry |
| `grips`, `eyes`, `distance`, `limbs`, `digits` | First-person and mirror views, eye seams from different angles, fur budgets, hand and foot articulation |
| `rockets`, `damage`, `belts`, `models`, `resizing` | Projectiles, recoil, limb recovery, controller movement, model collisions and transform undo |
| `party`, `takes`, `motion`, `bandwidth` | Controller seats, editing in place, recording, interpolation and update sizes |

A contact distance measures a joint target. It cannot certify that fur, tails, horns or accessories do not overlap. Review front and side captures, a moving pair, a mirror and a quick turn.

## Multiplayer

```powershell
./native/multiplayer.ps1 -Players 4
./native/multiplayer.ps1 -Players 4 -Character 'C:\path\to\local-character.json'
```

These start separate processes over local QUIC. The first guest can use the supplied local save. Check the visitor size, rejection of mismatched packs, guest view, scores, mount approval, appearance revision, build preview, shot cues, rocket jump and return to the private scene. Player logs and private profiles sit under `.local/split/multiplayer`. Keep test storage and personal saves out of packages and commits.

For Steam use a signed-in client and set `WHATEVER_STEAM_SDK_ZIP` or `STEAM_SDK_LOCATION` to an installed SDK. Run `./native/multiplayer.ps1 -Players 2 -Steam` with the stock test character. This checks private lobby creation, listen-only Steam Voice initialization, voice teardown on the local route, invitation review, the same-account warning and recovery over local QUIC. It cannot prove a game between two Steam identities.

For an internet acceptance test, run the same package on two accounts. Host an invite-only lobby, review the overlay invitation, confirm the guest at the host, then check independent first-person movement, an appearance change, a mount, a game and a clean leave. Repeat with a friends code. Verify that the session reports the Steam transport. See [hosting](playground.md#host-a-game).

For voice, use headphones. Approve capture on one machine, test local loopback and confirm the other machine hears nothing during the test. Possess a character as host, hold **N** and check both directions. Turn the camera, move past 3, 15 and 35 metres in the matching modes, move behind a wall, carry a speaker and check jaw motion. Try a mute, focus loss with open mic, editing and disconnect. With a third account, have two guests talk near each other while the host stands far away. Move one guest out of range and verify silence.

## Packaged Windows build

```powershell
./native/verify-build.ps1 -Build 'builds/Playground-PartyPack/Windows'
./native/verify-build.ps1 -Build 'builds/Playground-PartyPack/Windows' -CheckModelImport
```

Run with Steam open for the Steam package. The first test checks the manifest, libraries and launcher, then steps through the menu and Quick Connect. The second imports a loose GLB from a temporary copy. It leaves the export unchanged.
