# Write a Playground mod

Open the [typed SDK](../mods/playground/scripts/sdk.ts) alongside [Popcorn](../mods/popcorn/scripts/client.ts) to see a complete game. A mod runs in its own Whatever script VM. It registers data and handles events. The host resolves IDs, validates commands and updates the simulation. The same mod can supply a freecam tool and an inventory item without patching the editor.

## A first item

Create `mods/bouncer/mod.toml`, add `"mods/bouncer"` to the project’s `mods` array and refresh the SDK bindings. In this example the mod has no additional assets.

```toml
[mod]
id = "bouncer"
name = "Pocket trampoline"
version = "0.1.0"
sides = ["client"]

[script]
client = "scripts/client.ts"

[dependencies]
playground = "^0.1.4"
```

Put this in `mods/bouncer/scripts/client.ts`.

```ts
import { registerItem } from "@mods/playground";

registerItem(
  {
    id: "pop",
    name: "Pocket trampoline",
    target: "surface",
    hint: "Click to pop things up. Right-click for a tiny hop.",
    item: { label: "Boing", secondary: "Tiny hop", color: "#7ce6b6" },
  },
  ({ event, dispatch }) => {
    if (event.kind !== "use") return;
    const { at, secondary } = event.hit;
    dispatch({ op: "blast", at, radius: 2.4, power: secondary ? 5 : 15 });
  },
);
```

Launch a scene and search **F4** for Pocket trampoline, or possess a character, press **I** and look in **Mods**. Put it in an empty slot. The primary action also works from freecam. Try both mouse buttons in first person. Place some loose objects to test falloff.

A local ID such as `pop` becomes `bouncer:pop`. Keep that ID stable when changing the display name. Inventory slots save item keys, such as `mod/bouncer:pop`. A preferred `item.slot` from 1 to 9 only affects initial layouts. Set `item: false` on a prop to keep its internal parts out of the first-person inventory. Freecam has a separate four-row tool layout.

## Choose a hook

| API | Use it for | Example |
| --- | --- | --- |
| `registerPack` | Publish a complete catalog of props, plans, weapons, stages, mounts, clips, settings and event subscriptions. Call it before registering individual helpers, since it replaces this provider’s catalog. | [Stunt Workshop](../mods/stunts/scripts/client.ts) |
| `registerTool` | Handle a click or a continuous freecam gesture. Set `continuous` for drag and release events. | [Mischief](../mods/mischief/scripts/client.ts) |
| `registerItem` | A single-click tool with optional alternate input and inventory presentation. | [Mischief](../mods/mischief/scripts/client.ts) |
| `registerBehavior` | Give a prop or actor a periodic action. Choose a target type and interval. | [Mischief](../mods/mischief/scripts/client.ts) |
| `onPlayground` | React to subscribed events, including impacts, marker crossings, shots and completed builds. | [Midway](../mods/midway/scripts/client.ts) |
| `registerActivity` | Start a timed game with owned parts, scoring and a visible rule. | [Disco Panic](../mods/disco/scripts/client.ts) |
| `onWeaponCue` | Play local effects for this pack’s weapons on both host and guests. | [Blasters](../mods/blasters/scripts/client.ts) |

Each script receives a snapshot. Mutating a snapshot by itself has no effect on the scene. Respond using `dispatch`. One response can contain up to 64 commands. Resolve targets by scene ID from the current view, since actors can change appearance and props can be removed between updates. Use metres, seconds, degrees and local +Z forward. Keep objects, functions and engine handles inside the VM. Only JSON values cross the message boundary.

## Script a round

1. Copy the [Popcorn folder](../mods/popcorn/mod.toml) to a fresh mod. Change the manifest ID, name and the matching `provider` in the script. Keep one activity per provider. Give the starter tool a unique name so players can find it.
2. Register the props first. The activity’s `plan.parts` rows have local keys and positions relative to the clicked point. The host sends a `built` event after placement. `object("goal")` looks up the current object using the actual stamped ID. Multiple uses of a plan create distinct objects.
3. Put ongoing state in `round.data`. Use `round.started`, `view.seconds` and `left` for deadlines so pauses and saved games work. `actors` contains controlled participants, with a single scene actor as the fallback. Score with `points(actor, delta)` and update the instruction with `hint(text)`. Keep it short enough to read while running.
4. Send physical actions through `send`. A guest retains their controller claim. World effects such as a pulse under a player interact with the simulation. A direct command to move someone else’s controlled actor is rejected. For a parry, compare the actual hit IDs from a shot or the blast distance on detonation. See [Bad Apple](../mods/dodge/scripts/client.ts).
5. Use `finish()` to end early. The SDK also ends the game at its deadline or when a required part vanishes. It checks IDs and prop types before removing its remaining parts. It shows the result for seven simulation seconds, then clears the timer subscription. Reusing the starter while playing cancels immediately.

Scene state lives under the provider ID. Use `set` for a JSON value, `count` for a numeric increment. Each provider has up to 128 keys. Keep each serialized value within 16,384 JS string units. A pack that needs occasional ticks can set `tickWhile` to a state key and set its value to null when idle. Avoid a command on every frame when a phase change is enough. On a tick or behavior update, moving, painting or freezing a prop by itself does not create an undo step. Placing a new machine still does.

## Multiplayer

Only the host starts a registered activity. All players see its shared objects and scores. The host sends up to six scalar readouts, including numeric progress bars. The rest of the script state stays on the host. A client cannot submit a path, executable function or arbitrary list of scene edits through the inventory.

To allow a regular item for visitors, opt in with `guest: true` and test with guest building both enabled and disabled. The host resolves the tool, target, settings and player identity. A mod runs with the host’s script privileges, so keep its allowed effects narrow. The first-person hit can include `actor`, `slot`, `secondary`, the target ID and a fitted contact. Never assume a target exists. In particular, freecam has no controlled actor.

Each participant installs their own mods. Increment the manifest version when changing gameplay or assets and use the same local model files on every machine. The join check compares metadata and enabled content. It does not retrieve missing mods or check the bytes of identically named files. Only install scripts you trust.

## More ways to extend it

- Export a selection with **Build → Plans → Export as mod data**. Use the resulting definition as a starting point for `blueprints`. Internal part keys keep links, wires and attached fields together when stamped.
- For a model, provide a provider-relative mesh and optionally a simpler collider. Fixed bodies support triangle collision and movable bodies use a convex hull. See [Model Box](../mods/modelbox/Models/How%20to%20import.txt).
- Mounts support two root pivots, independent roots, directions in each suit’s own frame, explicit local joint angles, elbow and knee poles, per-axis locks and optional hand grips. For hands, supply `along` and `palm` directions and a curl from 0 to 1. Locked rotation takes priority. The carrier’s legs remain reserved for locomotion. See the [eight presets](../mods/stunts/scripts/mounts.ts).
- Weapon grips specify the resting position, aimed position, roll, support palm angle and reload reach. Define the muzzle and support point on the model. Review the view in a mirror, in first person and from a second player.
- See [desktop tests](playground-tests.md) for running the native fixtures. Add a new pack to the fixture copy list in [fixture.ts](../native/fixture.ts) if a test needs it.
