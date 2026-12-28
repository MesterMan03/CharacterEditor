import { clamp, mix, smooth } from "../math.ts";
import { profile, type Body } from "./catalog.ts";
import { combine, plush, tint, type Builder } from "./geometry.ts";

// Head space has the chin at -1 and the vertex at +1. These panels start
// inside the skull. The wide end rolls back under the backing, and the comb
// continues along the taper so a close clip still leaves a shaped silhouette.
type Lock = [x: number, y: number, z: number, width: number, thickness: number];
function lock(g: Builder, path: Lock[], base: string, tip: string, mm: number, vane = false) {
  g.pile(mm);
  g.sweep(
    path,
    (t, x, z) => {
      const rim = smooth((t - 0.58) * 3.1 + (vane ? 0.33 : 0.14) * x * x);
      const shaft = vane ? 0.082 * Math.exp(-86 * x * x) : 0;
      return tint(combine(base, tip, rim), 0.81 + 0.18 * smooth(t * 2.7) + 0.045 * z + shaft);
    },
    plush,
    14,
    18,
    [0, 1, 0],
  );
}

// A single turning cheekbone from the whisker bed to the ear root.
// The silhouette has a high point over the jaw hinge, a hollow below the
// eye, and a bevel that catches the side light all the way to the nape.
export function cheekPad(g: Builder, b: Body) {
  const form = b.face.cheeks;
  const [coat, bib, points, accent] = b.colors;
  const vane = form === 10,
    spiked = form === 11,
    round = form === 9,
    fine = form === 12,
    sideburn = form === 13;
  const pad = round ? 0.337 : fine ? 0.222 : vane ? 0.237 : 0.296;
  const deep = fine ? 0.29 : sideburn ? 0.461 : round ? 0.367 : vane ? 0.319 : 0.351;
  // A flat face has no whisker bed to turn into. Tuck those tips
  // under the shell instead of leaving two little peaks in front of it.
  const nose =
    b.face.muzzle === 13
      ? 0.758
      : b.face.muzzle === 12
        ? 0.994
        : round
          ? 1.198
          : fine
            ? 1.193
            : 1.256;
  const reach = sideburn ? 0.583 : round ? 0.524 : fine ? 0.442 : 0.638;
  const count = 38,
    rings = 34;
  let previous: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings,
      a = t * Math.PI;
    const q = (1 - Math.cos(a)) * 0.5;
    const roundness = Math.max(0, Math.sin(a)) ** (round ? 0.956 : 1.064);
    const arch = Math.sin(q * Math.PI * 0.94);
    const rise = 0.11 * arch + (form === 8 ? 0.151 : spiked ? 0.119 : round ? 0.114 : 0) * q;
    const drop = sideburn ? 0.212 * smooth(q * 2.21) : 0;
    const cx =
      0.267 +
      (fine ? 0.399 : round ? 0.436 : 0.483) * smooth(q * 2.726) +
      0.028 * arch -
      0.15 * smooth((q - 0.57) * 2.86);
    const cy = -0.423 + rise - drop - 0.043 * Math.sin(q * 7.1) - 0.073 * q - (vane ? 0.037 : 0);
    const cz = mix(nose, -reach, q);
    const row: number[] = [];
    for (let i = 0; i < (!j || j === rings ? 1 : count); i++) {
      const u = (i * 2 * Math.PI) / count;
      const x = Math.sin(u) * roundness,
        y = Math.cos(u) * roundness;
      const bevel = x * pad * (1 - 0.126 * y);
      const px = cx + bevel;
      const py = cy + y * deep + 0.048 * x + 0.072 * q * x - 0.026 * x * x;
      const pz = cz - 0.114 * bevel + 0.037 * y;
      const mask =
        py +
        (round ? 0.225 : 0.251) +
        0.086 * px +
        0.092 * q +
        0.071 * Math.sin(5.3 * q) -
        0.096 * smooth((px - 0.745) * 3.92);
      const boundary = smooth(mask * 8.6 + 0.38);
      const tinge = 0.175 * smooth((q - 0.455) * 2.68);
      const color = combine(
        bib,
        combine(coat, accent, tinge),
        Math.max(boundary, smooth((q - 0.478) * 3.591)),
      );
      const nap = smooth((q + 0.123 * x - 0.074) * 2.24);
      g.pile(5 + (fine ? 10 : round ? 17 : vane ? 12 : sideburn ? 34 : 24) * nap, [
        0.83 - 0.91 * q,
        sideburn ? -1.12 : -0.581 + 0.39 * y + 0.265 * q,
        -0.46 - 0.8 * q,
      ]);
      row.push(g.vertex(px, py, pz, tint(color, 0.93 + 0.061 * y + 0.03 * arch), plush));
    }
    if (j) g.band(previous, row);
    previous = row;
  }
  if (vane) {
    // A fan of staggered vanes with a diagonal leading edge. The shafts
    // sit inside the cheek and the tips hang free below the next layer.
    for (let i = 0; i < 4; i++) {
      const level = i / 3;
      const y = 0.246 - 0.593 * level;
      const dx = 0.144 * Math.sin(2.943 * level);
      const rear = -1.118 + 0.674 * level + 0.079 * Math.sin(i * 3.47);
      const base = combine(coat, bib, smooth((level - 0.41) * 1.651));
      const tip = combine(points, base, 0.449 + 0.226 * level);
      lock(
        g,
        [
          [0.519, y - 0.072, 0.459, 0, 0],
          [0.856, y - 0.036, 0.247, 0.151, 0.17],
          [0.911 + dx * 0.52, y - 0.032, -0.026, 0.143, 0.202],
          [0.976 + dx, y - 0.119 - 0.133 * level, rear * 0.624, 0.103, 0.149],
          [0.95 + dx, y - 0.479 + 0.049 * Math.sin(i * 5.33), rear, 0, 0],
        ],
        base,
        tip,
        8,
        true,
      );
    }
  } else if (spiked || form === 8 || sideburn) {
    const layers = sideburn ? 3 : 2;
    for (let i = 0; i < layers; i++) {
      const level = i / (layers - 1);
      const y = 0.061 - level * (sideburn ? 0.384 : 0.43);
      const dy = sideburn
        ? -0.46 - 0.26 * level
        : spiked
          ? 0.227 - 0.35 * level
          : 0.092 - 0.213 * level;
      const z = spiked ? -1.003 + 0.228 * level : sideburn ? -0.492 : -0.714 + 0.264 * level;
      const x = spiked
        ? 1.251 - 0.066 * level
        : sideburn
          ? 1.073 - 0.086 * level
          : 1.078 - 0.029 * level;
      const base = combine(coat, bib, smooth((level - 0.47) * 2.22) * (spiked ? 0.34 : 0.88));
      const size = sideburn ? 0.195 : 0.217;
      lock(
        g,
        [
          [0.55, y - 0.074, 0.401, 0, 0],
          [0.878, y - 0.083, 0.204, 0.168, size],
          [0.972, y - 0.066 + dy * 0.41, -0.143, 0.166, size * 0.97],
          [x - 0.067, y + dy * 0.708, z * 0.763, 0.103, size * 0.462],
          [x, y + dy, z, 0, 0],
        ],
        base,
        spiked ? accent : combine(base, coat, 0.42),
        spiked ? 6 : 23,
      );
    }
  }
  g.pile(0);
}

// Sweep the fabric back from a common hairline. Each section starts
// inside the brow, rises around the crown and turns over on its way
// back down. A parting moves both the nap and the depth of the valley.
export function forelock(g: Builder, b: Body) {
  const style = b.face.fringe;
  const [coat, , , accent] = b.colors;
  const f = b.face.fit?.fringe;
  const root = f?.color ?? coat;
  const colour = f?.patch ?? combine(root, accent, 0.42);
  const wave = style === 9,
    parted = style === 10,
    flame = style === 11,
    feather = style === 12;
  // Rounded sections transported along each arc avoid the knifed edge
  // of a flattened sheet when the lock turns back over the forehead.
  const lay = (path: Lock[], length: number, gain = 1) => {
    g.pile(length);
    g.sweep(
      path,
      (t, x, z) => {
        const valley = Math.cos(8.681 * x + 3.74 * t);
        const guard = smooth((t - 0.588 + 0.072 * valley + 0.067 * x) * 3.211);
        const color = combine(root, colour, guard * (feather ? 1 : 0.793));
        return tint(
          color,
          gain * (0.913 + 0.065 * valley + 0.044 * z + 0.06 * Math.sin(t * Math.PI)),
        );
      },
      plush,
      24,
      28,
      [0, 0, 1],
    );
  };
  if (wave) {
    lay(
      [
        [0.236, 0.613, 0.281, 0, 0],
        [0.197, 0.827, 0.426, 0.224, 0.21],
        [0.071, 1.008, 0.427, 0.298, 0.234],
        [-0.215, 1.164, 0.327, 0.251, 0.186],
        [-0.487, 1.298, 0.033, 0, 0],
      ],
      23,
    );
    lay(
      [
        [0.232, 0.554, 0.369, 0, 0],
        [0.233, 0.756, 0.647, 0.172, 0.106],
        [-0.039, 0.896, 0.696, 0.189, 0.139],
        [-0.311, 1.002, 0.504, 0.171, 0.118],
        [-0.568, 1.014, 0.169, 0, 0],
      ],
      17,
      1.03,
    );
  } else if (parted) {
    for (const s of [-1, 1]) {
      const lean = s < 0 ? 0.051 : -0.026;
      lay(
        [
          [-0.045, 0.597, 0.141, 0, 0],
          [0.124 * s, 0.944, 0.357, 0.191, 0.152],
          [0.256 * s, 0.943 + lean, 0.554, 0.229, 0.163],
          [0.461 * s, 0.829 + lean, 0.673, 0.172, 0.137],
          [0.702 * s, 0.556 + lean, 0.596, 0, 0],
        ],
        20,
      );
      lay(
        [
          [-0.034, 0.568, 0.335, 0, 0],
          [0.023 * s, 0.921, 0.449, 0.136, 0.15],
          [0.048 * s, 0.967 + lean, 0.726, 0.168, 0.128],
          [0.203 * s, 0.847 + lean, 0.857, 0.136, 0.117],
          [0.422 * s, 0.709 + lean, 0.839, 0, 0],
        ],
        15,
        1.061,
      );
    }
  } else if (flame) {
    lay(
      [
        [0, 0.617, 0.431, 0, 0],
        [-0.051, 0.868, 0.447, 0.296, 0.238],
        [0.085, 1.162, 0.229, 0.281, 0.226],
        [0.278, 1.377, -0.016, 0.167, 0.166],
        [0.276, 1.578, -0.338, 0, 0],
      ],
      28,
    );
  } else if (feather) {
    for (const s of [-1, 1])
      for (let i = 0; i < 2; i++) {
        const d = 0.242 * i;
        lay(
          [
            [0.269 * s, 0.562, -0.176, 0, 0],
            [(0.343 - d) * s, 0.828, 0.077, 0.201, 0.143],
            [(0.452 - d) * s, 0.988, 0.331, 0.193, 0.126],
            [(0.415 - d) * s, 0.905 + 0.078 * i, 0.546, 0.142, 0.111],
            [(0.203 - d) * s, 0.735 - 0.112 * i, 0.734 + 0.17 * i, 0, 0],
          ],
          8,
        );
      }
  } else {
    for (let i = 0; i < 3; i++) {
      const d = i * 0.153;
      lay(
        [
          [-0.326, 0.532, 0.078, 0, 0],
          [-0.332 + d, 0.861, 0.324, 0.189, 0.203],
          [-0.247 + d, 0.986 + 0.047 * i, 0.589 - 0.139 * i, 0.216, 0.169],
          [0.131 + d, 0.88 + 0.079 * i, 0.808 - 0.115 * i, 0.182, 0.142],
          [0.467 + d, 0.631 + 0.009 * i, 0.837 - 0.223 * i, 0, 0],
        ],
        19,
        0.97 + 0.031 * i,
      );
    }
  }
  if (flame || feather) {
    const layers = feather ? 5 : 3;
    for (let i = 0; i < layers; i++) {
      const s = (i / (layers - 1)) * 2 - 1;
      const base = 0.333 * s;
      const height = (flame ? 1.191 : 1.052) - 0.124 * s * s;
      const swing = (flame ? 0.185 : 0.048) + 0.181 * s;
      const tip = height + (flame ? 0.268 : 0.231) + 0.128 * Math.sin(3.1 * i + 0.576);
      lock(
        g,
        [
          [base * 0.457, 0.641, 0.32, 0, 0],
          [base * 0.689, 0.882, 0.388, 0.199, 0.168],
          [base + swing * 0.421, height, 0.266, 0.177, 0.142],
          [base + swing * 0.757, mix(height, tip, 0.626), 0.018, 0.117, 0.103],
          [base + swing, tip, flame ? -0.571 : -0.359, 0, 0],
        ],
        root,
        colour,
        flame ? 22 : 7,
        feather,
      );
    }
  }
  g.pile(0);
}

export function crownLocks(g: Builder, b: Body) {
  const style = b.face.crown ?? 0;
  if (!style) return;
  g.region("crown");
  const [coat, bib, points, accent] = b.colors;
  const root = b.face.fit?.crown?.color ?? coat;
  const tip =
    b.face.fit?.crown?.patch ??
    (style === 3 ? points : style === 4 || style === 7 ? accent : combine(root, accent, 0.32));
  const short = style === 6,
    wisp = style === 2,
    quill = style === 4,
    bird = style === 3,
    wild = style === 5,
    mane = style === 7;
  // A continuous bias-cut hood. The centre travels from the temples over
  // the occiput and down into the nape. Offset the parting, flutes and
  // guard tips along the grain so the silhouette breaks up as it turns.
  const length = mane
    ? 1.17
    : short
      ? 0.27
      : wisp
        ? 0.51
        : bird
          ? 0.97
          : quill
            ? 0.49
            : wild
              ? 0.92
              : 0.731;
  const volume = short
    ? 0.016
    : wisp
      ? 0.044
      : bird
        ? 0.079
        : wild
          ? 0.127
          : mane
            ? 0.179
            : quill
              ? 0.056
              : 0.072;
  const sweep = wisp
    ? 0.461
    : short
      ? -0.297
      : quill
        ? 0
        : bird
          ? 0.061
          : wild
            ? -0.377
            : mane
              ? 0.11
              : 0.227;
  const arc = short
    ? 2.928
    : wisp
      ? 3.207
      : quill
        ? 3.356
        : wild
          ? 3.368
          : bird
            ? 3.665
            : mane
              ? 3.943
              : 3.433;
  const reach = short ? 1.281 : wisp ? 1.013 : quill ? 0.879 : bird ? 1.206 : 1.084;
  const rows = 46,
    cols = 68;
  let previous: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      row: number[] = [];
    const down = smooth((t - 0.409) * 2.113);
    const pole = Math.pow(Math.sin(Math.PI * t), 0.646);
    for (let i = 0; i <= cols; i++) {
      const s = (2 * i) / cols - 1,
        u = Math.abs(s);
      const rib =
        0.56 * Math.sin(16 * s + 7 * t + 0.38) +
        0.29 * Math.sin(27 * s - 10 * t) +
        0.15 * Math.sin(41 * s + 13 * t);
      const flow =
        reach * s +
        0.143 * Math.sin(2.55 * s + 0.41) * Math.sin(5.2 * t) +
        sweep * pole * (1 - u * u) * 0.793;
      const peak = short
        ? 0.357 * u
        : wisp
          ? -0.393 * s
          : quill
            ? -0.287 * u
            : bird
              ? -0.137 * u
              : wild
                ? -0.139 * s
                : 0.269 * u;
      const along =
        -0.947 +
        t * arc +
        peak * (t - 0.149) +
        (wild ? 0.204 : bird ? 0.151 : short ? 0.061 : 0.133) * rib * down;
      const x = Math.sin(flow),
        y = Math.cos(along),
        z = -Math.sin(along);
      const shoulder = Math.cos(flow);
      const ridge = 0.6 + 0.4 * Math.cos(8.7 * flow - 5.01 * t + 0.16);
      const dart = 0.45 + 0.55 * Math.cos(19.2 * s + 4.38 * t - 1.6 * flow);
      const parting = Math.exp(-((s + 0.169 - 0.166 * t - sweep * 0.17) ** 2) * 143);
      const bulk = volume * (0.39 + 0.86 * pole + 0.47 * ridge + 0.231 * rib - 0.342 * parting);
      const feather = bird ? 0.051 * dart : quill ? 0.024 * dart : 0.013 * dart;
      const taper = smooth((u - 0.779) / 0.221);
      const tuck = Math.max(taper, smooth((0.155 - t) / 0.146), smooth((t - 0.815) / 0.185));
      const r = (1.017 + bulk + feather) * (1 - 0.416 * tuck);
      const px = x * r * (0.91 + (short ? 0.061 : wisp ? 0.118 : wild ? 0.19 : 0.123) * down);
      const py =
        y * r * (0.944 + 0.043 * dart) * shoulder ** 0.89 -
        (0.246 + 0.429 * volume) * down * (length + 0.198 * rib);
      const pz =
        z * r * shoulder * (short ? 0.996 : quill ? 1.071 : bird ? 1.093 : 1) - 0.065 * down;
      const edge = 0.819 - (bird ? -0.136 : wisp ? 0.137 : 0.101) * u - 0.038 * rib;
      const guard = smooth((t - edge + 0.063) * 8.849);
      const stripe = smooth(
        ((wisp ? 0.286 : 0.166) - Math.abs(s + 0.091 * Math.sin(7 * t))) * 9.16,
      );
      const saddle = smooth((t - (short ? 0.472 : 0.286)) * 5.71);
      const arcLine = Math.abs(t - 0.671 + 0.178 * u - 0.037 * rib);
      const brow = 0.46 * smooth((0.083 - arcLine) * 18.4);
      const paint = short
        ? (0.236 + 0.253 * guard) * saddle - 0.157 * brow
        : quill
          ? (0.721 * stripe + 0.331 * guard) * saddle
          : bird
            ? 0.314 * guard + brow * saddle + 0.09 * parting
            : wisp
              ? (0.408 * stripe + 0.584 * guard) * saddle
              : wild
                ? 0.333 * down + 0.474 * guard + 0.271 * ridge * saddle
                : mane
                  ? 0.381 * down + 0.522 * guard + 0.14 * parting
                  : 0.677 * guard + 0.085 * down + 0.222 * stripe * saddle;
      const strand = combine(root, tip, clamp(paint));
      const tinting = 0.973 + 0.033 * dart + 0.046 * rib - 0.112 * parting - 0.107 * taper;
      const mm =
        (short ? 11 : wisp ? 20 : bird ? 8 : mane ? 38 : 23) *
        (0.661 + 0.399 * down + 0.176 * ridge + 0.22 * rib);
      g.pile(mm, [s * 0.561 + 0.12 * rib + sweep * 0.63, z - 0.354 * down, -y - 0.541]);
      row.push(g.vertex(px, py, pz, tint(strand, tinting), plush));
    }
    if (j) g.band(previous, row, false);
    previous = row;
  }
  // Standing locks start under the hood and run tangentially out of it.
  // Avoid a hard row of ends where the crest meets the back of the head.
  const locks = quill ? 5 : wild ? 5 : wisp ? 2 : short || style === 1 ? 0 : bird ? 4 : 3;
  for (let i = 0; i < locks; i++) {
    const s = (2 * i) / (locks - 1) - 1,
      u = Math.abs(s);
    const x = (quill ? 0.37 : wisp ? 0.238 : bird || wild ? 0.558 : 0.451) * s;
    const turn = Math.sin(6.48 * s + 2.42);
    const y =
      1.051 +
      (quill ? 0.228 : wisp ? 0.123 : wild ? 0.112 : 0.049) -
      u * (wisp ? 0.052 : 0.259) +
      0.069 * turn;
    const rear =
      (quill ? -1.357 : wild ? -1.326 : wisp ? -0.566 : bird ? -1.262 : -1.141) +
      0.163 * u +
      0.106 * turn;
    const high = quill ? 1.346 : wisp ? 1.109 : wild ? 0.784 : bird ? 0.542 : 0.449;
    const end = high - (wisp ? 0.106 : 0.462) * u - 0.145 * turn;
    const wide = quill ? 0.132 : wisp ? 0.203 : bird ? 0.224 : 0.26;
    const thick = quill ? 0.135 : wisp ? 0.114 : 0.17;
    lock(
      g,
      [
        [x * 0.23, 0.605, 0.431, 0, 0],
        [x * 0.676, 0.856 - 0.109 * u, 0.176, wide, thick],
        [x * 0.94 + sweep * 0.406, y - 0.091, -0.216, wide * 1.023, thick],
        [x * 1.21 + sweep * 0.93, mix(y, end, 0.34), rear * 0.68, wide * 0.616, thick * 0.716],
        [x * 1.39 + sweep, end, rear, 0, 0],
      ],
      root,
      combine(root, tip, quill ? 1 : wisp ? 0.587 : 0.788),
      quill ? 7 : bird ? 8 : 18,
      quill || bird,
    );
  }
  if (bird || wild || mane) {
    // Offset the lower feathers from the shoulder. The outline tapers
    // under the jaw while the spine is filled by the continuous hood.
    const count = mane ? 4 : 3;
    for (const side of [-1, 1])
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1),
          // The last feather sweeps behind the rigid return on a visor.
          a = 0.44 + (b.face.visor ? 0.351 : 0.713) * t;
        const x = side * Math.sin(a),
          z = -Math.cos(a);
        const startY = 0.473 - 0.086 * t;
        const end =
          (mane ? -1.136 : bird ? -0.843 : -0.467) +
          (bird ? 0.099 : 0.328) * t +
          0.091 * Math.sin(i * 3.72 + side);
        const r = mane ? 1.221 : bird ? 1.128 : 1.245;
        const base = bird ? combine(root, bib, 0.211) : root;
        lock(
          g,
          [
            [x * 0.61, startY + 0.21, z * 0.5, 0, 0],
            [x * 0.849, startY + 0.03, z * 0.92, 0.279, 0.215],
            [x * r * 0.913, startY - 0.321, z * r, 0.238, mane ? 0.272 : 0.168],
            [x * r * 1.006, mix(0, end, 0.416), z * r - 0.083, 0.201, mane ? 0.184 : 0.113],
            [x * r * (bird ? 0.913 : 1.083), end, z * r - (bird ? 0.059 : 0.179), 0, 0],
          ],
          base,
          tip,
          bird ? 7 : mane ? 34 : 19,
          bird,
        );
      }
  }
  g.pile(0);
  g.region();
}

// Roll from beneath the jaw into the shoulder slope. Its W-shaped hem
// follows the chest instead of revolving a horizontal tube around the neck.
export function neckRuff(g: Builder, b: Body) {
  const style = b.face.ruff ?? 0;
  if (!style) return;
  g.region("ruff");
  const h = profile(b, "head"),
    n = profile(b, "neck"),
    c = profile(b, "chest");
  const [coat, bib, points, accent] = b.colors;
  const base = b.face.fit?.ruff?.color ?? coat;
  const trim = b.face.fit?.ruff?.patch ?? (style === 3 ? points : style === 5 ? accent : base);
  const shawl = style === 1,
    front = style === 2,
    banded = style === 3,
    mantle = style === 4,
    frill = style === 5,
    tuft = style === 6;
  const rx = n.width / h.width,
    rz = n.depth / h.depth,
    dz = (-2 * h.bend) / h.depth;
  const rows = 32,
    cols = 96;
  let prev: number[] = [],
    first: number[] = [];
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1),
      row: number[] = [];
    const turn = smooth((t - 0.811) * 5.311);
    const nap = Math.sin(t * Math.PI) ** 0.805;
    const flare = smooth(t / 0.85);
    for (let i = 0; i < cols; i++) {
      const a = (i / cols) * Math.PI * 2,
        x = Math.sin(a),
        z = Math.cos(a);
      const bibWidth = shawl ? 0.36 : banded ? 0.21 : tuft ? 0.67 : 0.468;
      const point = clamp(z) ** (banded ? 2.54 : 4.7);
      const drape = tuft ? point : front ? smooth((z + 0.07) * 1.276) : 1;
      const wave =
        (frill ? 0.154 : 0.047) * Math.cos(14 * a + 1.6 * t) + 0.037 * Math.cos(9 * a + 0.53 * t);
      const valley = 0.07 * Math.exp(-62 * x * x) * point;
      const length =
        (mantle ? 0.513 : banded ? 0.519 : front ? 0.316 : tuft ? 0.182 : 0.379) +
        point * (tuft ? 0.322 : front ? 0.576 : banded ? 0.401 : 0.23) +
        wave * 1.156;
      const depth = 0.45 + (n.length / h.length) * 1.724 + length * drape;
      const py = -0.647 - depth * (t * 1.143 - 0.267 * turn) + valley * t;
      const width = mantle
        ? 0.443
        : frill
          ? 0.386
          : banded
            ? 0.245
            : front
              ? 0.147
              : tuft
                ? 0.052
                : 0.191;
      const extra = (width + wave + point * (tuft ? 0.175 : 0.137)) * drape;
      const tuck = (1 - 0.546 * turn) * (0.661 + 0.339 * smooth(t * 3.61));
      const f = flare * drape;
      const px = x * tuck * (mix(rx, Math.max(rx, (c.width / h.width) * 0.681), f) + extra * nap);
      const pz =
        dz +
        z *
          tuck *
          (mix(rz, Math.max(rz, (c.depth / h.depth) * 0.931), f) + extra * nap + 0.095 * point);
      const light = smooth((z - bibWidth - 0.108 * t + 0.61 * wave) * 5.1);
      const color = combine(base, b.face.fit?.ruff?.inner ?? bib, light);
      const shade = smooth((t - 0.648 + 0.61 * wave + 0.057 * Math.cos(7 * a)) * 13.3);
      const dye = combine(
        color,
        trim,
        shade * (banded ? 0.981 : frill ? 0.72 : mantle ? 0.53 : 0.184),
      );
      const mm = 4 + nap * (mantle ? 49 : frill ? 38 : tuft ? 31 : 41) * (0.943 + wave);
      g.pile(mm, [x * (0.428 + 0.346 * wave), -1.29, z * (0.468 + 0.377 * wave)]);
      row.push(g.vertex(px, py, pz, tint(dye, 0.868 + nap * 0.139 + 0.471 * wave), plush));
    }
    if (j) g.band(row, prev);
    else first = row;
    prev = row;
  }
  g.band(first, prev);
  g.pile(0);
  g.region();
}
