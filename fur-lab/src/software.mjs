import { PI, rad, rgb, axes, mix, dot } from "./math.mjs";
import { stride, slots } from "./recipe.mjs";
// Software preview for systems where WebGL 2 is disabled.

export function makeCPU(soft) {
  let pixels = null,
    zbuffer = null;
  return (swatch, view) => {
    const {
      fiber,
      colors,
      scene,
      camera,
      palette: { coat },
    } = swatch;
    const { W, B, K, CX, CY, width, height, n, steps, isolate, inspect } = view;
    const w = width,
      h = height,
      s = w / W,
      m = K * s,
      fg = rgb(scene.back),
      bg = rgb(scene.bg),
      L = axes(scene.az, scene.alt).v,
      T = rgb(scene.tint).map((x) => x / 255);
    if (!pixels || pixels.width !== w || pixels.height !== h) {
      pixels = soft.createImageData(w, h);
      zbuffer = new Float32Array(w * h);
    }
    const pix = pixels.data;
    zbuffer.fill(-10);
    const q = Math.sin(camera.tilt * rad),
      xx = CX * s,
      yy = CY * s;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = (x - xx) / m,
          b = (yy - y) / (m * q),
          px = B.r[0] * a + B.r[2] * b,
          pz = B.r[2] * a - B.r[0] * b,
          d = Math.max(Math.abs(px), Math.abs(pz)) - 0.5,
          j = y * w + x;
        let c = d <= 0 ? fg : bg,
          fac =
            d <= 0
              ? 0.58
              : 0.84 + 0.26 * Math.exp(-1.3 * (px * px + pz * pz)) - 0.65 * Math.exp(-d * 23);
        if (d <= 0) zbuffer[j] = px * B.v[0] + pz * B.v[2];
        pix[4 * j] = c[0] * fac;
        pix[4 * j + 1] = c[1] * fac;
        pix[4 * j + 2] = c[2] * fac;
        pix[4 * j + 3] = 255;
      }
    const power = scene.power / 100,
      fill = scene.fill / 100,
      scale = scene.length / (1000 * scene.side),
      ev = 2 ** (scene.exposure / 200),
      back = (Math.max(0, -dot(B.v, L)) ** 2 * scene.trans) / 100;
    const half = L.map((v, k) => v + B.v[k]),
      mag = Math.hypot(...half);
    for (let i = 0; i < 3; i++) half[i] /= mag;
    const f = fiber;
    for (let i = 0; i < n; i++) {
      const a = i * stride;
      if (
        (isolate && coat && f[a + 3] !== coat - 1) ||
        f[a + 14] > (f[a + 13] * scene.density) / 100
      )
        continue;
      const x = f[a],
        z = f[a + 1],
        len = f[a + 2] * scale,
        dx = f[a + 4],
        dz = f[a + 5],
        il = 1 / Math.hypot(1, dx, dz),
        seed = f[a + 11],
        lock = f[a + 8] * Math.min(1, len * 9),
        bow = 0.36 * Math.sqrt(1 - il * il),
        freq = PI * (1.15 + f[a + 19] * 0.85),
        tone = Math.sqrt(Math.max(0.04, 1 + f[a + 12] * scene.variation * 0.019));
      let prevX = x,
        prevZ = z,
        prevY = 0,
        X = xx + (B.r[0] * x + B.r[2] * z) * m,
        Y = yy - (B.u[0] * x + B.u[2] * z) * m,
        D = x * B.v[0] + z * B.v[2];
      const sn = Math.sin(seed),
        cs = Math.cos(seed);
      for (let j = 1; j <= steps; j++) {
        const t = (inspect * 0.01 * j) / steps,
          l = seed + freq * t,
          b = seed * 3 + t * 13,
          curve = il * t * (0.69 + 0.31 * t),
          r1 = f[a + 6] * 0.212,
          r2 = f[a + 7] * 0.076 * t;
        const px =
            x +
            len * (dx * curve + r1 * (Math.sin(l) - sn) + r2 * Math.cos(b)) +
            lock * f[a + 9] * t * t,
          pz =
            z +
            len * (dz * curve + r1 * (Math.cos(l) - cs) + r2 * Math.sin(b)) +
            lock * f[a + 10] * t * t,
          py = len * t * (il + bow * (1 - t));
        const u = xx + m * (px * B.r[0] + pz * B.r[2]),
          v = yy - m * (px * B.u[0] + py * B.u[1] + pz * B.u[2]),
          depth = px * B.v[0] + py * B.v[1] + pz * B.v[2];
        const tx = px - prevX,
          ty = py - prevY,
          tz = pz - prevZ,
          mt = 1 / Math.max(0.0000001, Math.sqrt(tx * tx + ty * ty + tz * tz)),
          hL = (tx * L[0] + ty * L[1] + tz * L[2]) * mt,
          cs2 = (tx * half[0] + ty * half[1] + tz * half[2]) * mt;
        const dif = Math.sqrt(Math.max(0, 1 - hL * hL)),
          vis = 1 - (1 - t) * scene.shadow * 0.009,
          light = power * vis * (0.16 + 0.84 * dif) * (0.46 + 0.62 * L[1]);
        const sh =
          scene.sheen *
          0.26 *
          Math.exp(-((cs2 + 0.08) ** 2) * (145 - scene.rough * 1.33)) *
          vis *
          power;
        const base =
          ev *
          tone *
          Math.sqrt((0.24 + 0.76 * t) * (fill * (0.52 + 0.48 * t) + scene.rim * 0.002 * t * t));
        const hit = ev * tone * Math.sqrt((0.24 + 0.76 * t) * (light + back * power)),
          rr = Math.sqrt(base * base + hit * hit * T[0]),
          gg = Math.sqrt(base * base + hit * hit * T[1]),
          bb = Math.sqrt(base * base + hit * hit * T[2]);
        const N = Math.max(1, Math.ceil(Math.max(Math.abs(u - X), Math.abs(v - Y)))),
          wide = Math.min(
            5,
            Math.round(
              ((m * 0.00106 * f[a + 15] * scene.thickness) / 100) *
                (1 - scene.taper * 0.01 * t * t),
            ),
          );
        for (let p = 1; p <= N; p++) {
          let k = p / N,
            U = Math.floor(mix(X, u, k)),
            V = Math.floor(mix(Y, v, k)),
            Z = mix(D, depth, k);
          if (U < 0 || U >= w || V < 0 || V >= h) continue;
          const c =
            4 * (i * slots + Math.round(((inspect * 0.01 * (j - 1 + k)) / steps) * (slots - 1)));
          for (let o = 0; o < Math.max(1, wide); o++) {
            let f = V * w + U + (o - (wide >> 1)) * (Math.abs(u - X) < Math.abs(v - Y) ? 1 : w);
            if (Z > zbuffer[f]) {
              zbuffer[f] = Z;
              pix[4 * f] = colors[c] * rr + sh;
              pix[4 * f + 1] = colors[c + 1] * gg + sh;
              pix[4 * f + 2] = colors[c + 2] * bb + sh;
            }
          }
        }
        X = u;
        Y = v;
        D = depth;
        prevX = px;
        prevY = py;
        prevZ = pz;
      }
    }
    soft.putImageData(pixels, 0, 0);
  };
}
