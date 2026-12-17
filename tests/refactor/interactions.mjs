import assert from "node:assert/strict";
import { chromium, setup, selectPage, settle } from "./browser-fixture.mjs";

async function listeners(page, session, expression) {
  const { result } = await session.send("Runtime.evaluate", { expression });
  const { listeners } = await session.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
  return listeners.reduce((totals, { type }) => {
    totals[type] = (totals[type] || 0) + 1;
    return totals;
  }, {});
}

async function editor(browser) {
  const { page, errors } = await setup(browser, { reload: true });
  const session = await page.context().newCDPSession(page);
  await session.send("Runtime.enable");
  const initial = await listeners(page, session, "window.s");
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) sel("[data-toggle-section-nav]").click();
  });
  const end = await listeners(page, session, "window.s");
  console.log("Root listener counts before/after 3 redraws", initial, end);
  // Existing listener growth is tracked separately. Prevent additional growth.
  for (const key of ["keydown", "click"]) assert.ok(end[key] - initial[key] <= 3);

  await selectPage(page, "menus");
  const trace = await page.evaluate(() => {
    const canvas = sel("[data-menu-preview] echo-menu-canvas");
    const events = [];
    canvas.addEventListener("echo-builder-canvas-resize", event => {
      events.push([event.detail.id, event.detail.width, event.bubbles, event.composed]);
    });
    const move = canvas.shadowRoot.querySelector(".canvas-move-handle");
    const key = key => new KeyboardEvent("keydown", { key, bubbles: true });
    move.click();
    const armed = move.getAttribute("aria-pressed");
    move.dispatchEvent(key("Escape"));
    const cancelled = move.getAttribute("aria-pressed");
    canvas.shadowRoot.querySelector(".canvas-resize-handle").dispatchEvent(key("ArrowLeft"));
    return { events, armed, cancelled };
  });
  assert.deepEqual(trace, { events: [["camera:camera.one", 1, true, true]], armed: "true", cancelled: "false" });
  await settle(page);

  const result = await page.evaluate(async () => {
    const count = () => operations.filter(m => m.type === "lovelace/config/save");
    const input = sel("[data-menu-label]");
    input.value = "Changed";
    const before = host.getConfigForSave();
    const save = sel("#save-profile");
    save.click();
    save.click();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    const saved = count()[0].config.strategy;
    host.setConfig(saved);
    return {
      reads: before.menus[0].label, writes: count().length, name: saved.menus[0].label,
      settings: saved.saved_profiles.at(-1).settings.echo_mode, preset: "previewPreset" in saved,
      sameControl: save === sel("#save-profile"), managed: saved.echo_managed,
    };
  });
  assert.deepEqual(result, { reads: "Changed", writes: 1, name: "Changed", settings: "Streamed",
    preset: false, sameControl: true, managed: false });
  const profiles = await page.evaluate(async () => {
    sel("#add-profile").click();
    sel("#builder-dialog-cancel").click();
    await Promise.resolve();
    sel("#copy-profile").click();
    sel("#builder-dialog-input").value = "Copy";
    sel("#builder-dialog-confirm").click();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    const [source, copy] = host.getCurrentConfig().saved_profiles;
    const selected = host.getCurrentConfig().active_profile_id === copy.id;
    sel("#remove-profile").click();
    sel("#builder-dialog-confirm").click();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    return [source.name, copy.name, source.menus !== copy.menus, selected, host.getCurrentConfig().saved_profiles.length];
  });
  assert.deepEqual(profiles, ["Living area", "Copy", true, true, 1]);
  assert.deepEqual(errors, []);
  await page.close();
}

async function runtime(browser) {
  const { page, errors } = await setup(browser, { type: "runtime", view: [960, 480] });
  const observed = await page.evaluate(() => {
    const wrappers = [...document.querySelectorAll("echo-menu-content")];
    const canvas = wrappers[0].shadowRoot.querySelector("echo-menu-canvas").shadowRoot;
    const light = canvas.querySelector("echo-light-controls").shadowRoot;
    const camera = canvas.querySelector("echo-camera-tile").shadowRoot;
    const more = [];
    document.addEventListener("hass-more-info", event => more.push(event.detail.entityId));
    light.querySelector("button").click();
    const range = light.querySelector("input");
    range.value = "32";
    range.dispatchEvent(new Event("change"));
    canvas.querySelector("echo-temperature-readings").shadowRoot.querySelector("article").click();
    const route = location.href;
    sel('[data-path="other"]').click();
    return {
      more, route: route === location.href, display: wrappers.map(w => w.style.display),
      services: operations.filter(v => v.domain),
      picture: Boolean(camera.querySelector("img")), card: !!canvas.querySelector("echo-card-layout"),
    };
  });
  assert.deepEqual(observed, {
    more: ["sensor.temp"], route: true, display: ["none", ""], picture: true, card: true,
    services: [
      { domain: "light", service: "turn_off", data: { entity_id: "light.lamp" } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.lamp", brightness_pct: 32 } },
    ],
  });
  const session = await page.context().newCDPSession(page);
  const before = await listeners(page, session, "window");
  await page.evaluate(() => document.querySelector("main").replaceChildren());
  const after = await listeners(page, session, "window");
  console.log("Window listener counts before/after detach", before, after);
  assert.equal(after.resize || 0, 0);
  assert.ok((after["echo-show-menu-change"] || 0) <= 4);
  assert.deepEqual(errors, []);
  await page.close();
}

const browser = await chromium.launch();
try {
  await editor(browser);
  await runtime(browser);
  console.log("Editor, Save echo, profiles, keyboard grid, card controls and navigation passed");
} finally { await browser.close(); }
