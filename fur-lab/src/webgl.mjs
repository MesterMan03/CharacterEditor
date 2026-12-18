import { mainUniforms, depthUniforms, shadowSize as D } from "./frame.mjs";
import { count, stride } from "./recipe.mjs";
export const contextOptions = {
  alpha: false,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: "high-performance",
};
export function makeGPU(
  gl,
  { vertex, fragment, depthFragment, surfaceVertex, backingFrag, floorFrag },
) {
  const shader = (type, source) => {
    let s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  };
  function program(v, f) {
    let p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, v));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const un = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      let a = gl.getActiveUniform(p, i);
      un[a.name] = [gl.getUniformLocation(p, a.name), a.type];
    }
    return (obj) => {
      gl.useProgram(p);
      for (let key in un) {
        let [l, t] = un[key],
          v = obj[key];
        if (t === gl.FLOAT) gl.uniform1f(l, v);
        else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v);
        else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v);
        else gl.uniform1i(l, v);
      }
    };
  }
  const main = program(vertex, fragment),
    depth = program(vertex, depthFragment),
    base = program(surfaceVertex, backingFrag),
    floor = program(surfaceVertex, floorFrag);
  function texture(unit, internal, w, h, format, type) {
    let t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (let k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (let k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    return t;
  }
  const atlas = texture(0, gl.RGBA8, 2048, 2048, gl.RGBA, gl.UNSIGNED_BYTE);
  const dp = texture(1, gl.DEPTH_COMPONENT24, D, D, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT),
    fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dp, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw Error("Shadow buffer unavailable");
  const hairs = gl.createVertexArray();
  gl.bindVertexArray(hairs);
  let data = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, data);
  gl.bufferData(gl.ARRAY_BUFFER, count * stride * Float32Array.BYTES_PER_ELEMENT, gl.DYNAMIC_DRAW);
  for (let k = 0; k < 5; k++) {
    gl.enableVertexAttribArray(k);
    gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 80, k * 16);
    gl.vertexAttribDivisor(k, 1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    Float32Array.from({ length: 28 }, (_, i) => i),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(5);
  gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 0, 0);
  const sheet = gl.createVertexArray();
  gl.bindVertexArray(sheet);
  let vs = [];
  function quad(a, b, c, d) {
    vs.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  let a = [-0.5, 0, -0.5],
    b = [0.5, 0, -0.5],
    c = [0.5, 0, 0.5],
    d = [-0.5, 0, 0.5],
    low = (p) => [p[0], -0.012, p[2]];
  quad(a, b, c, d);
  for (let [s, t] of [
    [a, b],
    [b, c],
    [c, d],
    [d, a],
  ])
    quad(s, t, low(t), low(s));
  quad(low(a), low(b), low(c), low(d));
  const plane = -0.014;
  quad([-18, plane, -18], [18, plane, -18], [18, plane, 18], [-18, plane, 18]);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearDepth(1);
  let last = "";

  // Revisions belong to a particular swatch. Each context observes them independently.
  let source = null,
    lastGroom = -1,
    lastDye = -1;
  return (swatch, view) => {
    const { fiber, colors, scene, groomRevision, dyeRevision } = swatch;
    const { width, height, n, steps } = view;
    const groomChanged = source !== swatch || lastGroom !== groomRevision;
    const dyeChanged = source !== swatch || lastDye !== dyeRevision;
    if (dyeChanged) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, 2048, gl.RGBA, gl.UNSIGNED_BYTE, colors);
    }
    if (groomChanged) {
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, fiber);
    }

    source = swatch;
    lastGroom = groomRevision;
    lastDye = dyeRevision;
    const u = mainUniforms(swatch, view);
    function strands() {
      gl.bindVertexArray(hairs);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (steps + 1) * 2, n);
    }
    const stamp = [
      scene.az,
      scene.alt,
      u.scaleLen,
      u.density,
      u.taper,
      u.width,
      steps,
      n,
      u.solo,
      u.tipLimit,
    ].join();
    if (groomChanged || last !== stamp) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, D, D);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      depth(depthUniforms(u));
      strands();
      last = stamp;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(...u.bg.map((v) => v * 0.84), 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(sheet);
    floor(u);
    gl.drawArrays(gl.TRIANGLES, 36, 6);
    base(u);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
    main(u);
    strands();
  };
}
