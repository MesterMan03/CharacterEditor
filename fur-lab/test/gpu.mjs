import { createSwatch } from "../src/swatch.mjs";
import { presets } from "../src/recipe.mjs";
import { levels, makeView } from "../src/view.mjs";
import { makeGPU, contextOptions } from "../src/webgl.mjs";
import * as shaders from "../web/shaders.mjs";
import moonrise from "../examples/Moonrise.json";

const width = 1024,
  height = 800;
const frames = [];
const capture = location.hash === "#frames";
function createRunner(legacy) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "width:" + width + "px;height:" + height + "px";
  document.body.append(canvas);
  const gl = canvas.getContext("webgl2", contextOptions);
  if (!gl) throw Error("WebGL 2 unavailable");
  const lab = legacy ? window.original(canvas) : createSwatch();
  const renderer = legacy ? lab.setup(gl) : makeGPU(gl, shaders);
  const sync = new Uint8Array(4);
  function draw(quality, solo = 0, inspect = 100) {
    if (legacy) lab.draw(quality, solo, inspect);
    else {
      lab.palette.coat = solo;
      const view = makeView(lab.camera, width, height, { quality, isolate: !!solo, inspect });
      if (canvas.width !== view.width || canvas.height !== view.height) {
        canvas.width = view.width;
        canvas.height = view.height;
      }
      renderer(lab, view);
    }
  }
  function edit(tool, x) {
    if (legacy) lab.edit(tool, [[x, 0, 0, 1, 1]]);
    else {
      lab.beginStroke(tool, x, 0);
      lab.endStroke();
    }
  }
  function pixels() {
    const bytes = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error("WebGL render failed");
    return bytes;
  }
  function barrier() {
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sync);
  }
  return { gl, lab, edit, draw, pixels, barrier };
}

function verify(a, b) {
  const checks = {};
  function check(name, quality, solo, tip) {
    a.draw(quality, solo, tip);
    b.draw(quality, solo, tip);
    const x = a.pixels(),
      y = b.pixels();
    if (x.length !== y.length) throw Error("Different frame sizes");
    let changed = 0,
      maxDelta = 0,
      contrast = false;
    for (let i = 0; i < x.length; i += 4) {
      let delta = 0;
      for (let k = 0; k < 4; k++) delta = Math.max(delta, Math.abs(x[i + k] - y[i + k]));
      if (delta) changed++;
      maxDelta = Math.max(maxDelta, delta);
      if (Math.abs(x[i] - x[0]) > 20) contrast = true;
    }
    if (!contrast) throw Error("Blank frame for " + name);
    checks[name] = { pixels: x.length / 4, changed, maxDelta };
    if (capture) {
      const link = document.createElement("a");
      link.download = name.replaceAll(" ", "-") + ".png";
      link.href = a.gl.canvas.toDataURL("image/png");
      link.textContent = "Save " + name;
      frames.push(link, document.createElement("br"));
    }
  }
  for (let q = 0; q < 3; q++) check("Red fox " + levels[q].name, q);
  for (let id = 1; id < presets.length; id++) {
    for (const r of [a, b]) r.lab.reset(id);
    check(presets[id], 1);
  }
  for (const r of [a, b]) r.lab.load(structuredClone(moonrise));
  check("Moonrise", 1);
  for (const r of [a, b]) {
    r.lab.camera.yaw = 151;
    r.lab.camera.tilt = 9;
    r.lab.scene.az = 47;
    r.lab.scene.alt = 13;
  }
  check("Moonrise side, partial guard", 1, 3, 61);
  for (const r of [a, b]) {
    r.lab.reset(4);
    r.lab.camera.tilt = 90;
  }
  check("Plush top", 1);
  for (const r of [a, b]) r.edit("Curl", 0.1);
  check("Plush curl", 1);
  for (const r of [a, b]) r.edit("Band", -0.1);
  check("Plush band", 1);
  return checks;
}

// Include the cost of a blocking readback on both paths. This is completion latency,
// never presented FPS or a claim about pure GPU execution time.
function measure(a, b) {
  const results = {};
  for (const [q, kind] of [
    [0, "orbit"],
    [1, "orbit"],
    [2, "orbit"],
    [1, "light"],
    [1, "groom"],
    [1, "dye"],
  ]) {
    for (const r of [a, b]) {
      r.lab.reset(0);
      Object.assign(r.lab.camera, { yaw: 23, tilt: 43, x: 0, y: 0, zoom: 1 });
      Object.assign(r.lab.brush, {
        size: 12,
        strength: 68,
        hard: 40,
        mirrorX: false,
        mirrorY: false,
      });
      if (r.lab.setOptions) r.lab.setOptions({ pigment: "#fff1d1" });
      else r.lab.palette.pigment = "#fff1d1";
      r.draw(q);
      r.barrier();
    }
    const original = [],
      extracted = [];
    for (let i = 0; i < 66; i++) {
      for (const r of i % 2 ? [a, b] : [b, a]) {
        const t = performance.now();
        if (kind === "orbit") r.lab.camera.yaw += 0.9;
        if (kind === "light") r.lab.scene.az += 0.9;
        if (kind === "groom" || kind === "dye")
          r.edit(kind === "groom" ? "Lift" : "Solid", (i - 33) / 100);
        r.draw(q);
        r.barrier();
        if (i >= 6) (r === a ? original : extracted).push(performance.now() - t);
      }
    }
    for (const r of [a, b])
      if (r.gl.getError() !== r.gl.NO_ERROR || r.gl.isContextLost())
        throw Error("GPU error while timing");
    const stats = (list) => {
      list.sort((a, b) => a - b);
      return { medianMs: +((list[29] + list[30]) / 2).toFixed(2), p95Ms: +list[56].toFixed(2), samplesMs: list };
    };
    results[levels[q].name + " " + kind] = {
      original: stats(original),
      extracted: stats(extracted),
    };
  }
  return results;
}
// Install counters only after timing, so instrumentation can't affect the baseline.
function audit(r) {
  const counts = {};
  const gl = r.gl;
  let strands, surfaces, roots, dye;
  for (const [name, hit] of Object.entries({
    drawArraysInstanced: () => strands++,
    drawArrays: () => surfaces++,
    bufferSubData: () => roots++,
    texSubImage2D: () => dye++,
  })) {
    const fn = gl[name].bind(gl);
    gl[name] = (...args) => {
      hit();
      return fn(...args);
    };
  }
  function check(label, expected) {
    strands = surfaces = roots = dye = 0;
    r.draw(1);
    counts[label] = { strands, surfaces, roots, dye };
    if (surfaces !== 2 || [strands, roots, dye].join() !== expected)
      throw Error(label + " unexpected draw or upload count");
  }
  r.lab.reset(0);
  check("initial", "2,1,1");
  r.lab.camera.yaw += 12;
  check("orbit", "1,0,0");
  r.lab.scene.power += 2;
  check("power", "1,0,0");
  r.lab.scene.az += 7;
  check("light", "2,0,0");
  r.edit("Band", 0.15);
  check("dye", "1,0,1");
  r.edit("Curl", 0.15);
  check("groom", "2,1,0");
  return counts;
}
function run() {
  const a = createRunner(true),
    b = createRunner(false);
  const gl = b.gl;
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const checks = verify(a, b);
  const samples = gl.getParameter(gl.SAMPLES);
  if (Object.values(checks).some((r) => r.changed))
    throw Error("Pixel mismatch " + JSON.stringify(checks));
  const timings = capture || /swiftshader|llvmpipe|software/i.test(renderer) ? null : measure(a, b);
  const counts = audit(b);
  audit(a);
  return {
    renderer,
    browser: navigator.userAgent,
    width,
    height,
    dpr: 1,
    samples,
    warmup: timings ? 6 : 0,
    measured: timings ? 60 : 0,
    checks,
    timings,
    counts,
  };
}
let report;
try {
  report = run();
} catch (error) {
  report = { error: String(error), stack: error.stack };
}
const output = document.createElement("pre");
output.textContent = JSON.stringify(report, null, 2);
document.body.replaceChildren(output, ...frames);
