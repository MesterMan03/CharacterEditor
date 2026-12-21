import { File } from "@whatever-engine/api";
import type { Toolbox } from "./toolbox.ts";
import { check } from "./rules.ts";
import { cleanName } from "./dialogs.ts";
const safe = (v: string) =>
  /^[a-zA-Z0-9 _-]{1,48}$/.test(v) && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(v);
type Kind = "packs" | "assemblies" | "mounts" | "poses" | "clips" | "takes" | "paths";
const folder = (kind: Kind) => "playground/" + kind;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
export async function entries(path: string, ending = ".json") {
  const files = await File.list(path);
  return files
    .filter((n) => n.endsWith(ending) && safe(n.slice(0, -ending.length)))
    .sort((a, b) => a.localeCompare(b));
}
export function saveItem(
  b: Toolbox,
  dir: Kind,
  title: string,
  initial: string,
  source: (name: string) => unknown,
  done?: (name: string) => void,
) {
  const { s, dialogs } = b;
  const path = folder(dir);
  dialogs.name(
    "Save " + title,
    cleanName(initial),
    "Save",
    (name) => {
      check(safe(name), "Choose another name");
      const data = source(name);
      const raw =
        dir === "packs"
          ? JSON.stringify(data, null, 2)
          : JSON.stringify({ format: "playground-" + dir, version: 1, data });
      check(raw.length < 16 * 1024 * 1024, "Item too large to save");
      const save = (file: string) =>
        File.writeAtomic(path + "/" + file, raw)
          .then(() => {
            if (s.alive) {
              s.report("Saved " + name);
              done?.(name);
            }
          })
          .catch((e) => s.report(errorText(e)));
      const file = name + ".json";
      entries(path)
        .then((files) => {
          if (!s.alive) return;
          const existing = files.find((v) => v.toLowerCase() === file.toLowerCase());
          if (existing)
            dialogs.ask(
              "Replace " + name + "?",
              "This will overwrite the saved " + title + ".",
              "Replace",
              () => save(existing),
            );
          else save(file);
        })
        .catch((e) => s.report(errorText(e)));
    },
    "Stored in " + path,
  );
}
export function loadItem<T>(
  b: Toolbox,
  dir: Kind,
  title: string,
  icon: string,
  read: (source: T, name: string) => void,
) {
  const { s, dialogs } = b;
  const path = folder(dir);
  entries(path)
    .then((files) => {
      if (!s.alive || !s.onscreen) return;
      if (!files.length) {
        s.report("No saved " + dir + " yet");
        return;
      }
      dialogs.choose(
        title,
        files.map((file) => {
          const name = file.slice(0, -5);
          return {
            label: name,
            icon,
            run: () =>
              File.read(path + "/" + file)
                .then((raw) => {
                  if (!s.alive || !s.onscreen) return;
                  check(raw.length <= 16 * 1024 * 1024, "Item too large");
                  const saved = JSON.parse(raw);
                  check(
                    saved?.version === 1 && saved.format === "playground-" + dir,
                    "Unsupported file",
                  );
                  read(saved.data, name);
                })
                .catch((e) => s.report(errorText(e))),
          };
        }),
      );
    })
    .catch((e) => s.report(errorText(e)));
}
