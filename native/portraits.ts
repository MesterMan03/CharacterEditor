// Stage exactly the recipes opened by New Fursuit. Include the starter
// and fitted examples, which don't need a stored project of their own.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bodyTypes, newBody } from "../mods/editor/scripts/character/catalog.ts";
import { family, model } from "./studio.ts";

const directory = process.argv[2];
if (!directory) throw Error("Supply a staging directory for portraits");
mkdirSync(directory, { recursive: true });
const type = bodyTypes.get(family)!;
for (const example of [undefined, ...type.examples!]) {
  const name = example?.portrait ?? type.portrait!;
  if (!example?.project) model.character(newBody(family, example));
  writeFileSync(join(directory, name + ".json"), example?.project ?? JSON.stringify(model.save()));
}
