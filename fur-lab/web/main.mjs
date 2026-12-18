import { PI, clamp, rad, hex } from "../src/math.mjs";
import {
  stride,
  slots,
  layerNames,
  presets,
  gtools,
  ctools,
  ramp1,
  validate,
} from "../src/recipe.mjs";
import { makeRamp } from "../src/presets.mjs";
import { createSwatch } from "../src/swatch.mjs";
import { makeView, levels } from "../src/view.mjs";
import { makeGPU, contextOptions } from "../src/webgl.mjs";
import { makeCPU } from "../src/software.mjs";
import * as shaders from "./shaders.mjs";
import moonrise from "../examples/Moonrise.json";

const model = createSwatch();
const { fiber, brush, scene, camera, palette } = model;
let quality = 1,
  mode = "brush",
  tab = "Groom",
  spin = false,
  framePending = false,
  active = null,
  noticeTimer;
let canvas = document.getElementById("view");
const $ = (id) => document.getElementById(id),
  hud = $("hud"),
  pen = hud.getContext("2d");
const palettes = [
  "#241e26",
  "#51342e",
  "#a13e16",
  "#e77e2c",
  "#f9b851",
  "#fcebd4",
  "#fafafa",
  "#77858e",
  "#3da78b",
  "#c0548b",
];
let currentOption = "0";
$("preset").innerHTML =
  presets.map((v, i) => '<option value="' + i + '">' + v + "</option>").join("") +
  '<option value="6">Moonrise · demo</option>';
let isolate = false,
  inspect = 100;
function notify(s) {
  $("notice").textContent = s;
  $("notice").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("notice").hidden = true), 3200);
}

function stateButtons() {
  $("undo").disabled = !model.strokeCount;
  $("redo").disabled = !model.redoCount;
}
function undoOnce() {
  if (!active) {
    model.undo();
    stateButtons();
    request();
  }
}
function redoOnce() {
  if (!active) {
    model.redo();
    stateButtons();
    request();
  }
}
function refresh() {
  currentOption = String(model.preset);
  $("preset").value = currentOption;
  active = null;
  isolate = false;
  inspect = 100;
  initialScene = { ...scene };
  stateButtons();
  panel();
  request();
}
function reset(id) {
  model.reset(id);
  refresh();
}
function adopt(data) {
  model.load(data);
  sweep(false);
  refresh();
  setMode(mode);
}

let W = 0,
  H = 0,
  K = 1,
  CX,
  view,
  root,
  project,
  mouse = null;
function crosshair() {
  const g = pen;
  g.clearRect(0, 0, W, H);
  if (!mouse || mode !== "brush" || (active && active.mode !== "brush")) return;
  const [x, z] = root(...mouse);
  if (Math.max(Math.abs(x), Math.abs(z)) > 0.52 + brush.size / 100) return;
  for (let a of brush.mirrorX ? [1, -1] : [1])
    for (let b of brush.mirrorY ? [1, -1] : [1]) {
      const [u, v] = project(a * x, 0, b * z),
        q = (K * brush.size) / 100;
      g.beginPath();
      g.ellipse(u, v, q, q * Math.sin(camera.tilt * rad), 0, 0, PI * 2);
      g.lineWidth = 2.8;
      g.strokeStyle = "#102029af";
      g.stroke();
      g.lineWidth = 1.1;
      g.strokeStyle = "#fff7e6";
      g.stroke();
      g.beginPath();
      g.arc(u, v, 1.9, 0, PI * 2);
      g.fillStyle = "white";
      g.fill();
      g.strokeStyle = "#222";
      g.stroke();
    }
}
function resize() {
  view = makeView(camera, canvas.clientWidth, canvas.clientHeight, {
    quality,
    dpr: window.devicePixelRatio || 1,
    gpu: !!gpu,
    isolate,
    inspect,
  });
  ({ W, H, K, CX, root, project } = view);
  const { width: w, height: h } = view;
  $("zoom").textContent = Math.round(camera.zoom * 100) + "%";

  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const s = window.devicePixelRatio || 1;
  if (hud.width !== Math.round(W * s) || hud.height !== Math.round(H * s)) {
    hud.width = Math.round(W * s);
    hud.height = Math.round(H * s);
    pen.setTransform(s, 0, 0, s, 0, 0);
  }
}
function request() {
  if (!framePending) {
    framePending = true;
    requestAnimationFrame(render);
  }
}
let lastTime = 0;
function render(time) {
  framePending = false;
  resize();
  if (spin) {
    scene.az = ((scene.az + 180 + Math.min(90, time - lastTime) * 0.032) % 360) - 180;
    if ($("az")) {
      $("az").value = scene.az;
      $("azOut").textContent = Math.round(scene.az) + "°";
      dial();
    }
  }
  lastTime = time;

  (gpu || cpu)(model, view);
  crosshair();
  $("stat").textContent =
    (gpu ? "WebGL 2" : "CPU") +
    "  ·  1 × 1  ·  " +
    scene.side +
    " cm" +
    (isolate ? " · " + layerNames[palette.coat] : "") +
    (inspect < 100 ? " · " + inspect + "%" : "");
  if (spin) request();
}

let gpu = null,
  cpu = null;
function renderer() {
  let gl = canvas.getContext("webgl2", contextOptions);
  if (gl)
    try {
      gpu = makeGPU(gl, shaders);
    } catch (err) {
      console.error(err);
      notify("Shader setup failed. Using software preview.");
    }
  if (!gpu) {
    if (gl) {
      const old = canvas;
      canvas = old.cloneNode(false);
      old.replaceWith(canvas);
    }

    cpu = makeCPU(canvas.getContext("2d", { alpha: false }));
    quality = 0;
    $("quality").value = "0";
  }
}

const binders = [];
function slider(id, label, min, max, val, unit, cb, fmt = (n) => Math.round(n) + unit) {
  binders.push(() => {
    $(id).oninput = (e) => {
      let v = +e.target.value;
      $(id + "Out").textContent = fmt(v);
      cb(v);
    };
  });
  return (
    '<label class="slider"><span>' +
    label +
    '</span><input id="' +
    id +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    val +
    '" aria-label="' +
    label +
    '"><output id="' +
    id +
    'Out">' +
    fmt(val) +
    "</output></label>"
  );
}
function picker(id, label, val, cb) {
  binders.push(() => {
    const text = $(id + "Hex"),
      input = $(id);
    input.oninput = () => {
      cb(input.value);
      text.value = input.value.toUpperCase();
    };
    text.onchange = () => {
      const v = text.value.trim().replace(/^#/, "");
      if (/^[a-fA-F0-9]{6}$/.test(v)) {
        input.value = "#" + v;
        cb(input.value);
      } else notify("Use six hex digits, for example #A24D20.");
      text.value = input.value.toUpperCase();
    };
    text.onkeydown = (e) => {
      if (e.key === "Enter") text.blur();
    };
  });
  return (
    '<div class="colorline"><input type="color" id="' +
    id +
    '" value="' +
    val +
    '" aria-label="' +
    label +
    '"><input class="hex" maxlength="7" spellcheck="false" id="' +
    id +
    'Hex" value="' +
    val.toUpperCase() +
    '" aria-label="' +
    label +
    ' hex"><span>' +
    label +
    "</span></div>"
  );
}
function check(id, label, on, cb) {
  binders.push(() => {
    $(id).onchange = (e) => cb(e.target.checked);
  });
  return (
    '<label class="check"><input type="checkbox" id="' +
    id +
    '" ' +
    (on ? "checked" : "") +
    ">" +
    label +
    "</label>"
  );
}
function buttons(list, current, fn, cls = "grid") {
  const p = "set" + binders.length;
  binders.push(() =>
    document
      .querySelectorAll("#" + p + " button")
      .forEach((el, i) => (el.onclick = () => fn(list[i], i))),
  );
  return (
    '<div class="' +
    cls +
    '" id="' +
    p +
    '">' +
    list
      .map(
        (s) =>
          '<button class="' +
          (s === current ? "active" : "") +
          '" aria-pressed="' +
          (s === current) +
          '">' +
          s +
          "</button>",
      )
      .join("") +
    "</div>"
  );
}
function act(name, cb, cls = "") {
  let id = "act" + binders.length;
  binders.push(() => ($(id).onclick = cb));
  return '<button id="' + id + '" class="' + cls + '">' + name + "</button>";
}
function sg(key, label, min, max, unit = "%", fmt) {
  return slider(
    key,
    label,
    min,
    max,
    scene[key],
    unit,
    (v) => {
      scene[key] = v;
      if (key === "az" || key === "alt") {
        sweep(false);
        dial();
      }
      if (key === "length" || key === "density") stats();
      request();
    },
    fmt,
  );
}
function section(label, content) {
  return '<div class="section"><h3>' + label + "</h3>" + content + "</div>";
}
function hint(s) {
  return '<p class="tip">' + s + "</p>";
}
function drawRamp() {
  let c = $("rampLine");
  if (!c) return;
  const data = makeRamp(palette.ramp),
    st = [];
  for (let i = 0; i < slots; i++) {
    let col = hex(data.slice(i * 4, i * 4 + 3));
    st.push(col + " " + (100 * i) / slots + "% " + (100 * (i + 1)) / slots + "%");
  }
  c.style.background = "linear-gradient(to right," + st.join(",") + ")";
}
function rampUI() {
  let html =
    '<div class="between small"><span>Root · 0%</span><span>Tip · 100%</span></div><div class="ramp" id="rampLine"></div>';
  palette.ramp.forEach(([pos, color, abrupt], i) => {
    let fixed = i === 0 || i === palette.ramp.length - 1;
    html +=
      '<div class="rampRow"><input type="color" id="rc' +
      i +
      '" value="' +
      color +
      '" aria-label="Color stop ' +
      (i + 1) +
      '"><input type="range" ' +
      (fixed ? "disabled" : "") +
      ' id="rp' +
      i +
      '" min="0" max="100" value="' +
      pos +
      '" aria-label="Stop ' +
      (i + 1) +
      ' position"><output id="ro' +
      i +
      '">' +
      pos +
      "%</output>";
    html +=
      (i === 0
        ? '<span class="small">Root</span>'
        : check("hard" + i, "Hard", abrupt, (val) => {
            palette.ramp[i][2] = val;
            drawRamp();
          })) +
      (fixed
        ? ""
        : act("×", () => {
            palette.ramp.splice(i, 1);
            panel(true);
          })) +
      "</div>";
    binders.push(() => {
      $("rc" + i).oninput = (e) => {
        palette.ramp[i][1] = e.target.value;
        drawRamp();
      };
      $("rp" + i).oninput = (e) => {
        const n = clamp(+e.target.value, palette.ramp[i - 1][0] + 1, palette.ramp[i + 1][0] - 1);
        e.target.value = n;
        palette.ramp[i][0] = n;
        $("ro" + i).textContent = n + "%";
        drawRamp();
      };
    });
  });
  html +=
    '<div class="row">' +
    (palette.ramp.length >= 10
      ? ""
      : act("Add stop", () => {
          let idx = 1;
          for (let i = 2; i < palette.ramp.length; i++)
            if (
              palette.ramp[i][0] - palette.ramp[i - 1][0] >
              palette.ramp[idx][0] - palette.ramp[idx - 1][0]
            )
              idx = i;
          const m = Math.round((palette.ramp[idx - 1][0] + palette.ramp[idx][0]) / 2),
            v = Math.round((m * 31) / 100) * 4;
          palette.ramp.splice(idx, 0, [m, hex(makeRamp(palette.ramp).slice(v, v + 3)), false]);
          panel(true);
        })) +
    act("Fox bands", () => {
      palette.ramp = structuredClone(ramp1);
      panel(true);
    }) +
    act("Two colors", () => {
      palette.ramp = [
        [0, palette.ramp[0][1], false],
        [100, palette.ramp.at(-1)[1], false],
      ];
      panel(true);
    }) +
    "</div>";
  return (
    html +
    hint(
      "Up to 10 stops, sampled at 32 points along each fiber. A hard stop holds the previous color up to that stop. Very narrow bands can fall between samples.",
    )
  );
}
function settings() {
  let h =
    slider("size", "Radius", 1, 45, brush.size, "%", (v) => {
      brush.size = v;
      crosshair();
    }) +
    slider("flow", "Strength", 1, 100, brush.strength, "%", (v) => (brush.strength = v)) +
    slider("hardness", "Hardness", 0, 100, brush.hard, "%", (v) => (brush.hard = v));
  return section(
    "Brush",
    h +
      '<div class="checks">' +
      check("symX", "Mirror X", brush.mirrorX, (v) => (brush.mirrorX = v)) +
      check("symZ", "Mirror Z", brush.mirrorY, (v) => (brush.mirrorY = v)) +
      check("pressure", "Pen pressure", brush.pressure, (v) => (brush.pressure = v)) +
      "</div>",
  );
}
function colorUI() {
  let h = section(
    "Color tools",
    buttons(Object.keys(ctools), palette.dye, (s) => {
      palette.dye = s;
      if (palette.dye === "Band" && palette.bandA >= palette.bandB) {
        palette.bandA = 58;
        palette.bandB = 78;
      }
      panel(true);
      setMode("brush");
    }) +
      '<p class="tip hint">' +
      ctools[palette.dye] +
      "</p>",
  );
  if (palette.dye === "Ramp") h += section("Dye profile", rampUI());
  else if (palette.dye !== "Restore") {
    h += section(
      "Pigment",
      picker("dyeColor", "Color", palette.pigment, (s) => {
        palette.pigment = s;
        document.querySelectorAll(".swatch").forEach((q) => q.classList.remove("sel"));
      }) +
        '<div class="palette">' +
        palettes
          .map(
            (c, i) =>
              '<button aria-label="Choose ' +
              c +
              '" title="' +
              c +
              '" id="sw' +
              i +
              '" style="background:' +
              c +
              '" class="swatch ' +
              (palette.pigment === c ? "sel" : "") +
              '"></button>',
          )
          .join("") +
        "</div>",
    );
    binders.push(() =>
      palettes.forEach(
        (v, i) =>
          ($("sw" + i).onclick = () => {
            palette.pigment = v;
            panel(true);
          }),
      ),
    );
    if (palette.dye === "Sample" || palette.dye === "Tips" || palette.dye === "Band")
      h += slider(
        "bandA",
        palette.dye === "Sample" ? "Sample at" : "From",
        0,
        palette.dye === "Band" ? 99 : 100,
        palette.bandA,
        "%",
        (v) => {
          palette.bandA = v;
          if (palette.dye === "Band" && palette.bandB <= v) {
            palette.bandB = v + 1;
            $("bandB").value = palette.bandB;
            $("bandBOut").textContent = palette.bandB + "%";
          }
        },
      );
    if (palette.dye === "Roots" || palette.dye === "Band")
      h += slider("bandB", "Until", 1, 100, palette.bandB, "%", (v) => {
        palette.bandB = v;
        if (palette.dye === "Band" && palette.bandA >= v) {
          palette.bandA = v - 1;
          $("bandA").value = palette.bandA;
          $("bandAOut").textContent = palette.bandA + "%";
        }
      });
    if (["Tips", "Roots", "Band"].includes(palette.dye))
      h += slider("softDye", "Edge fade", 0, 40, palette.fade, "%", (v) => (palette.fade = v));
    if (palette.dye === "Speckle")
      h += slider("speckles", "Fraction", 1, 100, palette.pepper, "%", (v) => (palette.pepper = v));
  }
  if (palette.dye === "Sample") return h;
  h +=
    '<div style="margin-top:12px">' +
    act(
      "Fill " +
        (palette.coat ? layerNames[palette.coat].toLowerCase() : "all layers") +
        " at brush strength",
      () => {
        if (palette.dye === "Band" && palette.bandA >= palette.bandB) {
          notify("Move the start before the end of the band.");
          return;
        }

        try {
          model.fill(palette.dye);
          stateButtons();
          request();
          notify("Layer filled. Undo restores the previous dye.");
        } catch (error) {
          notify(error.message);
        }
      },
      "stretch",
    ) +
    "</div>";
  return h + settings();
}
function panel(keep = false) {
  const el = $("panel"),
    y = keep ? el.scrollTop : 0;
  binders.length = 0;
  let h = "";
  if (tab === "Color" || tab === "Groom") {
    h =
      '<div class="between"><h3>Coat layer</h3><span class="readout">Root space</span></div>' +
      buttons(
        layerNames,
        layerNames[palette.coat],
        (s, i) => {
          palette.coat = i;
          if (!palette.coat) isolate = false;
          panel(true);
          setMode("brush");
          request();
        },
        "targets",
      );
    if (palette.coat)
      h +=
        '<div class="checks">' +
        check("isolate", "Show only " + layerNames[palette.coat].toLowerCase(), isolate, (v) => {
          isolate = v;
          request();
        }) +
        "</div>";
    if (tab === "Groom") {
      h += section(
        "Grooming tools",
        buttons(Object.keys(gtools), palette.groom, (s) => {
          palette.groom = s;
          panel(true);
          setMode("brush");
        }) +
          '<p class="tip hint">' +
          gtools[palette.groom] +
          "</p>",
      );
      if (["Grow", "Cut"].includes(palette.groom))
        h +=
          slider("clip", "Target cut", 1, 120, palette.clip, " mm", (v) => (palette.clip = v)) +
          hint("Length is measured before the global length multiplier.");
      if (palette.groom === "Whorl")
        h += slider("turn", "Spin", -80, 80, palette.dragAngle, "", (v) => (palette.dragAngle = v));
      h += settings();
    } else h += colorUI();
    h += section(
      "Inspect fibers",
      slider("inspect", "Show to tip", 2, 100, inspect, "%", (v) => {
        inspect = v;
        request();
      }) +
        hint(
          "Temporarily hide the ends to inspect hidden bands. The full length is preserved in JSON.",
        ),
    );
    h +=
      '<div class="sideInfo">' +
      hint(
        "The brush acts where the fibers start. Use Top for precise markings. Right drag to orbit, Shift drag to pan, scroll to zoom.",
      ) +
      "</div>";
  } else if (tab === "Fibers") {
    h =
      "<h3>Swatch · 1 × 1 unit</h3>" +
      sg("side", "Side length", 10, 100, " cm") +
      sg("length", "Pile length", 5, 180) +
      sg("density", "Density", 0, 100) +
      sg("thickness", "Width", 15, 220) +
      sg("taper", "Taper", 0, 100) +
      sg("variation", "Tone jitter", 0, 150) +
      picker("fabric", "Backing", scene.back, (c) => {
        scene.back = c;
        request();
      });
    h += section(
      "Fiber response",
      sg("sheen", "Sheen", 0, 150) +
        sg("rough", "Roughness", 0, 100) +
        sg("trans", "Backlight", 0, 150),
    );
    h += section(
      "Sample statistics",
      '<div id="stats"></div>' +
        hint(
          "Root count depends on preview quality. The same seed defines every quality level. Width compensates for lower sampling density. Length is the nominal cut before bending.",
        ),
    );
    h += section(
      "Project",
      act(
        "Reset coat and strokes",
        () => {
          if (
            confirm("Discard all strokes and reset the lighting and material to the base preset?")
          ) {
            sweep(false);
            reset(model.preset);
          }
        },
        "stretch",
      ),
    );
  } else {
    h = '<div class="between"><h3>Key light</h3><span class="readout">World space</span></div>';
    h += buttons(
      ["Softbox", "Low sun", "Rim light", "Neutral"],
      null,
      (_, i) => {
        const [az, alt, power, fill, rim, tint] = [
          [-48, 42, 117, 38, 50, "#fff1d9"],
          [92, 13, 165, 24, 24, "#ffb779"],
          [((camera.yaw + 360) % 360) - 180, 18, 202, 18, 65, "#dbe9ff"],
          [0, 78, 100, 55, 10, "#ffffff"],
        ][i];
        sweep(false);
        Object.assign(scene, { az, alt, power, fill, rim, tint, exposure: 0 });
        panel(true);
        request();
      },
      "grid two",
    );
    h +=
      '<div class="lightDial"><canvas id="dial" aria-label="Drag to set the light direction"></canvas></div><button id="sweep" class="stretch ' +
      (spin ? "active" : "") +
      '">' +
      (spin ? "Stop sweep" : "Sweep light") +
      "</button>";
    h +=
      sg("az", "Azimuth", -180, 180, "°") +
      sg("alt", "Elevation", 2, 90, "°") +
      sg("power", "Intensity", 0, 300) +
      picker("keyColor", "Key color", scene.tint, (c) => {
        scene.tint = c;
        request();
      });
    h += section(
      "Studio",
      sg("fill", "Fill", 0, 180) +
        sg("rim", "Edge light", 0, 200) +
        sg("shadow", "Shadows", 0, 100) +
        sg("exposure", "Exposure", -300, 300, "", (v) => (v / 100).toFixed(2) + " EV") +
        picker("bg", "Backdrop", scene.bg, (c) => {
          scene.bg = c;
          request();
        }),
    );
    h += hint(
      "Drag in the circle or across the swatch in Light mode. The center is overhead. The edge is grazing. The blue marker shows the camera direction.",
    );
  }
  if ((tab === "Light" || tab === "Fibers") && (inspect < 100 || isolate))
    h += section(
      "Inspection active",
      act(
        "Show full coat",
        () => {
          isolate = false;
          inspect = 100;
          panel(true);
          request();
        },
        "stretch",
      ),
    );
  h += section(
    "Files and controls",
    '<div class="row">' +
      act("Help", () => $("guide").showModal()) +
      act("Save PNG", png) +
      act("Save JSON", save) +
      "</div>" +
      hint(
        "Strokes support undo and redo. Lighting and global sliders are saved with the swatch but stay outside stroke history. Save a JSON copy before closing.",
      ),
  );
  el.innerHTML = h;
  binders.forEach((f) => f());
  el.scrollTop = y;
  drawRamp();
  if (tab === "Light") {
    $("sweep").onclick = () => sweep(!spin);
    bindDial();
    dial();
  }
  if (tab === "Fibers") stats();
  document.querySelectorAll("#tabs button").forEach((btn) => {
    btn.classList.toggle("active", btn.textContent === tab);
    btn.setAttribute("aria-pressed", btn.textContent === tab);
  });
  updateHint();
}
function stats() {
  if (!$("stats")) return;
  let n = levels[quality].n,
    sum = [0, 0, 0],
    num = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let p = i * stride,
      k = fiber[p + 3];
    if (fiber[p + 14] <= fiber[p + 13] * scene.density * 0.01) {
      num[k]++;
      sum[k] += fiber[p + 2];
    }
  }
  $("stats").innerHTML = num
    .map(
      (v, k) =>
        '<p class="between"><span>' +
        layerNames[k + 1] +
        "</span><span>" +
        v.toLocaleString("en-US") +
        " · " +
        (v ? ((sum[k] / v) * scene.length * 0.01).toFixed(1) + " mm" : "—") +
        "</span></p>",
    )
    .join("");
}
function sweep(on) {
  spin = on;
  if ($("sweep")) {
    $("sweep").textContent = spin ? "Stop sweep" : "Sweep light";
    $("sweep").classList.toggle("active", spin);
  }
  if (spin) request();
}
function dial() {
  const d = $("dial");
  if (!d) return;
  const w = d.clientWidth,
    h = d.clientHeight,
    sc = 2;
  d.width = w * sc;
  d.height = h * sc;
  const p = d.getContext("2d");
  p.scale(sc, sc);
  p.translate(w / 2, h / 2);
  p.strokeStyle = "#46535c";
  for (let r of [17, 34, 52]) {
    p.beginPath();
    p.arc(0, 0, r, 0, PI * 2);
    p.stroke();
  }
  p.strokeStyle = "#303c42";
  for (let a = 0; a < 8; a++) {
    p.beginPath();
    p.moveTo(0, 0);
    p.lineTo(52 * Math.sin((a * PI) / 4), 52 * Math.cos((a * PI) / 4));
    p.stroke();
  }
  p.fillStyle = "#a1b1b8";
  p.textAlign = "center";
  p.font = "10px sans-serif";
  p.fillText("180°", 0, -57);
  p.fillText("0°", 0, 66);
  p.fillText("−90°", -73, 4);
  p.fillText("90°", 73, 4);
  const q = ((90 - scene.alt) / 90) * 52,
    x = Math.sin(scene.az * rad) * q,
    y = Math.cos(scene.az * rad) * q;
  p.beginPath();
  p.moveTo(0, 0);
  p.lineTo(x, y);
  p.strokeStyle = "#dc9258";
  p.stroke();
  p.fillStyle = "#ffae6e";
  p.beginPath();
  p.arc(x, y, 6, 0, PI * 2);
  p.fill();
  p.beginPath();
  p.arc(52 * Math.sin(camera.yaw * rad), 52 * Math.cos(camera.yaw * rad), 3, 0, PI * 2);
  p.fillStyle = "#8cdace";
  p.fill();
}
function syncLight() {
  if (!$("az")) return;
  for (let k of ["az", "alt"]) {
    $(k).value = scene[k];
    $(k + "Out").textContent = Math.round(scene[k]) + "°";
  }
  dial();
}
function bindDial() {
  const d = $("dial"),
    move = (e) => {
      const b = d.getBoundingClientRect(),
        x = e.clientX - b.left - b.width / 2,
        y = e.clientY - b.top - b.height / 2;
      scene.az = Math.round(Math.atan2(x, y) / rad);
      scene.alt = clamp(90 - Math.round((Math.hypot(x, y) / 52) * 90), 2, 90);
      syncLight();
      request();
    };
  d.onpointerdown = (e) => {
    sweep(false);
    d.setPointerCapture(e.pointerId);
    move(e);
  };
  d.onpointermove = (e) => {
    if (d.hasPointerCapture(e.pointerId)) move(e);
  };
}

function updateHint() {
  $("hint").textContent = {
    brush:
      (tab === "Color" ? palette.dye : palette.groom) +
      " · " +
      layerNames[palette.coat] +
      "   /   Right drag orbits",
    orbit: "Drag to orbit · Scroll to zoom",
    pan: "Drag to move · Scroll to zoom",
    light: "Drag to aim the key light",
  }[mode];
  canvas.style.cursor = { brush: "crosshair", orbit: "grab", pan: "move", light: "crosshair" }[
    mode
  ];
}
function setMode(m) {
  if (m === "brush" && !["Groom", "Color"].includes(tab)) {
    tab = "Groom";
    panel();
  }
  mode = m;
  document.querySelectorAll("[data-mode]").forEach((t) => {
    t.classList.toggle("active", t.dataset.mode === mode);
    t.setAttribute("aria-pressed", t.dataset.mode === mode);
  });
  updateHint();
  crosshair();
}

function swatchAt(x, z) {
  const color = model.sample(x, z);
  if (!color) return notify("No active roots nearby.");
  palette.pigment = color;
  palette.dye = "Solid";
  panel(true);
  notify("Picked " + palette.pigment.toUpperCase() + " at " + palette.bandA + "%");
}
let space = false,
  pointers = new Map(),
  gesture = null;
function pt(e) {
  let r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
function relative() {
  let [a, b] = Array.from(pointers.values());
  return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function pressureOf(e) {
  return e.pointerType === "pen" && brush.pressure ? clamp(e.pressure, 0.04) : 1;
}
function end(cancel = false) {
  if (active?.paint) {
    model.endStroke(cancel);
    stateButtons();
    request();
  }
  active = null;
  if (tab === "Fibers") stats();
}
function down(e) {
  if (e.button > 2 || pointers.has(e.pointerId)) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  mouse = pt(e);
  pointers.set(e.pointerId, mouse);
  if (pointers.size > 1) {
    end(active?.paint && model.pendingPoints <= 1);
    if (pointers.size === 2) gesture = { pos: relative(), cam: { ...camera } };
    return;
  }
  const [x, y] = mouse,
    m = e.button === 1 || e.shiftKey ? "pan" : space || e.button === 2 || e.altKey ? "orbit" : mode;
  const a = (active = {
    id: e.pointerId,
    mode: m,
    x,
    y,
    cam: { ...camera },
    az: scene.az,
    alt: scene.alt,
  });
  if (m === "light") sweep(false);
  if (m === "brush") {
    const [u, v] = root(x, y),
      t = tab === "Color" ? palette.dye : palette.groom;
    if (t === "Sample") {
      swatchAt(u, v);
      return;
    }
    if (t === "Band" && palette.bandA >= palette.bandB) {
      notify("Set the band start below its end.");
      return;
    }

    try {
      model.beginStroke(t, u, v, pressureOf(e));
      a.paint = true;
      if (model.pendingPoints) request();
    } catch (error) {
      notify(error.message);
    }
  }
  crosshair();
}
function move(e) {
  mouse = pt(e);
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, mouse);
  if (gesture && pointers.size >= 2) {
    let [d, x, y] = relative(),
      g = gesture;
    camera.zoom = clamp((g.cam.zoom * d) / Math.max(1, g.pos[0]), 0.35, 7);
    camera.x = clamp(g.cam.x + (x - g.pos[1]) / W, -3, 3);
    camera.y = clamp(g.cam.y + (y - g.pos[2]) / H, -3, 3);
    request();
    return;
  }
  const a = active;
  if (!a || e.pointerId !== a.id) {
    crosshair();
    return;
  }
  const [x, y] = mouse,
    dx = x - a.x,
    dy = y - a.y;
  if (a.mode === "orbit") {
    camera.yaw = (((a.cam.yaw - dx * 0.4) % 360) + 360) % 360;
    camera.tilt = clamp(a.cam.tilt + dy * 0.34, 5, 90);
    dial();
    request();
  }
  if (a.mode === "pan") {
    camera.x = clamp(a.cam.x + dx / W, -3, 3);
    camera.y = clamp(a.cam.y + dy / H, -3, 3);
    request();
  }
  if (a.mode === "light") {
    scene.az = ((((a.az + dx * 0.7 + 180) % 360) + 360) % 360) - 180;
    scene.alt = clamp(a.alt - dy * 0.42, 2, 90);
    syncLight();
    request();
  }

  if (a.paint && !a.full) {
    try {
      const before = model.pendingPoints;
      model.dragTo(...root(x, y), pressureOf(e));
      if (model.pendingPoints !== before) request();
    } catch (error) {
      a.full = true;
      notify(error.message);
      request();
    }
    crosshair();
  }
}
function up(e) {
  pointers.delete(e.pointerId);
  if (active?.id === e.pointerId) end();
  if (pointers.size < 2) gesture = null;
  if (e.pointerType === "touch") mouse = null;
  crosshair();
}
function zoomBy(f, x = W * 0.5, y = H * 0.49) {
  let z = camera.zoom,
    n = clamp(z * f, 0.35, 7);
  camera.x = clamp((x - W * 0.5 - ((x - CX) * n) / z) / W, -3, 3);
  camera.y = clamp((y - H * 0.49 - ((y - H * 0.49 - camera.y * H) * n) / z) / H, -3, 3);
  camera.zoom = n;
  request();
}
function cameraView(yaw, tilt) {
  Object.assign(camera, { yaw, tilt, zoom: 1, x: 0, y: 0 });
  dial();
  request();
}
function controls() {
  canvas.onpointerdown = down;
  canvas.onpointermove = move;
  canvas.onpointerup = up;
  canvas.onpointercancel = up;
  canvas.onlostpointercapture = up;
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerleave = () => {
    mouse = null;
    crosshair();
  };
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (!active) zoomBy(Math.exp(clamp(-e.deltaY * 0.0012, -0.44, 0.44)), ...pt(e));
    },
    { passive: false },
  );
  $("quality").onchange = (e) => {
    quality = +e.target.value;
    stats();
    request();
  };
  $("preset").onchange = (e) => {
    let id = +e.target.value;
    if (
      (model.strokeCount || JSON.stringify(scene) !== JSON.stringify(initialScene)) &&
      !confirm("Start a new swatch? Save your current JSON first if you want to keep it.")
    ) {
      e.target.value = currentOption;
      return;
    }
    sweep(false);
    if (id === 6) {
      adopt(moonrise);
      currentOption = "6";
      $("preset").value = currentOption;
      notify("Moonrise · 27 editable strokes. Try Undo.");
    } else reset(id);
  };
  document.querySelectorAll("#tabs button").forEach(
    (t) =>
      (t.onclick = () => {
        tab = t.textContent;
        if (tab === "Color" && palette.dye === "Band" && palette.bandA >= palette.bandB) {
          palette.bandA = 58;
          palette.bandB = 78;
        }
        panel();
        setMode(tab === "Light" ? "light" : tab === "Fibers" ? "orbit" : "brush");
      }),
  );
  document.querySelectorAll("[data-mode]").forEach(
    (t) =>
      (t.onclick = () => {
        if (t.dataset.mode === "light") {
          tab = "Light";
          panel();
        }
        setMode(t.dataset.mode);
      }),
  );
  $("plus").onclick = () => zoomBy(1.25);
  $("minus").onclick = () => zoomBy(0.8);
  $("topView").onclick = () => cameraView(0, 90);
  $("sideView").onclick = () => cameraView(67, 9);
  $("fit").onclick = () => cameraView(23, 43);
  $("save").onclick = save;
  $("open").onclick = () => $("file").click();
  $("file").onchange = openFile;
  $("png").onclick = png;
  $("help").onclick = () => $("guide").showModal();
  $("undo").onclick = undoOnce;
  $("redo").onclick = redoOnce;
  window.addEventListener("keydown", (e) => {
    if ($("guide").open || e.target.classList?.contains("hex")) return;
    if (e.code === "Space" && !["INPUT", "SELECT", "BUTTON"].includes(e.target.tagName)) {
      space = true;
      e.preventDefault();
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? redoOnce() : undoOnce();
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redoOnce();
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    }
    if (["[", "]"].includes(e.key) && !active) {
      brush.size = clamp(brush.size + (e.key === "[" ? -1 : 1), 1, 45);
      if ($("size")) {
        $("size").value = brush.size;
        $("sizeOut").textContent = brush.size + "%";
      }
      crosshair();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") space = false;
  });
  window.addEventListener("blur", () => {
    space = false;
    end();
    pointers.clear();
    gesture = null;
  });
  new ResizeObserver(() => {
    request();
    dial();
  }).observe($("stage"));
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    sweep(false);
    notify("Graphics context lost. Save the JSON to preserve your work.");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    gpu = makeGPU(canvas.getContext("webgl2"), shaders);
    request();
  });
}

function download(blob, name) {
  const a = document.createElement("a"),
    u = URL.createObjectURL(blob);
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
function basename() {
  return (
    "FurLab-" +
    (currentOption === "6" ? "Moonrise" : presets[model.preset].replaceAll(" ", "-")) +
    "-" +
    new Date().toISOString().slice(0, 19).replaceAll(":", "-")
  );
}
function save() {
  end();
  const data = model.save();
  try {
    validate(data);
    download(new Blob([JSON.stringify(data)], { type: "application/json" }), basename() + ".json");
    notify("Editable JSON prepared for download.");
  } catch (err) {
    console.error(err);
    notify("Could not validate this project. Keep the tab open.");
  }
}
function png() {
  end();
  request();
  requestAnimationFrame(() =>
    canvas.toBlob((b) => {
      if (b) download(b, basename() + ".png");
      else notify("PNG export unavailable.");
    }, "image/png"),
  );
}

async function openFile(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    if (file.size > 12582912) throw Error("File too large");
    const p = validate(JSON.parse(await file.text()));
    if (
      (model.strokeCount || JSON.stringify(scene) !== JSON.stringify(initialScene)) &&
      !confirm("Replace the current swatch with this saved project?")
    )
      return;
    end();
    adopt(p);
    notify("Opened " + file.name);
  } catch {
    notify("Cannot open this file. Choose a valid Fur Lab v1 JSON under 12 MiB.");
  }
}
let initialScene;

renderer();
controls();
resize();
refresh();
setMode("brush");
