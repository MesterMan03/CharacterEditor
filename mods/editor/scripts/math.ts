export const PI = Math.PI,
  rad = PI / 180,
  clamp = (v: number, l = 0, h = 1) => Math.max(l, Math.min(h, v)),
  mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function rgb(s: string) {
  return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
}
export function hex(a: ArrayLike<number>) {
  return (
    "#" + Array.from(a, (x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, "0")).join("")
  );
}
export function smooth(t: number) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
export function axes(az: number, el: number) {
  const a = az * rad,
    e = el * rad,
    c = Math.cos(a),
    s = Math.sin(a),
    l = Math.cos(e),
    h = Math.sin(e);
  return { r: [c, 0, -s], u: [-s * h, l, -c * h], v: [s * l, h, c * l] };
}
