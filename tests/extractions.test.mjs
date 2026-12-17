import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

// Load the TypeScript modules in isolation without changing the public bundle.
async function load(name) {
  const { outputFiles } = await build({
    entryPoints: ["src/" + name + ".ts"], bundle: true, write: false, format: "esm",
  });
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
}

const menus = await load("editor/menu-model");

test("legacy defaults, deliberate blank icons, office lamp priority and sparse order", () => {
  const lights = ["light.other", "light.office_lamp"];
  const legacy = menus.getMenuProfiles({ menu: ["lights", "cameras", "temperature"] },
    [{ entityId: "camera.entry" }], lights.map(entity_id => ({ entity_id })), [{ entity_id: "sensor.room" }]);
  assert.deepEqual(legacy[0].lights, lights);
  assert.deepEqual(legacy[1].cameras, ["camera.entry"]);
  assert.deepEqual(legacy[2].temperatures, ["sensor.room"]);
  const [a, b] = menus.getMenuProfiles({ menus: [
    { id: "same", icon: "", lights, canvas_order: [7, "stale"], columns: 30, rows: 99 },
    { id: "same", lovelace_card_id: "single" },
  ] }, [], []);
  assert.deepEqual([a.icon, b.icon, a.columns, a.rows], ["", "mdi:view-dashboard", 10, 12]);
  assert.deepEqual(a.lights, ["light.office_lamp", "light.other"]);
  assert.equal(lights[0], "light.other");
  assert.deepEqual(a.canvas_order, ["7", "stale"]);
  assert.deepEqual(b.lovelace_card_ids, ["single"]);
  assert.equal(menus.seedMenuCanvasOrder([a])[0], a);
  assert.deepEqual(menus.getMenuProfiles({ menus: [] }, [], []), []);
});

test("manual migration is conditional and seeding preserves existing and navigation entries", () => {
  const mixed = { lights: ["a"], temperatures: ["b"], cameras: ["c"], lovelace_card_id: "d" };
  const nav = { action: "navigate", cameras: ["x"] };
  const old = { camera_layout_mode: "manual", menus: [mixed, nav] };
  const migrated = menus.migrateMenuLayoutModes(old);
  assert.deepEqual(migrated.menus.map(menus.menuTileLayoutMode), ["manual", "auto"]);
  assert.equal(menus.migrateMenuLayoutModes(migrated), migrated);
  assert.equal(mixed.layout_mode, undefined);
  const seeded = menus.seedMenuCanvasOrder(old.menus);
  assert.deepEqual(seeded[0].canvas_order, ["light:a", "sensor:b", "camera:c", "card:d"]);
  assert.equal(seeded[1], nav);
  assert.equal(menus.menuTileLayoutMode(), "auto");
  assert.match(menus.tileHeightOptions(99), /value="12" selected>12 rows/);
});

test("moves use the first duplicate, clamp positions and preserve inputs", () => {
  const ids = ["a", "b", "a", "c"];
  for (const move of [menus.moveCameraToPosition, menus.moveCardToPosition]) {
    assert.deepEqual(move(ids, "a", 20), ["b", "a", "c", "a"]);
    assert.deepEqual(move(ids, "c", 1.8), ["a", "c", "b", "a"]);
    assert.deepEqual(move(ids, "b", -9), ["b", "a", "a", "c"]);
    assert.deepEqual(move(ids, "a", NaN), ids);
    assert.deepEqual(move(ids, "unknown", 3), ids);
  }
  assert.deepEqual(ids, ["a", "b", "a", "c"]);
  const items = ids.map(id => ({ id }));
  assert.equal(menus.moveMenuToPosition(items, "a", 3)[3], items[0]);
  assert.deepEqual([...menus.selectedLovelaceCardIds([{ lovelace_card_ids: ids }, { lovelace_card_id: "d" }])],
    ["a", "b", "c", "d"]);
  assert.deepEqual(menus.cardLayoutsFor(ids, { b: { order: 40, width: 4, height: -1 } }), {
    a: { order: 3, width: 1, height: 1 }, b: { order: 4, width: 3, height: 1 },
    c: { order: 4, width: 1, height: 1 },
  });
});

test("toggle order is local to each side and repeated IDs share their last order", () => {
  const toggles = menus.normaliseMenuToggles([
    { id: "a" }, { id: "b", placement: "right" }, { id: "a" }, { id: "c" },
  ]);
  assert.deepEqual(toggles.map(t => t.order), [1, 1, 2, 3]);
  const moved = menus.moveToggleToPosition(toggles, "c", "left", 0);
  assert.deepEqual(moved.map(t => t.order), [3, 1, 3, 1]);
  assert.equal(moved[1], toggles[1]);
  assert.equal(menus.moveToggleToPosition(toggles, "b", "left", 0), toggles);
  assert.deepEqual(menus.normaliseMenuToggles(null), []);
});

// dashboard-strategy registers its two custom elements when imported.
globalThis.HTMLElement = class {};
globalThis.customElements = { get() {}, define() {} };
const { profileSettings, dashSettings } = await load("editor/profile-model");

test("explicit profile settings win, even when empty, without copying or defaulting", () => {
  for (const settings of [{}, { menus: [], unknown: false, kiosk_mode: false }]) {
    const profile = { settings, menus: [{ id: "old" }], echo_mode: "local" };
    assert.equal(profileSettings(profile), settings);
    assert.deepEqual(Object.keys(settings), settings.menus ? ["menus", "unknown", "kiosk_mode"] : []);
  }
});

test("profile and draft projections retain different kiosk, refresh and DashCast defaults", () => {
  const input = {
    menus: [{ id: "entry" }], kiosk_mode: false, echo_mode: "local", camera_refresh_interval: 0,
    echo_dashboard_when_idle: 1, dashcast_enabled: true, dashcast_url: "/example",
    camera_overlays: { front: { zoom: 120 } }, camera_positions: { front: { row: 2 } },
    menu_bar_active_color: "", saved_profiles: [{ id: "other" }], extra: 1,
  };
  const original = structuredClone(input);
  const profile = profileSettings(input);
  const draft = dashSettings(input);
  for (const projected of [profile, draft]) {
    assert.equal(projected.menus, input.menus);
    assert.equal(projected.default_menu_id, "entry");
    assert.equal(projected.echo_mode, "Streamed");
    assert.equal(projected.echo_dashboard_when_idle, true);
    assert.equal(projected.camera_refresh_interval, 3000);
    assert.equal(projected.camera_overlays, input.camera_overlays);
    assert.equal(projected.camera_positions, input.camera_positions);
    assert.equal(projected.menu_bar_active_color, "#03a9f4");
    assert.ok(!("saved_profiles" in projected || "extra" in projected));
  }
  assert.equal(profile.kiosk_mode, "inherit");
  assert.equal(draft.kiosk_mode, "disabled");
  assert.equal("dashcast_enabled" in profile, false);
  assert.equal("dashcast_url" in profile, false);
  assert.deepEqual([draft.dashcast_enabled, draft.dashcast_url], [true, "/example"]);
  assert.equal(dashSettings({ kiosk_mode: true }).kiosk_mode, "enabled");
  assert.deepEqual(input, original);
});

globalThis.window = Object.assign(new EventTarget(), { location: { origin: "https://fixture.invalid" } });
const { localPath, stateIcon, setMenuVisibility } = await load("runtime/menu-state");

test("local links retain query and fragment, reject other origins, slashes and controls", () => {
  assert.equal(localPath(" /board/a/../view?q=1#room "), "/board/view?q=1#room");
  for (const url of [null, "", "relative", "https://fixture.invalid/", "//other.invalid",
    "/\\other.invalid", "/a\u0000b", "/a\nb", "javascript:void(0)"]) {
    assert.equal(localPath(url), undefined);
  }
});

test("an explicit MDI icon precedes the weather state and fallback", () => {
  const hass = { states: { weather: { state: "Sunny", attributes: { icon: "mdi:star" } } } };
  assert.equal(stateIcon("plain", "weather", hass), "mdi:star");
  hass.states.weather.attributes.icon = "other:star";
  assert.equal(stateIcon("plain", "weather", hass), "mdi:weather-sunny");
  assert.equal(stateIcon("plain", "missing", hass), "plain");
});

test("menu visibility follows selection and replaces the previous event handler", () => {
  const displays = [];
  const el = { style: { set display(value) { displays.push(value); } } };
  window.__echoShowActiveMenu = "b";
  const select = id => window.dispatchEvent(Object.assign(new Event("echo-show-menu-change"), { detail: { id } }));
  setMenuVisibility(el, {});
  setMenuVisibility(el, { menu_id: "a" });
  setMenuVisibility(el, { menu_id: "b" });
  select("a");
  select("b");
  select("");
  assert.deepEqual(displays, ["none", "", "none", "", ""]);
  window.removeEventListener("echo-show-menu-change", el.__echoMenuListener);
  delete window.__echoShowActiveMenu;
});

const { styles, escapeAttribute } = await load("runtime/tile-markup");
const { menuBarScrollbar, fitMenuBarLabels } = await load("runtime/header-style");

test("shared CSS and tile markup preserve the original rule sequence and escaping", async () => {
  const { createHash } = await import("node:crypto");
  assert.equal(createHash("sha256").update(styles).digest("hex"), "45a8c400d044d1555fe6565a893e5f592494364c8e13bf1a4eac99643bf83e14");
  assert.equal(escapeAttribute(null), "");
  assert.equal(escapeAttribute('A&B"<>'), "A&amp;B&quot;&lt;>");
  const rules = menuBarScrollbar(".header-grid");
  assert.equal((rules.match(/\.header-grid/g) || []).length, 4);
  assert.match(rules, /scrollbar-thumb\{background:#a9b6c2/);
});

test("label fitting measures the longest word up to 64px and the complete label above it", () => {
  const calls = [];
  const label = { textContent: "  Long wordy label  ", style: { fontSize: "10px" }, clientWidth: 50, scrollWidth: 100 };
  const button = { clientWidth: 64, querySelector: () => label };
  const grid = { querySelectorAll: () => [button, { querySelector: () => null }] };
  const measure = { measureText(text) { calls.push(text); return { width: text.length * 10 }; } };
  globalThis.document = { createElement: () => ({ getContext: () => measure }) };
  globalThis.getComputedStyle = () => ({ fontSize: "18px", fontWeight: "500", fontFamily: "Arial" });
  try {
    fitMenuBarLabels(grid, ".item");
    assert.equal(label.style.fontSize, "");
    button.clientWidth++;
    fitMenuBarLabels(grid, ".item");
    assert.equal(label.style.fontSize, "8px");
    assert.deepEqual(calls, ["wordy", "Long wordy label"]);
    assert.equal(measure.font, "500 18px Arial");
    globalThis.document.createElement = () => ({ getContext: () => null });
    fitMenuBarLabels(grid, ".item");
    assert.equal(label.style.fontSize, "8.4px");
  } finally {
    delete globalThis.document;
    delete globalThis.getComputedStyle;
  }
});
