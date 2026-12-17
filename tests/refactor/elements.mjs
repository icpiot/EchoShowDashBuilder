import assert from "node:assert/strict";
import { chromium, setup } from "./browser-fixture.mjs";

// Each case gets its own intercepted page. All services, image requests and
// card helpers stay inside the fixture, even when exercising failure paths.
const browser = await chromium.launch();
async function check(name, scenario, expected) {
  const { page, errors } = await setup(browser);
  try {
    await page.evaluate(() => {
      document.querySelector("main").replaceChildren();
      operations.length = 0;
      window.mountTile = (tag, config, hass = state) => {
        const tile = document.createElement("echo-" + tag);
        tile.setConfig(config);
        tile.hass = hass;
        document.querySelector("main").append(tile);
        return tile;
      };
    });
    const actual = await page.evaluate(scenario);
    assert.deepEqual(actual, expected);
    assert.deepEqual(errors, []);
    console.log("Passed", name);
  } finally { await page.close(); }
}

async function entityTiles() {
  const label = '<b title="test">A & B</b>';
  const lamp = mountTile("light-controls", {
    lights: [{ entity: "light.lamp", label }, { entity: "light.missing" }],
    columns: 2, layouts: { "light.lamp": { width: 8, height: 4, order: 3 } },
  });
  const root = lamp.shadowRoot;
  const tile = root.querySelector("article");
  const range = root.querySelector("input");
  const shape = [tile.style.gridColumn, tile.style.gridRow, tile.style.order];
  const safe = root.querySelector(".light-name").textContent === label && !root.querySelector("b")
    && range.getAttribute("aria-label") === label + " brightness";
  const brightness = [range.value, root.querySelectorAll("input").length];
  for (const value of [1, 100]) {
    range.value = value;
    range.dispatchEvent(new Event("change"));
  }
  root.querySelector("button").click();
  state.states["light.lamp"].state = "off";
  lamp.hass = state;
  root.querySelector("button").click();
  state.states["sensor.room"] = { state: "21", attributes: {} };
  state.states["sensor.gone"] = { state: "unavailable" };
  state.states["sensor.unknown"] = { state: "unknown" };
  const sensors = ["temp", "room", "gone", "unknown", "missing"].map(id => ({ entity: "sensor." + id, label }));
  const temp = mountTile("temperature-readings", { sensors });
  const values = [...temp.shadowRoot.querySelectorAll("strong")].map(v => v.textContent);
  const info = [];
  document.addEventListener("hass-more-info", e => info.push([e.detail.entityId, e.bubbles, e.composed]));
  temp.shadowRoot.querySelector("article").click();
  const literal = temp.shadowRoot.querySelector(".temperature-name").textContent === label;
  lamp.setConfig({});
  temp.setConfig({});
  return { shape, safe, brightness, values, info, literal, calls: operations.filter(op => op.domain),
    empty: [root, temp.shadowRoot].map(r => r.querySelector(".empty").textContent) };
}

async function adapter() {
  const native = { type: "markdown", content: "Native" };
  const button = { type: "custom:button-card", styles: { card: [{ color: "red" }], icon: [{ opacity: 1 }] } };
  const other = { type: "custom:fixture" };
  const cards = [{ id: "n", config: native }, null, { id: "b", config: button, width: 9, height: 8 },
    { id: "s", config: button }, { id: "o", config: other }];
  const before = JSON.stringify(cards);
  const result = [];
  for (const mode of [{ fit_size: true }, { natural_size: true }]) {
    let resolve;
    const wait = new Promise(done => { resolve = done; });
    window.loadCardHelpers = () => wait;
    const layout = document.createElement("echo-card-layout");
    document.querySelector("main").append(layout);
    layout.setConfig({ cards, columns: 2, ...mode });
    layout.hass = state;
    const root = layout.shadowRoot;
    const pending = root.querySelectorAll(".item").length;
    const configs = [];
    resolve({ createCardElement(config) { configs.push(config); return document.createElement("article"); } });
    await wait;
    const nodes = [...root.querySelectorAll("[data-echo-card]")];
    const wired = nodes.every(node => node.hass === state);
    const replacement = { ...state };
    layout.hass = replacement;
    const large = configs[1].styles;
    result.push([pending, nodes.map(n => n.dataset.echoCard).join(""), wired, nodes.every(n => n.hass === replacement),
      configs[0] === native, configs[3] === other, before === JSON.stringify(cards), large.card[0].color,
      large.card.at(-1).height, large.icon.at(-1).width, large.img_cell.at(-1).height,
      configs[2].styles.icon.at(-1).width, nodes[1].parentElement.style.gridColumn,
      nodes[1].parentElement.style.gridRow, nodes[1].style.height, nodes[1].style.minHeight]);
    layout.remove();
  }
  const errors = [];
  for (const helpers of [undefined, async () => { throw Error("rejected"); },
    async () => ({ createCardElement() { throw Error("invalid card"); } })]) {
    window.loadCardHelpers = helpers;
    const layout = document.createElement("echo-card-layout");
    layout.setConfig({ cards });
    await Promise.resolve();
    errors.push(layout.shadowRoot.querySelector(".empty").textContent);
  }
  return { result, errors };
}

async function camera() {
  // Only drive the camera clock. The page is discarded after this scenario.
  let now = 5000;
  const requests = [], timers = [], details = [];
  Date.now = () => now;
  window.Image = class { constructor() { requests.push(this); } };
  window.setInterval = (fn, ms) => { timers.push(ms); window.tick = fn; return 42; };
  window.clearInterval = id => timers.push(id);
  const entity = "camera.one";
  state.states[entity].attributes.entity_picture = "/camera?source=demo";
  const fps = state.states["sensor.one_camera_fps"] = { state: "12" };
  state.states.first = { state: "2" };
  state.states.second = { state: "on" };
  const config = {
    camera: { entity, label: "<b>Front</b>", fit: "contain", zoom: 360, offset_x: -150, offset_y: 120,
      refresh_interval: 40, native_camera_service: "front_home_show_camera",
      detections: [{ entity: "first", type_id: "a" }, { entity: "second", type_id: "b" }] },
    detection_types: [{ id: "a", animation: "corner", badge_text: "First", color: "#112233" },
      { id: "b", animation: "none", show_badge: true, label: "Second", color: "invalid" }],
  };
  const el = mountTile("camera-tile", config);
  const root = el.shadowRoot, tile = root.querySelector("article"), img = root.querySelector("img");
  const badge = root.querySelector(".person-badge");
  const detection = () => [tile.dataset.detectionAnimation, badge.textContent, badge.hidden,
    tile.classList.contains("person-detected"), tile.style.getPropertyValue("--person-glow")];
  const signals = [detection()];
  const appearance = [getComputedStyle(img).objectFit, img.alt, !!tile.querySelector("b"),
    ...["zoom", "offset-x", "offset-y"].map(k => tile.style.getPropertyValue("--camera-" + k))];
  const first = new URL(requests[0].src);
  state.states.first.state = "0";
  el.hass = state;
  signals.push(detection());
  const counts = [requests.length];
  const step = ms => { now += ms; tick(); counts.push(requests.length); };
  const offline = () => tile.classList.contains("offline");
  requests[0].onload();
  step(99);
  step(1);
  step(100);
  requests[1].onerror();
  const failures = [offline()];
  step(100);
  requests[2].onerror();
  failures.push(offline());
  document.addEventListener("hass-more-info", e => details.push([e.detail.entityId, e.bubbles, e.composed]));
  tile.click();
  step(100);
  fps.state = "0";
  requests[3].onload();
  failures.push(offline(), img.hasAttribute("src"));
  fps.state = "unknown";
  step(100);
  fps.state = "5";
  step(100);
  requests[4].onload();
  failures.push(offline());
  tile.click();
  state.services.esphome.front_home_show_camera = {};
  tile.click();
  config.camera.native_camera_service = "room_front_home_show_camera";
  tile.click();
  config.camera.native_camera_service = "spare_room_demo_home_show_camera";
  tile.click();
  state.states[entity].state = "unavailable";
  step(100);
  failures.push(offline());
  el.remove();
  return { timers, signals, appearance, counts, failures, details,
    first: [first.pathname, first.searchParams.get("source"), first.searchParams.get("width"), first.searchParams.get("_")],
    calls: operations.filter(op => op.domain) };
}

async function shell() {
  const literal = "<button>Message</button>";
  const message = mountTile("menu-message", { message: literal, menu_id: "a" });
  const toggled = [];
  for (const id of ["b", "a"]) {
    window.dispatchEvent(new CustomEvent("echo-show-menu-change", { detail: { id } }));
    toggled.push(message.style.display);
  }
  const shell = document.createElement("echo-menu-content");
  document.querySelector("main").append(shell);
  const calls = [];
  window.loadCardHelpers = async () => ({
    createCardElement(c) {
      calls.push(c.type);
      return document.createElement(c.type === "canvas" ? "echo-menu-canvas" : "article");
    },
  });
  const frames = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  const sizes = [];
  for (const mode of ["fit", "scroll"]) {
    shell.setConfig({ cards: [null, { type: "title" }, { type: "canvas" }], content_overflow: mode,
      preview_height: 400, preview_width: 1000 });
    shell.style.width = "500px";
    shell.hass = state;
    await Promise.resolve();
    await frames();
    const root = shell.shadowRoot, content = root.querySelector(".content");
    const nodes = [...root.querySelectorAll("[data-echo-content-card]")];
    const before = nodes.every(n => n.hass === state || n.localName === "echo-menu-canvas");
    const next = { ...state };
    shell.hass = next;
    sizes.push([root.querySelector(".shell").style.height, content.style.height,
      content.style.gridTemplateRows, nodes[1].hasAttribute("data-fit-preview"), before, nodes[0].hass === next]);
  }
  window.loadCardHelpers = async () => { throw Error("missing"); };
  shell.setConfig({ cards: [{ type: "missing" }] });
  await frames();
  const error = shell.shadowRoot.querySelector(".empty").textContent;
  shell.remove();
  window.dispatchEvent(new Event("resize"));
  return [message.textContent, message.childElementCount, toggled, calls, sizes, error];
}

async function intercom() {
  const events = [], results = [];
  let callback, expire, stopCount = 0;
  const nativeTimer = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...args) => {
    if (ms !== 45000) return nativeTimer(fn, ms, ...args);
    expire = fn;
    return 3456;
  };
  const clear = window.clearTimeout.bind(window);
  window.clearTimeout = id => { if (id === 3456) events.push("clear"); else clear(id); };
  state.connection = {
    async subscribeEvents(handler, type) {
      callback = handler;
      events.push(type);
      return () => { stopCount++; };
    },
  };
  state.callWS = async () => [{ name: "Peer" }, { name: "Demo" }];
  const config = { call_source: "demo", statuses: [{ type: "call", id: "voice", label: "Call" }] };
  const menu = mountTile("menu", config);
  const pick = selector => menu.shadowRoot.querySelector(selector);
  const status = () => pick('[role="status"]').textContent;
  const option = () => pick(".echo-call-options button");
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  const open = async () => { pick("[data-status-id=voice]").click(); await flush(); };
  const closed = () => new Promise(done => pick("dialog").addEventListener("close", () => done(), { once: true }));
  const notify = (event, detail) => callback({ data: { kind: "intercom", direction: "outgoing",
    device: "Demo", peer: "Peer", event, ...detail } });
  await open();
  const original = option();
  const dnd = state.states["switch.peer_intercom_do_not_disturb"] = { state: "on" };
  menu.hass = state;
  original.click();
  results.push(original === option(), original.disabled, operations.length, original.querySelector("small").textContent);
  dnd.state = "off";
  state.states["binary_sensor.peer_lens_cover"] = { state: "off" };
  menu.hass = state;
  results.push(original.disabled, original.querySelector("small").textContent);
  original.click();
  original.click();
  await flush();
  notify("ringing", { peer: "Other" });
  results.push(status());
  notify("ringing");
  results.push(status());
  notify("declined", { reason: "busy" });
  results.push(status(), original.disabled);
  original.click();
  await flush();
  expire();
  results.push(status());
  original.click();
  await flush();
  const done = closed();
  notify("answered");
  await done;
  results.push(!pick("dialog"), menu.shadowRoot.activeElement === pick("[data-status-id=voice]"));
  config.statuses[0].call_type = "video";
  await open();
  results.push(status());
  const videoClosed = closed();
  pick(".echo-call-close").click();
  await videoClosed;
  config.statuses[0].call_type = "voice";
  config.statuses[0].call_device = "peer";
  await open();
  menu.remove();
  return { results, events, stopCount, calls: operations.filter(op => op.domain) };
}

async function header() {
  const paths = [];
  state.states["switch.mode"].state = "off";
  const config = {
    items: [{ path: "a", label: "One" }, { path: "b", label: "Two" },
      { path: "bad", label: "Outside", action: "navigate", destination: "//other.invalid" }],
    toggles: [{ id: "lamp", state_entity: "switch.mode", on_target: "script.scene", label: "Scene" }],
    statuses: [{ id: "service", action: "service", service: "demo.start", label: "Start" }],
  };
  const menu = mountTile("menu", config);
  const pick = selector => menu.shadowRoot.querySelector(selector);
  const route = location.href;
  window.addEventListener("echo-show-menu-change", e => paths.push(e.detail.id));
  pick("[data-path=bad]").click();
  pick("[data-path=b]").click();
  pick("[data-status-id=service]").click();
  pick("[data-toggle-id=lamp]").click();
  await Promise.resolve();
  await Promise.resolve();
  const toggle = config.toggles[0];
  Object.assign(toggle, { off_long_press: true, off_target: "automation.stop", type: "automation" });
  state.states["switch.mode"].state = "on";
  menu.hass = state;
  const button = pick("[data-toggle-id=lamp]");
  const times = [];
  let fire;
  window.setTimeout = (fn, ms) => { times.push(ms); fire = fn; return 77; };
  window.clearTimeout = id => { times.push(id); fire = undefined; };
  button.click();
  button.dispatchEvent(new PointerEvent("pointerdown"));
  button.dispatchEvent(new PointerEvent("pointercancel"));
  const cancelled = !fire;
  button.dispatchEvent(new PointerEvent("pointerdown"));
  fire();
  await Promise.resolve();
  await Promise.resolve();
  menu.remove();
  return { paths, times, cancelled, local: route === location.href, calls: operations.filter(op => op.domain) };
}

const light = (service, brightness_pct) => ({
  domain: "light", service, data: { entity_id: "light.lamp", ...(brightness_pct ? { brightness_pct } : {}) },
});
const cameraCall = service => ({ domain: "esphome", service, data: { entity: "camera.one", seconds: 30 } });
try {
  await check("light and temperature controls", entityTiles, {
    shape: ["span 2", "span 3", "3"], safe: true, brightness: ["50", 1], literal: true,
    values: ["22.5 °C", "21", "—", "—", "—"], info: [["sensor.temp", true, true]],
    calls: [light("turn_on", 1), light("turn_on", 100), light("turn_off"), light("turn_on")],
    empty: ["No lights are configured.", "No temperature sensors are configured."],
  });
  await check("deferred Lovelace adapter and helper failures", adapter, {
    result: ["100%", "auto"].map(size => [0, "nbso", true, true, true, true, true, "red",
      size, "80px !important", "80px !important", "64px !important", "span 2", "span 3", size, size]),
    errors: Array(3).fill("Custom cards could not be loaded."),
  });
  await check("camera refresh, detections, offline recovery and clicks", camera, {
    timers: [100, 42], first: ["/camera", "demo", "240", "5000"],
    signals: [["corner", "First", false, true, "#112233"], ["none", "Second", false, false, "#ffc107"]],
    appearance: ["contain", "<b>Front</b>", false, "3", "-100%", "100%"],
    counts: [1, 1, 2, 2, 3, 4, 4, 5, 5], failures: [false, true, true, false, false, true],
    details: [["camera.one", true, true]],
    calls: ["front_home_show_camera", "front_home_show_camera", "demo_home_show_camera"].map(cameraCall),
  });
  await check("menu messages, scaled fit, scrolling and unavailable helpers", shell, [
    "<button>Message</button>", 0, ["none", ""], ["title", "canvas", "title", "canvas"],
    [["200px", "100%", "auto minmax(0px, 1fr)", true, true, true], ["200px", "", "", false, true, true]],
    "Menu content could not be loaded.",
  ]);
  await check("voice call tracking, repeated attempts, focus, timeout and disconnect", intercom, {
    results: [true, true, 0, "Do Not Disturb is on", false, "Camera cover closed",
      "Calling Peer…", "Peer is ringing…", "Peer: Echo is busy.", false,
      "No call result received for Peer.", true, true, "Video calls are unavailable."],
    events: Array(4).fill(["esphome.techo5_phone", "clear"]).flat(), stopCount: 4,
    calls: Array(4).fill({ domain: "esphome", service: "demo_intercom_call", data: { device: "Peer" } }),
  });
  await check("header navigation, actions and long press cancellation", header, {
    paths: ["b"], times: [700, 77, 700], cancelled: true, local: true,
    calls: [
      { domain: "demo", service: "start", data: {} },
      { domain: "script", service: "turn_on", data: { entity_id: "script.scene" } },
      { domain: "switch", service: "turn_on", data: { entity_id: "switch.mode" } },
      { domain: "automation", service: "trigger", data: { entity_id: "automation.stop" } },
      { domain: "switch", service: "turn_off", data: { entity_id: "switch.mode" } },
    ],
  });
} finally { await browser.close(); }
