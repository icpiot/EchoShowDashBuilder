import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
export const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
export const hash = data => createHash("sha256").update(data).digest("hex");
const bytes = readFileSync("dist/echo-dashboard-card.js");
export const build = hash(bytes);
const id = build.slice(0, 8);
const origin = "https://fixture.invalid";
const html = '<!doctype html><meta charset=utf-8><body style="margin:0;font-family:Arial"><main></main></body>';
const frame = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#3A626C"/><path d="M0 0L640 360 M640 0L0 360" stroke="#9CC"/><circle cx="320" cy="180" r="96" fill="none" stroke="white"/></svg>';

function mount({ theme, type, scenario, hostWidth }) {
  const root = document.querySelector('main');
  if (hostWidth)
    root.style.width = hostWidth + 'px';
  const dark = theme === 'dark';
  document.body.style.cssText += ';--primary-color:#0860bb;--primary-text-color:' + (dark ? '#eee' : '#20243a') + ';--card-background-color:' + (dark ? '#223044' : '#fff') + ';--primary-background-color:' + (dark ? '#172032' : '#f5f6fb') + ';--ha-card-background:' + (dark ? '#20252b' : '#32445b') + ';color:var(--primary-text-color);background:var(--primary-background-color)';
  const lib = window.lib;
  const registry = [
    'echo-menu', 'echo-camera-tile', 'echo-light-controls', 'echo-temperature-readings', 'echo-card-layout',
    'echo-menu-canvas', 'echo-menu-message', 'echo-menu-content', 'echo-show-editor',
    'll-strategy-dashboard-echo-show', 'll-strategy-dashboard-echo-show-editor'
  ];
  window.reg = registry.filter(n => customElements.get(n));
  const card = { type: 'markdown', content: 'Fixture card' }, cardId = 'sample';
  const menu = {
    id: 'mixed', label: 'Main room', cameras: ['camera.one', 'camera.two'], lights: ['light.lamp'],
    temperatures: ['sensor.temp'], columns: 3, rows: 2,
    layout_mode: scenario.startsWith('auto') ? 'auto' : 'manual',
    content_overflow: scenario.endsWith('scroll') || scenario === 'error' ? 'scroll' : 'fit',
    lovelace_card_ids: [cardId],
    canvas_order: ['camera:camera.one', 'camera:camera.two', 'light:light.lamp', 'sensor:sensor.temp', 'card:sample'],
    canvas_layouts: {
      'camera:camera.one': { column: 1, row: 1, width: 2, height: 1 },
      'camera:camera.two': { column: 3, row: 1, width: 1, height: 1 },
      'light:light.lamp': { column: 1, row: 2, width: 1, height: 1 },
      'sensor:sensor.temp': { column: 2, row: 2, width: 1, height: 1 },
      'card:sample': { column: 3, row: 2, width: 1, height: 1 }
    }
  };
  let config = {
    title: 'Echo Show Dash Builder', echo_managed: type !== 'editor', echo_target: 'demo',
    menus: [menu, { id: 'other', label: 'Another menu with a very long label', cameras: ['camera.two'] }],
    menu_statuses: [{ id: 'clock', type: 'entity', label: 'Air', entity: 'sensor.temp' }, { id: 'call', type: 'call', label: 'Call' }],
    menu_toggles: [{ id: 'a', label: 'Scene', state_entity: 'switch.mode' }],
    menu_bar_layout: { columns: scenario.endsWith('scroll') ? 3 : 5, rows: 1, overflow: scenario.endsWith('scroll') ? 'scroll' : 'fixed' },
    camera_overlays: { 'camera.one': { fit: 'contain', zoom: 115, offset_x: 5 } },
    card_holder_url_path: 'holder', card_library: [
      { name: 'Test', id: cardId, fingerprint: lib.cardFingerprint(card), missing: scenario === 'error', card_type: 'markdown' }
    ], lovelace_cards: scenario === 'error' ? {} : { sample: card },
    saved_profiles: [{ id: 'd', name: 'Living area', menus: [menu] }],
    active_profile_id: 'd', camera_refresh_interval: 15000
  };
  if (scenario === 'empty')
    config = { echo_managed: false, menus: [] };
  const states = {};
  for (let [entity_id, name, state, more] of [
    ['camera.one', 'Entrance with an unusually long camera label', 'idle', { entity_picture: '/camera' }],
    ['camera.two', 'Side gate', 'unavailable', {}],
    ['light.lamp', 'Desk lamp', 'on', { brightness: 128 }],
    ['sensor.temp', 'Room', '22.5', { device_class: 'temperature', unit_of_measurement: '°C' }],
    ['switch.mode', 'Mode', 'on', {}],
    ['select.demo_dashboard_to_show', 'Demo dashboard to show', 'Automatic', { options: ['Automatic'] }],
    ['select.demo_dashboard', 'Presentation', 'Streamed', {}],
    ['switch.demo_dashboard_when_idle', 'Idle', 'off', {}]
  ])
    states[entity_id] = { entity_id, state, attributes: { friendly_name: name, ...more } };
  const hass = {
    states, services: {
      echo_dash_builder: { deploy_dashcast: {} }, esphome: {
        demo_dashboard_path: {}, demo_dashboard_show: {}, demo_dashboard_server: {}, demo_intercom_call: {}, peer_intercom_call: {}
      }
    },
    async callWS(message) {
      window.operations.push(structuredClone(message));
      if (message.type !== "lovelace/config") return [];
      if (message.url_path === "holder") return { views: [{ cards: [card] }] };
      return { strategy: { ...config, type: "custom:echo-show" } };
    },
    async callService(domain, service, data) {
      window.operations.push(structuredClone({ domain, service, data }));
    },
  };
  window.state = hass;
  window.fixtureConfig = config;
  window.operations = [];

  function element(c) {
    const e = document.createElement(c.type.startsWith("custom:") ? c.type.slice(7) : "article");
    if (e.setConfig) {
      e.setConfig(c);
    } else {
      e.textContent = c.content || "Fixture";
      e.style.cssText = "display:block;background:#374b65;color:white;padding:10px;box-sizing:border-box";
    }
    e.hass = hass;
    return e;
  }
  window.loadCardHelpers = async () => ({ createCardElement: element });
  const dash = lib.generateEchoDashboard(config, hass);
  const top = dash.views[0].cards[0];
  for (const c of top.cards || [top])
    root.append(element(c));
  window.host = root.firstElementChild;
  window.s = host.shadowRoot;
  window.sel = (x) => s.querySelector(x);
}

export async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const first = document.querySelector("main").firstElementChild;
    const image = first.shadowRoot.querySelector("img");
    if (image?.src)
      await image.decode().catch(() => { });
  });
}

export async function setup(browser, { view = [1280, 800], theme = "light", type = "editor", scenario = "manual-fit", hostWidth = 0, reload = false, unversioned = false } = {}) {
  const modulePath = unversioned ? "/dist.js" : "/dist.js?v=" + id;
  const page = await browser.newPage({
    viewport: { width: view[0], height: view[1] }, deviceScaleFactor: 1,
    timezoneId: "Australia/Perth", locale: "en-AU", colorScheme: theme,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // No requests can escape this disposable fixture, including camera and icon URLs.
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin)
      return route.abort();
    if (url.pathname === "/echo-show-dash-builder/home")
      return route.fulfill({ contentType: "text/html", body: html });
    if (url.pathname === "/camera")
      return route.fulfill({ contentType: "image/svg+xml", body: frame });
    if (url.pathname + url.search === modulePath)
      return route.fulfill({ contentType: "text/javascript", body: bytes });
    return route.abort();
  });
  await page.goto(origin + "/echo-show-dash-builder/home");
  for (let i = 0; i < (reload ? 2 : 1); i++) {
    if (i)
      await page.reload();
    await page.evaluate(async (url) => { window.lib = await import(url); }, modulePath);
    await page.evaluate(mount, { theme, type, scenario, hostWidth });
    await settle(page);
    const state = await page.evaluate(() => ({
      count: window.reg.length, listings: window.customStrategies.length,
      banner: sel(".brand-copy small")?.textContent,
    }));
    assert.equal(state.count, 11);
    assert.equal(state.listings, 1);
    if (type === "editor")
      assert.ok(state.banner?.endsWith(unversioned ? "cache local" : id), "unexpected workspace build");
  }
  return { page, errors };
}

export async function selectPage(page, name) {
  await page.evaluate(key => {
    sel('.section-nav [data-section-target="' + key + '"]').click();
    window.scrollTo(0, 0);
  }, name);
  await settle(page);
}
