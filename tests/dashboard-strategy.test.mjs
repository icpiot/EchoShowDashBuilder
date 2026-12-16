import test from "node:test";
import assert from "node:assert/strict";

globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => undefined, define: () => {} };
globalThis.window = { customStrategies: [] };

const { generateEchoDashboard, kioskModeSetting, localDashboardPath, cameraWallLayout } = await import("../dist/echo-dashboard-card.js");

test("camera wall and arranger share automatic columns and final-row span", () => {
  const cameras = [{ span: 2 }, ...Array.from({ length: 8 }, () => ({ span: 1 }))];
  const layout = cameraWallLayout(cameras, 1280, 728);
  assert.equal(layout.columns, 3);
  assert.equal(layout.rows, 4);
  assert.equal(layout.spans[0], 2);
  assert.equal(layout.spans.at(-1), 3);
});

test("camera wall respects tall tiles and explicit columns", () => {
  const cameras = [{ span: 3, height: 2 }, { span: 1 }, { span: 1 }, { span: 2 }];
  const layout = cameraWallLayout(cameras, 1280, 728, 3);
  assert.equal(layout.columns, 3);
  assert.equal(layout.rows, 4);
  assert.deepEqual(layout.spans, [3, 1, 1, 3]);
});

const hass = { states: {
  "camera.front": { entity_id: "camera.front", attributes: { friendly_name: "Front" } },
  "camera.garage": { entity_id: "camera.garage", attributes: { friendly_name: "Garage" } },
  "light.kitchen": { entity_id: "light.kitchen", attributes: { friendly_name: "Kitchen" } },
  "sensor.kitchen_temperature": { entity_id: "sensor.kitchen_temperature", state: "21", attributes: { friendly_name: "Kitchen Temperature", device_class: "temperature" } },
} };

const menuContent = (dashboard, index = 0) => dashboard.views[0].cards[0].cards[index + 1];

test("accepts only local Home Assistant dashboard paths", () => {
  assert.equal(localDashboardPath("/lovelace/0"), "/lovelace/0");
  assert.equal(localDashboardPath("/dashboard-security/0?foo=bar"), "/dashboard-security/0?foo=bar");
  assert.equal(localDashboardPath("https://example.com"), undefined);
  assert.equal(localDashboardPath("//example.com"), undefined);
  assert.equal(localDashboardPath("dashboard-security/0"), undefined);
});

test("keeps navigate menu items while placing local content in one stable view", () => {
  const dashboard = generateEchoDashboard({
    menus: [
      { id: "cameras", label: "Cameras", cameras: ["camera.front"] },
      { id: "main", label: "Main Dashboard", action: "navigate", destination: "/lovelace/0" },
    ],
    kiosk_mode: "inherit",
  }, hass);
  assert.deepEqual(dashboard.views.map((view) => view.path), ["home"]);
  assert.equal(dashboard.views[0].cards[0].cards[0].items[1].destination, "/lovelace/0");
  assert.equal(menuContent(dashboard).cards[0].items[0].camera.native_camera_service, undefined);
  assert.equal(menuContent(dashboard).menu_id, "cameras");
  assert.equal(menuContent(dashboard).content_overflow, "fit");
  assert.equal("kiosk_mode" in dashboard, false);
});

test("routes selected camera taps to the target Echo native RTSP viewer", () => {
  const dashboard = generateEchoDashboard({
    echo_target: "al_office_echo_8",
    menus: [{ id: "cameras", label: "Cameras", cameras: ["camera.front"] }],
  }, hass);
  assert.equal(menuContent(dashboard).cards[0].items[0].camera.native_camera_service, "al_office_echo_8_home_show_camera");
});

test("uses each camera's configured detection types and preserves legacy person mappings", () => {
  const dashboard = generateEchoDashboard({
    menus: [{ id: "cameras", label: "Cameras", cameras: ["camera.front", "camera.garage"] }],
    detection_types: [{ id: "person", label: "Person", color: "#ffc107" }, { id: "dog", label: "Dog", color: "#0876d1" }],
    camera_detections: { "camera.front": [{ id: "front-dog", type_id: "dog", entity: "sensor.front_dog_active_count" }] },
    camera_person_entities: { "camera.garage": "binary_sensor.garage_person" },
  }, hass);
  const wall = menuContent(dashboard).cards[0];
  assert.equal(wall.type, 'custom:echo-menu-canvas');
  assert.deepEqual(wall.detection_types.map((type) => type.id), ["person", "dog"]);
  assert.deepEqual(wall.items[0].camera.detections, [{ id: "front-dog", type_id: "dog", entity: "sensor.front_dog_active_count" }]);
  assert.deepEqual(wall.items[1].camera.detections, [{ id: "person", type_id: "person", entity: "binary_sensor.garage_person" }]);
});

test("writes kiosk overrides only for Echo-managed dashboards", () => {
  assert.equal(kioskModeSetting(true), "enabled");
  assert.equal(kioskModeSetting(false), "disabled");
  assert.equal(kioskModeSetting(undefined), "inherit");
  assert.equal("kiosk_mode" in generateEchoDashboard({ kiosk_mode: "enabled" }, hass), false);
  assert.deepEqual(generateEchoDashboard({ echo_managed: true, kiosk_mode: "enabled" }, hass).kiosk_mode, { kiosk: true });
  assert.deepEqual(generateEchoDashboard({ echo_managed: true, kiosk_mode: "disabled" }, hass).kiosk_mode, { kiosk: false });
  assert.equal("kiosk_mode" in generateEchoDashboard({ echo_managed: true, kiosk_mode: "inherit" }, hass), false);
});

test("wraps a selected Lovelace card in the adaptive Echo layout", () => {
  const card = { type: "custom:button-card", name: "Office Lamp", entity: "light.office_lamp", tap_action: { action: "toggle" } };
  const dashboard = generateEchoDashboard({
    menus: [{ id: "cards", label: "Cards", source: "lovelace_card", lovelace_card_id: "office-lamp" }],
    lovelace_cards: { "office-lamp": card },
  }, hass);
  const [canvas] = menuContent(dashboard).cards;
  assert.equal(canvas.type, "custom:echo-menu-canvas");
  assert.deepEqual(canvas.items.map((item) => item.card.config), [card]);
});

test("packs every selected Lovelace card into one compact menu grid", () => {
  const first = { type: "custom:button-card", name: "Office Lamp" };
  const second = { type: "custom:button-card", name: "Living Room" };
  const dashboard = generateEchoDashboard({
    menus: [{ id: "cards", label: "Cards", source: "lovelace_card", lovelace_card_ids: ["office", "living"] }],
    lovelace_cards: { office: first, living: second },
  }, hass);
  const [canvas] = menuContent(dashboard).cards;
  assert.equal(canvas.type, "custom:echo-menu-canvas");
  assert.deepEqual(canvas.items.map((item) => item.card.config), [first, second]);
});

test("honours each custom card's chosen sequence and size", () => {
  const dashboard = generateEchoDashboard({
    menus: [{ id: "cards", label: "Cards", source: "lovelace_card", lovelace_card_ids: ["office", "living"], lovelace_card_layouts: { office: { order: 2, width: 2, height: 1 }, living: { order: 1, width: 1, height: 2 } } }],
    lovelace_cards: { office: { type: "markdown", content: "Office" }, living: { type: "markdown", content: "Living" } },
  }, hass);
  assert.deepEqual(menuContent(dashboard).cards[0].items.map(({ card, layout }) => [card.id, layout.width, layout.height]), [["living", 1, 2], ["office", 2, 1]]);
});

test("normalises duplicate custom card order values into a stable sequence", () => {
  const dashboard = generateEchoDashboard({
    menus: [{ id: "cards", label: "Cards", source: "lovelace_card", lovelace_card_ids: ["office", "living"], lovelace_card_layouts: { office: { order: 2 }, living: { order: 1 } } }],
    lovelace_cards: { office: { type: "markdown", content: "Office" }, living: { type: "markdown", content: "Living" } },
  }, hass);
  assert.deepEqual(menuContent(dashboard).cards[0].items.map((item) => item.card.id), ["living", "office"]);
});

test("keeps the menu fixed while allowing selected content to scroll", () => {
  const dashboard = generateEchoDashboard({
    menus: [{ id: "cameras", label: "Cameras", cameras: ["camera.front"], content_overflow: "scroll" }],
  }, hass);
  assert.equal(menuContent(dashboard).content_overflow, "scroll");
});

test("renders the non-managed master as a standalone builder", () => {
  const dashboard = generateEchoDashboard({ title: "Echo Show Dash Builder", echo_managed: false, menus: [] }, hass);
  assert.equal(dashboard.views[0].cards[0].type, "custom:echo-show-editor");
  assert.equal(dashboard.views[0].type, "panel");
});

test("keeps Call status buttons in the menu bar without creating content pages", () => {
  const dashboard = generateEchoDashboard({
    echo_target: "al_office_echo_8",
    menus: [
      { id: "cameras", label: "Cameras", cameras: ["camera.front"] },
    ],
    menu_statuses: [
      { id: "call", label: "Call", type: "call" },
      { id: "call-garage", label: "Call Garage", type: "call", call_device: "garage_echo" },
    ],
  }, hass);
  const cards = dashboard.views[0].cards[0].cards;
  assert.equal(cards[0].active_path, "cameras");
  assert.equal(cards[0].call_source, "al_office_echo_8");
  assert.equal(cards[0].statuses[0].type, "call");
  assert.equal(cards[0].statuses[0].call_type, "voice");
  assert.equal(cards[0].statuses[1].call_device, "garage_echo");
  assert.deepEqual(cards.slice(1).map((card) => card.menu_id), ["cameras"]);
});

test("opens the configured default landing menu", () => {
  const dashboard = generateEchoDashboard({
    default_menu_id: "cameras",
    menus: [
      { id: "lights", label: "Lights", lights: ["light.living"] },
      { id: "cameras", label: "Cameras", cameras: ["camera.front"] },
    ],
  }, hass);
  assert.equal(dashboard.views[0].cards[0].cards[0].active_path, "cameras");
});
