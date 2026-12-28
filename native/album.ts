// Portable local copy. The browsable version in docs reads the same
// project JSON files as the picker. Embed everything for offline sharing.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { strict as assert } from "node:assert";
const root = join(import.meta.dir, "..");
const doc = join(root, "docs/studies");
const out = join(root, "builds/Fursuit-Studies");
const read = (file: string) => readFileSync(join(doc, file), "utf8");
const images: Record<string, string> = {},
  projects: Record<string, string> = {};
const uri = (mime: string, source: string) =>
  "data:" + mime + ";base64," + readFileSync(source).toString("base64");
for (const dir of [
  join(root, "mods/fursuit/scripts/studies"),
  join(doc, "edits"),
  join(doc, "shapes"),
]) {
  for (const file of readdirSync(dir).filter((v) => v.endsWith(".json"))) {
    const id = file.slice(0, -5);
    projects[id] = uri("application/json", join(dir, file));
    const poses = dir.endsWith("edits")
      ? ["head", "profile", "nape"]
      : dir.endsWith("shapes")
        ? ["front", "body", "side"]
        : ["body", "front", "side", "turn", "back", "head", "profile", "nape"];
    for (const angle of poses) {
      const name = id + "-" + angle;
      images[name] = uri("image/webp", join(doc, "renders", name + ".webp"));
    }
  }
}
assert.equal(Object.keys(images).length, 160);
assert.equal(Object.keys(projects).length, 30);
let page = read("index.html")
  .replace(
    '<link rel="stylesheet" href="gallery.css">',
    () => "<style>" + read("gallery.css") + "</style>",
  )
  .replace('<script src="looks.js"></script>', () => "<script>" + read("looks.js") + "</script>")
  .replace(
    '<script src="gallery.js"></script>',
    () =>
      "<script>globalThis.embeddedGallery=" +
      JSON.stringify({ images, projects }) +
      ";\n" +
      read("gallery.js") +
      "</script>",
  );
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "Fursuit-gallery.html"), page);
console.log(
  "Gallery",
  page.length,
  "characters,",
  Object.keys(images).length,
  "images,",
  Object.keys(projects).length,
  "downloadable projects",
);
