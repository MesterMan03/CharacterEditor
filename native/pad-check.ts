import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { loosePieces } from "./contact.ts";
import { buildSheet, square } from "../mods/editor/scripts/model/sheet.ts";
import { paws } from "../mods/editor/scripts/character/paws.ts";
import {
  newBody,
  replacePart,
  choices,
  option,
  validateBody,
} from "../mods/editor/scripts/character/catalog.ts";

installCollections();
const family = "fursuit:fursuit";
let cases = 0;
for (const slot of ["hand", "foot"] as const)
  for (const style of choices(family, slot)) {
    const base = option(slot, style);
    if (!base.paw) continue;
    for (const [label, paw] of Object.entries({
      neutral: {},
      shaved: { pads: 11, curl: 0.1 },
      curled: { pads: 56, spread: 50, curl: 1.55, clawMm: 42 },
      splayed: {
        pads: 4,
        spread: 175,
        digits: 7,
        curl: 0,
        clawMm: 2,
        lengths: [65, 65, 65, 65, 65, 65, 65],
      },
      mixed: {
        pads: 145,
        spread: 175,
        digits: 7,
        curl: 1.6,
        clawMm: 60,
        lengths: [155, 65, 145, 80, 87, 135, 150],
        curls: [-1.6, 0, -0.3, -1, 0, 0, -1.6],
      },
    })) {
      const b = replacePart(newBody(family), slot, 1, true, { style, paw });
      validateBody(b);
      const surface = buildSheet({ ...square(), body: b });
      const mesh = paws(surface);
      const loose = loosePieces(
        surface,
        mesh,
        [slot, slot === "foot" ? "shin" : "forearm"],
        (i) => {
          const g = mesh.groups.findLast((g) => g.start <= i)!;
          if (g.foot !== (slot === "foot")) return;
          const digit = g.parts.find(({ solid, end }) => solid.start <= i && i < end);
          if (!digit) return g.foot ? "sole" : "palm";
          return (
            digit.role +
            digit.ordinal +
            (i >= digit.nail ? " nail" : i >= digit.solid.end ? " pad" : " base")
          );
        },
      );
      assert.deepEqual(loose, [], style + " " + label + " detached " + loose.join(", "));
      cases++;
    }
  }
console.log("PASS", cases, "pairs of feet and gloves with supported pads, toes and claws");
