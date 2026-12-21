import { check } from "./rules.ts";

// This is a compatibility check. Names and declared versions are public
// metadata, not content hashes. No file names, URLs or installers are sent.
export type Installed = { id: string; name: string; version: string };
type Row = Installed & { enabled: boolean };
export const modLimit = 128 * 1024;
const field = (x: unknown, max: number): x is string =>
  typeof x === "string" && x.length > 0 && x.length <= max && !/[\x00-\x1f\x7f]/.test(x);
function parse(text: string) {
  check(text.length <= modLimit, "Mod list too large");
  const mods: Row[] = JSON.parse(text);
  check(Array.isArray(mods) && mods.length <= 1024, "Invalid mod list");
  const byId = new Map<string, Row>();
  for (const m of mods) {
    check(
      m &&
        field(m.id, 128) &&
        field(m.name, 256) &&
        field(m.version, 128) &&
        typeof m.enabled === "boolean" &&
        !byId.has(m.id),
      "Invalid or duplicate mod",
    );
    byId.set(m.id, m);
  }
  return byId;
}
export function modList(mods: readonly Installed[], disabled: ReadonlySet<string>) {
  const rows = mods.map(({ id, name, version }) => ({
    id,
    name,
    version,
    enabled: !disabled.has(id),
  }));
  rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const text = JSON.stringify(rows);
  parse(text);
  // Text field limits apply to encoded UTF-8 bytes.
  check(
    encodeURIComponent(text).replace(/%[\da-f]{2}/gi, ".").length <= modLimit,
    "Mod list too large",
  );
  return text;
}
export function modDifferences(local: string, server: string) {
  const mine = parse(local),
    required = parse(server);
  const problems: string[] = [];
  for (const [id, m] of required) {
    const have = mine.get(id);
    const label = m.name + " (" + id + ")";
    if (!have) problems.push("Missing  ·  " + label + " v" + m.version);
    else {
      if (have.name !== m.name)
        problems.push("Name  ·  " + id + "  ·  yours “" + have.name + "”, host “" + m.name + "”");
      if (have.version !== m.version)
        problems.push(
          "Version  ·  " + label + "  ·  yours v" + have.version + ", host v" + m.version,
        );
      if (have.enabled !== m.enabled)
        problems.push((m.enabled ? "Enable" : "Disable") + "  ·  " + label + " in Playground");
    }
  }
  for (const [id, m] of mine)
    if (!required.has(id)) problems.push("Extra  ·  " + m.name + " (" + id + ") v" + m.version);
  return problems;
}
