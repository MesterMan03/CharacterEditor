import { clamp, mix, smooth } from "../math.ts";
import type { Body } from "./catalog.ts";
import { combine, matte, plush, tint, type Builder } from "./geometry.ts";
import { tongue } from "./features.ts";
import { sculptedNose } from "./nose.ts";

// Cut in head half-extents. The opening, chin and top roll are different
// sections of the same sleeve. The tooth and whisker mounts use the same
// forward reach as that sleeve, including after a change of species.
export function muzzleCut(style: number) {
  // Nose plane, corner width, lip height, jaw depth, nose seat, stop height,
  // nose width, taper, split at the philtrum.
  const [end, width, lip, jaw, noseY, stop, pad, taper, split] = [
    [1.635, 0.557, -0.586, 0.212, -0.295, 0.238, 0.231, 0.324, 0.091],
    [1.471, 0.518, -0.563, 0.22, -0.183, 0.149, 0.169, 0.156, 0.08],
    [1.553, 0.666, -0.588, 0.218, -0.128, 0.174, 0.322, 0.106, 0.132],
    [1.717, 0.501, -0.605, 0.246, -0.301, 0.18, 0.242, 0.283, 0.047],
    [1.807, 0.603, -0.617, 0.25, -0.259, 0.258, 0.275, 0.284, 0.091],
    [1.731, 0.668, -0.537, 0.247, -0.196, 0.116, 0.273, 0.149, 0.034],
    [1.914, 0.649, -0.551, 0.236, -0.177, 0.201, 0.211, 0.264, 0.006],
    [1.756, 0.486, -0.652, 0.252, -0.273, 0.208, 0.281, 0.039, 0.056],
  ][style - 17];
  return {
    end,
    width,
    lip,
    jaw,
    noseY,
    stop,
    pad,
    taper,
    split,
    y: lip,
    lipZ:
      end -
      (style === 23
        ? 0.271
        : style === 24
          ? 0.113
          : style === 18
            ? 0.116
            : style === 17
              ? 0.195
              : 0.161),
    radius: width * 0.68,
  };
}

export function carveMuzzle(g: Builder, b: Body) {
  const f = b.face;
  const { end, width, lip, jaw, noseY, stop, pad, taper, split, lipZ } = muzzleCut(f.muzzle);
  const [coat, bib, points] = b.colors;
  const fox = f.muzzle === 17,
    rabbit = f.muzzle === 18,
    otter = f.muzzle === 19,
    deer = f.muzzle === 20,
    wolf = f.muzzle === 21,
    dragon = f.muzzle === 22,
    reef = f.muzzle === 23,
    grazer = f.muzzle === 24;
  const fit = f.fit?.muzzle;
  const felt = fit?.inner ?? (deer ? points : dragon ? coat : bib);
  const opening =
    [0.009, 0.182, 0.002, 0.007, 0.158, 0.086][f.mouth] *
    (rabbit ? 0.79 : deer ? 0.83 : fox ? 0.84 : 1);
  const smile =
    [0.159, 0.153, 0.045, -0.07, 0.116, 0.076][f.mouth] *
    (reef ? 1.38 : grazer ? 0.761 : deer ? 0.67 : dragon ? 0.8 : rabbit ? 0.93 : 1.04);
  const n = 96;
  const floor = 0,
    inside = 1,
    upper = 2;
  const sideZ = rabbit ? 0.761 : otter ? 0.783 : deer ? 0.821 : reef ? 0.747 : 0.788;
  const line = "#291823";
  let prior: number[] = [];
  // Cross-sections first round the underside of the jaw, then turn into
  // the mouth and come out again to form a rolled upper lip. Values of
  // h are local to the chin, mouth lining or bridge, respectively.
  function row(layer: number, w: number, zFront: number, h: number) {
    const row: number[] = [];
    const lining = layer === inside,
      chin = layer === floor;
    g.region(layer === upper ? "muzzle" : "mouth");
    for (let i = 0; i < (!w ? 1 : n); i++) {
      const angle = (Math.PI * 2 * i) / n,
        x = Math.sin(angle),
        z = Math.cos(angle);
      const front = clamp(z),
        side = Math.abs(x),
        corner = side ** 2;
      const forward =
        z > 0
          ? front **
            (reef
              ? 1.266
              : grazer
                ? 0.763
                : deer
                  ? 1.217
                  : dragon
                    ? 0.694
                    : fox
                      ? 1.067
                      : rabbit || otter
                        ? 0.763
                        : 0.914)
          : 0;
      const back = clamp(-z);
      const arc =
        smile * corner * (1 - 0.87 * back) + 0.041 * corner * Math.sin(5.194 * front + 0.568);
      const lipY = lip + arc + 0.013 * front;
      const rounded = Math.sign(x) * side ** (reef ? 0.798 : dragon ? 0.728 : deer ? 0.897 : 0.936);
      const pull = taper * front ** 2 * (1 - 0.283 * corner);
      const roll = chin ? 0.937 : lining ? 0.928 : 1;
      let px = rounded * width * w * (1 - pull) * roll;
      let pz = sideZ + forward * (zFront - sideZ) - back * 0.394 * w;
      let py = lipY;
      let shade = "",
        material = plush;
      if (chin) {
        const up = h * h;

        pz -= 0.206 * back * up;
        pz -= 0.089 * up * front;
        px *= 1 + 0.182 * up * corner;
        // A narrow line of dark velvet inside the jaw remains visible
        // through a closed smile. Do not carry the hook behind the hinge.
        const band = smooth((h + 0.164) * 8.34) * smooth((front - 0.1) * 3.11);
        const throat = dragon ? combine(coat, bib, 0.52) : bib;
        const low = deer ? combine(bib, points, 0.35 + 0.25 * front) : throat;
        shade = combine(tint(low, 0.79 + 0.161 * front + 0.054 * corner), line, band);
        g.pile(1.7 + 6 * corner + 3 * up, [0.65 * x, -0.728, -0.581]);
      } else if (lining) {
        pz -= 0.009 * corner;
        const shadow = Math.sin(Math.PI * h);
        shade = combine("#241522", "#491628", clamp(shadow * front * 0.73));
        material = matte;
        g.pile(0);
      } else {
        const base = smooth((h + 0.07) / 0.55),
          peak = smooth((h - 0.25) * 1.68);
        // A fuller pad either side of the centre crease creates the lip
        // silhouette in three-quarter view as well as a readable profile.
        const fold = Math.exp(-((px / (otter ? 0.115 : rabbit ? 0.091 : 0.073)) ** 2)) * front ** 2;
        const bank =
          (reef ? 0.174 : 1) *
          Math.exp(-(((Math.abs(px) - pad * 1.14) / (0.357 * width)) ** 2)) *
          front;
        const splitWeight = smooth((0.756 - h) * 2.12);
        const lift = fold * split * splitWeight;
        const ridge = peak * Math.exp(-((px / (wolf ? 0.223 : 0.194)) ** 2));
        const forwardDrop = grazer
          ? 0.158
          : reef
            ? 0.089
            : fox
              ? 0.217
              : deer
                ? 0.15
                : rabbit
                  ? 0.199
                  : otter
                    ? 0.111
                    : wolf
                      ? 0.209
                      : 0.117;
        py = mix(lipY, stop, h) - forwardDrop * peak * front;
        py += lift * 0.703 - 0.062 * bank * splitWeight + 0.054 * ridge;
        const cushion = Math.sin(Math.PI * smooth((h + 0.016) * 1.484));
        py += 0.037 * cushion * (rabbit || otter ? 1 : 0.64) * front;
        py -= 0.18 * peak * corner + 0.113 * back * base + 0.077 * base * corner;
        px *= 1 + 0.193 * bank * splitWeight + 0.057 * cushion - 0.105 * corner * base;
        pz += (reef ? 0.069 : 0.037) * ridge + 0.083 * bank * splitWeight - lift * 0.776;
        pz -= smooth((h - 0.24) / 0.49) * 0.117 * corner;
        // Deep whisker cushions wrap upward around the nose. Keep
        // the centre groove while rounding the crown of the pad.
        if (otter || rabbit) {
          const mound = Math.sin(Math.PI * smooth((h + 0.12) * 1.46));
          pz += (otter ? 0.117 : 0.108) * mound * front;
          py += (otter ? 0.135 : 0.108) * mound * front;
          px *= 1 + 0.054 * mound;
        }
        const stripe = reef
          ? 0.078
          : grazer
            ? 0.924
            : fox
              ? 0.267
              : wolf
                ? 0.404
                : rabbit
                  ? 0.943
                  : otter
                    ? 0.836
                    : deer
                      ? 0.743
                      : 0.127;
        const bibLine =
          mix(
            stripe,
            reef ? 0.18 : grazer ? 0.737 : otter ? 0.563 : rabbit ? 0.458 : 0.268,
            smooth((side - 0.613) * 2.918),
          ) +
          0.136 * bank -
          0.025 * fold;
        const pale = smooth((bibLine - h + 0.066) * 8.374);
        const slope = deer
          ? smooth((front - 0.51 - 0.292 * h) * 5.56) * smooth((0.886 - h) * 7.16)
          : pale;
        const main = deer ? bib : coat;
        shade = combine(main, felt, slope);
        const lineDepth = smooth((0.042 - h) * 22) * smooth((front - 0.091) * 3.58);
        shade = combine(shade, line, lineDepth);
        if (reef) {
          const fleck = Math.sin(38 * px + 6 * h) * Math.sin(21.3 * h - 23 * px);
          const speck =
            smooth((fleck - 0.793) * 4.73) * smooth((h - 0.149) * 6) * smooth((side - 0.125) * 4);
          shade = combine(shade, bib, speck * 0.71);
          shade = combine(
            shade,
            points,
            0.67 *
              smooth((front - 0.841) * 6.94) *
              smooth((0.374 - h) * 12) *
              smooth((h - 0.19) * 9),
          );
        }
        if (dragon) shade = combine(shade, points, 0.31 * ridge * front);
        // Shorter, darker nap at the crease and corners, brushed out into
        // the cheek at the side. The bridge is a continuation of the blaze.
        const smileLine = Math.exp(-((h * 7.64) ** 2)) * smooth((side - 0.4) * 2.1) * front;
        shade = tint(
          shade,
          0.898 +
            0.085 * base +
            0.072 * bank -
            0.157 * fold * splitWeight -
            0.34 * smileLine -
            0.059 * corner,
        );
        const flow = 0.317 + side;
        g.pile(
          (reef ? 2.5 : dragon ? 2 : rabbit || otter ? 5 : 3.5) + side * side * (deer ? 3 : 7.3),
          [Math.sign(x) * flow, -0.36 - 0.284 * peak, -0.612 + 0.844 * front * peak],
        );
      }
      // All three pieces share the same mouth bed. Its height depends on
      // the finished position, not the angle of the pattern. At a corner
      // several rings can occupy the same vertical line at different angles.
      const ahead = smooth((pz - sideZ + 0.144) / (lipZ - sideZ + 0.04));
      const rim = Math.min(1.13, Math.abs(px) / width);
      const padFall =
        (reef ? 0.12 : 1) * Math.exp(-(((Math.abs(px) - pad * 1.14) / (0.357 * width)) ** 2));
      const saddle =
        lip +
        0.013 +
        smile * rim ** 2 * smooth((pz - sideZ + 0.246) * 3.143) -
        0.035 * padFall * ahead +
        0.024 * rim ** 2 * Math.sin(5.194 * ahead + 0.568);
      const gap = opening * (0.15 + 0.85 * ahead) * (otter || rabbit ? 1 - 0.51 * rim ** 2 : 1);
      if (chin) {
        py = saddle - gap - 0.024 + jaw * h + 0.048 * h * h * ahead;
      } else if (lining) {
        py = saddle - gap * (1 - h) + 0.012 * (2 * h - 1);
      } else {
        const arcHeight =
          0.037 + 0.365 * h + (reef ? 0.003 : 0.033) * front ** 2 * Math.exp(-((px / 0.084) ** 2));
        py = mix(saddle + arcHeight, py, smooth((h + 0.03) * 2.894));
      }
      row.push(g.vertex(px, py, pz, shade, material));
    }
    if (prior.length) g.band(prior, row);
    prior = row;
  }
  const span = lipZ - sideZ;
  row(floor, 0, sideZ + 0.193 * span, -1.126);
  row(floor, 0.362, sideZ + span * 0.529, -1.039);
  row(floor, 0.599, sideZ + span * 0.791, -0.972);
  row(floor, 0.766, lipZ - 0.025, -0.793);
  row(floor, 0.847, lipZ + 0.007, -0.556);
  row(floor, 0.884, lipZ + 0.037, -0.368);
  row(floor, 0.9, lipZ + 0.041, -0.232);
  row(floor, 0.918, lipZ + 0.028, -0.109);
  row(floor, 0.949, lipZ + 0.004, -0.029);
  row(inside, 0.969, lipZ - 0.021, 0);
  row(inside, 0.963, lipZ - 0.054, 0.093);
  row(inside, 0.952, lipZ - 0.084, 0.288);
  row(inside, 0.941, lipZ - 0.098, 0.581);
  row(inside, 0.938, lipZ - 0.062, 0.855);
  row(inside, 0.946, lipZ - 0.008, 1);
  row(upper, 0.886, lipZ + 0.022, -0.019);
  row(upper, 0.914, lipZ + 0.067, 0.017);
  row(upper, 0.943, end - 0.058, 0.047);
  row(upper, 0.981, end - 0.017, 0.107);
  row(upper, 1.001, end, 0.193);
  row(upper, 0.998, end - 0.017, 0.284);
  row(upper, 0.962, end - 0.059, 0.374);
  row(upper, 0.919, end - 0.119, 0.452);
  row(upper, 0.858, sideZ + (end - sideZ) * 0.784, 0.537);
  row(upper, 0.727, sideZ + (end - sideZ) * 0.688, 0.636);
  row(upper, 0.594, sideZ + (end - sideZ) * 0.601, 0.724);
  row(upper, 0.476, sideZ + (end - sideZ) * 0.517, 0.815);
  row(upper, 0.372, sideZ + (end - sideZ) * 0.441, 0.909);
  row(upper, 0.249, sideZ + (end - sideZ) * 0.291, 1.013);
  row(upper, 0, sideZ, 1.087);
  g.pile(0);
  sculptedNose(
    g,
    f,
    noseY,
    end - (reef ? 0.114 : grazer ? 0.079 : rabbit ? 0.061 : deer ? 0.148 : otter ? 0.094 : 0.16),
    pad,
  );
  if (opening > 0.054) {
    const k = f.mouth === 4 ? 0.074 : f.teeth === 5 ? 0.244 : 0.211;
    tongue(
      g,
      [0, lip + 0.058 - opening, lipZ - k],
      f.mouth,
      width * (rabbit ? 0.224 : deer ? 0.253 : 0.294),
    );
  }
}
