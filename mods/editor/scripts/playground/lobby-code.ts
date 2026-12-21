// Steam lobby IDs exceed Number.MAX_SAFE_INTEGER. Keep the high word exact
// as text, shorten only two familiar prefixes, and preserve every other ID.
const digits = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const prefixes = ["01860000", "01840000"];
export function lobbyCode(id: string) {
  if (!/^[1-9][0-9]{15,19}$/.test(id)) throw Error("Invalid Steam lobby ID");
  const hex = BigInt(id).toString(16).padStart(16, "0");
  if (hex.length !== 16) throw Error("Invalid Steam lobby ID");
  const version = prefixes.indexOf(hex.slice(0, 8));
  if (version < 0) return id;
  let value = parseInt(hex.slice(8), 16);
  let code = "";
  for (let i = 0; i < 7; i++) {
    code = digits[value % 32] + code;
    value = Math.floor(value / 32);
  }
  code = "SF"[version] + code;
  return code.slice(0, 4) + "-" + code.slice(4);
}
export function lobbyId(input: string) {
  const clean = input
    .trim()
    .toUpperCase()
    .replace(/^STEAM:\/\//, "")
    .replace(/[- ]/g, "");
  if (/^[1-9][0-9]{15,19}$/.test(clean)) {
    lobbyCode(clean);
    return clean;
  }
  const code = clean.replaceAll("O", "0").replace(/[IL]/g, "1");
  const prefix = prefixes["SF".indexOf(code[0])];
  if (!prefix || code.length !== 8)
    throw Error("Enter the 8-character Steam code or full lobby ID");
  let value = 0;
  for (const c of code.slice(1)) {
    const index = digits.indexOf(c);
    if (index === -1) throw Error("Check the Steam lobby code");
    value = value * 32 + index;
  }
  if (value > 0xffffffff) throw Error("Check the Steam lobby code");
  return BigInt("0x" + prefix + value.toString(16).padStart(8, "0")).toString();
}
export const steamRoute = (code: string) => "steam://" + lobbyId(code);
export const steamAddress = (address: string) => address.startsWith("steam://");
export const routeLabel = (address: string) =>
  steamAddress(address) ? "Steam  ·  " + lobbyCode(lobbyId(address)) : address;
