export const PI = Math.PI,
  rad = PI / 180,
  clamp = (v, l = 0, h = 1) => Math.max(l, Math.min(h, v)),
  mix = (a, b, t) => a + (b - a) * t;
export function rgb(s) {
  return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
}
export function hex(a) {
  return (
    "#" + Array.from(a, (x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, "0")).join("")
  );
}
export function smooth(t) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function axes(az, el) {
  const a = az * rad,
    e = el * rad,
    c = Math.cos(a),
    s = Math.sin(a),
    l = Math.cos(e),
    h = Math.sin(e);
  return { r: [c, 0, -s], u: [-s * h, l, -c * h], v: [s * l, h, c * l] };
}
