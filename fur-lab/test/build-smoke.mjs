import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { playground } from "../build.mjs";

// A synchronous test page so a headless browser can dump the result on load.
function prepare() {
  window.failures = [];
  window.addEventListener("error", (event) => window.failures.push(event.message));
  window.framesToDraw = [];
  window.requestAnimationFrame = (fn) => window.framesToDraw.push(fn);
  window.confirm = () => true;
}
function exercise() {
  const el = (id) => document.getElementById(id);
  function assert(ok, what) {
    if (!ok) throw Error(what);
  }
  function flush() {
    for (const fn of window.framesToDraw.splice(0)) fn(performance.now());
  }
  function button(text) {
    const element = [...document.querySelectorAll("button")].find((b) => b.textContent === text);
    assert(element, text + " missing");
    element.click();
  }
  try {
    flush();
    assert(el("stat").textContent.startsWith("WebGL 2"), "WebGL startup");
    const canvas = el("view"),
      rect = canvas.getBoundingClientRect();
    canvas.setPointerCapture = () => {};
    function stroke() {
      const p = {
        pointerId: 6,
        button: 0,
        pointerType: "pen",
        pressure: 0.82,
        preventDefault() {},
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      };
      canvas.onpointerdown(p);
      canvas.onpointermove({ ...p, clientX: p.clientX + 50, clientY: p.clientY + 20 });
      canvas.onpointerup(p);
      flush();
    }
    button("Comb");
    stroke();
    assert(!el("undo").disabled, "stroke");
    el("undo").click();
    flush();
    assert(!el("redo").disabled, "undo");
    el("redo").click();
    flush();
    button("Color");
    button("Guard");
    button("Ramp");
    button("Add stop");
    assert(el("rc6"), "ramp");
    button("Band");
    stroke();
    button("Sample");
    stroke();
    assert(el("dyeColor"), "sample");
    button("Fibers");
    flush();
    assert(el("stats").textContent.includes("Guard"), "stats");
    button("Light");
    button("Low sun");
    flush();
    assert(el("az").value === "92", "light");
    el("quality").value = "2";
    el("quality").onchange({ target: el("quality") });
    flush();
    el("preset").value = "6";
    el("preset").onchange({ target: el("preset") });
    flush();
    assert(!el("undo").disabled && el("notice").textContent.includes("Moonrise"), "Moonrise");
    assert(canvas.getContext("webgl2").getError() === 0, "WebGL error");
  } catch (error) {
    window.failures.push(String(error), error.stack);
  }
  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify(window.failures.length ? window.failures : "PASS");
  document.body.replaceChildren(pre);
}
const dir = join(import.meta.dir, "../dist");
await mkdir(dir, { recursive: true });
const page = (await playground())
  .replace("<body>", () => "<body><script>(" + prepare + ")()</script>")
  .replace("</body>", () => "<script>(" + exercise + ")()</script></body>");
await writeFile(join(dir, "smoke.html"), page);
