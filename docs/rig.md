# Shaping and animating a suit

## Edit the rest pose

Open **Anatomy → Shape**. **Whole** changes the complete part. **Sections** works from the parent toward the tip. Click a bone a second time to enter Sections. Use the numbered buttons when links overlap in the view. **Focus** centers the selected part. Right drag to orbit and press **F** to see the whole suit again.

- Drag a link to bend it in the view. Turn the camera to bend toward or away from the original view.
- Drag along the coral **B** arc to bend, blue **S** to swing sideways and purple **T** to twist. In Whole mode, hover over a handle for the corresponding joint control and angle.
- Pull the gold end to stretch. Pull the mint grip to change girth. Width and depth have separate sliders.
- Turn off **Link pair** to work on one side. **Reset section** leaves adjacent edits intact. **Reset all sections here** keeps the whole-part settings. Escape cancels a drag. A completed drag takes one undo step.

Try **Pepper → Tail → Side → Focus**. Bend links 3 and 5 by 25° each, then bend 7 and 9 by −20° each. Orbit and adjust **Side** near the tip for a three-dimensional curve.

The spine has two hip, two waist, four chest and two neck links. The head has two more. Each arm has eight links including the hand. Each leg has nine including the foot. A tail adds ten. There are 56 links with a tail and 46 without one.

Each part stores an optional `links` array. The first entry is nearest the parent. `bend`, `sway` and `roll` are degrees. `length`, `width` and `depth` are percentages of that part's fitted dimensions. Empty entries are neutral. Older projects can omit the array. See [limits and section boundaries](../mods/editor/scripts/character/links.ts).

The editor limits cumulative rotation along each chain. It checks new tail bends against earlier segments, the trunk and legs. **Bend limited** means the applied angle was reduced. The requested slider values stay saved so easing another link can release the bend. These tests use the fitted centerlines. Thick fur, accessories, extreme sculpt offsets and combinations of whole-part poses can still overlap.

## Bake a project for Whatever

Save the character and use the offline baker from the project root.

```powershell
bun native/bake.ts character.json mods/game/assets/actor mods/game/scripts/actor.json
```

Include the [standard character assets](character-mods.md#bake-for-another-game) and the matching fur mod. For an animated actor, keep the generated `actor.rig.ts` and all `actor.rig.N.json` chunks next to `actor.json`. The chunks keep each module below the player size limit. Rebuild them together after changing the suit. A static consumer can continue using the coat alone.

The saved shape and pose become the bind pose. The first joint of each part uses its socket name. Later joints use a one-based suffix, for example `armL`, `armL.2`, `armL.3`, `forearmL`. The root is `hips`. Tracks are local to the parent, with identity rest rotations and fitted offsets in metres. Only include tail tracks for actors that have tails.

### Fingers and toes

Each separate digit has two fitted links. A typical thumb uses `thumbR` and `thumbR.2`, a finger uses `finger1L` and `finger1L.2`, and a toe uses `toe1R` and `toe1R.2`. Read the actual link list for each design. The number of digits varies and some cuts have no separate digits. The names identify the chain, and `RigLink.digit` describes its role, ordinal, segment, curl axis and spread axis. Both axes are fitted to the finished model, including its initial pose and sculpt.

In **Pose → Digits** choose a paw and a digit. Adjust base flexion, tip flexion and spread or try **Fist**, **Point**, **Peace** and **Grip**. Feet support **Curl**, **Lift** and **Spread**. Key local rotations by link name to record the gesture. Use the fitted axes when adapting a motion across different paw shapes. The [digit controls](../mods/editor/scripts/playground/digits.ts) show how to read or apply those rotations.

Skin blends from the palm or sole to the knuckle and fingertip. Claws move with the tips. The hand or foot supplies the rigid body for its digits, so adding fingers does not create dozens of extra simulated bodies. A finger hit affects its arm. A toe hit affects its leg. The carrier's walking chain includes its toes for mounting restrictions. Older scene poses leave new digit links at rest.

### Drive the render mesh and fur

The example assumes a mesh entity with the baked character mesh and shader. Create one rig instance per animated actor. The skeleton and controller are Whatever's built-in `Skeleton` and `AnimationController`. The game owns playback and the decision to enter physics.

```ts
import { Physics, PoseMath, type Entity, type JointPose } from "@whatever-engine/api";
import { attachBakedCoat, createCharacterRig } from "@mods/fur";
import actor from "./actor.json";
import rigData from "./actor.rig.ts";

export function attachActor(entity: Entity, transform: JointPose) {
  const coat = attachBakedCoat(entity, "game://actor", actor);
  const rig = createCharacterRig(rigData, {
    reach: {
      duration: 1,
      tracks: {
        armL: [{ time: 0 }, { time: 1, rotation: PoseMath.euler(-31, 0, 8) }],
        "waist.2": [{ time: 0 }, { time: 1, rotation: PoseMath.euler(6, 0, 0) }],
      },
    },
  });
  rig.animation.play("reach");
  let doll: ReturnType<typeof rig.ragdoll> | undefined;
  return {
    tick(dtSeconds: number) {
      const pose = doll ? doll.read() : rig.animation.update(dtSeconds);
      coat.deform(rig.skin(pose));
      coat.update();
    },
    fall() {
      if (doll) return;
      doll = rig.ragdoll(rig.animation.pose, { transform, massKg: 75 });
      Physics.body(doll.bodies.get("handL")!).applyImpulse([0.08, 0, 0.1]);
    },
    destroy() {
      doll?.destroy();
      coat.destroy();
    },
  };
}
```

Call `fall()` after the animation tick. Allow the physics world to synchronize the new entities before the next read. Use the render entity's world position and rotation at the handoff, with unit scale. Keep that transform fixed while reading the ragdoll. Readback already expresses the moved root in model space. The skin buffers are reused every tick. Copy them if you need to keep an earlier frame.

The standard tailed suit uses 31 dynamic bodies. The waist, chest and tail articulate along their lengths. The long limb bones, hips, neck, head, hands and feet each move as rigid groups during physics. Elbows and knees use limited revolute joints. The other joints lock translation and bound angular travel. The actor starts from the supplied pose. Supply impulses separately if gameplay needs momentum.

The optional `world` selects a physics world. The default collision group uses membership `0x40000000` and filter `0xbfffffff`. This suppresses collisions within the actor and between actors sharing that group. Pass `groups` to choose another policy. Connected bodies have contacts disabled. Destroy the ragdoll when removing the actor or switching back to animation.

See [the standalone consumer](../native/game.ts) for the complete renderer and physics test. Run `bun native/chain-check.ts` for geometry checks and `./native/smoke.ps1 -Standalone -Bin ../Whatever/target/character-editor/debug` for the native handoff test.
