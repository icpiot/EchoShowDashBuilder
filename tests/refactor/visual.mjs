import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, build, setup, hash, selectPage, settle } from "./browser-fixture.mjs";

// The integration uses an unversioned module. This gives both builds the real
// "cache local" header while recording each bundle's SHA separately.
const unversioned = process.argv.includes("--unversioned");
const [out, reference] = process.argv.slice(2).filter(arg => arg !== "--unversioned");
if (!out) throw Error("Supply a new evidence directory and optional reference directory");
mkdirSync(out);
// Force complete software rasterization. Partial paints after scaling a preview
// can otherwise leave a handful of differently blended border pixels.
const browser = await chromium.launch({
  args: ["--disable-gpu", "--disable-partial-raster", "--run-all-compositor-stages-before-draw"],
});
const cases = {};
const timing = {};
const layouts = ["manual-fit", "manual-scroll", "auto-fit", "auto-scroll"];
const themes = ["light", "dark"];

async function capture(page, name, selector) {
  assert.ok(!cases[name], name);
  const started = performance.now();
  await page.evaluate(selector => {
    const target = sel(selector);
    if (!target) throw Error("Missing capture target " + selector);
    if (target.getBoundingClientRect().height === 0) throw Error("Hidden " + selector);
    if (!target.closest("dialog") && !target.closest(".camera-settings-modal"))
      target.scrollIntoView({ block: "center", behavior: "instant" });
  }, selector);
  await settle(page);
  const result = await page.evaluate(selector => {
    const probe = el => {
      const style = getComputedStyle(el);
      const { x, y, width, height } = el.getBoundingClientRect();
      return {
        rect: [x, y, width, height], overflow: [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight],
        style: Object.fromEntries([
          "display", "position", "visibility", "overflow", "color", "backgroundColor", "fontFamily",
          "fontSize", "fontWeight", "lineHeight", "padding", "margin", "gap", "gridTemplateColumns",
          "gridTemplateRows", "border", "borderRadius", "boxShadow", "zIndex", "transform", "alignItems",
        ].map(k => [k, style[k]])),
      };
    };
    const canvas = document.querySelector("echo-menu-content")?.shadowRoot?.querySelector("echo-menu-canvas")
      || sel("[data-menu-preview] echo-menu-canvas");
    const grid = canvas?.shadowRoot?.querySelector(".canvas");
    return {
      selector, box: probe(sel(selector)), grid: grid && probe(grid),
      sections: [...s.querySelectorAll(".section")].map(e => [e.id, e.hidden, getComputedStyle(e).display]),
      tiles: [...(grid?.querySelectorAll("[data-canvas-item]") || [])].map(e => [e.dataset.canvasItem, probe(e)]),
      documentOverflow: document.documentElement.scrollWidth - innerWidth,
      viewport: [innerWidth, innerHeight], rules: s.querySelector("style")?.textContent,
    };
  }, selector);
  result.rules = hash(result.rules || "");
  const captureOptions = { animations: "disabled", caret: "hide" };
  let png = await page.screenshot(captureOptions);
  if (name.startsWith("editor-")) {
    // Require consecutive stable frames without modifying any rendered pixels.
    for (let i = 0; i < 4; i++) {
      await settle(page);
      const next = await page.screenshot(captureOptions);
      if (png.equals(next)) break;
      assert.ok(i < 3, "Unstable preview " + name);
      png = next;
    }
  }
  writeFileSync(join(out, name + ".png"), png);
  cases[name] = { ...result, png: hash(png) };
  timing[name] = Math.round(performance.now() - started);
}

async function run(options, fn) {
  const { page, errors } = await setup(browser, { ...options, unversioned });
  try {
    await fn(page);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

async function preview(page, preset) {
  await page.evaluate(preset => {
    const control = sel("[data-preview-device-preset]");
    control.value = preset;
    control.dispatchEvent(new Event("change"));
  }, preset);
  await settle(page);
  assert.equal(await page.evaluate(() => sel("[data-preview-device-preset]").value), preset);
}

try {
  for (const theme of themes) {
    for (const scenario of layouts) {
      for (const view of [[960, 480], [1280, 800]]) {
        const name = ["runtime", view[0], theme, scenario].join("-");
        await run({ type: "runtime", view, theme, scenario }, async page => {
          await capture(page, name, ".header-grid");
          if (scenario === "manual-fit") {
            await page.evaluate(() => sel("[data-status-id=call]").click());
            await capture(page, name + "-call", "dialog");
          }
        });
      }
      await run({ scenario, theme, reload: scenario === "manual-fit" }, async page => {
        const name = ["editor", theme, scenario].join("-");
        await selectPage(page, "menus");
        for (const preset of ["show5", "show8", "all"]) {
          await preview(page, preset);
          await capture(page, name + "-" + preset, ".echo-preview-screen");
        }
        if (scenario === "manual-fit") {
          await page.evaluate(() => sel('[data-menu-preview] echo-menu-canvas').shadowRoot.querySelector('.canvas-settings-cog').click());
          await capture(page, name + "-camera", ".camera-settings-dialog");
          await page.evaluate(() => sel(".camera-settings-close").click());
          await page.evaluate(() => sel('[data-menu-focus="other"]').click());
          await capture(page, name + "-focus", ".echo-preview-screen");
          await selectPage(page, "controls");
          await page.evaluate(() => sel("#menu-bar-layout-canvas").shadowRoot.querySelector(".canvas-settings-cog").click());
          await capture(page, name + "-header", ".camera-settings-dialog");
        }
      });
    }
    for (const [width, height, hostWidth] of [[390, 844], [800, 900], [1440, 900, 540], [1440, 900], [1920, 1080]]) {
      await run({ view: [width, height], theme, hostWidth, scenario: width === 800 ? "error" : "manual-fit" }, async page => {
        for (const [name, target] of Object.entries({
          overview: ".section-nav button.active", menus: ".menu-preview-panel",
          "system-setup": ".system-setup-card", controls: ".menu-bar-preview-frame", deployment: ".deployment-layout",
        })) {
          await selectPage(page, name);
          await capture(page, ["shell", width, hostWidth || "full", theme, name].join("-"), target);
        }
        assert.equal(await page.evaluate(() => sel("#echo-create-dashboard").disabled), width === 800);
      });
    }
    await run({ view: [390, 844], theme, scenario: "empty" }, async page => {
      await capture(page, theme + "-empty", "#new-dash-tile");
      await page.evaluate(() => sel("#new-dash-tile").click());
      await capture(page, theme + "-dialog", ".builder-dialog-card");
    });
    await run({ type: "runtime", view: [390, 844], theme, scenario: "error" }, async page => {
      await capture(page, theme + "-missing", ".header-grid");
      await page.evaluate(() => sel("[data-status-id=call]").click());
      await capture(page, theme + "-narrow-call", "dialog");
    });
  }
  const sweep = {};
  await run({ scenario: "error" }, async page => {
    await selectPage(page, "deployment");
    const widths = new Set([420, 560, 564, 600, 601, 700, 701, 760, 900, 901, 1100, 1101, 1200,
      1201, 1220, 1380, 1450, 1451, 1800].flatMap(n => [n - 1, n, n + 1]));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      await settle(page);
      sweep[width] = await page.evaluate(() => ({
        display: getComputedStyle(sel("#quick-start")).display, hidden: sel("#quick-start").hidden,
        embedded: host.classList.contains("embedded-community"),
        width: sel("#echo-deployment").getBoundingClientRect().width,
      }));
    }
  });
  const evidence = { build, browser: browser.version(), cases, sweep };
  if (unversioned) evidence.unversioned = true;
  writeFileSync(join(out, "visual.json"), JSON.stringify(evidence, null, 2));
  writeFileSync(join(out, "capture-ms.json"), JSON.stringify(timing, null, 2));
  console.log(build, Object.keys(cases).length, "images,", Object.keys(sweep).length, "widths");
  if (reference) {
    const original = JSON.parse(readFileSync(join(reference, "visual.json"), "utf8"));
    assert.equal(unversioned, original.unversioned === true, "Module URL modes differ");
    if (!unversioned) assert.equal(build, original.build);
    else console.log("Comparing integration rendering against", original.build);
    assert.equal(browser.version(), original.browser);
    assert.deepEqual(sweep, original.sweep);
    assert.deepEqual(Object.keys(cases), Object.keys(original.cases));
    const mismatches = Object.keys(cases).filter(key => JSON.stringify(cases[key]) !== JSON.stringify(original.cases[key]));
    assert.deepEqual(mismatches, [], "Snapshot mismatch: " + mismatches.join(", "));
    console.log("Exact match for PNG bytes, computed styles, layout and visibility");
  }
} finally { await browser.close(); }
