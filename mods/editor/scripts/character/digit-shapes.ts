import type { Builder, DetailMesh } from "./geometry.ts";

type Solid = ReturnType<Builder["sweep"]> | ReturnType<Builder["ellipsoid"]>;
type Role = "digit" | "thumb" | "cover" | "web" | "hoof" | "feather";
export type DigitPart = { solid: Solid; end: number; role: Role; ordinal: number; nail: number };
export type MarkDigit = ReturnType<typeof markDigits>;

// Retain sewing boundaries while generating the template. Reconstructing
// membership from proximity would attach a curled claw to its neighbour.
export function markDigits(mesh: DetailMesh, parts: DigitPart[]) {
  let next = 1;
  return (
    solid: Solid,
    role: Role = "digit",
    nail = mesh.vertices.length,
    ordinal = role === "thumb" ? 0 : next++,
  ) => {
    parts.push({ solid, end: mesh.vertices.length, role, ordinal, nail });
  };
}
