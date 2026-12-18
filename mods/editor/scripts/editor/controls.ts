import type { PointerInput } from "@whatever-engine/api";
import type { Camera } from "../model/recipe.ts";

export type Pointer = Pick<PointerInput, "x" | "y" | "inside"> & Partial<PointerInput>;
export type Action = (x: number, y: number) => void;
export type Hit = {
  x: number;
  y: number;
  w: number;
  h: number;
  run: Action;
  drag: boolean;
  visual: boolean;
};
export type Gesture =
  | { control: Action; visual: boolean; mode?: never; initialZoom?: number }
  | {
      mode: number;
      x: number;
      y: number;
      camera: Camera;
      az: number;
      alt: number;
      control?: never;
    };
