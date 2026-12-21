// Rectangular planar mirror in local coordinates. The virtual eye is at
// (x, y, -z). Test a sphere against the four side planes before submitting
// an actor to the reflection pass. Do not divide by depth at the near edge.
export type Aperture = {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  density: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
};
export function aperture(
  eye: readonly number[],
  size: readonly number[],
  resolution: number,
): Aperture {
  const [x, y, z] = eye,
    w = size[0] / 2,
    h = size[1] / 2;
  return {
    x,
    y,
    z,
    w,
    h,
    density: resolution / Math.max(size[0], size[1]),
    left: Math.hypot(z, x + w),
    right: Math.hypot(z, x - w),
    top: Math.hypot(z, y - h),
    bottom: Math.hypot(z, y + h),
  };
}
export function reflection(a: Aperture, center: readonly number[], r: number) {
  const [x, y, z] = center;
  if (a.z <= 0 || z + r < 0) return 0;
  const depth = a.z + z;
  const u = x * a.z + z * a.x,
    v = y * a.z + z * a.y;
  if (
    u > a.w * depth + r * a.right ||
    -u > a.w * depth + r * a.left ||
    v > a.h * depth + r * a.top ||
    -v > a.h * depth + r * a.bottom
  )
    return 0;
  return Math.min(290, Math.max(1, (a.density * a.z) / Math.max(a.z, depth)));
}
