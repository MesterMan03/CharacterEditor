// Optional headless Edge integration check. Run from the project root with
// playwright-core available to Node. No HTTP server or persistent profile.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

async function check(browser) {
  const site = path.resolve(process.argv[2] ?? "builds/Web-Browser", "site");
  const legacy = fs.existsSync(path.join(site, "guest.wasm"));
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost" || !/^\/[\w.-]+$/.test(url.pathname))
      return route.abort();
    const file = path.join(site, path.basename(url.pathname));
    if (url.pathname !== "/player.js") return route.fulfill({ path: file });
    // Measure the whole simulation + submission. A single RAF can run
    // several ticks, and profileSample only remembers the last of them.
    const body = fs.readFileSync(file, "utf8").replace(
      "const mode = player.frame(canvas.width, canvas.height, time / 1000, input.sample());",
      `const raw = input.sample(), pointer = JSON.parse(raw).pointer;
       const start = performance.now();
       const mode = player.frame(canvas.width, canvas.height, time / 1000, raw);
       const ms = performance.now() - start;
       window.stats = JSON.parse(player.profileSample());
       (window.samples ??= []).push({ pointer, ms });`,
    );
    assert.ok(body.includes("window.samples"));
    return route.fulfill({ contentType: "text/javascript", body });
  });
  await page.goto("http://localhost/index.html");
  async function frames(n) {
    const end = (await page.evaluate(() => window.samples.length)) + n;
    await page.waitForFunction((end) => window.samples.length >= end, end);
  }
  async function click(x, y) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await frames(2);
    await page.mouse.up();
    await frames(8);
  }
  async function drag(label, button, x, y, dx) {
    await page.mouse.move(x, y);
    await frames(3);
    await page.evaluate(() => {
      window.samples = [];
    });
    await page.mouse.down({ button });
    await frames(2);
    for (let i = 1; i <= 24; i++) {
      await page.mouse.move(x + dx * i, y + 8 * Math.sin(i / 5));
      await frames(1);
    }
    await page.mouse.up({ button });
    await frames(3);
    const durations = await page.evaluate(() =>
      window.samples
        .filter(
          ({ pointer: p }, i, all) =>
            (p.down || p.secondary || p.middle) &&
            (!i ||
              p.x !== all[i - 1].pointer.x ||
              !(
                all[i - 1].pointer.down ||
                all[i - 1].pointer.secondary ||
                all[i - 1].pointer.middle
              )),
        )
        .map((s) => s.ms)
        .sort((a, b) => a - b),
    );
    assert.equal(durations.length, 25, label);
    console.log(
      label,
      "median / p95 / max (ms)",
      ...[12, 23, 24].map((i) => durations[i].toFixed(1)),
    );
  }
  await page.waitForFunction(() => window.stats?.entities > 45, null, { timeout: 60000 });
  await frames(6);
  if (process.env.EDITOR_TEST_IMAGES)
    await page.screenshot({ path: path.join(process.env.EDITOR_TEST_IMAGES, "picker.png") });
  await click(212, 548); // Start building
  await page.waitForFunction(() => window.stats.entities > 160, null, { timeout: 90000 });
  await frames(18);
  if (process.env.EDITOR_TEST_IMAGES)
    await page.screenshot({ path: path.join(process.env.EDITOR_TEST_IMAGES, "workspace.png") });
  if (legacy) await page.keyboard.down("Space");
  await drag("orbit", legacy ? "left" : "right", 850, 310, 4);
  if (legacy) await page.keyboard.up("Space");
  await click(36, 146);
  await drag("groom", "left", 877, 313, 1);
  await click(36, 87);
  await click(347, 125);
  await drag("sculpt", "left", 877, 310, 1);
  if (!legacy) await drag("pan", "middle", 850, 310, 1);

  async function save(n) {
    await click(1030, 29);
    await click(750, 422);
    await page.waitForFunction(
      (n) =>
        Object.keys(localStorage).filter((k) => k.endsWith(".json") && k.includes("/swatches/"))
          .length === n,
      n,
    );
    return page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.includes("/swatches/"))
        .map((k) =>
          JSON.parse(
            new TextDecoder().decode(
              Uint8Array.from(atob(localStorage[k]), (c) => c.charCodeAt(0)),
            ),
          ),
        ),
    );
  }
  const [first] = await save(1);
  assert.ok(first.edits.length && Object.keys(first.sheet.offsets).length, "brush edits missing");
  assert.ok(first.camera.yaw > 330 && first.camera.yaw < 340, "orbit missing");
  if (!legacy) assert.ok(Math.abs(first.camera.x - 0.03) < 0.001, "pan missing");
  // Reload to verify persistence and the asynchronous file SDK independently of undo.
  await page.reload();
  await page.waitForFunction(() => window.stats?.entities > 45, null, { timeout: 60000 });
  await frames(6);
  await click(1100, 645);
  await click(630, 230);
  await page.waitForFunction(() => window.stats.entities > 160, null, { timeout: 90000 });
  await frames(legacy ? 400 : 100);
  const saved = await save(2);
  for (const recipe of saved) {
    assert.equal(recipe.edits, first.edits);
    assert.deepEqual(recipe.sheet.offsets, first.sheet.offsets);
  }
  if (process.env.EDITOR_TEST_IMAGES) {
    const shot = async (label) => {
      await frames(6);
      await page.screenshot({ path: path.join(process.env.EDITOR_TEST_IMAGES, label + ".png") });
    };
    await click(423, 30);
    await frames(6);
    await click(1177, 130);
    await shot("gallery2");
    await click(487, 239);
    await frames(58);
    await shot("example");
    await click(202, 127);
    await shot("shape");
    await click(365, 214);
    await shot("pose");
    await click(277, 127); // Face automatically frames the head
    await frames(35);
    await shot("face");
    await click(268, 389);
    await shot("styles");
    await click(268, 389);
    await click(143, 232);
    await click(387, 359);
    await shot("visor");
    await click(36, 146);
    await shot("groom");
    await click(231, 359);
    await shot("cut");
    await click(36, 87);
    await click(416, 124);
    await shot("extras");
    await click(411, 210);
    await shot("shell");
  }
  assert.deepEqual(errors, []);
  console.log("PASS camera, groom, sculpt and browser storage round trip");
}

(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--enable-gpu", "--use-angle=d3d11"],
  });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
