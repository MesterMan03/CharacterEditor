// Pins must meet actual fabric beneath the pile. Test ornaments in
// isolation so a neighbouring brooch cannot hide a floating fastener.
import assert from "node:assert/strict";
import { model, view, family, head } from "./studio.ts";
import { loosePins } from "./contact.ts";
import { randomBody } from "../mods/editor/scripts/character/random.ts";
import { detailParts } from "../mods/editor/scripts/character/appearance.ts";
import {
  models,
  newBody,
  attachmentBudget,
  validateBody,
  type Accessory,
} from "../mods/editor/scripts/character/catalog.ts";
import {
  accessories,
  newAccessory,
  mountPicker,
} from "../mods/editor/scripts/character/accessories.ts";
import { faceRegion } from "../mods/editor/scripts/character/geometry.ts";
import { type HeadMesh } from "../mods/editor/scripts/character/head.ts";

const body = newBody(family);
model.character(body);
let count = 0;
function check(item: Accessory) {
  const s = model.surface;
  const detail = detailParts(model);
  const target = { ...s, shape: { ...s.shape, body: { ...s.shape.body!, attachments: [item] } } };
  validateBody(target.shape.body);
  const result = accessories(target, detail);
  const issue = loosePins(target, detail, result);
  assert.deepEqual(issue, [], item.kind + " " + JSON.stringify(issue));
  const type = models.get(item.kind)!;
  const limit = type.shape
    ? (attachmentBudget[type.shape] ?? 2048)
    : type.triangles!.length * 3 + 66;
  assert(
    result.mesh.vertices.length <= limit * (item.pair ? 2 : 1),
    item.kind + " exceeds vertex budget",
  );
  assert(result.mesh.vertices.every((v) => v.every(Number.isFinite)));
  count++;
  return result;
}
const p = mountPicker(model.surface, detailParts(model), view());
const points = [[0.06, 0.372]];
if (process.argv.includes("--stress"))
  points.push(
    [0.132, head().chin + head().height * 0.315],
    [0.19, -0.371],
    [0, head().chin + head().height * 0.95],
  );
for (const [x, y] of points) {
  const q = p(x, y);
  assert(q.anchor);
  for (const name of models.keys()) check(newAccessory(name, q.anchor));
}
function pinOn(kind: "ears" | "paws") {
  const detail = detailParts(model);
  const mesh = kind === "ears" ? detail.head : detail.paw;
  const pick = mountPicker(model.surface, detail, view());
  for (const [i, p] of mesh.vertices.entries()) {
    if (p[0] < 0.04 || p[7] < 0.4) continue;
    if (kind === "ears" && faceRegion.get((mesh as HeadMesh).rest[i]) !== "ears") continue;
    if (kind === "paws" && i >= detail.paw.groups[1].start) continue;
    const q = pick(p[0], p[1]);
    if (kind === "ears" ? q.feature !== "ears" : q.anchor?.support?.kind !== "paws") continue;
    assert(q.anchor);
    return { ...newAccessory("fursuit:heart", q.anchor), size: 5, pair: true, lift: 0.83 };
  }
  throw Error("No supporting " + kind);
}
const ear = pinOn("ears"),
  hand = pinOn("paws");
check(ear);
check(hand);
const a = body.parts;
const changed = {
  ...body,
  parts: {
    ...a,
    head: { ...a.head, turn: 25, angle: -11 },
    forearmR: { ...a.forearmR, pitch: 89 },
    armR: { ...a.armR, pitch: 10 },
  },
  face: { ...body.face, right: { ears: { height: 73, roll: 36, pitch: 28 } } },
};
model.character(changed);
assert(check(ear).pins[1].slot.support?.section);
assert(check(hand).pins[1].slot.support?.kind === "paws");
model.character({ ...changed, face: { ...changed.face, right: { ears: { form: 5 } } } });
check(ear);
// The generated port was buried under the Shield, with only two
// fragments of the luminous rim showing. Both caps must seat outside
// the skull on every shell, even after turning the head.
const display = randomBody(family, 120408);
assert.equal(display.attachments[0].kind, "fursuit:port");
for (const visor of [1, 2, 3]) {
  display.face.visor = visor;
  display.parts.head.turn = visor * 12;
  model.character(display);
  const c = model.surface.body!.cage;
  const mounted = check(display.attachments[0]);
  assert.equal(mounted.pins.length, 2);
  for (const [i, pin] of mounted.pins.entries()) {
    const local = c.pose?.local(pin.point) ?? pin.point;
    assert((i ? -1 : 1) * local[0] > c.head.width * 0.52, "Buried port " + visor);
  }
}
console.log(count, "ornament mounts checked");
