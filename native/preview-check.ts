// Exercise every picker option without changing the editable character.
import assert from "node:assert/strict";
import { installCollections } from "./library.ts";
import { createSwatch } from "../mods/editor/scripts/model/swatch.ts";
import { tiledLayout } from "../mods/editor/scripts/render/layout.ts";
import {
  previewGeometry as steps,
  tryOn as candidate,
  type TryOn,
} from "../mods/editor/scripts/character/tryOn.ts";
import {
  choices,
  parts,
  newBody,
  models,
  faceOptions,
  type FaceFeature,
} from "../mods/editor/scripts/character/catalog.ts";
import { faceFit } from "../mods/editor/scripts/character/fit.ts";
import { signals } from "../mods/editor/scripts/character/display.ts";

function finish<T>(job: Generator<void, T>) {
  let r = job.next();
  while (!r.done) r = job.next();
  return r.value;
}
const previewGeometry = (...args: Parameters<typeof steps>) => finish(steps(...args));
const tryOn = (...args: Parameters<typeof candidate>) => finish(candidate(...args));
installCollections();
const model = createSwatch(0, tiledLayout()),
  family = "fursuit:fursuit";
const original = newBody(family);
model.character(original);
const save = JSON.stringify(model.save());
const side = -1,
  link = false;
const eye = { kind: "face", feature: "eyes", form: 3, side, link } as const;
const changed = tryOn(model, eye).surface.shape.body!;
assert.equal(faceFit(changed.face, "eyes", -1).form, 3);
assert.equal(faceFit(changed.face, "eyes", 1).form, undefined);
const different = choices(family, "hand").find((s) => s !== original.parts.handR.style)!;
const partsAfter = tryOn(model, { kind: "part", part: "hand", style: different, side, link })
  .surface.shape.body!.parts;
assert.equal(partsAfter.handR.style, different);
assert.deepEqual(partsAfter.handL, original.parts.handL);
const orange = previewGeometry(model, eye);
let n = 0,
  bytes = 0;
function check(option: TryOn) {
  const { stream, indices, camera, pile } = previewGeometry(model, option);
  assert.ok(stream.length > 0 && stream.every(Number.isFinite), JSON.stringify(option));
  assert.ok(Number.isFinite(camera.width) && camera.width > 0);
  assert.ok(indices.length > 0 && indices.every((i) => i < stream.length / 8));
  if (pile) assert.ok(pile.data.every(Number.isFinite));
  bytes = Math.max(bytes, indices.byteLength + stream.byteLength + (pile?.data.byteLength ?? 0));
  n++;
}
for (const part of parts)
  for (const style of choices(family, part)) check({ kind: "part", part, style, side, link });
for (const id of models.keys()) check({ kind: "extra", id });
function forms(source: typeof faceOptions | typeof signals) {
  for (const [name, items] of Object.entries(source))
    for (const form of items.keys()) {
      check({ kind: "face", feature: name as FaceFeature, side: 1, link: true, form });
    }
}
forms(faceOptions);
assert.equal(JSON.stringify(model.save()), save);
model.character({
  ...original,
  colors: ["#334487", "#883377", "#669916", "#aaccee", "#ee9933"],
  face: { ...original.face, iris: "#bb55ff" },
});
const blue = previewGeometry(model, eye);
assert.notDeepEqual(orange.stream, blue.stream);
model.character({ ...original, face: { ...original.face, visor: 1 } });
forms(signals);
console.log(
  "Passed",
  n,
  "component previews, one-sided edits, color changes and save isolation. Peak mesh bytes",
  bytes,
);
