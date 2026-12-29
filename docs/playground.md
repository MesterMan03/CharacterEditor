# Playground

## Try a shooting gallery

1. Open **Playground** from the main menu. Pick a character from **Examples**. You can also use a saved project, keep the current menu performer or start a new character in the editor.
2. Press **F4**, type **Tin can alley**, and press **Enter**. Aim at the floor a few metres away. Hold **Shift** and scroll to turn the plan. Click once to place it. **Esc** puts the placement tool away.
3. Select your character and press **P**. Press **1** to draw the Zip pistol and click to shoot. Knock over a target and watch the score. **R** reloads. **0** puts the gun away. **Esc** returns to the sandbox.
4. Add another actor with **+ Character** or select one and press **Ctrl+D**. Try **F4 → Shoulder ride**, inspect the preview, then click **Mount**. Take control of the carrier to walk around. **X** releases the mount.
5. Press **F8** to review recent action. Try a new camera angle, then press **Esc**. Use **Ctrl+S** with the pointer free to save your scene.

These examples use the included Midway, Stunt Workshop and blaster packs. Check **Mods** on the main menu if a tool is missing. Play solo, use one window per person with **Multiplayer → Host / Join**, or share a camera with **Multiplayer → Controllers**.

## Start a party game

In first person the host presses **I**, clicks one of the nine slots, and chooses the game in **Mods**. Close the inventory. Click a clear spot on the floor, then switch to an item you want to use. In freecam the host can search for the game with **F4** and place it with a click. In either view, use the same game tool again to end a round early. A finished scoreboard clears after seven seconds of simulation time.

| Game | How to score |
| --- | --- |
| **Bad Apple** | A homing apple chases the leader for a minute. Switch to a blaster. Shoot the apple to send it after someone else. Survival earns one per second. A parry adds two and a collision costs five. In solo play it comes right back. |
| **Popcorn** | Get onto the yellow pad before the countdown hits zero. Everyone on the pad scores and gets launched. Race to its new location. The last three launches earn double. Leave about five metres clear around the start. |
| **Disco Panic** | Travel at least two metres from where you began each green beat. Stop on amber. Hold still on red to earn two points. Moving over 21 cm horizontally costs a point and triggers a burst underneath you. |

All three are separate script mods. The clock follows pause and slow motion. Connected players see the same scores. In a scene with no one in control the first actor participates. Take control of a character to play alongside guests. The host can run several games at once. The HUD has room for six readings, so two simultaneous games can fill it.

## Join from the main menu

Open **Quick Connect** or press **J**. The character card shows who you will bring. Click **Change** to search your current project, current scene, menu performer, saved characters and installed examples. Press **Enter** to take the highlighted choice. A lobby invitation opens the same screen for review.

| Where is the host? | What to do |
| --- | --- |
| A second window on this PC | Select **Join this PC**. Use this mode for two copies on one Steam account. |
| A computer on your trusted LAN | Select **Join by address**. Enter the computer's LAN IP or name. The default UDP port is 41780. |
| Steam friends lobby | Run the same Steam build on separate Steam accounts. Select **Join with a Steam code** and type the code or the full lobby ID. |
| Private Steam invitation | With both copies running, accept the overlay invitation, review the character and choose **Accept invite**. |

**Reconnect** remembers the last destination until you quit. Your solo scene stays separate. Leaving a quick visit returns you to the title screen, where **Continue** resumes your own scene. If you joined from a scene's Multiplayer panel, leaving brings you back there directly.

### Host a game

1. Open a Playground scene. Choose **Multiplayer → Host / Join** or press **F4** and search for **Host or join a game**.
2. On **This PC / LAN**, select **Host on this PC** for loopback or **Open to LAN** to accept connections on your network. Share your computer's LAN IP with trusted players. A wildcard listen address such as `0.0.0.0` is not a join address.
3. On **Steam**, choose **Invite only** and **Invite via Steam** for private play. Choose **Friends** and share the displayed code if you want Steam friends to join without the overlay. Launch the Steam build with Steam running. This preview uses [Spacewar 480](https://partner.steamgames.com/doc/sdk/api/example) while the project awaits its own App ID.
4. **Enter** approves a request and **Backspace** declines. The scene supports a host and up to three guests, including any local controller slots. The host can turn guest building off or remove a player. Keep the host running throughout the session.
5. The host simulates collisions, weapons, locomotion, mounts and other shared actions. A guest controls a separate first-person camera. **P** or **V** switches to a private freecam. **B** places a private camera, **C** cycles and **G** goes back to freecam. Open the guest menu with **Esc** or **Tab** for tools, mounting and session controls.

The game checks installed mod IDs, names, versions and enabled packs before asking to join. Resolve a mismatch on the reported machine, then retry. Match the contents and names of custom model files manually. The check compares metadata and the asset catalog. It cannot verify that two files with the same name have identical contents. No mod is downloaded or installed by a connection.

Only join hosts you trust. Once the host approves, your editable character data goes to the host and the session's other players so they can build the same appearance. Large transfers show progress. Each side limits the number of unacknowledged chunks. Keep a separate save of characters and scenes that matter to you.

### Steam proximity voice

Use matching builds of Whatever 0.19.1 or later and separate Steam accounts. The microphone starts off in every lobby. Voice controls appear under **Multiplayer → Host / Join** for hosts and **Esc → Session** for guests. This PC, LAN, single-player and local controllers have no voice channel.

1. Choose **Enable microphone** and approve the native prompt. Use headphones for **Test microphone**. The five-second test plays back locally and suspends transmission.
2. Hosts press **P** to control a character. Hold **N** to speak, or choose **Open mic**. Rebind push-to-talk in **F6 → Controls → First person**. Leaving the lobby clears microphone approval. Switching away from the game stops capture.
3. Choose **Whisper** (3 m), **Normal** (15 m) or **Shout** (35 m). The sound fades beyond 2 m. Voices follow heads, pan with the camera and sound muffled behind obstacles. Moving the guest freecam leaves the listener with the character.
4. Use **Voice volume**, individual sliders and mute toggles to adjust what you hear. Speaking indicators and jaw movement follow speech levels. The game keeps voice audio out of scene saves and recorded takes.

Only join hosts you trust. Guest audio goes through the host even when the host's character is outside hearing range. The host checks character assignments and distance before forwarding to other guests. Switching off voice chat locally still allows the host to relay guest conversations.

## Find and change controls

Use **Settings → Controls** on the main menu, **Controls** in the scene header, or **F6** while playing. Choose a group, click an action, then press a new key. The panel flags reserved keys and offers a swap for conflicting bindings. **Esc** cancels capture. The list below uses the defaults. Older settings with conflicting bindings are repaired at load time.

| Context | Controls |
| --- | --- |
| Sandbox | **Tab** toggles the sidebar. The small panel button brings it back. Hold **Z** for the tool wheel. **F4** searches tools, panels, props, presets, plans and objects. |
| Quick tools | **1–9** and **0** select ten slots. Shift-click or use **Ctrl+number** to assign one. **[** and **]** change rows, **U** unfolds all four and **Esc** returns to Select. |
| Selection | Click an object, Shift-click to extend the group, **F** to frame, **Delete** to remove. **Ctrl+A** selects all and **Ctrl+D** duplicates. |
| Scene files | **Ctrl+S** saves, **Ctrl+Shift+S** saves a copy, **Ctrl+O** opens. **Ctrl+Z** undoes and **Ctrl+Y** redoes. |
| Camera | Right drag to look. Middle drag to pan. **V** toggles captured flight. **WASD** moves, **Q/E** lowers or raises, **Shift** speeds up, **Ctrl** slows down in flight. **G** returns to freecam. |
| Clock | **T** pauses, **.** advances a tick, **Y** toggles slow motion. **World** also sets speed and gravity. |
| Capture | **B** places a camera. **C** cycles views, **Shift+C** goes back. **H** hides the interface and **F9** captures a PNG. **F7** records and **F8** reviews. |
| Character | **P** takes or releases control, **F5** edits, **L** toggles ragdoll, **X** releases a mount. |

Scene shortcuts work with the pointer free. During first-person play, **Ctrl+S** crouches and walks backward. You can open **F6** without giving up the character. Scroll to the bottom of **First person** to swap mouse buttons. The engine reserves some function keys. The number row selects slots. Losing focus preserves your first-person seat or free flight. **Settings → Display** switches between Windowed and Borderless.

## First person

Move with **WASD**, aim with the mouse, hold **Shift** to run or **Ctrl** to crouch. **Space** jumps. With empty hands, click to punch and right-click to kick. **J** and **K** also work. Use **E** to operate a nearby switch or wired device.

### Inventory and building

Press **I**, pick a slot at the bottom, and click an item to assign it. Selecting an item already on the bar swaps the two slots. Search by name, or browse weapons, tools, props, plans, mods and emotes. Press **I** again or **Done** to return. **1–9** select your saved slots. **0** gives you empty hands. A missing pack leaves its slot available for reassignment.

- The **Gravity Gun** starts in slot **8**. Click a loose prop or a ragdoll to grab it. Click again to launch, or right-click to drop it.
- Select a prop or a plan. The preview shows the intended placement. Right-click turns it and left-click places it. Set turn, lift and grid snap in the inventory. Single props also have scale, tilt, roll, fixed or loose, paint, bounce, friction and gravity settings. Try the **Duplicate**, **Enlarge**, **Shrink**, **Freeze**, **Rotate**, **Paint** and **Remove** items.
- Guests can place up to 96 props each when building is allowed. The host checks ownership, range, the preview hit, dimensions and settings. Some tools only run for the host. A moving target may leave your reach before a click arrives.

**Settings → Camera → Show limbs** defaults to **Always**. **During actions** shows the moving hand or foot, and **Hidden** clears the view. Fur follows the fitted skin. A mirror sees the whole character. Try placing one with slot **A7**. Adjust head movement, sensitivity, field of view and inversion in **Settings → Camera**.

### Blasters

**Play → Blasters** equips either the selected character or the freecam tool. During first-person play use the number row. Right-click aims. The pack supplies the definitions, shapes, sound and tuning. The simulation computes the hit.

| Default slot | Blaster | Hits on one limb |
| --- | --- | --- |
| 1 | Zip pistol | 3 |
| 2 | Soda sprayer | 4 |
| 3 | Confetti cannon | 2 |
| 4 | Stargazer | 2 |
| 5 | Skip shot | 3 |
| 6 | Backdraft | 2 |
| 7 | Rocket launcher | 1 direct hit |

**Rocket jumping** works with or without a running start. Fire at your feet for height. For distance, aim down behind you. Each shot pushes you back immediately, and the blast adds a second impulse when the rocket hits. You can spend all three rounds before reloading. The launcher on hotbar **D7** fires from freecam without moving the camera. **D0** places a ball.

Repeated hits temporarily release the affected limb to physics. A spread or a bounce counts at most once per limb per shot. The other limbs can still follow the motion and IK. A disabled firing arm cannot shoot. Losing both legs sends the character into a full ragdoll. Repeated head and torso hits build up to a temporary knockdown. The character gets back up automatically.

Use **Clear damage & get up** for an immediate reset. Disable **Character damage** to keep the forces without limb lockout or knockdowns. **Affect characters** controls whether the blasters push other players. Change recovery time, knockback or ammunition under **Play → Blasters**.

## Edit someone in the scene

In the character editor **F5** sends a copy of the current draft. In Playground **F5** opens the selected or controlled character in a private workbench. The sandbox UI and scene are hidden while you edit. Apply with **F5** or use **Cancel edit** to leave the character as it was.

The workbench rebuilds that character's appearance. A successful swap keeps the actor ID and updates its revision. Identical copies can share the original baked suit. They keep separate poses, limbs and physics. Changing one leaves the others alone. A shared scene keeps simulating while the workbench is open. If someone else controls a character, they must release it before the keyboard player can edit it.

You can save an editable character project separately. A Playground scene stores the recipes it needs for its cast. Leaving a session and opening the original project does not import in-scene edits back into that project.

## Mounting

**Carrier** is the character being mounted. **Rider** is the character being carried. The carrier's leg chains stay available for walking. The rider's legs can participate in locks.

1. Choose two characters in **Mounting → Pair**. Start with **Piggyback**, **Shoulder ride**, **Cradle carry**, **Hold hands** or a new custom position. **Swap** changes roles.
2. Use **Preview** and **Frame**. Preview rigs are separate from the live poses. **Show both skeletons** helps with wide coats and obscured hands.
3. In **Root** choose **Move**. Drag an arrow to move along one axis or the centre to move in the view plane. Hold **Shift** on the centre to adjust depth. **Rotate** gives you rings. Hold **Ctrl** for snapping. Draft **Undo** reverses the entire drag. Choose whether offsets scale with height and whether to inherit pivot rotation. Enable **Both walk independently** for a handhold where the two roots can move separately.
4. In **Locks** choose the two attachment points. Joint, bone and surface picking let you put a hand on a shoulder or move a contact along a forearm. Drag **Move contact** or **Rotate contact** in the preview to clear the fur. Rotation engages rotation locks. For a hand with free rotation choose **Over**, **Under** or **Side** in **Points** and adjust **Finger curl**. Inspect the colored links from the side as well as the front.
5. In **Axes**, choose which position and rotation axes to constrain. Leave rotation free for a sliding grip. Use **Force** to change influence, slack, damping, priority and break behavior. **Poles** guide elbows and knees. Start with one or two locks before adding more. An unreachable target or conflicting rotation can leave an error even at full strength.
6. In **Pose** set bends for each side. Preview again, then **Mount** or **Apply edits**. Save positions you want to reuse. Try mirroring the full position for the opposite side.

Multiple pairs can form a chain. A cycle or conflicting rider assignment is rejected. For a party, each other participant must approve the request. A rejection, timeout, changed revision or disconnected participant invalidates it. Release with **X**, D-pad up, or the mount panel.

## Local party

Open **Multiplayer → Controllers** or search **Local party**. Click **Invite players**. P1 uses the keyboard and mouse. Up to three gamepads can join with **Start**. Choose a character for the next player or use Auto. Auto reserves a character for the keyboard and adds copies as needed.

Use **Frame the group** to follow the cast. Enable **Keep group view while playing** if you want to see everyone while P1 controls a character. A placed camera is useful for a fixed arena. Return to **Party view** in the view picker. Once everyone has joined you can stop accepting new players without removing the current guests.

| Gamepad | Action |
| --- | --- |
| Left and right sticks | Move and look |
| LB or left stick click, B, A | Sprint, crouch, jump |
| X, RT, LT, Y | Interact, primary action, alternate action or aim, reload |
| Right stick click, RB | Punch, kick |
| D-pad left and right | Cycle quick slots and empty hands |
| D-pad down and up | Ragdoll or stand, release mount |
| Y or B during a mount request | Accept or decline |
| Start, Back | Join, leave |

Change the shared gamepad layout under **F6 → Gamepad**. Click an action, press a button on a controller or select one in the list, then confirm the swap. Start, Back, stick movement and the two approval buttons during a mount request are fixed. Look speed, stick deadzone and inversion appear below the bindings.

A controller leaving releases the character and related mounts. It keeps the character in the scene. The local host can end the party from the same panel. Undo, checkpoint restore and automatic saves are limited to solo sessions. Save manually before ending a shared scene.

## Move, rotate and scale props

Select a prop and open **Build → Edit**. Use row **B** with **1** to move, **2** to rotate or **3** to scale. Drag a coloured rotation ring for a single axis. **World** follows the stage. **Local** follows the pivot's rotation. Drag a coloured scale handle for one dimension or the centre to resize uniformly. Round props keep their cross section. You can also type dimensions in metres.

Shift-click to make a group. Choose **Centre** to scale the group, **Each** to resize in place or **Base** to keep a build grounded. Hold **Shift** for smaller steps and **Ctrl** to invert snap during a drag. **Ctrl+Z** undoes a complete drag, including a group transformation.

Playground removes a prop and its connections if its centre falls more than 60 metres below the floor or moves more than 10,000 metres from the origin along any axis. This also applies when you load an older scene.

### Bring a model

Open **Build → Place → Models** to try **Circuit gate** and **Orbit top**. A ball can pass through the fixed gate. Freeing the gate switches to a convex collider that spans the opening.

Drop GLB, glTF or OBJ files into `mods/modelbox/Models` next to the installed mod's manifest. For a split `.gltf`, keep the referenced `.bin` buffers and PNG or JPEG images with it at their original relative paths. Replacing just a buffer or image triggers a fresh import. Restart to scan the folder. Name a file `Moon.loose.glb` to make it movable initially. Give a heavy model a simpler companion such as `Moon.loose.collider.glb`. Keep both in the same coordinate system. See [How to import](../mods/modelbox/Models/How%20to%20import.txt). Fixed props can use triangle collision, moving props use a convex hull, and complex or invalid collision meshes fall back to a primitive.

## Build a contraption

- **Physics** lets you drag a prop or a limb. Scroll for depth, hold **Alt** to rotate, right-click to freeze or press **Space** to throw. Try a push, a blast or a local force field. Select **Field** and point at the floor for a live preview. Coloured arrows show flow. White arrows show how the force acts on nearby objects. Shift-click a target to carry the field around with it. Use the time controls to inspect the result.
- **Build** places objects. Use **Edit** for transformations and physical properties and **Finish** for materials. **Plans** lists machines from installed packs. Try **Jump the sweeper**, **Wrecking ball**, **Bungee buddies**, **Anti-gravity blender**, or **Domino spiral**.
- **Wiring** connects props with welds, hinges, motors, sliders, balls, ropes, springs and winches. Set the anchors, contacts and breaking threshold. Connect a pressure plate to a device or wire a timer to a lamp. Gates, cooldowns and delays control repeated pulses.
- **Mod tools** includes a domino printer, a meteor shower, group dancing and a launch tool. Select an object to assign a behavior. Try **Fetch a friend** on a loose ball. Walk within 18 m and the ball hops after the closest character, slowing about one metre away. Increase **Speed** to make it chase faster. Hover shortened labels to read the full text.
- To keep a machine, select its pieces or use **Select linked**. **Copy props** carries internal joints, wires and attached fields. **Stamp** makes a new copy. **Save assembly** stores a personal item. **Export as mod data** produces a pack definition. See [the SDK guide](playground-mods.md).

## Direct a take

Use **Characters** to add and direct actors. **Pose → Digits** lets you bend individual fingers and toes or apply a hand gesture. **Pose** provides IK pins, attachment and joint bends. **Animation → Library** chooses motions, **Layers** mixes regions, and **Keys** captures poses over time. Save keys to keep an editable sequence. Build the clip to play it. Try a layer that only affects the upper body over walking.

Use **Cameras** to save, name, aim and attach views or build a path. Only the active viewpoint draws the main scene. Mirrors use a separate reflection pass. Try an orbit around a moving carrier, then switch to a camera attached to the rider.

**F7** starts or stops a take. **F8** reviews the last take, or the recent buffer when no take is available. The **Takes** panel lets you keep the recent buffer, trim, add markers and save. In review **T** plays or pauses, **.** and **Shift+.** step, **C** changes cameras, **G** gives you freecam and **Esc** returns to the session. **Extract** turns recorded motion into a pose or clip. Reviewing a take does not rewind the live world.

## What gets saved

Files live in the desktop player's storage for the editor mod. Open the corresponding menu to load saved items. A quick checkpoint belongs to the current session. A scene file survives closing the application.

| Folder under `playground/` | Contents |
| --- | --- |
| `scenes/` | Scene files and the solo `_Autosave.json` |
| `mounts/`, `poses/`, `clips/` | Reusable character setups and motion |
| `assemblies/`, `paths/` | Saved machines and camera paths |
| `takes/` | Motion recordings. Save the matching scene as well. |
| `photos/` | PNG captures |
| `packs/` | Exported pack data for add-on authors |
| `settings.json` | Preferences, keyboard layout, quick slots and pack settings |

Keep the character, prop and behavior packs used by a scene installed. If a heavy scene struggles, lower fur quality and mirror resolution, reduce the number of simultaneous mirrors, or remove unused props. The session panel shows actor count, shared bakes and graphics memory.
