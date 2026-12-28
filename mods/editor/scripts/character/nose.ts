import type { Face } from "./catalog.ts";
import { clamp, smooth } from "../math.ts";
import { combine, matte, tint, velvet, type Builder } from "./geometry.ts";

export function sculptedNose(g: Builder, f: Face, y: number, z: number, r: number) {
  const style = f.nose;
  if (style === 6) return;
  g.region("nose");
  if (style >= 8) return leather(g, f, y, z, r);
  if (style === 7) {
    g.pile(0);
    for (const s of [-1, 1])
      g.ellipsoid(
        [s * r * 0.712, y, z + 0.277 * r],
        [r * 0.218, r * 0.367, r * 0.404],
        "#271d29",
        matte,
        16,
        12,
        (x, v, d) => [x + 0.445 * s * v, v - 0.392 * d, d - 0.247 * s * x],
      );
    return;
  }
  const heart = style === 3,
    small = style === 1 || style === 4,
    broad = style === 5;
  const shade =
    style === 2 || heart ? "#e79698" : style === 4 ? "#643e40" : broad ? "#4d353d" : "#302333";
  const width = r * (small ? 0.698 : heart ? 0.827 : broad ? 1.12 : 1),
    height = width * (broad ? 0.617 : small ? 0.741 : 0.694),
    depth = width * (small ? 0.862 : 0.756);
  g.pile(0);
  const rise = (x: number, v: number) =>
    heart ? 0.291 * Math.exp(-32 * x * x) * clamp(v + 0.18) : 0;
  g.ellipsoid(
    [0, y, z],
    [width, height, depth],
    (t, x, d) => tint(shade, 0.641 + 0.34 * t + 0.12 * d - 0.079 * x * x),
    velvet,
    42,
    26,
    (x, v, d) => [
      x * (1 + (small ? 0.118 : broad ? 0.25 : 0.476) * v),
      v - 0.113 * (1 - v * v) + 0.143 * x * x - rise(x, v),
      d + 0.145 * v - 0.056 * Math.exp(-38 * x * x) * clamp(-v),
    ],
  );
  for (const s of [-1, 1]) {
    const x = width * 0.628 * s;
    g.ellipsoid(
      [x, y + 0.027 * height, z + depth * 0.773],
      [width * (broad ? 0.172 : 0.136), height * (small ? 0.099 : 0.143), depth * 0.049],
      tint(shade, 0.399),
      matte,
      16,
      8,
      (a, b, c) => [a, b + 0.49 * a * s, c - 0.994 * a * s],
    );
  }
  if (broad)
    g.ellipsoid(
      [0, y - height * 0.664, z - depth * 0.108],
      [width * 0.464, height * 0.727, depth * 0.663],
      tint(shade, 0.914),
      velvet,
      22,
      14,
    );
}

// Roll the nostrils directly into the nose leather. A side-on view shows
// their depth, and the rim cannot drift away from the pad during a turn.
function leather(g: Builder, f: Face, y: number, z: number, r: number) {
  const tiny = f.nose === 9,
    wide = f.nose === 10,
    cleft = f.nose === 11,
    river = f.nose === 12,
    hart = f.nose === 13;
  const base =
    f.fit?.nose?.color ?? (tiny ? "#c96674" : wide ? "#412d34" : cleft ? "#532e37" : "#33212a");
  const width = r * (hart ? 1.075 : wide ? 1.13 : river ? 1.176 : tiny ? 0.838 : 1.034),
    height = width * (hart ? 0.907 : tiny ? 0.68 : wide ? 0.653 : river ? 0.525 : 0.703);
  const depth = width * (hart ? 0.778 : wide ? 0.705 : tiny ? 0.691 : river ? 0.702 : 0.78);
  const n = 68,
    m = 36;
  g.pile(0);
  let prev: number[] = [];
  for (let j = 0; j <= m; j++) {
    const lat = (j / m - 0.5) * Math.PI,
      v = Math.sin(lat),
      band = Math.cos(lat);
    const row: number[] = [];
    for (let i = 0; i < (!j || j === m ? 1 : n); i++) {
      const a = (i * Math.PI * 2) / n;
      const x = Math.sin(a) * band,
        d = Math.cos(a) * band,
        u = Math.abs(x);
      const turn = smooth((d - 0.079) * 3.95);
      const outside = u - (hart ? 0.598 : tiny ? 0.488 : wide ? 0.609 : river ? 0.645 : 0.556);
      const rise =
        v -
        (hart ? 0.087 : tiny ? 0.061 : river ? 0.008 : 0.112) -
        (hart ? 0.914 : tiny ? 0.47 : 0.51) * outside +
        0.86 * outside * outside;
      const pit = Math.hypot(
        outside / (tiny ? 0.207 : river ? 0.173 : 0.237),
        rise / (hart ? 0.202 : wide ? 0.153 : 0.126),
      );
      const nostril = smooth((1.26 - pit) * 1.3) * turn;
      const rim = Math.exp(-(((pit - 1.11) * 2.67) ** 2)) * turn;
      const philtrum = Math.exp(-146 * x * x) * smooth((0.05 - v) * 2.4) * turn;
      const notch = Math.exp(-26 * x * x) * smooth(v * 1.41);
      const arch = 0.135 * band * band * (1 - 1.6 * x * x);
      // Roll the lower edge into a soft central lobe. The small
      // return at its base tucks into the groove in the whisker pad.
      const tab = river ? Math.exp(-((x / 0.424) ** 4)) * smooth((-v - 0.296) * 2.21) : 0;
      const px = x * (1 + (hart ? 0.352 : tiny ? 0.413 : wide ? 0.269 : river ? 0.12 : 0.489) * v);
      const py =
        v -
        arch -
        (hart ? 0.073 : tiny ? 0.312 : cleft ? 0.158 : river ? -0.045 : 0.025) * notch +
        0.086 * u -
        0.268 * tab -
        (hart ? 0.241 * smooth((-v - 0.326) * 1.582) * (1 - u) : 0);
      const pz =
        d +
        0.129 * v +
        0.078 * rim -
        (tiny || river ? 0.197 : 0.344) * nostril -
        (cleft ? 0.239 : 0.094) * philtrum +
        0.156 * tab;
      const shine = smooth((v + 0.59) * 0.811) * (0.48 + 0.52 * turn);
      const shade = tint(base, 0.666 + 0.609 * shine + 0.185 * rim - 0.236 * philtrum);
      row.push(
        g.vertex(
          width * px,
          y + height * py,
          z + depth * pz,
          combine(shade, "#160d19", nostril * 0.971),
          velvet,
        ),
      );
    }
    if (j) g.band(prev, row);
    prev = row;
  }
}
