// src/camera-feeds.ts
function listAvailableCameras(hass) {
  return Object.values(hass.states).filter((state) => state.entity_id.startsWith("camera.")).map((state) => ({
    entityId: state.entity_id,
    label: state.attributes?.friendly_name || state.entity_id,
    pictureUrl: state.attributes?.entity_picture
  })).sort((a, b) => a.label.localeCompare(b.label));
}
function getFeedDimensions(image) {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (width <= 0 || height <= 0) return null;
  return { width, height, aspectRatio: width / height };
}

// src/grid-size.ts
var MAX_CONTENT_GRID_ROWS = 12;
function tileRowSpan(value, maxRows = MAX_CONTENT_GRID_ROWS) {
  return Math.max(1, Math.min(maxRows, Math.round(Number(value)) || 1));
}

// src/camera-wall-layout.ts
function cameraWallLayout(cameras, width, height, requestedColumns = 0, minimumWidth = 180, compact = false, gap = 6) {
  if (!cameras.length) return void 0;
  const maxColumns = requestedColumns > 0 ? Math.max(1, Math.min(cameras.length, Math.floor(requestedColumns))) : Math.min(cameras.length, Math.max(1, Math.floor((width + gap) / (minimumWidth + gap))));
  const spansFor = (columns) => {
    const spans = cameras.map((camera) => Math.min(columns, Math.max(1, Number(camera.span) || 1)));
    let occupied = 0;
    for (const span of spans) {
      if (occupied + span > columns) occupied = 0;
      occupied += span;
      if (occupied === columns) occupied = 0;
    }
    if (!compact && occupied > 0) spans[spans.length - 1] += columns - occupied;
    return spans;
  };
  let best;
  const candidates = requestedColumns > 0 ? [maxColumns] : Array.from({ length: maxColumns }, (_, index) => index + 1);
  for (const columns of candidates) {
    const spans = spansFor(columns);
    let rows = 0;
    let occupied = 0;
    let rowHeight = 1;
    spans.forEach((span, index) => {
      const tileHeight2 = tileRowSpan(cameras[index].height);
      if (occupied + span > columns) {
        rows += rowHeight;
        occupied = 0;
        rowHeight = 1;
      }
      occupied += span;
      rowHeight = Math.max(rowHeight, tileHeight2);
      if (occupied === columns) {
        rows += rowHeight;
        occupied = 0;
        rowHeight = 1;
      }
    });
    if (occupied > 0) rows += rowHeight;
    rows = Math.max(1, rows);
    const tileWidth = (width - gap * (columns - 1)) / columns;
    const tileHeight = (height - gap * (rows - 1)) / rows;
    const imageWidth = Math.min(tileWidth, tileHeight * 16 / 9);
    const imageHeight = Math.min(tileHeight, tileWidth * 9 / 16);
    const score = imageWidth * imageHeight;
    if (!best || score > best.score) best = { columns, rowHeight: tileHeight, rows, spans, score };
  }
  return best && { columns: best.columns, rowHeight: best.rowHeight, rows: best.rows, spans: best.spans };
}

// src/dashboard-strategy.ts
function applyEventSettings(card, options) {
  if (Array.isArray(card)) return card.map((child) => applyEventSettings(child, options));
  if (!card || typeof card !== "object") return card;
  if (card.type === "custom:echo-frigate-events-card") {
    return { ...card, ...options, type: card.type, play_video_action: card.play_video_action };
  }
  return Object.fromEntries(Object.entries(card).map(([key, value]) => [key, applyEventSettings(value, options)]));
}
function resolveCameraAction(target, hass) {
  if (!target) return void 0;
  const services = hass.services?.esphome || {};
  const wanted = `${target}_home_show_camera`;
  if (!Object.keys(services).length) return wanted.replace(/^spare_room_/, "");
  if (services[wanted]) return wanted;
  return Object.keys(services).find((name) => name.endsWith("_home_show_camera") && wanted.endsWith(name));
}
function kioskModeSetting(value, defaultValue = "inherit") {
  if (value === true || value === "enabled") return "enabled";
  if (value === false || value === "disabled") return "disabled";
  return defaultValue;
}
function localDashboardPath(value) {
  const path = String(value ?? "").trim();
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\\\u0000-\u001f]/.test(path)) return void 0;
  try {
    const parsed = new URL(path, "http://home-assistant.local");
    if (parsed.origin !== "http://home-assistant.local" || parsed.pathname.split("/").includes("..")) return void 0;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return void 0;
  }
}
function generateEchoDashboard(config, hass) {
  const title = String(config.title || "").trim();
  if (config.echo_managed === false || !String(config.echo_target || "").trim() && (title === "Echo Show" || title === "Echo Show Dash Builder")) {
    return {
      title: config.title || "Echo Show Dash Builder",
      views: [{
        title: config.title || "Echo Show Dash Builder",
        path: "home",
        type: "panel",
        // Put the card type last: the stored strategy also has a `type` field
        // and must not overwrite the standalone editor card type.
        cards: [{ ...config, type: "custom:echo-show-editor", builder_standalone: true }]
      }]
    };
  }
  const available = listAvailableCameras(hass);
  const configuredOrder = Array.isArray(config.camera_order) ? config.camera_order : [];
  const cameraOrder = [...configuredOrder.filter((entity) => available.some((camera) => camera.entityId === entity)), ...available.filter((camera) => !configuredOrder.includes(camera.entityId)).map((camera) => camera.entityId)];
  const ordered = [...available].sort((a, b) => {
    const order = cameraOrder;
    const ai = order.indexOf(a.entityId);
    const bi = order.indexOf(b.entityId);
    return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi) || a.label.localeCompare(b.label);
  });
  const availableLights = Object.values(hass.states).filter((state) => String(state.entity_id).startsWith("light.")).map((state) => ({ entity: state.entity_id, label: state.attributes?.friendly_name || state.entity_id })).sort((a, b) => a.label.localeCompare(b.label));
  const availableTemperatures = Object.values(hass.states).filter((state) => {
    const entity = String(state.entity_id || "");
    const name = String(state.attributes?.friendly_name || "");
    const searchableName = `${entity} ${name}`.replace(/[_-]+/g, " ");
    const hasTemperatureWord = /(^|\s)temperature(\s|$)/i.test(searchableName);
    const hasTempWord = /(^|\s)temp(\s|$)/i.test(searchableName);
    const looksLikeCompanionSensor = /(^|\s)(battery|humidity|voltage|time|attempted)(\s|$)/i.test(searchableName);
    return entity.startsWith("sensor.") && (state.attributes?.device_class === "temperature" || hasTemperatureWord || hasTempWord && !looksLikeCompanionSensor);
  }).map((state) => ({ entity: state.entity_id, label: state.attributes?.friendly_name || state.entity_id })).sort((a, b) => a.label.localeCompare(b.label));
  const legacyMenu = config.menu?.length ? config.menu : ["cameras"];
  const menus = Array.isArray(config.menus) ? config.menus : legacyMenu.map((key, index) => ({
    id: key || `menu-${index + 1}`,
    label: key ? key[0].toUpperCase() + key.slice(1) : `Menu ${index + 1}`,
    icon: key === "cameras" ? "mdi:cctv" : key === "lights" ? "mdi:lightbulb" : "mdi:home",
    cameras: key === "cameras" ? config.included_cameras ?? available.map((camera) => camera.entityId) : [],
    lights: key === "lights" ? config.included_lights ?? availableLights.map((light) => light.entity) : [],
    temperatures: key === "temperature" ? config.included_temperatures ?? availableTemperatures.map((sensor) => sensor.entity) : []
  }));
  const legacyManualOwner = config.camera_layout_mode === "manual" && menus.every((menu) => !menu.layout_mode) ? 0 : -1;
  const menuLayoutMode = (menu) => menu.layout_mode || (menus.indexOf(menu) === legacyManualOwner ? "manual" : "auto");
  const menuItems = menus.map((menu) => ({
    label: menu.label,
    path: menu.id,
    icon: menu.icon,
    icon_entity: String(menu.icon_entity || ""),
    icon_placement: menu.icon_placement === "center" || menu.icon_placement === "right" ? menu.icon_placement : "left",
    action: menu.action === "navigate" ? "navigate" : "view",
    destination: menu.action === "navigate" ? localDashboardPath(menu.destination) : void 0
  }));
  const landingMenu = menus.find((menu) => menu.action !== "navigate" && menu.id === config.default_menu_id) || menus.find((menu) => menu.action !== "navigate");
  const menuToggles = (Array.isArray(config.menu_toggles) ? config.menu_toggles : []).filter((toggle) => String(toggle?.state_entity || "").trim()).map((toggle, index) => ({
    id: String(toggle.id || `toggle-${index + 1}`),
    label: String(toggle.label || `Toggle ${index + 1}`),
    on_label: String(toggle.on_label || ""),
    off_label: String(toggle.off_label || ""),
    icon: String(toggle.icon || ""),
    icon_entity: String(toggle.icon_entity || ""),
    icon_placement: toggle.icon_placement === "center" || toggle.icon_placement === "right" ? toggle.icon_placement : "left",
    state_entity: String(toggle.state_entity),
    placement: toggle.placement === "right" ? "right" : "left",
    order: Math.max(1, Number(toggle.order) || index + 1),
    active_color: String(toggle.active_color || ""),
    type: toggle.type === "automation" ? "automation" : "script",
    on_target: String(toggle.on_target || ""),
    off_target: String(toggle.off_target || ""),
    subtitle: String(toggle.subtitle || ""),
    confirm: toggle.confirm === true,
    off_long_press: toggle.off_long_press === true,
    hide_unavailable: toggle.hide_unavailable === true,
    on_service: String(toggle.on_service || ""),
    on_service_data: String(toggle.on_service_data || ""),
    off_service: String(toggle.off_service || ""),
    off_service_data: String(toggle.off_service_data || ""),
    sync_state: toggle.sync_state !== false
  }));
  const menuStatuses = (Array.isArray(config.menu_statuses) ? config.menu_statuses : []).map((status, index) => ({ id: String(status.id || `status-${index + 1}`), label: String(status.label || ""), icon: String(status.icon || ""), icon_entity: String(status.icon_entity || ""), type: status.type === "time" ? "time" : "entity", sensor_kind: status.sensor_kind === "temperature" ? "temperature" : status.sensor_kind === "sensor" ? "sensor" : void 0, time_format: status.time_format === "24" ? "24" : "12", entity: String(status.entity || ""), placement: status.placement === "right" ? "right" : "left", alignment: status.alignment === "center" || status.alignment === "right" ? status.alignment : "left", order: Math.max(1, Number(status.order) || index + 1), action: status.action === "navigate" ? "navigate" : status.action === "service" ? "service" : "none", destination: localDashboardPath(status.destination), service: String(status.service || "") }));
  menuStatuses.forEach((status, index) => {
    const raw = Array.isArray(config.menu_statuses) ? config.menu_statuses[index] : void 0;
    if (raw?.type === "call" || String(raw?.label || "").trim().toLowerCase() === "call") Object.assign(status, { type: "call", call_device: String(raw?.call_device || ""), call_type: raw?.call_type === "video" ? "video" : "voice" });
  });
  const menuCard = (active_path) => ({ type: "custom:echo-menu", items: menuItems, toggles: menuToggles, statuses: menuStatuses, stats_layout: { ...config.menu_bar_layout || {}, active_color: config.menu_bar_active_color }, call_source: config.echo_target, active_path });
  const view = (title2, path, content = []) => ({
    title: title2,
    path,
    type: "panel",
    cards: [{ type: "vertical-stack", cards: [menuCard(path), ...content] }]
  });
  const views = menus.filter((menu) => menu.action !== "navigate").map((menu) => {
    const cameras = ordered.filter((camera) => (menu.cameras || []).includes(camera.entityId)).map((camera) => {
      const configured = config.camera_detections?.[camera.entityId];
      const detections = configured?.length ? configured : config.camera_person_entities?.[camera.entityId] ? [{ id: "person", type_id: "person", entity: config.camera_person_entities[camera.entityId] }] : [];
      const actionById = new Map((config.action_library || []).map((action) => [action.id, action]));
      const buttons = (config.camera_actions?.[camera.entityId] || []).map((id) => actionById.get(id)).filter((action) => Boolean(action && action.enabled !== false && action.label && action.service)).map((action) => `${action.label.slice(0, 24)}=${action.service}${action.target_entity ? `:${action.target_entity}` : ""}`).join(", ");
      return { entity: camera.entityId, label: camera.label, native_camera_service: resolveCameraAction(String(config.echo_target || ""), hass), native_camera_buttons: buttons, name_overlay: config.camera_overlays?.[camera.entityId], span: config.camera_spans?.[camera.entityId], height: config.camera_heights?.[camera.entityId], refresh_interval: config.camera_refresh_intervals?.[camera.entityId] || config.camera_refresh_interval || config.refresh_interval || 3e3, detections };
    });
    const lights = availableLights.filter((light) => (menu.lights || []).includes(light.entity));
    const temperatures = availableTemperatures.filter((sensor) => (menu.temperatures || []).includes(sensor.entity));
    const content = [];
    {
      const canvasItems = [];
      lights.forEach((light) => canvasItems.push({ id: `light:${light.entity}`, kind: "light", light, legacyLayout: menu.item_layouts?.[light.entity] }));
      temperatures.forEach((sensor) => canvasItems.push({ id: `sensor:${sensor.entity}`, kind: "temperature", sensor, legacyLayout: menu.item_layouts?.[sensor.entity] }));
      cameras.forEach((camera) => canvasItems.push({ id: `camera:${camera.entity}`, kind: "camera", camera, legacyLayout: {
        ...menus.indexOf(menu) === legacyManualOwner ? config.camera_positions?.[camera.entity] : void 0,
        width: Number(camera.span) || 1,
        height: Number(camera.height) || 1
      } }));
      const selectedIds = menu.lovelace_card_ids?.length ? menu.lovelace_card_ids : menu.lovelace_card_id ? [menu.lovelace_card_id] : [];
      const cardOrder = (id) => Math.max(1, Number(menu.lovelace_card_layouts?.[id]?.order) || selectedIds.indexOf(id) + 1);
      for (const id of [...selectedIds].sort((a, b) => cardOrder(a) - cardOrder(b))) {
        const original = config.lovelace_cards?.[id];
        const card = original && (config.frigate_defaults || menu.frigate_override) ? applyEventSettings(original, { ...config.frigate_defaults, ...menu.frigate_override }) : original;
        if (!card) {
          content.push({ type: "custom:echo-menu-message", message: "A selected Lovelace Card is no longer available in the Custom Card Holder." });
          continue;
        }
        const savedLayout = menu.lovelace_card_layouts?.[id];
        const width = Math.max(1, Math.min(3, Number(savedLayout?.width) || 1));
        const height = Math.max(1, Math.min(2, Number(savedLayout?.height) || 1));
        canvasItems.push({ id: `card:${id}`, kind: "card", card: { id, config: card, width, height }, legacyLayout: { width, height } });
      }
      const byId = new Map(canvasItems.map((item) => [item.id, item]));
      const order = [...(menu.canvas_order || []).filter((id) => byId.has(id)), ...canvasItems.map((item) => item.id).filter((id) => !(menu.canvas_order || []).includes(id))];
      const mixedItems = order.map((id) => {
        const { legacyLayout, ...item } = byId.get(id);
        return { ...item, layout: { ...legacyLayout, ...menu.canvas_layouts?.[id] } };
      });
      if (mixedItems.length) {
        const layoutMode = menuLayoutMode(menu);
        const canvasColumns = Number(menu.columns) || cameraWallLayout(cameras.map((camera) => ({ span: Number(config.camera_spans?.[camera.entity]) || 1, height: Number(config.camera_heights?.[camera.entity]) || 1 })), 1280, 728, 0, Number(config.min_tile_width || 180), Boolean(lights.length || temperatures.length))?.columns || 3;
        content.push({ type: "custom:echo-menu-canvas", items: mixedItems, columns: canvasColumns, ...menu.rows ? { rows: menu.rows } : {}, layout_mode: layoutMode, content_overflow: menu.content_overflow === "scroll" ? "scroll" : "fit", detection_types: config.detection_types || [{ id: "person", label: "Person", match: "person", ...config.person_detection || {} }, { id: "dog", label: "Dog", match: "dog", animation: "soft-pulse", color: "#0876d1", show_badge: true, badge_text: "Dog" }] });
      }
    }
    if (!content.length) content.push({ type: "markdown", content: "Choose cameras, lights, or temperature sensors for this menu in the dashboard settings." });
    return view(menu.label, menu.id, content);
  });
  const localMenus = menus.filter((menu) => menu.action !== "navigate");
  const singleViewContent = views.map((generatedView, index) => {
    const menuId = localMenus[index]?.id || "";
    const cards = generatedView?.cards?.[0]?.cards || [];
    const menu = localMenus[index];
    return {
      type: "custom:echo-menu-content",
      menu_id: menuId,
      content_overflow: menu?.content_overflow === "scroll" ? "scroll" : "fit",
      cards: cards.slice(1).map((card) => ({ ...card, menu_id: menuId }))
    };
  });
  const dashboard = {
    title: config.title || "Echo Show",
    views: [{ title: config.title || "Echo Show", path: "home", type: "panel", cards: [{ type: "vertical-stack", cards: [menuCard(landingMenu?.id || localMenus[0]?.id || ""), ...singleViewContent] }] }]
  };
  const kioskMode = config.echo_managed ? kioskModeSetting(config.kiosk_mode, "inherit") : "inherit";
  if (kioskMode === "enabled") dashboard.kiosk_mode = { kiosk: true };
  if (kioskMode === "disabled") dashboard.kiosk_mode = { kiosk: false };
  return dashboard;
}
var EchoShowDashboardStrategy = class extends HTMLElement {
  static getConfigElement() {
    return document.createElement("echo-show-editor");
  }
  static async generate(config, hass) {
    return generateEchoDashboard(config, hass);
  }
};
EchoShowDashboardStrategy.configRequired = true;
var EchoShowEditorRecoveryStrategy = class extends HTMLElement {
  static getConfigElement() {
    return document.createElement("echo-show-editor");
  }
  static async generate(config, hass) {
    return generateEchoDashboard({ ...config, echo_managed: false }, hass);
  }
};
EchoShowEditorRecoveryStrategy.configRequired = true;
if (!customElements.get("ll-strategy-dashboard-echo-show")) {
  customElements.define("ll-strategy-dashboard-echo-show", EchoShowDashboardStrategy);
}
if (!customElements.get("ll-strategy-dashboard-echo-show-editor")) {
  customElements.define("ll-strategy-dashboard-echo-show-editor", EchoShowEditorRecoveryStrategy);
}
function registerEchoDashboardStrategy() {
  const strategy = {
    type: "echo-show",
    strategyType: "dashboard",
    name: "Echo Show Dash Builder",
    description: "A responsive Echo Show dashboard with cameras, lights, and temperature readings.",
    documentationURL: "https://github.com/icpiot/EchoShowDashBuilder",
    configRequired: true
  };
  window.customStrategies = window.customStrategies || [];
  window.customStrategies.push(strategy);
}

// src/card-library.ts
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.keys(value).sort().reduce((next, key) => {
    next[key] = canonical(value[key]);
    return next;
  }, {});
  return value;
}
function cardFingerprint(config) {
  const text = JSON.stringify(canonical(config));
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16)}`;
}
function suggestedCardName(config, fallback) {
  return String(config.name || config.title || config.label || config.entity || fallback);
}
function reconcileCardLibrary(existing, cards, sourceDashboard, makeId) {
  const available = existing.map((entry) => ({ ...entry, missing: true }));
  const used = /* @__PURE__ */ new Set();
  for (const card of cards) {
    const fingerprint = cardFingerprint(card.config);
    const match = available.find((entry2) => !used.has(entry2.id) && entry2.fingerprint === fingerprint) || available.find((entry2) => !used.has(entry2.id) && entry2.source_dashboard === sourceDashboard && entry2.source_view === card.view_path && entry2.source_position === card.position && entry2.card_type === String(card.config.type || "unknown"));
    const entry = match || {
      id: makeId(),
      name: suggestedCardName(card.config, `Card ${card.position + 1}`),
      fingerprint,
      source_dashboard: sourceDashboard,
      source_view: card.view_path,
      source_position: card.position,
      card_type: String(card.config.type || "unknown"),
      missing: false
    };
    used.add(entry.id);
    Object.assign(entry, {
      fingerprint,
      source_dashboard: sourceDashboard,
      source_view: card.view_path,
      source_position: card.position,
      card_type: String(card.config.type || "unknown"),
      missing: false
    });
    const index = available.findIndex((item) => item.id === entry.id);
    if (index >= 0) available[index] = entry;
    else available.push(entry);
  }
  return available;
}

// src/menu-bar-grid.ts
var MENU_BAR_MAX_COLUMNS = 30;
var MENU_BAR_MAX_ROWS = 4;
function menuBarLayoutKey(config) {
  const ids = [
    ...(config.menu_statuses || []).map((status, index) => `status:${status.id || `status-${index + 1}`}`),
    ...(config.menus || []).map((menu) => `menu:${menu.id}`),
    ...(config.menu_toggles || []).filter((toggle) => toggle.state_entity?.trim()).map((toggle, index) => `toggle:${toggle.id || `toggle-${index + 1}`}`)
  ];
  const layout = config.menu_bar_layout || {};
  const { columns, rows, positions } = menuBarGrid(ids, layout);
  return JSON.stringify([columns, rows, layout.overflow === "scroll", ids.sort().map((id) => [id, positions[id]])]);
}
function menuBarGrid(ids, layout, firstId) {
  const columns = Math.max(1, Math.min(MENU_BAR_MAX_COLUMNS, Math.round(Number(layout.columns)) || ids.length));
  const positions = {};
  const occupied = /* @__PURE__ */ new Set();
  const entries = ids.map((id) => {
    const saved = layout.item_layouts?.[id];
    const width = Math.max(1, Math.min(columns, Math.round(Number(saved?.width)) || 1));
    const height = tileRowSpan(saved?.height, MENU_BAR_MAX_ROWS);
    return { id, width, height, row: Math.round(Number(saved?.row)) || 0, column: Math.round(Number(saved?.column)) || 0 };
  });
  const reserve = (entry, row, column) => {
    const cells = [];
    for (let y = row; y < row + entry.height; y++) {
      for (let x = column; x < column + entry.width; x++) cells.push(`${y}:${x}`);
    }
    if (cells.some((cell) => occupied.has(cell))) return false;
    cells.forEach((cell) => occupied.add(cell));
    positions[entry.id] = { row, column, width: entry.width, height: entry.height };
    return true;
  };
  const first = entries.find((entry) => entry.id === firstId);
  const ordered = first ? [first, ...entries.filter((entry) => entry !== first)] : entries;
  for (const entry of ordered) {
    if (entry.row > 0 && entry.column > 0) reserve(entry, entry.row, Math.min(entry.column, columns - entry.width + 1));
  }
  for (const entry of entries) {
    for (let row = 1; !positions[entry.id]; row++) {
      for (let column = 1; column <= columns - entry.width + 1; column++) {
        if (reserve(entry, row, column)) break;
      }
    }
  }
  const occupiedRows = Object.values(positions).reduce((last, { row, height }) => Math.max(last, row + height - 1), 1);
  const rows = tileRowSpan(Number(layout.rows) || occupiedRows, MENU_BAR_MAX_ROWS);
  return { columns, rows, positions };
}

// src/echo-call.ts
var nodeIdFor = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 63).replace(/_$/, "");
function matchesEchoCallNode(name, nodeId) {
  return typeof name === "string" && nodeIdFor(name) === nodeId;
}
function echoCallAvailability(states, nodeId) {
  const read = (domain, suffix) => {
    const exact = states[`${domain}.${nodeId}_${suffix}`];
    if (exact) return exact.state;
    const matches = Object.keys(states).filter((key) => key.startsWith(`${domain}.`) && key.endsWith(`_${nodeId}_${suffix}`));
    return matches.length === 1 ? states[matches[0]].state : void 0;
  };
  const dnd = read("switch", "intercom_do_not_disturb");
  if (dnd === "on") return { blocked: true, label: "Do Not Disturb is on" };
  if (dnd === "unavailable") return { blocked: true, label: "Echo unavailable" };
  if (read("binary_sensor", "lens_cover") === "off") return { blocked: false, label: "Camera cover closed" };
  return { blocked: false, label: "" };
}
function echoCallDevices(services = {}, registry = []) {
  return Object.keys(services).flatMap((service) => {
    const suffix = "_intercom_call";
    if (!service.endsWith(suffix)) return [];
    const id = service.slice(0, -suffix.length);
    const registeredName = registry.find((device) => device.name && nodeIdFor(device.name) === id)?.name;
    const name = registeredName || id.replace(/_/g, " ");
    return [{ id, name, service }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

// src/runtime/menu-state.ts
var localPath = (value) => {
  const path = String(value ?? "").trim();
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\\\u0000-\u001f]/.test(path)) return void 0;
  try {
    const parsed = new URL(path, window.location.origin);
    return parsed.origin === window.location.origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : void 0;
  } catch {
    return void 0;
  }
};
var stateIcon = (fallback, entity, hass) => {
  const source = hass?.states?.[String(entity || "")];
  if (!source) return String(fallback || "");
  const supplied = String(source.attributes?.icon || "");
  if (supplied.startsWith("mdi:")) return supplied;
  const weather = { sunny: "mdi:weather-sunny", clear: "mdi:weather-sunny", partlycloudy: "mdi:weather-partly-cloudy", cloudy: "mdi:weather-cloudy", rainy: "mdi:weather-rainy", pouring: "mdi:weather-pouring", lightning: "mdi:weather-lightning", lightning_rainy: "mdi:weather-lightning-rainy", snowy: "mdi:weather-snowy", fog: "mdi:weather-fog", windy: "mdi:weather-windy", exceptional: "mdi:weather-hurricane" };
  return weather[String(source.state || "").toLowerCase()] || String(fallback || "");
};
var setMenuVisibility = (element, config) => {
  const menuId = String(config?.menu_id || "");
  if (!menuId) return;
  const apply = (selected = String(window.__echoShowActiveMenu || "")) => {
    element.style.display = !selected || selected === menuId ? "" : "none";
  };
  const previous = element.__echoMenuListener;
  if (previous) window.removeEventListener("echo-show-menu-change", previous);
  const listener = (event) => apply(String(event.detail?.id || ""));
  element.__echoMenuListener = listener;
  window.addEventListener("echo-show-menu-change", listener);
  apply();
};

// src/runtime/tile-markup.ts
var styles = `:host{display:block;color:var(--primary-text-color,#fff);font-family:var(--paper-font-body1_-_font-family,Arial,sans-serif)}*{box-sizing:border-box}.menu-bar{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,1.25fr) minmax(0,1fr);gap:6px;align-items:stretch;max-width:100%;margin:0 auto 4px;padding:0 4px}.menu,.toggle-group{display:flex;gap:6px;min-width:0}.menu{display:grid;grid-template-columns:repeat(var(--menu-count,1),minmax(0,1fr));min-width:0}.toggle-group{min-width:0}.toggle-group.right{justify-content:flex-start}.menu button,.toggle-group button{display:flex;align-items:center;gap:6px;min-width:0;min-height:46px;border:0;border-radius:10px;padding:8px 10px;background:var(--ha-card-background,#20252b);color:#f5f7fa;font:inherit;font-size:clamp(12px,2vw,18px);white-space:nowrap;cursor:pointer}.menu button{width:100%}.menu button.icon-left,.toggle-group button.icon-left{justify-content:flex-start}.menu button.icon-center,.toggle-group button.icon-center{justify-content:center}.menu button.icon-right,.toggle-group button.icon-right{justify-content:flex-end}.menu button.active{background:var(--primary-color,#03a9f4);color:#fff}.toggle-group button.active{background:var(--toggle-active,var(--success-color,#4caf50));color:#fff}.toggle-group button{flex:1 1 0;max-width:none;overflow:hidden;text-overflow:ellipsis}.toggle-group button span{display:grid;gap:1px;line-height:1.1;min-width:0;overflow:hidden;text-overflow:ellipsis}.toggle-group button small{font-size:.68em;opacity:.82}@media(max-width:700px){.menu-bar{grid-template-columns:1fr 1fr}.menu{grid-column:1/-1;order:-1}.toggle-group{min-width:0}}@media(max-width:420px){.menu-bar{grid-template-columns:1fr}.menu{grid-column:auto}.toggle-group{width:100%}}.wall{display:grid;grid-template-columns:repeat(var(--cols,2),minmax(0,1fr));gap:var(--gap,6px)}.wall.compact .tile{max-width:var(--tile-max-width);margin-inline:auto}.tile{min-width:0;width:100%;position:relative;background:#090b0d;border-radius:8px;overflow:hidden;display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;height:var(--tile-height,auto);cursor:pointer}.tile img{display:block;width:100%;height:100%;object-fit:contain}.tile.person-detected{outline:3px solid var(--person-glow,#ffc107);outline-offset:-3px;box-shadow:0 0 16px 3px var(--person-glow,#ffc107);z-index:1}.tile[data-detection-animation="soft-pulse"].person-detected{animation:echo-person-pulse 1.8s ease-in-out infinite}.tile[data-detection-animation="beacon"].person-detected{animation:echo-person-pulse .75s ease-in-out infinite}.tile[data-detection-animation="corner"].person-detected{outline:none;box-shadow:none}.person-badge{position:absolute;top:7px;right:7px;padding:3px 7px;border-radius:999px;background:var(--person-glow,#ffc107);color:#111;font-size:clamp(10px,1.3vw,13px);font-weight:700;box-shadow:0 1px 4px #0008}.person-badge[hidden]{display:none}.builder-tile-actions{position:absolute;top:5px;right:5px;z-index:4;display:flex;gap:2px;padding:3px;border-radius:5px;background:rgba(8,15,22,.78);pointer-events:auto}.builder-tile-resize{position:absolute;right:4px;bottom:4px;width:18px;height:18px;z-index:4;cursor:nwse-resize;border-right:2px solid #fff;border-bottom:2px solid #fff;filter:drop-shadow(0 1px 1px #000);opacity:.85}.builder-tile-resize:hover{opacity:1}.builder-tile-actions button{width:22px;height:22px;min-width:22px;padding:0;border:1px solid rgba(255,255,255,.7);border-radius:3px;background:#18232c;color:#fff;font:600 12px/1 Arial;cursor:pointer}.builder-tile-actions button:hover,.builder-tile-actions button:focus-visible{background:#078caf;outline:2px solid #fff;outline-offset:1px}@keyframes echo-person-pulse{50%{outline-color:color-mix(in srgb,var(--person-glow,#ffc107) 35%,transparent);box-shadow:0 0 6px 1px var(--person-glow,#ffc107)}}.label{position:absolute;left:0;right:0;color:#fff;padding:5px 8px;background:linear-gradient(transparent,rgba(0,0,0,.8));font-size:clamp(11px,1.6vw,15px);text-shadow:0 1px 2px #000}.label.top{top:0;bottom:auto;background:linear-gradient(rgba(0,0,0,.8),transparent)}.label.bottom{bottom:0}.label.left{text-align:left}.label.center{text-align:center}.label.right{text-align:right}.label[hidden]{display:none}.empty{padding:16px;text-align:center;opacity:.7}`;
var escapeAttribute = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// src/runtime/header-style.ts
var menuBarScrollbar = (selector) => `
  ${selector}{scrollbar-width:auto}
  ${selector}::-webkit-scrollbar{width:10px}
  ${selector}::-webkit-scrollbar-track{background:#20252b}
  ${selector}::-webkit-scrollbar-thumb{background:#a9b6c2;border:2px solid #20252b;border-radius:8px}
`;
function fitMenuBarLabels(grid, selector) {
  grid.querySelectorAll(selector).forEach((button) => {
    const label = button.querySelector("span");
    if (!label) return;
    label.style.fontSize = "";
    const compact = button.clientWidth <= 64;
    const available = label.clientWidth;
    const size = parseFloat(getComputedStyle(label).fontSize) || 18;
    const measure = document.createElement("canvas").getContext("2d");
    if (measure) measure.font = `${getComputedStyle(label).fontWeight} ${size}px ${getComputedStyle(label).fontFamily}`;
    const text = (label.textContent || "").trim();
    const measuredText = compact ? text.split(/\s+/).reduce((longest, word) => word.length > longest.length ? word : longest, "") : text;
    const natural = measure?.measureText(measuredText).width || label.scrollWidth;
    if (available > 0 && natural > available) label.style.fontSize = `${Math.max(8, Math.floor(size * available / natural * 0.94 * 10) / 10)}px`;
  });
}

// src/runtime/menu.ts
var EchoMenu = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
    this.running = /* @__PURE__ */ new Set();
    this.holdTimers = /* @__PURE__ */ new Map();
  }
  setConfig(config) {
    this.config = config || {};
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    if (!items.some((item) => item.path === window.__echoShowActiveMenu)) {
      const initialPath = this.config.active_path || this.config.items?.find((item) => item.action !== "navigate")?.path || "";
      window.__echoShowActiveMenu = initialPath;
      window.dispatchEvent(new CustomEvent("echo-show-menu-change", { detail: { id: initialPath } }));
    }
    this.render();
  }
  set hass(value) {
    this._hass = value;
    if (this.shadowRoot?.querySelector("dialog[open]")) this.refreshCallAvailability?.();
    else this.render();
  }
  connectedCallback() {
    this.render();
  }
  disconnectedCallback() {
    this.labelResizeObserver?.disconnect();
    this.stopCallTracking?.();
  }
  async showCall(item, trigger) {
    const devices = echoCallDevices(this._hass?.services?.esphome);
    const sourceKey = String(this.config.call_source || "");
    const normalizedSource = sourceKey.toLowerCase().replace(/-/g, "_");
    const source = devices.find((device) => device.id.toLowerCase() === normalizedSource) || devices.find((device) => normalizedSource.endsWith(`_${device.id.toLowerCase()}`));
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "Call an Echo");
    dialog.className = "echo-call-dialog";
    dialog.style.setProperty("width", "600px");
    dialog.style.setProperty("min-width", "600px");
    dialog.style.setProperty("max-width", "calc(100% - 24px)");
    dialog.style.setProperty("box-sizing", "border-box");
    const dialogStyle = document.createElement("style");
    dialogStyle.textContent = `
      .echo-call-dialog { box-sizing:border-box; width:600px; min-width:600px; max-width:none; max-height:calc(100% - 24px); margin:auto; padding:12px; overflow-y:auto; color:#f5f7fa; background:#20252b; border:1px solid #64748b; border-radius:12px; font-size:28px; }
      @media (max-width:564px) { .echo-call-dialog { width:calc(100% - 24px); min-width:0; } }
      .echo-call-dialog::backdrop { background:#0c1019b3; }
      .echo-call-dialog h2 { margin:0 0 12px; font-size:40px; line-height:1.15; }
      .echo-call-dialog [role="status"] { margin:0 0 16px; font-size:28px; line-height:1.35; }
      .echo-call-options { display:grid; gap:6px; }
      .echo-call-dialog button { display:block; width:100%; min-height:72px; padding:12px 16px; border:1px solid #718197; border-radius:7px; background:#313c49; color:inherit; font:inherit; font-size:30px; text-align:left; overflow-wrap:anywhere; cursor:pointer; touch-action:manipulation; }
      .echo-call-dialog button small { display:block; margin-top:4px; color:#ffe0a3; font-size:24px; }
      .echo-call-dialog button small[hidden] { display:none; }
      .echo-call-dialog button:hover:not(:disabled) { background:#3b4b5c; }
      .echo-call-dialog button:focus-visible { outline:3px solid #9ddcf5; outline-offset:2px; }
      .echo-call-dialog button:disabled { background:#262d35; cursor:default; }
      .echo-call-dialog .echo-call-close { width:auto; min-width:136px; min-height:72px; margin-top:16px; background:transparent; font-size:28px; text-align:center; }
    `;
    const heading = document.createElement("h2");
    heading.textContent = "Call an Echo";
    const status = document.createElement("div");
    status.setAttribute("role", "status");
    const options = document.createElement("div");
    options.className = "echo-call-options";
    const createButton = (label, action) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", action);
      return button;
    };
    const close = createButton("Close", () => dialog.close());
    close.className = "echo-call-close";
    dialog.append(dialogStyle, heading, status, options, close);
    dialog.addEventListener("close", () => {
      this.stopCallTracking?.();
      this.refreshCallAvailability = void 0;
      dialog.remove();
      trigger.focus();
    }, { once: true });
    this.shadowRoot.append(dialog);
    dialog.showModal();
    if (item.call_type === "video" || !source) {
      status.textContent = item.call_type === "video" ? "Video calls are unavailable." : "Voice calling is unavailable on this Echo.";
      return;
    }
    status.textContent = "Finding Echos\u2026";
    const registry = await this._hass?.callWS?.({ type: "config/device_registry/list" }).catch(() => []);
    if (!dialog.open || !dialog.isConnected) return;
    const peers = echoCallDevices(this._hass?.services?.esphome, Array.isArray(registry) ? registry : []).filter((device) => device.id !== source.id);
    const fixedKey = String(item.call_device || "").toLowerCase().replace(/-/g, "_");
    const fixed = peers.find((device) => device.id.toLowerCase() === fixedKey);
    const choices = item.call_device ? fixed ? [fixed] : [] : peers;
    status.textContent = choices.length ? "Choose an Echo to call." : "No matching Echo is available.";
    const rows = [];
    let pending = false;
    const updateAvailability = () => {
      for (const { peer, button, note } of rows) {
        const availability = echoCallAvailability(this._hass?.states || {}, peer.id);
        button.disabled = pending || availability.blocked;
        note.hidden = !availability.label;
        note.textContent = availability.label;
      }
    };
    this.refreshCallAvailability = updateAvailability;
    const call = async (target) => {
      const hass = this._hass;
      if (!hass?.callService || pending) return;
      const availability = echoCallAvailability(hass.states, target.id);
      if (availability.blocked) {
        status.textContent = `${target.name}: ${availability.label}.`;
        updateAvailability();
        return;
      }
      pending = true;
      updateAvailability();
      status.textContent = `Calling ${target.name}\u2026`;
      let unsub;
      let timeout;
      const stop = () => {
        if (timeout !== void 0) window.clearTimeout(timeout);
        unsub?.();
        if (this.stopCallTracking === stop) this.stopCallTracking = void 0;
      };
      const finish = (message) => {
        stop();
        pending = false;
        status.textContent = message;
        updateAvailability();
      };
      this.stopCallTracking = stop;
      try {
        unsub = await hass.connection?.subscribeEvents?.(({ data }) => {
          if (!data || data.kind !== "intercom" || data.direction !== "outgoing" || !matchesEchoCallNode(data.device, source.id) || !matchesEchoCallNode(data.peer, target.id)) return;
          if (data.event === "ringing") status.textContent = `${target.name} is ringing\u2026`;
          if (data.event === "answered") dialog.close();
          if (data.event === "not_answered" || data.event === "declined" || data.event === "ended") {
            const reason = data.reason;
            const detail = reason === "do not disturb" ? "Do Not Disturb is on" : reason === "busy" ? "Echo is busy" : reason === "declined" || data.event === "declined" ? "Declined or unanswered" : reason === "failed" ? "Echo could not be reached" : "Call ended without an answer";
            finish(`${target.name}: ${detail}.`);
          }
        }, "esphome.techo5_phone").catch(() => void 0);
        if (!dialog.open || !dialog.isConnected) {
          stop();
          return;
        }
        timeout = window.setTimeout(() => finish(`No call result received for ${target.name}.`), 45e3);
        await hass.callService("esphome", source.service, { device: target.name });
      } catch {
        if (dialog.open && pending) finish(`Could not call ${target.name}. Check that the Echo is online and accepting calls.`);
      }
    };
    for (const peer of choices) {
      const button = createButton(peer.name, () => {
        void call(peer);
      });
      const note = document.createElement("small");
      button.append(note);
      rows.push({ peer, button, note });
      options.append(button);
    }
    updateAvailability();
    if (fixed) void call(fixed);
    else rows.find(({ button }) => !button.disabled)?.button.focus();
  }
  render() {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const toggles = Array.isArray(this.config.toggles) ? this.config.toggles : [];
    const statuses = Array.isArray(this.config.statuses) ? this.config.statuses : [];
    const statsLayout = this.config.stats_layout || {};
    const ids = [...statuses.map((item) => `status:${item.id}`), ...items.map((item) => `menu:${item.path}`), ...toggles.map((item) => `toggle:${item.id}`)];
    const { columns, rows, positions } = menuBarGrid(ids, statsLayout);
    const headerCell = (id, kind, content) => {
      const layout = positions[id];
      const column = `${layout.column} / span ${layout.width}`;
      const row = `${layout.row} / span ${layout.height}`;
      const readingOrder = (layout.row - 1) * columns + layout.column;
      return `<div class="header-grid-item kind-${kind}" data-header-item="${escapeAttribute(id)}" style="grid-column:${column};grid-row:${row};--header-reading-order:${readingOrder}">${content}</div>`;
    };
    const statusMarkup = statuses.map((status) => {
      const value = status.type === "call" ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(/* @__PURE__ */ new Date()) : String(this._hass?.states?.[status.entity]?.state || "\u2014");
      const unit = status.type === "entity" ? String(this._hass?.states?.[status.entity]?.attributes?.unit_of_measurement || "") : "";
      const icon = stateIcon(status.icon, status.icon_entity, this._hass);
      const content = `<button type="button" class="echo-status" data-status-id="${escapeAttribute(status.id)}" data-status-action="${escapeAttribute(status.action)}" data-destination="${escapeAttribute(status.destination)}" data-service="${escapeAttribute(status.service)}">${icon ? `<ha-icon icon="${escapeAttribute(icon)}"></ha-icon>` : ""}<span>${escapeAttribute(status.label ? `${status.label} ` : "")}${escapeAttribute(value)}${unit ? ` ${escapeAttribute(unit)}` : ""}</span></button>`;
      return headerCell(`status:${status.id}`, "status", content);
    }).join("");
    const menuMarkup = items.map((item) => {
      const iconPlacement = item.icon_placement === "center" || item.icon_placement === "right" ? item.icon_placement : "left";
      const itemLayout = statsLayout.item_layouts?.[`menu:${item.path}`] || {};
      const icon = stateIcon(item.icon, item.icon_entity, this._hass);
      const active = item.action !== "navigate" && item.path === this.config.active_path;
      const style = `font-size:${Math.max(12, Math.min(28, Number(itemLayout.font_size) || 18))}px;color:${/^#[0-9a-f]{6}$/i.test(String(itemLayout.color || "")) ? itemLayout.color : "#f5f7fa"};${itemLayout.alignment ? `justify-content:${itemLayout.alignment === "center" ? "center" : itemLayout.alignment === "right" ? "flex-end" : "flex-start"};` : ""}`;
      const content = `<button type="button" data-path="${escapeAttribute(item.path)}" data-action="${item.action || "view"}" data-destination="${escapeAttribute(item.destination)}" class="${active ? "active " : ""}icon-${iconPlacement}" style="${style}">${icon ? `<ha-icon icon="${escapeAttribute(icon)}"></ha-icon>` : ""}<span>${escapeAttribute(item.label || item.path)}</span></button>`;
      return headerCell(`menu:${item.path}`, "menu", content);
    }).join("");
    const toggleMarkup = toggles.map((toggle) => {
      const state = this._hass?.states?.[toggle.state_entity];
      if (toggle.hide_unavailable && (!state || ["unavailable", "unknown"].includes(String(state.state)))) return "";
      const active = ["on", "true", "home", "open", "active"].includes(String(state?.state || "").toLowerCase());
      const label = active ? toggle.on_label || toggle.label : toggle.off_label || toggle.label;
      const running = this.running.has(String(toggle.id));
      const iconPlacement = toggle.icon_placement === "center" || toggle.icon_placement === "right" ? toggle.icon_placement : "left";
      const icon = stateIcon(toggle.icon, toggle.icon_entity, this._hass);
      const content = `<button type="button" data-toggle-id="${escapeAttribute(toggle.id)}" class="${active ? "active " : ""}icon-${iconPlacement}" aria-pressed="${active}" ${running ? "disabled" : ""} style="--toggle-active:${escapeAttribute(toggle.active_color || "var(--success-color,#4caf50)")}" title="${escapeAttribute(toggle.last_status || "")}">${icon ? `<ha-icon icon="${escapeAttribute(icon)}"></ha-icon>` : ""}<span>${escapeAttribute(running ? "Working\u2026" : label)}${toggle.subtitle ? `<small>${escapeAttribute(toggle.subtitle)}</small>` : ""}</span></button>`;
      return headerCell(`toggle:${toggle.id}`, "toggle", content);
    }).join("");
    const scrolling = statsLayout.overflow === "scroll";
    const gridHeight = rows * 46 + Math.max(0, rows - 1) * 4;
    root.innerHTML = `<style>${styles}${scrolling ? menuBarScrollbar(".header-grid") : ""}.menu-bar{display:block}.header-grid{display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));grid-template-rows:repeat(${rows},46px);grid-auto-rows:46px;gap:4px;width:100%;max-height:${gridHeight}px;overflow-y:${scrolling ? "auto" : "hidden"};overflow-x:hidden;scrollbar-width:${scrolling ? "auto" : "none"};align-content:start}.header-grid-item{position:relative;display:flex;align-items:stretch;min-width:0;min-height:0;height:100%;overflow:hidden}.header-grid-item>button{box-sizing:border-box;display:flex;align-items:center;align-self:stretch;gap:6px;min-width:0;width:100%;height:100%;min-height:0;margin:0;padding:8px 10px;border:0;border-radius:10px;background:var(--ha-card-background,#20252b);color:#f5f7fa;font:inherit;font-size:clamp(12px,2vw,18px);line-height:1.2;white-space:nowrap;justify-content:flex-start;overflow:hidden;cursor:pointer}.header-grid-item>button>ha-icon,.header-grid-item>button>span{align-self:center}.header-grid-item>button>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.header-grid-item.kind-status>button{background:var(--ha-card-background,#20252b);padding-left:14px;gap:8px}.header-grid-item.kind-menu>button.active{background:${/^#[0-9a-f]{6}$/i.test(String(this.config.active_color || "")) ? this.config.active_color : "var(--primary-color,#03a9f4)"}}.header-grid-item.kind-toggle>button{background:var(--ha-card-background,#20252b)}.header-grid-item.kind-toggle>button.active{background:var(--toggle-active,var(--success-color,#4caf50))}</style><div class="menu-bar"><div class="header-grid" style="--header-columns:${columns};--header-rows:${rows}" aria-label="Menu bar stats and headings">${statusMarkup}<nav class="menu" aria-label="Dashboard navigation" style="display:contents">${menuMarkup}</nav>${toggleMarkup}</div></div>`;
    const compactMenuStyles = document.createElement("style");
    compactMenuStyles.textContent = `.header-grid-item{container-type:inline-size}@container (max-width:64px){.header-grid-item>button{flex-direction:row;justify-content:center;gap:2px;padding:1px;white-space:normal;text-align:center}.header-grid-item>button>ha-icon{width:12px;height:12px}.header-grid-item>button>span{display:-webkit-box;flex:1 1 0%;min-width:0;max-width:100%;white-space:normal;overflow:hidden;text-overflow:clip;overflow-wrap:anywhere;word-break:normal;text-align:center;font-size:8px;line-height:1.05;-webkit-box-orient:vertical;-webkit-line-clamp:3}}`;
    compactMenuStyles.textContent += `
      @media (max-width:601px) {
        .header-grid {
          display:flex; max-height:none; overflow-x:auto; overflow-y:hidden;
          align-items:stretch; scrollbar-width:thin;
        }
        .header-grid-item {
          order:var(--header-reading-order); container-type:normal;
          flex:1 0 auto; height:46px; overflow:visible;
        }
        .header-grid-item > button,
        .header-grid-item.kind-status > button {
          gap:4px; padding:4px 6px; justify-content:center; font-size:13px!important;
        }
        .header-grid-item > button > ha-icon {
          --mdc-icon-size:16px; flex:none; width:16px; height:16px;
        }
        .header-grid-item > button > span {
          flex:none; font-size:inherit!important; white-space:nowrap;
        }
      }
    `;
    root.appendChild(compactMenuStyles);
    this.labelResizeObserver?.disconnect();
    const menu = root.querySelector(".header-grid");
    const fitLabels = () => fitMenuBarLabels(menu, ".menu button, .echo-status");
    this.labelResizeObserver = new ResizeObserver(fitLabels);
    this.labelResizeObserver.observe(menu);
    requestAnimationFrame(fitLabels);
    root.querySelectorAll("button").forEach((button) => button.addEventListener("click", () => {
      const element = button;
      const toggle = toggles.find((item) => String(item.id) === String(element.dataset.toggleId || ""));
      if (toggle) {
        const active = ["on", "true", "home", "open", "active"].includes(String(this._hass?.states?.[toggle.state_entity]?.state || "").toLowerCase());
        if (active && toggle.off_long_press) return;
        void this.runToggle(toggle, active);
        return;
      }
      const calledStatus = statuses.find((status) => String(status.id) === String(element.dataset.statusId || ""));
      if (calledStatus?.type === "call") {
        void this.showCall(calledStatus, element);
        return;
      }
      if (element.dataset.statusAction === "navigate") {
        const destination2 = localPath(element.dataset.destination);
        if (destination2) window.location.assign(destination2);
        return;
      }
      if (element.dataset.statusAction === "service") {
        const [domain, service] = String(element.dataset.service || "").split(".");
        if (domain && service) void this._hass?.callService?.(domain, service, {});
        return;
      }
      const path = element.dataset.path || "";
      const destination = element.dataset.action === "navigate" ? localPath(element.dataset.destination) : void 0;
      if (element.dataset.action === "navigate" && !destination) return;
      if (destination) {
        window.location.assign(destination);
        return;
      }
      window.__echoShowActiveMenu = path;
      window.dispatchEvent(new CustomEvent("echo-show-menu-change", { detail: { id: path } }));
      this.config = { ...this.config, active_path: path };
      this.render();
    }));
    root.querySelectorAll("[data-toggle-id]").forEach((button) => {
      button.addEventListener("pointerdown", () => {
        const toggle = toggles.find((item) => String(item.id) === String(button.dataset.toggleId || ""));
        const active = ["on", "true", "home", "open", "active"].includes(String(this._hass?.states?.[toggle?.state_entity]?.state || "").toLowerCase());
        if (!toggle?.off_long_press || !active) return;
        const id = String(toggle.id);
        this.holdTimers.set(id, window.setTimeout(() => {
          this.holdTimers.delete(id);
          void this.runToggle(toggle, true);
        }, 700));
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach((event) => button.addEventListener(event, () => {
        const id = String(button.dataset.toggleId || "");
        const timer = this.holdTimers.get(id);
        if (timer) window.clearTimeout(timer);
        this.holdTimers.delete(id);
      }));
    });
  }
  async runToggle(toggle, active) {
    const id = String(toggle.id || "");
    if (this.running.has(id)) return;
    if (toggle.confirm && !window.confirm(`${active ? "Turn off" : "Turn on"} ${toggle.label || "this control"}?`)) return;
    this.running.add(id);
    this.render();
    try {
      const target = String(active ? toggle.off_target : toggle.on_target || "").trim();
      if (target) await this._hass?.callService?.(toggle.type === "automation" ? "automation" : "script", toggle.type === "automation" ? "trigger" : "turn_on", { entity_id: target });
      if (toggle.sync_state !== false && toggle.state_entity) {
        const [domain] = String(toggle.state_entity).split(".", 1);
        if (domain) await this._hass?.callService?.(domain, active ? "turn_off" : "turn_on", { entity_id: toggle.state_entity });
      }
      toggle.last_status = active ? "Turned off" : "Turned on";
    } catch (error) {
      toggle.last_status = `Action failed: ${String(error)}`;
    } finally {
      this.running.delete(id);
      this.render();
    }
  }
};

// src/runtime/camera-tile.ts
var EchoCameraTile = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
    this.lastRefreshByEntity = /* @__PURE__ */ new Map();
    this.imageFailures = /* @__PURE__ */ new Map();
  }
  setConfig(config) {
    this.config = config;
    this.lastRefreshByEntity.clear();
    this.imageFailures.clear();
    this.render();
  }
  set hass(value) {
    this._hass = value;
    this.updateDetectionStates();
    this.refresh();
  }
  connectedCallback() {
    this.refresh();
    this.timer = window.setInterval(() => this.refresh(), 100);
  }
  disconnectedCallback() {
    window.clearInterval(this.timer);
  }
  cameras() {
    return [this.config.camera];
  }
  render() {
    const camera = this.config.camera;
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${styles}
      :host,.tile{height:100%;min-height:0}
      .tile{aspect-ratio:auto}
      .tile img{object-fit:cover;transform:translate(var(--camera-offset-x),var(--camera-offset-y)) scale(var(--camera-zoom));transform-origin:center}
      .tile.fit-contain img{object-fit:contain}
      .tile.offline{background:#171a1f}
      .tile.offline img,.tile.offline .label{display:none}
      .tile.offline::after{content:'Offline';position:absolute;top:4px;left:6px;color:#c7cbd1;font-size:clamp(10px,1.2vw,16px);font-weight:600}
      @media (max-width:601px) {
        .tile {container-type:inline-size}
        .tile .label {padding:4px 2px; font-size:11px; line-height:1.15; overflow-wrap:anywhere}
        .tile.offline .label:not([hidden]) {display:block}
        @container (max-width:56px) {
          .tile .label {font-size:10px}
        }
      }
    </style>`;
    const overlay = camera.name_overlay || {};
    const fit = camera.fit || overlay.fit;
    const tile = document.createElement("article");
    tile.className = fit === "contain" ? "tile fit-contain" : "tile";
    tile.dataset.entity = camera.entity;
    tile.style.setProperty("--camera-zoom", String(Math.max(100, Math.min(300, Number(camera.zoom || overlay.zoom || 100))) / 100));
    tile.style.setProperty("--camera-offset-x", `${Math.max(-100, Math.min(100, Number(camera.offset_x ?? overlay.offset_x ?? 0)))}%`);
    tile.style.setProperty("--camera-offset-y", `${Math.max(-100, Math.min(100, Number(camera.offset_y ?? overlay.offset_y ?? 0)))}%`);
    const image = document.createElement("img");
    image.alt = camera.label || camera.entity;
    const badge = document.createElement("span");
    badge.className = "person-badge";
    badge.hidden = true;
    const label = document.createElement("span");
    const horizontal = overlay.horizontal === "center" || overlay.horizontal === "right" ? overlay.horizontal : "left";
    label.className = `label ${overlay.vertical === "top" ? "top" : "bottom"} ${horizontal}`;
    label.hidden = overlay.show === false;
    label.textContent = image.alt;
    tile.append(image, badge, label);
    tile.addEventListener("click", () => {
      if (!tile.classList.contains("offline")) this.openNativeFeed(camera);
    });
    root.appendChild(tile);
    this.updateDetectionStates();
    this.refresh();
  }
  updateDetectionStates() {
    const root = this.shadowRoot;
    if (!root) return;
    const types = Array.isArray(this.config.detection_types) ? this.config.detection_types : [];
    for (const tile of Array.from(root.querySelectorAll(".tile"))) {
      const camera = this.cameras().find((item) => item.entity === tile.dataset.entity);
      const detection = (Array.isArray(camera?.detections) ? camera.detections : []).find((candidate) => {
        const state = this._hass?.states?.[candidate.entity]?.state;
        const numericState = Number(state);
        return state === "on" || Number.isFinite(numericState) && numericState > 0;
      });
      const appearance = types.find((type) => type.id === detection?.type_id) || {};
      const animation = ["solid", "soft-pulse", "beacon", "corner", "glow-badge", "none"].includes(appearance.animation) ? appearance.animation : "soft-pulse";
      const detected = Boolean(detection);
      tile.dataset.detectionAnimation = animation;
      tile.style.setProperty("--person-glow", /^#[0-9a-f]{6}$/i.test(String(appearance.color || "")) ? String(appearance.color) : "#ffc107");
      tile.classList.toggle("person-detected", detected && animation !== "none");
      const badge = tile.querySelector(".person-badge");
      const showBadge = detected && (appearance.show_badge === true || animation === "corner" || animation === "glow-badge");
      if (badge) {
        badge.hidden = !showBadge;
        badge.textContent = String(appearance.badge_text || appearance.label || "Detection");
      }
    }
  }
  openNativeFeed(camera) {
    const service = String(camera?.native_camera_service || "");
    if (!service || !camera?.entity) return;
    const services = this._hass?.services?.esphome || {};
    const suffix = "_home_show_camera";
    const normalizedService = service.replace(/^spare_room_/, "");
    const resolvedService = services[service] ? service : Object.keys(services).find((name) => name.endsWith(suffix) && service.endsWith(name)) || (normalizedService !== service ? normalizedService : void 0);
    if (resolvedService) {
      void this._hass?.callService?.("esphome", resolvedService, { entity: camera.entity, seconds: 30 });
      return;
    }
    this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: camera.entity } }));
  }
  refresh() {
    if (!this._hass || !this.shadowRoot) return;
    for (const tile of Array.from(this.shadowRoot.querySelectorAll(".tile"))) {
      const entity = tile.dataset.entity;
      if (!entity) continue;
      const img = tile.querySelector("img");
      if (!img) continue;
      const camera = this.cameras().find((item) => item.entity === entity);
      const state = String(this._hass.states[entity]?.state || "").toLowerCase();
      const source = this._hass.states[entity]?.attributes?.entity_picture;
      const healthEntity = entity.startsWith("camera.") ? `sensor.${entity.slice(7)}_camera_fps` : "";
      const healthState = healthEntity ? this._hass.states[healthEntity]?.state : void 0;
      const healthKnown = healthState !== void 0;
      const healthOffline = healthKnown && (!Number.isFinite(Number(healthState)) || Number(healthState) <= 0);
      if (!source || state === "unavailable" || state === "unknown" || healthOffline) {
        img.removeAttribute("src");
        img.dataset.loading = "0";
        tile.classList.add("offline");
        tile.dataset.imageError = "1";
        continue;
      }
      if (img.dataset.loading === "1") continue;
      const refreshInterval = Math.max(100, Number(camera?.refresh_interval || this.config.refresh_interval || 5e3));
      const now = Date.now();
      if (now - (this.lastRefreshByEntity.get(entity) || 0) < refreshInterval) continue;
      this.lastRefreshByEntity.set(entity, now);
      const width = Math.max(240, Math.round(tile.clientWidth * Math.min(window.devicePixelRatio || 1, 2)));
      const url = new URL(source, window.location.origin);
      url.searchParams.set("width", String(width));
      url.searchParams.set("_", String(Date.now()));
      img.dataset.loading = "1";
      const next = new Image();
      next.onload = () => {
        const currentState = String(this._hass?.states?.[entity]?.state || "").toLowerCase();
        const currentSource = this._hass?.states?.[entity]?.attributes?.entity_picture;
        const currentHealth = healthEntity ? this._hass?.states?.[healthEntity]?.state : void 0;
        const currentHealthOffline = currentHealth !== void 0 && (!Number.isFinite(Number(currentHealth)) || Number(currentHealth) <= 0);
        if (!currentSource || currentState === "unavailable" || currentState === "unknown" || currentHealthOffline) {
          img.removeAttribute("src");
          img.dataset.loading = "0";
          tile.classList.add("offline");
          tile.dataset.imageError = "1";
          return;
        }
        img.src = next.src;
        tile.classList.remove("offline");
        this.imageFailures.delete(entity);
        delete tile.dataset.imageError;
        img.dataset.loading = "0";
      };
      next.onerror = () => {
        const failures = (this.imageFailures.get(entity) || 0) + 1;
        this.imageFailures.set(entity, failures);
        if (failures >= 2) {
          img.removeAttribute("src");
          tile.classList.add("offline");
        }
        tile.dataset.imageError = "1";
        img.dataset.loading = "0";
      };
      next.src = url.toString();
    }
  }
};

// src/runtime/entity-tiles.ts
var EchoLightControls = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
  }
  setConfig(config) {
    this.config = config || {};
    this.render();
    setMenuVisibility(this, this.config);
  }
  set hass(value) {
    this._hass = value;
    this.render();
  }
  connectedCallback() {
    this.render();
  }
  render() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const lights = Array.isArray(this.config.lights) ? this.config.lights : [];
    const requestedColumns = Number(this.config.columns);
    const columns = Number.isFinite(requestedColumns) && requestedColumns >= 1 ? Math.min(10, Math.floor(requestedColumns)) : 0;
    root.innerHTML = `<style>:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden}${styles}.light-list{display:grid;width:100%;max-width:100%;min-width:0;grid-template-columns:${columns ? `repeat(${columns},minmax(0,1fr))` : "repeat(auto-fit,minmax(min(100%,260px),1fr))"};gap:8px;overflow:hidden}.light{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;min-width:0;padding:12px;border-radius:10px;background:var(--ha-card-background,#20252b);color:#f5f7fa}:host([data-canvas-child]) .light-list,:host([data-canvas-child]) .light{height:100%;min-height:0}:host([data-canvas-child]) .light{grid-template-columns:minmax(0,1fr) auto;grid-template-rows:minmax(0,1fr) auto;gap:clamp(2px,1cqi,5px);padding:clamp(4px,4cqi,7px);border-radius:7px}:host([data-canvas-child]) .light-name{font-size:clamp(11px,8cqi,14px)}:host([data-canvas-child]) .light-state{font-size:clamp(9px,7cqi,11px)}:host([data-canvas-child]) .light button{align-self:center;max-width:100%;padding:clamp(3px,3cqi,6px) clamp(4px,3cqi,8px);font-size:clamp(9px,7cqi,11px);border-radius:5px}:host([data-canvas-child]) .brightness{grid-row:2;gap:clamp(2px,1cqi,5px);font-size:clamp(8px,2.2cqi,10px);white-space:nowrap}:host([data-canvas-child]) .brightness input{min-width:0;height:12px}.light-name{font-size:clamp(14px,2vw,20px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.light-state{opacity:.82;font-size:.85em}.light button{border:0;border-radius:8px;padding:10px 16px;background:var(--primary-color,#03a9f4);color:#fff;font:inherit;cursor:pointer;white-space:nowrap}.light button[aria-pressed=true]{background:var(--success-color,#4caf50)}.brightness{grid-column:1/-1;display:flex;gap:10px;align-items:center;min-width:0}.brightness input{flex:1;min-width:80px}</style><section class="light-list" aria-label="Light controls"></section>`;
    const list = root.querySelector(".light-list");
    if (!lights.length) {
      list.innerHTML = '<div class="empty">No lights are configured.</div>';
      return;
    }
    for (const light of lights) {
      const state = this._hass?.states[light.entity];
      const on = state?.state === "on";
      const brightness = Number(state?.attributes?.brightness);
      const supportsBrightness = Number.isFinite(brightness) && brightness >= 0;
      const tile = document.createElement("article");
      tile.className = "light";
      const layout = this.config.layouts?.[light.entity] || {};
      tile.style.order = String(Math.max(0, Number(layout.order || 0)));
      tile.style.gridColumn = `span ${Math.max(1, Math.min(columns || 6, Number(layout.width) || 1))}`;
      tile.style.gridRow = `span ${Math.max(1, Math.min(3, Number(layout.height) || 1))}`;
      const safeLabel = escapeAttribute(light.label || light.entity);
      tile.innerHTML = `<div><div class="light-name">${safeLabel}</div><div class="light-state">${on ? "On" : "Off"}</div></div><button type="button" aria-pressed="${on}">${on ? "Turn off" : "Turn on"}</button>${supportsBrightness ? `<label class="brightness">Brightness <input type="range" min="1" max="100" value="${Math.max(1, Math.round(brightness / 255 * 100))}" aria-label="${safeLabel} brightness"><span>${Math.round(brightness / 255 * 100)}%</span></label>` : ""}`;
      tile.querySelector("button")?.addEventListener("click", async () => {
        await this._hass?.callService?.("light", on ? "turn_off" : "turn_on", { entity_id: light.entity });
      });
      tile.querySelector("input[type=range]")?.addEventListener("change", async (event) => {
        const value = Number(event.currentTarget.value);
        await this._hass?.callService?.("light", "turn_on", { entity_id: light.entity, brightness_pct: value });
      });
      list.appendChild(tile);
    }
  }
};
var EchoTemperatureReadings = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
  }
  setConfig(config) {
    this.config = config || {};
    this.render();
    setMenuVisibility(this, this.config);
  }
  set hass(value) {
    this._hass = value;
    this.render();
  }
  connectedCallback() {
    this.render();
  }
  render() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const sensors = Array.isArray(this.config.sensors) ? this.config.sensors : [];
    const requestedColumns = Number(this.config.columns);
    const columns = Number.isFinite(requestedColumns) && requestedColumns >= 1 ? Math.min(10, Math.floor(requestedColumns)) : 0;
    root.innerHTML = `<style>${styles}.temperature-list{display:grid;grid-template-columns:${columns ? `repeat(${columns},minmax(0,1fr))` : "repeat(auto-fit,minmax(min(100%,220px),1fr))"};gap:8px}.temperature{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border-radius:10px;background:var(--ha-card-background,#20252b);color:#f5f7fa}.temperature-name{font-size:clamp(14px,2vw,19px)}.temperature-value{font-size:clamp(22px,3.4vw,34px);font-weight:600;white-space:nowrap}</style><section class="temperature-list" aria-label="Temperature readings"></section>`;
    const list = root.querySelector(".temperature-list");
    if (!sensors.length) {
      list.innerHTML = '<div class="empty">No temperature sensors are configured.</div>';
      return;
    }
    for (const sensor of sensors) {
      const state = this._hass?.states[sensor.entity];
      const tile = document.createElement("article");
      tile.className = "temperature";
      const layout = this.config.layouts?.[sensor.entity] || {};
      tile.style.order = String(Math.max(0, Number(layout.order || 0)));
      tile.style.gridColumn = `span ${Math.max(1, Math.min(columns || 6, Number(layout.width) || 1))}`;
      tile.style.gridRow = `span ${Math.max(1, Math.min(3, Number(layout.height) || 1))}`;
      const name = document.createElement("span");
      name.className = "temperature-name";
      name.textContent = sensor.label || sensor.entity;
      const value = document.createElement("strong");
      value.className = "temperature-value";
      const current = state?.state;
      value.textContent = current === void 0 || current === "unavailable" || current === "unknown" ? "\u2014" : `${current}${state?.attributes?.unit_of_measurement ? ` ${state.attributes.unit_of_measurement}` : ""}`;
      tile.append(name, value);
      tile.addEventListener("click", () => this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: sensor.entity } })));
      list.appendChild(tile);
    }
  }
};

// src/runtime/card-layout.ts
var EchoCardLayout = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
  }
  setConfig(config) {
    this.config = config || {};
    this.render();
    setMenuVisibility(this, this.config);
  }
  set hass(value) {
    this._hass = value;
    this.shadowRoot?.querySelectorAll("[data-echo-card]").forEach((card) => {
      card.hass = value;
    });
  }
  connectedCallback() {
    this.render();
  }
  async render() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const cards = Array.isArray(this.config.cards) ? this.config.cards : [];
    const columns = Math.max(1, Math.min(10, Number(this.config.columns) || 3));
    const naturalSize = this.config.natural_size === true;
    root.innerHTML = `<style>:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden}.grid{display:grid;width:100%;max-width:100%;min-width:0;grid-template-columns:repeat(${columns},minmax(0,1fr));grid-auto-rows:minmax(104px,auto);gap:8px;overflow:hidden}.item{width:100%;min-width:0;min-height:0;overflow:hidden}.item>*{display:block;width:100%;max-width:100%;height:100%;min-height:100%;overflow:hidden}</style><section class="grid" aria-label="Custom cards"></section>`;
    if (this.config.fit_size) {
      const sizing = document.createElement("style");
      sizing.textContent = ":host,.grid{height:100%;min-height:0}.grid{grid-auto-rows:minmax(0,1fr)}.item{overflow:auto;scrollbar-width:thin}.item>*{height:auto}";
      root.append(sizing);
    } else if (naturalSize) {
      const sizing = document.createElement("style");
      sizing.textContent = ":host{overflow:visible}.grid{align-items:start;overflow:visible}.item{height:auto;align-self:start;overflow:visible}.item>*{height:auto;min-height:auto;overflow:visible}";
      root.append(sizing);
    }
    const grid = root.querySelector(".grid");
    if (!cards.length) return;
    try {
      const helpers = await window.loadCardHelpers?.();
      if (!helpers?.createCardElement) throw new Error("Card helpers unavailable");
      for (const item of cards) {
        if (!item?.config) continue;
        const wrapper = document.createElement("div");
        wrapper.className = "item";
        wrapper.style.width = "100%";
        wrapper.style.gridColumn = `span ${Math.max(1, Math.min(columns, Number(item.width) || 1))}`;
        wrapper.style.gridRow = `span ${Math.max(1, Math.min(3, Number(item.height) || 1))}`;
        const iconSize = Number(item.width) >= 2 || Number(item.height) >= 2 ? "80px" : "64px";
        const config = item.config?.type === "custom:button-card" ? {
          ...item.config,
          styles: {
            ...item.config.styles || {},
            card: [...Array.isArray(item.config.styles?.card) ? item.config.styles.card : [], { height: naturalSize ? "auto" : "100%" }],
            icon: [...Array.isArray(item.config.styles?.icon) ? item.config.styles.icon : [], { width: `${iconSize} !important`, height: `${iconSize} !important`, "min-width": `${iconSize} !important`, "min-height": `${iconSize} !important` }],
            // Some source cards also constrain the icon container itself.
            // Stretch it with the icon so the graphic cannot be cropped to
            // a thin strip in the Echo grid.
            img_cell: [...Array.isArray(item.config.styles?.img_cell) ? item.config.styles.img_cell : [], { width: `${iconSize} !important`, height: `${iconSize} !important`, "min-width": `${iconSize} !important`, "min-height": `${iconSize} !important`, overflow: "visible !important" }]
          }
        } : item.config;
        const card = helpers.createCardElement(config);
        card.dataset.echoCard = String(item.id || "");
        card.style.height = naturalSize ? "auto" : "100%";
        card.style.minHeight = naturalSize ? "auto" : "100%";
        if (this._hass) card.hass = this._hass;
        wrapper.appendChild(card);
        grid.appendChild(wrapper);
      }
    } catch {
      grid.innerHTML = '<div class="empty">Custom cards could not be loaded.</div>';
    }
  }
};

// src/runtime/canvas-style.ts
function canvasMarkup({ scrolling, columns, rowHeight, gridGap }) {
  return `<style>:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "visible" : "hidden"}}.shell{width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "auto" : "hidden"};scrollbar-width:${scrolling ? "thin" : "none"}}.canvas{display:grid;width:100%;max-width:100%;min-width:0;box-sizing:border-box;grid-template-columns:repeat(${columns},minmax(0,1fr));grid-auto-rows:minmax(${rowHeight}px,auto);gap:${gridGap}px;padding:0 4px;align-items:stretch}.item{container-type:inline-size;min-width:0;max-width:100%;width:100%;height:100%;min-height:${rowHeight}px;box-sizing:border-box;overflow:hidden;border-radius:10px}.item>[data-canvas-child]{display:block;width:100%;height:100%;min-height:100%;min-width:0;max-width:100%}:host([data-fit-preview]){height:100%!important;min-height:0}:host([data-fit-preview]) .shell,:host([data-fit-preview]) .canvas{height:100%;min-height:0}:host([data-fit-preview]) .canvas{grid-auto-rows:minmax(0,1fr)}:host([data-fit-preview]) .item{min-height:0!important}.item > .header-canvas-tile{box-sizing:border-box;display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;align-self:stretch;justify-content:center;gap:6px;line-height:1;width:100%;height:100%;min-height:0;margin:0;padding:4px 8px;background:#20252b;color:#f5f7fa;font-family:var(--paper-font-body1_-_font-family,Arial,sans-serif);font-size:clamp(12px,2vw,18px);font-weight:400;border-radius:10px;overflow:hidden}.header-canvas-tile>span{display:block;flex:0 1 auto;align-self:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1}.header-canvas-tile.active{background:var(--primary-color,#03a9f4);color:#fff}.header-canvas-tile.kind-stat{justify-content:flex-start}.header-canvas-tile.has-icon{display:grid;grid-template-columns:24px minmax(0,1fr);justify-content:start}.header-canvas-tile.kind-heading{font-size:clamp(12px,2vw,18px)}.header-canvas-tile>svg,.header-canvas-tile>ha-icon{align-self:center;width:24px;height:24px;flex:none}.canvas-settings-cog{position:absolute;top:50%;right:calc(50% - 26px);transform:translateY(-50%);z-index:5;display:grid;place-items:center;box-sizing:border-box;width:24px;height:24px;padding:0;border:1px solid #fff;border-radius:5px;background:#17212dd9;color:#fff;line-height:0;cursor:pointer}.canvas-settings-cog svg,.canvas-move-handle svg{display:block;width:16px;height:16px;fill:currentColor;flex:none}.canvas-settings-cog:hover,.canvas-settings-cog:focus-visible{background:#086f91;outline:2px solid #fff;outline-offset:1px}.canvas-move-handle{position:absolute;top:50%;right:calc(50% + 2px);transform:translateY(-50%);z-index:5;display:grid;place-items:center;box-sizing:border-box;width:24px;height:24px;margin:0;padding:0;border:1px solid #fff;border-radius:5px;background:#17212dd9;color:#fff;line-height:0;font:inherit;appearance:none;cursor:grab;user-select:none;touch-action:none}.canvas-move-handle[aria-pressed="true"]{background:#087f9d;outline:2px solid #fff;outline-offset:1px}.canvas-move-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}.canvas-move-handle:active{cursor:grabbing}.canvas-resize-handle{position:absolute;right:4px;bottom:4px;z-index:5;width:24px;height:24px;cursor:nwse-resize;border-right:3px solid #fff;border-bottom:3px solid #fff;filter:drop-shadow(0 1px 2px #000);box-sizing:border-box;touch-action:none}.canvas-resize-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}</style><section class="shell" aria-label="Menu canvas"><div class="canvas"></div></section>`;
}
function appendPlacementStyle(root, config, columns, rowHeight) {
  const placementStyle = document.createElement("style");
  placementStyle.textContent = `.canvas{position:relative}.item[data-canvas-selected-move="true"],.item[data-canvas-selected-resize="true"]{outline:3px solid #03a9f4;outline-offset:-3px;box-shadow:inset 0 0 0 2px #03a9f4,0 0 18px 3px rgba(3,169,244,.58);z-index:6}.canvas-drop-preview,.canvas-resize-preview{position:absolute;z-index:7;box-sizing:border-box;pointer-events:none;border:3px solid #03a9f4;border-radius:10px;background:rgba(3,169,244,.22);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),0 0 8px 2px rgba(3,169,244,.75),0 0 22px 5px rgba(3,169,244,.45)}.canvas-drop-preview.is-blocked{border-color:#ff6b6b;background:rgba(255,80,80,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),0 0 12px 3px rgba(255,80,80,.65)}.canvas-drop-preview[hidden]{display:none!important}@media(prefers-reduced-motion:no-preference){.canvas-drop-preview,.canvas-resize-preview{transition:left 70ms linear,top 70ms linear,width 70ms linear,height 70ms linear}}`;
  if (config.header_grid) {
    placementStyle.textContent += `.item[data-canvas-kind^="menu-"] .header-canvas-tile{justify-content:flex-start;padding:8px 10px;border-radius:10px}.item[data-canvas-kind="menu-stat"] .header-canvas-tile{padding-left:14px;gap:8px}.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle,.item[data-canvas-kind^="menu-"] .canvas-resize-handle{opacity:0;pointer-events:none;transition:opacity 120ms ease}.item[data-canvas-kind^="menu-"]:hover .canvas-settings-cog,.item[data-canvas-kind^="menu-"]:hover .canvas-move-handle,.item[data-canvas-kind^="menu-"]:hover .canvas-resize-handle,.item[data-canvas-kind^="menu-"]:focus-within .canvas-settings-cog,.item[data-canvas-kind^="menu-"]:focus-within .canvas-move-handle,.item[data-canvas-kind^="menu-"]:focus-within .canvas-resize-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-move-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-resize-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-move-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-resize-handle{opacity:1;pointer-events:auto}@media(hover:none){.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle,.item[data-canvas-kind^="menu-"] .canvas-resize-handle{opacity:1;pointer-events:auto}}`;
  } else {
    placementStyle.textContent += `.item[data-canvas-kind^="menu-"] .header-canvas-tile{padding:2px 8px 26px}.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle{top:calc(50% + 9px)}`;
  }
  if (config.header_grid) {
    placementStyle.textContent += `@container (max-width:64px){.item[data-canvas-kind^="menu-"] > .header-canvas-tile,.item[data-canvas-kind^="menu-"] > .header-canvas-tile.has-icon{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:2px;padding:1px}.item[data-canvas-kind^="menu-"] > .header-canvas-tile>svg,.item[data-canvas-kind^="menu-"] > .header-canvas-tile>ha-icon{width:12px!important;height:12px!important}.item[data-canvas-kind^="menu-"] > .header-canvas-tile>span{display:-webkit-box;align-self:center;box-sizing:border-box;flex:1 1 0%;min-width:0;max-width:100%;white-space:normal;overflow:hidden;text-overflow:clip;overflow-wrap:anywhere;word-break:normal;text-align:center;font-size:8px;line-height:1.05;-webkit-box-orient:vertical;-webkit-line-clamp:3}}`;
  }
  if (config.builder_controls) {
    placementStyle.textContent += `.canvas .item .canvas-move-handle{left:calc(50% - 26px)!important;right:auto!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}.canvas .item .canvas-settings-cog{left:calc(50% + 2px)!important;right:auto!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}.canvas .item[data-canvas-selected-move="true"],.canvas .item[data-canvas-selected-resize="true"]{outline:3px solid #03a9f4!important;box-shadow:inset 0 0 0 2px #03a9f4,0 0 18px 3px rgba(3,169,244,.75)!important}.canvas{background-image:repeating-linear-gradient(to right,rgba(3,169,244,.28) 0,rgba(3,169,244,.28) 1px,transparent 1px,transparent calc(100% / ${columns})),repeating-linear-gradient(to bottom,rgba(3,169,244,.28) 0,rgba(3,169,244,.28) 1px,transparent 1px,transparent ${rowHeight}px);background-origin:content-box;background-clip:content-box}`;
  }
  if (config.builder_controls && !config.header_grid) {
    placementStyle.textContent += `
        @media (max-width:601px) {
          .canvas .item > :is(.canvas-move-handle, .canvas-settings-cog, .canvas-resize-handle) {
            display:none;
          }
        }
      `;
  }
  if (config.header_grid && config.builder_controls) {
    placementStyle.textContent += `
        .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile {
          display:flex;align-items:center;justify-content:flex-start;gap:6px;padding:8px 10px;
          font-family:var(--paper-font-body1_-_font-family,Arial,sans-serif);font-size:clamp(12px,2vw,18px);line-height:1.2;
          background:var(--ha-card-background,#20252b);
        }
        .canvas .item[data-canvas-kind="menu-stat"] > .header-canvas-tile {padding-left:14px;gap:8px}
        .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile > span {display:block;white-space:nowrap;line-height:inherit}
        .canvas .item[data-canvas-kind="menu-heading"] > .header-canvas-tile.active {background:var(--primary-color,#03a9f4)}
        .canvas .item[data-canvas-kind="menu-toggle"] > .header-canvas-tile.active {background:var(--toggle-active,var(--success-color,#4caf50))}
        @container (max-width:64px) {
          .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile {justify-content:center;gap:2px;padding:1px}
          .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile > span {display:-webkit-box;white-space:normal;overflow-wrap:anywhere;font-size:8px;line-height:1.05;-webkit-line-clamp:3}
        }
        .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {opacity:0!important;pointer-events:none!important}
        .canvas .item[data-canvas-kind^="menu-"]:is(:hover,:focus-within,[data-canvas-selected-move="true"]) > :is(.canvas-move-handle,.canvas-settings-cog) {opacity:1!important;pointer-events:auto!important}
        @media(hover:none) {
          .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {opacity:1!important;pointer-events:auto!important}
        }
        .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {
          top:auto;bottom:2px;transform:none;width:18px;height:18px;
        }
        .canvas .item[data-canvas-kind^="menu-"] > .canvas-move-handle {left:calc(50% - 20px)!important}
        .canvas .item[data-canvas-kind^="menu-"] > .canvas-settings-cog {left:calc(50% + 2px)!important}
        .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) svg {width:13px;height:13px}
        @container (max-width:44px) {
          .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {width:calc(50% - 2px)}
          .canvas .item[data-canvas-kind^="menu-"] > .canvas-move-handle {left:0!important}
          .canvas .item[data-canvas-kind^="menu-"] > .canvas-settings-cog {left:calc(50% + 1px)!important}
        }
      `;
  }
  if (!config.builder_controls && !config.header_grid) {
    placementStyle.textContent += `:host([data-fit-preview]) .canvas { grid-template-rows: none !important; }`;
  }
  root.appendChild(placementStyle);
}
function appendCanvasScrollbar(root) {
  const scrollbar = document.createElement("style");
  scrollbar.textContent = menuBarScrollbar(".shell");
  root.append(scrollbar);
}

// src/runtime/canvas-item.ts
function buildCanvasItem(item, config, columns, naturalCardSizing, hass) {
  const wrapper = document.createElement("div");
  wrapper.className = "item";
  wrapper.dataset.canvasItem = String(item.id || "");
  wrapper.dataset.canvasKind = String(item.kind || "");
  const itemLabel = String(item.label || item.camera?.label || item.light?.label || item.sensor?.label || item.card?.name || item.card?.id || item.id);
  if (config.header_grid) wrapper.title = itemLabel;
  const layout = item.layout || {};
  const itemWidth = Math.max(1, Math.min(columns, Number(layout.width || item.width) || 1));
  const itemHeight = tileRowSpan(layout.height || item.height, config.max_item_height);
  wrapper.dataset.canvasWidth = String(itemWidth);
  wrapper.dataset.canvasHeight = String(itemHeight);
  const sizeCardToContent = naturalCardSizing && item.kind === "card" && itemHeight === 1;
  wrapper.style.gridColumn = `span ${itemWidth}`;
  wrapper.style.gridRow = `span ${itemHeight}`;
  if (sizeCardToContent) {
    wrapper.style.height = "auto";
    wrapper.style.alignSelf = "start";
    wrapper.style.overflow = "visible";
  }
  if (config.layout_mode === "manual" && Number(layout.column) > 0 && Number(layout.row) > 0) {
    wrapper.style.gridColumn = `${Math.max(1, Math.min(columns - itemWidth + 1, Number(layout.column)))} / span ${itemWidth}`;
    wrapper.style.gridRow = `${Math.max(1, Number(layout.row))} / span ${itemHeight}`;
  }
  let child;
  if (item.kind === "camera") child = document.createElement("echo-camera-tile");
  else if (item.kind === "light") child = document.createElement("echo-light-controls");
  else if (item.kind === "temperature") child = document.createElement("echo-temperature-readings");
  else if (item.kind === "card") child = document.createElement("echo-card-layout");
  else if (["menu-heading", "menu-stat", "menu-toggle"].includes(String(item.kind))) {
    child = document.createElement("div");
    child.className = `header-canvas-tile ${item.kind === "menu-stat" ? "kind-stat" : item.kind === "menu-heading" ? "kind-heading" : "kind-toggle"}${item.icon || item.kind === "menu-stat" && item.status?.type === "time" ? " has-icon" : ""}${item.active ? " active" : ""}`;
    if (item.activeColor) child.style.setProperty("--toggle-active", String(item.activeColor));
    const itemStyle = item.layout || {};
    if (Number(itemStyle.font_size) > 0) child.style.fontSize = `${Math.max(12, Math.min(28, Number(itemStyle.font_size)))}px`;
    if (/^#[0-9a-f]{6}$/i.test(String(itemStyle.color || ""))) child.style.color = String(itemStyle.color);
    if (["left", "center", "right"].includes(String(itemStyle.alignment || ""))) child.style.justifyContent = String(itemStyle.alignment) === "center" ? "center" : String(itemStyle.alignment) === "right" ? "flex-end" : "flex-start";
    if (item.kind === "menu-stat" && item.status?.type === "time") {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.setAttribute("width", "18");
      icon.setAttribute("height", "18");
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6.5v5.8l3.8 2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
      child.appendChild(icon);
    } else if (item.icon) {
      const iconName = String(item.icon);
      if (!customElements.get("ha-icon") && iconName === "mdi:view-dashboard") {
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("width", "24");
        icon.setAttribute("height", "24");
        icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = '<path fill="currentColor" d="M3 3h8v8H3V3m10 0h8v5h-8V3m0 7h8v11h-8V10M3 13h8v8H3v-8z"/>';
        child.appendChild(icon);
      } else {
        const icon = document.createElement("ha-icon");
        icon.setAttribute("icon", iconName);
        child.appendChild(icon);
      }
    }
    const label = document.createElement("span");
    if (item.kind === "menu-stat" && item.status) {
      const status = item.status;
      const isCallStatus = status.type === "call" || Object.prototype.hasOwnProperty.call(status, "call_device") || /^call(?:\s|$)/i.test(String(status.label || item.label || "").trim());
      const value = isCallStatus ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(/* @__PURE__ */ new Date()) : String(hass?.states?.[status.entity]?.state || "\u2014");
      const unit = status.type === "entity" ? String(hass?.states?.[status.entity]?.attributes?.unit_of_measurement || "") : "";
      label.textContent = `${status.label ? `${status.label} ` : ""}${value}${unit ? ` ${unit}` : ""}`;
    } else label.textContent = String(item.label || "");
    if (item.kind === "menu-stat" && (item.status?.type === "call" || /^call(?:\s|$)/i.test(String(item.status?.label || item.label || "").trim()))) {
      label.textContent = label.textContent.replace(/\s*[—-]\s*$/, "");
    }
    child.appendChild(label);
  }
  if (!child) return;
  child.dataset.canvasChild = "";
  if (item.kind === "camera") child.setConfig({ camera: item.camera, detection_types: config.detection_types || [] });
  if (item.kind === "light") child.setConfig({ lights: [item.light], columns: 1, layouts: { [item.light.entity]: { width: itemWidth, height: itemHeight } } });
  if (item.kind === "temperature") child.setConfig({ sensors: [item.sensor], columns: 1, layouts: { [item.sensor.entity]: { width: itemWidth, height: itemHeight } } });
  if (item.kind === "card") child.setConfig({ cards: [{ ...item.card, width: itemWidth, height: itemHeight }], columns: 1, natural_size: sizeCardToContent, fit_size: config.content_overflow === "fit" });
  if (sizeCardToContent) {
    child.style.height = "auto";
    child.style.minHeight = "auto";
    child.style.overflow = "visible";
  }
  if (hass) child.hass = hass;
  wrapper.appendChild(child);
  return { wrapper, itemLabel, layout, itemWidth, itemHeight };
}

// src/runtime/canvas-edit.ts
function measureTracks(canvas, columns) {
  const trackWidths = () => {
    const actual = getComputedStyle(canvas).gridTemplateColumns.split(/\s+/).map((value) => parseFloat(value)).filter(Number.isFinite).slice(0, columns);
    if (actual.length === columns) return actual;
    const bounds = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    const gap = parseFloat(style.columnGap) || 0;
    const inner = bounds.width - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - gap * (columns - 1);
    return Array.from({ length: columns }, () => inner / columns);
  };
  const columnOffset = (column) => {
    const widths = trackWidths();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
    return widths.slice(0, Math.max(0, column - 1)).reduce((sum, width) => sum + width, 0) + Math.max(0, column - 1) * gap;
  };
  const spanPixelWidth = (column, span) => {
    const widths = trackWidths();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
    return widths.slice(column - 1, column - 1 + span).reduce((sum, width) => sum + width, 0) + Math.max(0, span - 1) * gap;
  };
  const columnForPoint = (x) => {
    const widths = trackWidths();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
    let edge = 0;
    for (let index = 0; index < widths.length; index += 1) {
      const midpoint = edge + widths[index] / 2;
      if (x <= midpoint || index === widths.length - 1) return index + 1;
      edge += widths[index] + gap;
    }
    return widths.length;
  };
  return { columnOffset, spanPixelWidth, columnForPoint };
}
function bindTileControls(context, item, built) {
  const { host, canvas, columns, rows, scrolling, getConfig, tracks } = context;
  const { columnForPoint, spanPixelWidth } = tracks;
  const { wrapper, itemLabel, layout, itemWidth, itemHeight } = built;
  wrapper.style.position = "relative";
  wrapper.draggable = false;
  const settings = document.createElement("button");
  settings.type = "button";
  settings.className = "canvas-settings-cog";
  settings.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm7.43 4.98c.04-.32.07-.65.07-.98s-.03-.66-.08-.98l2.12-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.6-.22l-2.5 1.01a8 8 0 0 0-1.69-.98l-.38-2.64a.5.5 0 0 0-.5-.42h-4a.5.5 0 0 0-.5.42l-.38 2.64a8 8 0 0 0-1.69.98l-2.5-1.01a.5.5 0 0 0-.6.22l-2 3.46a.5.5 0 0 0 .12.64l2.12 1.65a7.6 7.6 0 0 0 0 1.96l-2.12 1.65a.5.5 0 0 0-.12.64l2 3.46a.5.5 0 0 0 .6.22l2.5-1.01c.51.4 1.08.73 1.69.98l.38 2.64a.5.5 0 0 0 .5.42h4a.5.5 0 0 0 .5-.42l.38-2.64c.61-.25 1.18-.58 1.69-.98l2.5 1.01a.5.5 0 0 0 .6-.22l2-3.46a.5.5 0 0 0-.12-.64l-2.11-1.65z"/></svg>';
  settings.setAttribute("aria-label", `Open ${itemLabel} settings`);
  settings.addEventListener("click", (event) => {
    event.stopPropagation();
    host.dispatchEvent(new CustomEvent("echo-builder-canvas-settings", { bubbles: true, composed: true, detail: { id: String(item.id || ""), kind: String(item.kind || "") } }));
  });
  wrapper.appendChild(settings);
  const move = document.createElement("button");
  move.type = "button";
  move.className = "canvas-move-handle";
  move.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M11 10V6H8l4-4 4 4h-3v4zm3 1h4V8l4 4-4 4v-3h-4zm-3 3v4h-3l4 4 4-4h-3v-4zm-1-3H6V8l-4 4 4 4v-3h4z"/></svg>';
  move.setAttribute("aria-label", `Move ${itemLabel}`);
  move.setAttribute("aria-description", "Drag this tile, or activate to choose a position. Keyboard users can activate and then use the arrow keys.");
  move.title = "Drag to move, or activate then choose a position";
  move.draggable = false;
  wrapper.appendChild(move);
  const handle = document.createElement("span");
  handle.className = "canvas-resize-handle";
  handle.setAttribute("role", "button");
  handle.setAttribute("aria-label", `Resize ${itemLabel}`);
  handle.setAttribute("aria-description", "Drag to resize, or use the arrow keys to resize by one grid cell.");
  handle.title = "Drag to resize; arrow keys resize by one grid cell";
  handle.tabIndex = 0;
  handle.draggable = false;
  const currentWidth = () => Math.max(1, Math.min(columns, Number(wrapper.dataset.canvasWidth) || itemWidth));
  const currentHeight = () => tileRowSpan(wrapper.dataset.canvasHeight || itemHeight, getConfig().max_item_height);
  const columnAtTile = () => {
    const explicitColumn = Number(wrapper.style.gridColumn.match(/^(\d+)\s*\//)?.[1]);
    if (explicitColumn) return Math.max(1, Math.min(columns, explicitColumn));
    const bounds = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    const gap = parseFloat(style.columnGap) || 8;
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    return Math.max(1, Math.min(columns, columnForPoint(wrapper.getBoundingClientRect().left - bounds.left - paddingLeft)));
  };
  const maxResizeHeight = getConfig().header_grid && !scrolling ? Math.max(1, rows - (Number(layout.row) || 1) + 1) : getConfig().max_item_height;
  handle.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const maxWidth = columns - columnAtTile() + 1;
    const widthBefore = currentWidth();
    const heightBefore = currentHeight();
    const width = event.key === "ArrowLeft" ? Math.max(1, widthBefore - 1) : event.key === "ArrowRight" ? Math.min(maxWidth, widthBefore + 1) : widthBefore;
    const height = event.key === "ArrowUp" ? Math.max(1, heightBefore - 1) : event.key === "ArrowDown" && heightBefore < tileRowSpan(heightBefore + 1, maxResizeHeight) ? heightBefore + 1 : heightBefore;
    if (width !== widthBefore || height !== heightBefore) host.dispatchEvent(new CustomEvent("echo-builder-canvas-resize", { bubbles: true, composed: true, detail: { id: String(item.id || ""), width, height } }));
  });
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const widthBefore = currentWidth();
    const heightBefore = currentHeight();
    const startX = event.clientX, startY = event.clientY;
    const tile = wrapper.getBoundingClientRect();
    const grid = canvas.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 8;
    const rowGap = parseFloat(getComputedStyle(canvas).rowGap) || gap;
    const column = columnAtTile();
    const cellWidth = spanPixelWidth(column, 1);
    const rowHeight = Math.max(1, (tile.height - rowGap * (heightBefore - 1)) / heightBefore);
    const maxWidth = columns - columnAtTile() + 1;
    const resizePreview = document.createElement("div");
    resizePreview.className = "canvas-resize-preview";
    resizePreview.setAttribute("aria-hidden", "true");
    const gridBounds = canvas.getBoundingClientRect();
    const tileBounds = wrapper.getBoundingClientRect();
    resizePreview.style.left = `${tileBounds.left - gridBounds.left}px`;
    resizePreview.style.top = `${tileBounds.top - gridBounds.top}px`;
    canvas.appendChild(resizePreview);
    wrapper.setAttribute("data-canvas-selected-resize", "true");
    const dimensionsAt = (pointer) => ({
      width: getConfig().header_grid ? Array.from({ length: maxWidth }, (_, index) => index + 1).reduce((best, span) => Math.abs(spanPixelWidth(column, span) - (tile.width + pointer.clientX - startX)) < Math.abs(spanPixelWidth(column, best) - (tile.width + pointer.clientX - startX)) ? span : best, 1) : Math.max(1, Math.min(maxWidth, Math.round((tile.width + pointer.clientX - startX + gap) / (cellWidth + gap)))),
      height: tileRowSpan((tile.height + pointer.clientY - startY + rowGap) / Math.max(1, rowHeight + rowGap), maxResizeHeight)
    });
    const updateResizePreview = (pointer) => {
      const next = dimensionsAt(pointer);
      resizePreview.style.width = `${getConfig().header_grid ? spanPixelWidth(column, next.width) : Math.max(1, next.width * cellWidth + Math.max(0, next.width - 1) * gap)}px`;
      resizePreview.style.height = `${Math.max(1, next.height * rowHeight + Math.max(0, next.height - 1) * rowGap)}px`;
    };
    updateResizePreview(event);
    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", updateResizePreview);
    const finish = (end) => {
      const { width, height } = dimensionsAt(end);
      handle.removeEventListener("pointermove", updateResizePreview);
      handle.releasePointerCapture(end.pointerId);
      if (width !== widthBefore || height !== heightBefore) host.dispatchEvent(new CustomEvent("echo-builder-canvas-resize", { bubbles: true, composed: true, detail: { id: String(item.id || ""), width, height } }));
      resizePreview.remove();
      wrapper.removeAttribute("data-canvas-selected-resize");
    };
    handle.addEventListener("pointerup", finish, { once: true });
    handle.addEventListener("pointercancel", () => {
      handle.removeEventListener("pointermove", updateResizePreview);
      resizePreview.remove();
      wrapper.removeAttribute("data-canvas-selected-resize");
    }, { once: true });
  });
  wrapper.appendChild(handle);
}
function bindPlacement(context) {
  const { host, canvas, columns, rows, rowHeight, scrolling, getConfig, tracks } = context;
  const { columnForPoint, spanPixelWidth, columnOffset } = tracks;
  canvas.style.position = "relative";
  const placementPreview = document.createElement("div");
  placementPreview.className = "canvas-drop-preview";
  placementPreview.setAttribute("aria-hidden", "true");
  placementPreview.hidden = true;
  canvas.appendChild(placementPreview);
  const rowGeometry = (style) => {
    const tracks2 = Array.from(style.gridTemplateRows.matchAll(/([\d.]+)px/g), (match) => Number(match[1]));
    const gap = parseFloat(style.rowGap) || 0;
    const fallback = tracks2[tracks2.length - 1] || rowHeight;
    const starts = [0];
    for (const track of tracks2) starts.push(starts[starts.length - 1] + track + gap);
    const offset = (row) => starts[row - 1] ?? starts[tracks2.length] + (row - 1 - tracks2.length) * (fallback + gap);
    return {
      count: tracks2.length,
      offset,
      height: (row, span) => offset(row + span) - offset(row) - gap,
      rowAt: (top) => Math.max(0, starts.findIndex((start) => start >= top - 0.5)) + 1
    };
  };
  const placementAt = (source, clientX, clientY) => {
    const tiles = Array.from(canvas.querySelectorAll(".item"));
    const dragged = tiles.find((tile) => tile.dataset.canvasItem === source);
    if (!dragged || !source) return void 0;
    const grid = canvas.getBoundingClientRect();
    const gridStyle = getComputedStyle(canvas);
    const gap = parseFloat(gridStyle.columnGap) || 0;
    const geometry = rowGeometry(gridStyle);
    if (!geometry.count) return void 0;
    const paddingLeft = parseFloat(gridStyle.paddingLeft) || 0;
    const paddingTop = parseFloat(gridStyle.paddingTop) || 0;
    const cellWidth = spanPixelWidth(1, 1);
    const startX = grid.left + paddingLeft, startY = grid.top + paddingTop;
    const positions = {};
    for (const tile of tiles) {
      const id = tile.dataset.canvasItem || "";
      const rect = tile.getBoundingClientRect();
      positions[id] = {
        row: geometry.rowAt(rect.top - startY),
        column: Math.max(1, Math.min(columns, columnForPoint(rect.left - startX))),
        width: Math.max(1, Number(tile.style.gridColumn.match(/span (\d+)/)?.[1]) || 1),
        height: Math.max(1, Number(tile.style.gridRow.match(/span (\d+)/)?.[1]) || 1)
      };
    }
    const moving = positions[source];
    if (!moving) return void 0;
    const spanWidth = getConfig().header_grid ? spanPixelWidth(moving.column, moving.width) : moving.width * cellWidth + (moving.width - 1) * gap;
    const sameRowHeading = getConfig().header_grid && dragged.dataset.canvasKind === "menu-heading" ? tiles.find((tile) => {
      const target = positions[tile.dataset.canvasItem || ""];
      const rect = tile.getBoundingClientRect();
      return tile !== dragged && tile.dataset.canvasKind === "menu-heading" && target?.row === moving.row && clientX >= rect.left && clientX < rect.right && clientY >= rect.top && clientY < rect.bottom;
    }) : void 0;
    const swapId = sameRowHeading?.dataset.canvasItem;
    const column = swapId ? positions[swapId].column : getConfig().header_grid ? Math.max(1, Math.min(columns - moving.width + 1, Array.from({ length: Math.max(1, columns - moving.width + 1) }, (_, index) => index + 1).reduce((best, candidate) => Math.abs(columnOffset(candidate) + spanPixelWidth(candidate, moving.width) / 2 - (clientX - startX)) < Math.abs(columnOffset(best) + spanPixelWidth(best, moving.width) / 2 - (clientX - startX)) ? candidate : best, 1))) : Math.max(1, Math.min(columns, Math.round((clientX - startX - spanWidth / 2) / (cellWidth + gap)) + 1));
    const lastRow = scrolling ? geometry.count : geometry.count - moving.height + 1;
    const distanceToRow = (row2) => Math.abs(geometry.offset(row2) + geometry.height(row2, moving.height) / 2 - (clientY - startY));
    let row = 1;
    for (let candidate = 2; candidate <= lastRow; candidate++) {
      if (distanceToRow(candidate) < distanceToRow(row)) row = candidate;
    }
    if (swapId) row = moving.row;
    const destination = { ...moving, row, column };
    const swapDestination = swapId ? { ...positions[swapId], column: moving.column } : void 0;
    const fitsInGrid = (place) => place.column + place.width - 1 <= columns && (!getConfig().header_grid || getConfig().content_overflow === "scroll" || place.row + place.height - 1 <= rows);
    const overlaps = (a, b) => a.column < b.column + b.width && a.column + a.width > b.column && a.row < b.row + b.height && a.row + a.height > b.row;
    const fits = fitsInGrid(destination) && (!swapDestination || fitsInGrid(swapDestination));
    const occupied = Boolean(swapDestination && overlaps(destination, swapDestination)) || Object.entries(positions).some(
      ([id, place]) => id !== source && id !== swapId && (overlaps(destination, place) || Boolean(swapDestination && overlaps(swapDestination, place)))
    );
    const preview = {
      left: paddingLeft + (getConfig().header_grid ? columnOffset(column) : (column - 1) * (cellWidth + gap)),
      top: paddingTop + geometry.offset(row),
      width: getConfig().header_grid ? spanPixelWidth(column, moving.width) : spanWidth,
      height: geometry.height(row, moving.height)
    };
    return { positions, destination, swapId, swapDestination, fits, occupied, preview };
  };
  const showPlacementPreview = (source, clientX, clientY) => {
    const placement = placementAt(source, clientX, clientY);
    if (!placement) {
      placementPreview.hidden = true;
      return false;
    }
    placementPreview.hidden = false;
    placementPreview.style.left = `${placement.preview.left}px`;
    placementPreview.style.top = `${placement.preview.top}px`;
    placementPreview.style.width = `${placement.preview.width}px`;
    placementPreview.style.height = `${placement.preview.height}px`;
    placementPreview.classList.toggle("is-valid", placement.fits && !placement.occupied);
    placementPreview.classList.toggle("is-blocked", !placement.fits || placement.occupied);
    return placement.fits && !placement.occupied;
  };
  const placeTileAt = (source, clientX, clientY) => {
    const placement = placementAt(source, clientX, clientY);
    if (!placement || !placement.fits || placement.occupied) {
      showPlacementPreview(source, clientX, clientY);
      return false;
    }
    const { positions, destination, swapId, swapDestination } = placement;
    positions[source] = destination;
    if (swapId && swapDestination) positions[swapId] = swapDestination;
    placementPreview.hidden = true;
    host.dispatchEvent(new CustomEvent("echo-builder-canvas-place", { bubbles: true, composed: true, detail: { source, positions } }));
    return true;
  };
  let armedSource = "";
  let skipClickSource = "";
  const moveHandles = Array.from(canvas.querySelectorAll(".canvas-move-handle"));
  const updateArmedState = () => moveHandles.forEach((handle) => {
    const source = handle.closest(".item")?.dataset.canvasItem || "";
    const armed = Boolean(armedSource && source === armedSource);
    handle.setAttribute("aria-pressed", String(armed));
    const tile = handle.closest(".item");
    if (armed) tile?.setAttribute("data-canvas-selected-move", "true");
    else tile?.removeAttribute("data-canvas-selected-move");
    handle.title = armed ? "Choose an empty position; use arrow keys to move, Escape to cancel" : "Drag to move, or activate then choose a position";
    handle.setAttribute("aria-description", armed ? "Choose an empty spot, or use the arrow keys to move one grid cell. Press Escape to cancel." : "Drag this tile, or activate to choose a position. Keyboard users can activate and then use the arrow keys.");
  });
  const pointerDrag = { source: "", moved: false };
  moveHandles.forEach((handle) => {
    handle.tabIndex = 0;
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const tile = handle.closest(".item");
      if (!tile) return;
      pointerDrag.source = tile.dataset.canvasItem || "";
      pointerDrag.pointerId = event.pointerId;
      pointerDrag.start = { x: event.clientX, y: event.clientY };
      pointerDrag.point = pointerDrag.start;
      pointerDrag.moved = false;
      handle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    handle.addEventListener("pointermove", (event) => {
      if (!pointerDrag.source || pointerDrag.pointerId !== event.pointerId || !pointerDrag.start) return;
      pointerDrag.point = { x: event.clientX, y: event.clientY };
      pointerDrag.moved || (pointerDrag.moved = Math.hypot(event.clientX - pointerDrag.start.x, event.clientY - pointerDrag.start.y) > 8);
      if (pointerDrag.moved) {
        const tile = canvas.querySelector(`.item[data-canvas-item="${CSS.escape(pointerDrag.source)}"]`);
        if (tile) tile.setAttribute("data-canvas-selected-move", "true");
        showPlacementPreview(pointerDrag.source, event.clientX, event.clientY);
        if (tile) tile.style.opacity = ".45";
      }
    });
    const clearPointerDrag = () => {
      const tile = canvas.querySelector(`.item[data-canvas-item="${CSS.escape(pointerDrag.source)}"]`);
      if (tile) {
        tile.style.opacity = "";
        tile.removeAttribute("data-canvas-selected-move");
      }
      pointerDrag.source = "";
      pointerDrag.pointerId = void 0;
      pointerDrag.start = void 0;
      pointerDrag.point = void 0;
      pointerDrag.moved = false;
    };
    handle.addEventListener("pointerup", (event) => {
      if (!pointerDrag.source || pointerDrag.pointerId !== event.pointerId) return;
      const source = pointerDrag.source;
      const point = pointerDrag.point || { x: event.clientX, y: event.clientY };
      const moved = pointerDrag.moved;
      if (moved) {
        skipClickSource = source;
        window.setTimeout(() => {
          if (skipClickSource === source) skipClickSource = "";
        }, 0);
        if (placeTileAt(source, point.x, point.y)) {
          armedSource = "";
          updateArmedState();
        }
      }
      clearPointerDrag();
    });
    handle.addEventListener("pointercancel", () => {
      placementPreview.hidden = true;
      clearPointerDrag();
    });
    handle.addEventListener("click", (event) => {
      event.stopPropagation();
      const source = handle.closest(".item")?.dataset.canvasItem || "";
      if (skipClickSource === source) {
        skipClickSource = "";
        return;
      }
      armedSource = armedSource === source ? "" : source;
      placementPreview.hidden = true;
      updateArmedState();
    });
    handle.addEventListener("keydown", (event) => {
      const source = handle.closest(".item")?.dataset.canvasItem || "";
      if (!source) return;
      if (event.key === "Escape" && armedSource) {
        event.preventDefault();
        armedSource = "";
        placementPreview.hidden = true;
        updateArmedState();
        return;
      }
      if (!armedSource || source !== armedSource || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const tile = handle.closest(".item");
      const grid = canvas.getBoundingClientRect();
      const gridStyle = getComputedStyle(canvas);
      const paddingLeft = parseFloat(gridStyle.paddingLeft) || 0;
      const startY = grid.top + (parseFloat(gridStyle.paddingTop) || 0);
      const geometry = rowGeometry(gridStyle);
      if (!tile || !geometry.count) return;
      event.preventDefault();
      const rect = tile.getBoundingClientRect();
      const deltaX = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const deltaY = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      const currentColumn = Math.max(1, Math.min(columns, columnForPoint(tile.getBoundingClientRect().left - grid.left - paddingLeft)));
      const targetColumn = Math.max(1, Math.min(columns, currentColumn + deltaX));
      const targetX = deltaX ? grid.left + paddingLeft + columnOffset(targetColumn) + spanPixelWidth(targetColumn, Number(tile?.dataset.canvasWidth) || 1) / 2 : rect.left + rect.width / 2;
      const targetRow = Math.max(1, geometry.rowAt(rect.top - startY) + deltaY);
      const targetY = startY + geometry.offset(targetRow) + geometry.height(targetRow, Number(tile.dataset.canvasHeight) || 1) / 2;
      showPlacementPreview(source, targetX, targetY);
      if (placeTileAt(source, targetX, targetY)) {
        armedSource = "";
        placementPreview.hidden = true;
        updateArmedState();
      }
    });
  });
  canvas.addEventListener("click", (event) => {
    if (!armedSource) return;
    const target = event.target;
    if (target?.closest(".item") && !getConfig().header_grid) return;
    if (placeTileAt(armedSource, event.clientX, event.clientY)) {
      armedSource = "";
      placementPreview.hidden = true;
      updateArmedState();
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!armedSource) return;
    const target = event.target;
    if (target?.closest(".item")) {
      placementPreview.hidden = true;
      return;
    }
    showPlacementPreview(armedSource, event.clientX, event.clientY);
  });
}

// src/runtime/canvas.ts
function gridTrackStarts(template, gap) {
  const starts = [0];
  for (const track of template.matchAll(/([\d.]+)px/g)) starts.push(starts[starts.length - 1] + Number(track[1]) + (parseFloat(gap) || 0));
  return starts;
}
var EchoMenuCanvas = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
  }
  setConfig(config) {
    this.config = config || {};
    this.render();
    setMenuVisibility(this, this.config);
  }
  getGridPlacement() {
    const canvas = this.shadowRoot?.querySelector(".canvas");
    if (!canvas?.getBoundingClientRect().width) return void 0;
    const style = getComputedStyle(canvas);
    const bounds = canvas.getBoundingClientRect();
    const left = bounds.left + (parseFloat(style.paddingLeft) || 0);
    const top = bounds.top + (parseFloat(style.paddingTop) || 0);
    const columns = gridTrackStarts(style.gridTemplateColumns, style.columnGap);
    const rows = gridTrackStarts(style.gridTemplateRows, style.rowGap);
    const trackAt = (starts, offset) => Math.max(0, starts.findIndex((start) => start >= offset - 0.5)) + 1;
    const positions = {};
    for (const tile of Array.from(canvas.querySelectorAll("[data-canvas-item]"))) {
      const rect = tile.getBoundingClientRect();
      positions[tile.dataset.canvasItem] = {
        column: trackAt(columns, rect.left - left),
        row: trackAt(rows, rect.top - top),
        width: Number(tile.dataset.canvasWidth) || 1,
        height: Number(tile.dataset.canvasHeight) || 1
      };
    }
    return { columns: columns.length - 1, rows: rows.length - 1, positions };
  }
  updateItemPositions(positions) {
    const items = this.config.items.map((item) => positions[item.id] ? { ...item, layout: { ...item.layout, ...positions[item.id] } } : item);
    this.config = { ...this.config, items };
    this.shadowRoot?.querySelectorAll("[data-canvas-item]").forEach((tile) => {
      const position = positions[tile.dataset.canvasItem || ""];
      if (position) {
        const area = `${position.row} / ${position.column} / span ${position.height} / span ${position.width}`;
        if (tile.style.gridArea !== area) tile.style.gridArea = area;
      }
    });
  }
  updateItemLayout(id, width, height) {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    const existing = items.find((item) => String(item?.id || "") === id);
    const tile = this.shadowRoot?.querySelector(`.item[data-canvas-item="${CSS.escape(id)}"]`);
    if (!existing || !tile) return;
    const columns = Math.max(1, Math.min(this.config.header_grid ? MENU_BAR_MAX_COLUMNS : 10, Number(this.config.columns) || 3));
    const requestedWidth = Math.max(1, Math.min(columns, Math.round(width) || 1));
    const requestedHeight = tileRowSpan(height, this.config.max_item_height);
    const startColumn = Math.max(1, Number(tile.style.gridColumn.match(/^(\d+)\s*\//)?.[1]) || Number(existing.layout?.column) || 1);
    const startRow = Math.max(1, Number(tile.style.gridRow.match(/^(\d+)\s*\//)?.[1]) || Number(existing.layout?.row) || 1);
    const overlaps = (a, b) => a.column < b.column + b.width && a.column + a.width > b.column && a.row < b.row + b.height && a.row + a.height > b.row;
    const siblingPositions = Array.from(this.shadowRoot?.querySelectorAll(".canvas > .item") || []).filter((candidate) => candidate !== tile).map((candidate) => ({
      row: Math.max(1, Number(candidate.style.gridRow.match(/^(\d+)\s*\//)?.[1]) || Number(items.find((item) => String(item?.id || "") === candidate.dataset.canvasItem)?.layout?.row) || 1),
      column: Math.max(1, Number(candidate.style.gridColumn.match(/^(\d+)\s*\//)?.[1]) || Number(items.find((item) => String(item?.id || "") === candidate.dataset.canvasItem)?.layout?.column) || 1),
      width: Math.max(1, Number(candidate.dataset.canvasWidth) || 1),
      height: Math.max(1, Number(candidate.dataset.canvasHeight) || 1)
    }));
    let nextWidth = requestedWidth;
    let nextHeight = requestedHeight;
    if (siblingPositions.some((position) => overlaps({ row: startRow, column: startColumn, width: nextWidth, height: nextHeight }, position))) {
      let found;
      for (let candidateHeight = requestedHeight; candidateHeight >= 1 && !found; candidateHeight--) {
        for (let candidateWidth = requestedWidth; candidateWidth >= 1; candidateWidth--) {
          const candidate = { row: startRow, column: startColumn, width: candidateWidth, height: candidateHeight };
          if (!siblingPositions.some((position) => overlaps(candidate, position))) {
            found = { width: candidateWidth, height: candidateHeight };
            break;
          }
        }
      }
      if (found) {
        nextWidth = found.width;
        nextHeight = found.height;
      }
    }
    const nextItem = { ...existing, width: nextWidth, height: nextHeight, layout: { ...existing.layout || {}, width: nextWidth, height: nextHeight } };
    this.config = { ...this.config, items: items.map((item) => item === existing ? nextItem : item) };
    tile.dataset.canvasWidth = String(nextWidth);
    tile.dataset.canvasHeight = String(nextHeight);
    const columnStart = Number(tile.style.gridColumn.match(/^(\d+)\s*\//)?.[1]);
    const rowStart = Number(tile.style.gridRow.match(/^(\d+)\s*\//)?.[1]);
    tile.style.gridColumn = columnStart ? `${columnStart} / span ${nextWidth}` : `span ${nextWidth}`;
    tile.style.gridRow = rowStart ? `${rowStart} / span ${nextHeight}` : `span ${nextHeight}`;
    const rows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(this.config.rows) || 0));
    const naturalCardSizing = this.config.builder_controls === true && this.config.content_overflow === "scroll" && rows === 0;
    const sizeCardToContent = naturalCardSizing && nextItem.kind === "card" && nextHeight === 1;
    tile.style.height = sizeCardToContent ? "auto" : "100%";
    tile.style.alignSelf = sizeCardToContent ? "start" : "";
    tile.style.overflow = sizeCardToContent ? "visible" : "hidden";
    if (nextItem.kind === "card") {
      const child = tile.querySelector("[data-canvas-child]");
      if (child?.setConfig) {
        child.setConfig({ cards: [{ ...nextItem.card, width: nextWidth, height: nextHeight }], columns: 1, natural_size: sizeCardToContent, fit_size: this.config.content_overflow === "fit" });
        child.hass = this._hass;
      }
    }
    return { width: nextWidth, height: nextHeight };
  }
  set hass(value) {
    this._hass = value;
    if (this.config.header_grid) {
      this.refreshHeaderStats();
      return;
    }
    this.shadowRoot?.querySelectorAll("[data-canvas-child]").forEach((child) => {
      child.hass = value;
    });
  }
  refreshHeaderStats() {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    this.shadowRoot?.querySelectorAll('.item[data-canvas-kind="menu-stat"]').forEach((tile) => {
      const item = items.find((entry) => String(entry?.id || "") === tile.dataset.canvasItem);
      const status = item?.status;
      const label = tile.querySelector(".header-canvas-tile > span");
      if (!status || !label) return;
      const isCallStatus = status.type === "call" || Object.prototype.hasOwnProperty.call(status, "call_device") || /^call(?:\s|$)/i.test(String(status.label || item.label || "").trim());
      const value = isCallStatus ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(/* @__PURE__ */ new Date()) : String(this._hass?.states?.[status.entity]?.state || "\u2014");
      const unit = status.type === "entity" ? String(this._hass?.states?.[status.entity]?.attributes?.unit_of_measurement || "") : "";
      label.textContent = `${status.label ? `${status.label} ` : ""}${value}${unit ? ` ${unit}` : ""}`;
      if (isCallStatus) label.textContent = label.textContent.replace(/\s*[—-]\s*$/, "");
    });
  }
  connectedCallback() {
    this.render();
  }
  disconnectedCallback() {
    this.headerLabelObserver?.disconnect();
    this.gridGuideObserver?.disconnect();
  }
  render() {
    this.headerLabelObserver?.disconnect();
    this.gridGuideObserver?.disconnect();
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const scrolling = this.config.content_overflow === "scroll";
    const maxColumns = this.config.header_grid ? MENU_BAR_MAX_COLUMNS : 10;
    const columns = Math.max(1, Math.min(maxColumns, Number(this.config.columns) || 3));
    const rows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(this.config.rows) || 0));
    const rowHeight = Math.max(32, Math.min(256, Number(this.config.cell_height) || 128));
    const gridGap = Math.max(0, Math.min(16, Number(this.config.gap) || 8));
    const naturalCardSizing = this.config.builder_controls === true && scrolling && rows === 0;
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    root.innerHTML = canvasMarkup({ scrolling, columns, rowHeight, gridGap });
    const canvas = root.querySelector(".canvas");
    const editing = {
      host: this,
      canvas,
      columns,
      rows,
      rowHeight,
      scrolling,
      getConfig: () => this.config,
      tracks: measureTracks(canvas, columns)
    };
    appendPlacementStyle(root, this.config, columns, rowHeight);
    if (rows) canvas.style.gridTemplateRows = `repeat(${rows},minmax(${scrolling ? `${rowHeight}px` : "0"},1fr))`;
    if (this.config.header_grid) {
      const shell = root.querySelector(".shell");
      const height = rows * rowHeight + Math.max(0, rows - 1) * gridGap;
      this.style.height = `${height}px`;
      shell.style.height = `${height}px`;
      shell.style.overflowY = scrolling ? "auto" : "hidden";
      if (scrolling) appendCanvasScrollbar(root);
      canvas.style.gridAutoRows = `${rowHeight}px`;
      canvas.style.gridTemplateRows = `repeat(${rows || 1},${rowHeight}px)`;
    }
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const built = buildCanvasItem(item, this.config, columns, naturalCardSizing, this._hass);
      if (!built) continue;
      if (this.config.builder_controls) bindTileControls(editing, item, built);
      canvas.appendChild(built.wrapper);
    }
    if (this.config.builder_controls && !this.config.header_grid) {
      const drawGuide = () => {
        const computed = getComputedStyle(canvas);
        const paint = (direction, tracks, gap) => {
          let position = 0;
          const gutter = parseFloat(gap) || 0;
          const color = "rgba(3,169,244,.32)";
          const stops = [`${color} 0 1px`];
          for (const track of tracks.matchAll(/([\d.]+)px/g)) {
            const end = position + Number(track[1]);
            if (end > position + 1) stops.push(`transparent ${position + 1}px ${end - 1}px`, `${color} ${end - 1}px ${end}px`);
            position = end + gutter;
            if (gutter) stops.push(`transparent ${end}px ${position}px`, `${color} ${position}px ${position + 1}px`);
          }
          return `linear-gradient(to ${direction}, ${stops.join(", ")})`;
        };
        canvas.style.backgroundImage = [
          paint("right", computed.gridTemplateColumns, computed.columnGap),
          paint("bottom", computed.gridTemplateRows, computed.rowGap)
        ].join(", ");
      };
      this.gridGuideObserver = new ResizeObserver(drawGuide);
      this.gridGuideObserver.observe(canvas);
      canvas.querySelectorAll(".item").forEach((tile) => this.gridGuideObserver?.observe(tile));
    }
    if (this.config.header_grid) {
      const fitHeaderLabels = () => fitMenuBarLabels(canvas, ".kind-heading, .kind-stat");
      this.headerLabelObserver = new ResizeObserver(fitHeaderLabels);
      this.headerLabelObserver.observe(canvas);
      requestAnimationFrame(fitHeaderLabels);
    }
    if (this.config.builder_controls) bindPlacement(editing);
  }
};

// src/runtime/menu-content.ts
var EchoMenuMessage = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
  }
  setConfig(config) {
    this.config = config || {};
    this.render();
    setMenuVisibility(this, this.config);
  }
  connectedCallback() {
    this.render();
    setMenuVisibility(this, this.config);
  }
  render() {
    this.textContent = String(this.config.message || "");
  }
};
var EchoMenuContent = class extends HTMLElement {
  constructor() {
    super(...arguments);
    this.config = {};
    this.layoutQueued = false;
    this.onResize = () => this.queueLayout();
  }
  setConfig(config) {
    this.config = config || {};
    this.render();
    setMenuVisibility(this, this.config);
  }
  set hass(value) {
    this._hass = value;
    this.shadowRoot?.querySelectorAll("[data-echo-content-card]").forEach((card) => {
      card.hass = value;
    });
  }
  connectedCallback() {
    this.observer = new ResizeObserver(this.onResize);
    this.observer.observe(this);
    window.addEventListener("resize", this.onResize);
  }
  disconnectedCallback() {
    this.observer?.disconnect();
    this.contentObserver?.disconnect();
    window.removeEventListener("resize", this.onResize);
  }
  /**
   * Coalesce viewport and content size changes into one layout pass.
   */
  queueLayout() {
    if (this.layoutQueued) return;
    this.layoutQueued = true;
    requestAnimationFrame(() => {
      this.layoutQueued = false;
      this.updateLayout();
    });
  }
  updateLayout() {
    const shell = this.shadowRoot?.querySelector(".shell");
    const content = this.shadowRoot?.querySelector(".content");
    if (!shell || !content || this.style.display === "none") return;
    const previewScale = Number(this.config.preview_width) > 0 ? Math.min(1, (this.clientWidth || Number(this.config.preview_width)) / Number(this.config.preview_width)) : 1;
    const available = Number(this.config.preview_height) > 0 ? Number(this.config.preview_height) * previewScale : Math.max(80, Math.floor(window.innerHeight - this.getBoundingClientRect().top - 6));
    shell.style.height = `${available}px`;
    if (this.config.content_overflow === "scroll") return;
    const children = Array.from(content.children);
    const canvas = children.find((child) => child.localName === "echo-menu-canvas");
    if (canvas) {
      content.style.height = "100%";
      content.style.gridTemplateRows = children.map((child) => child === canvas ? "minmax(0,1fr)" : "auto").join(" ");
      canvas.setAttribute("data-fit-preview", "");
    }
  }
  async render() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const scrolling = this.config.content_overflow === "scroll";
    root.innerHTML = `<style>:host{display:block;justify-self:stretch;align-self:stretch;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "visible" : "hidden"}}.shell{position:relative;width:100%;max-width:100%;min-width:0;box-sizing:border-box;min-height:80px;overflow:${scrolling ? "auto" : "hidden"};overscroll-behavior:contain;scrollbar-width:${scrolling ? "thin" : "none"}}.shell::-webkit-scrollbar{display:${scrolling ? "block" : "none"};width:${scrolling ? "7px" : "0"};height:${scrolling ? "7px" : "0"}}.content{display:grid;grid-template-columns:minmax(0,1fr);width:100%;max-width:100%;min-width:0;box-sizing:border-box;gap:6px;padding:0 4px 4px;overflow:${scrolling ? "visible" : "hidden"}}.content>*{min-width:0;max-width:100%;width:100%;box-sizing:border-box}</style><section class="shell" aria-label="Menu content"><div class="content"></div></section>`;
    const content = root.querySelector(".content");
    this.contentObserver?.disconnect();
    this.contentObserver = new ResizeObserver(() => this.queueLayout());
    this.contentObserver.observe(content);
    const cards = Array.isArray(this.config.cards) ? this.config.cards : [];
    try {
      const helpers = await window.loadCardHelpers?.();
      if (!helpers?.createCardElement) throw new Error("Card helpers unavailable");
      for (const config of cards) {
        if (!config || typeof config !== "object") continue;
        const card = helpers.createCardElement(config);
        card.dataset.echoContentCard = "";
        if (this._hass) card.hass = this._hass;
        content.appendChild(card);
      }
    } catch {
      content.innerHTML = '<div class="empty">Menu content could not be loaded.</div>';
    }
    requestAnimationFrame(() => {
      this.updateLayout();
      requestAnimationFrame(() => this.updateLayout());
    });
  }
};

// src/cards.ts
if (!customElements.get("echo-menu")) customElements.define("echo-menu", EchoMenu);
if (!customElements.get("echo-camera-tile")) customElements.define("echo-camera-tile", EchoCameraTile);
if (!customElements.get("echo-light-controls")) customElements.define("echo-light-controls", EchoLightControls);
if (!customElements.get("echo-temperature-readings")) customElements.define("echo-temperature-readings", EchoTemperatureReadings);
if (!customElements.get("echo-card-layout")) customElements.define("echo-card-layout", EchoCardLayout);
if (!customElements.get("echo-menu-canvas")) customElements.define("echo-menu-canvas", EchoMenuCanvas);
if (!customElements.get("echo-menu-message")) customElements.define("echo-menu-message", EchoMenuMessage);
if (!customElements.get("echo-menu-content")) customElements.define("echo-menu-content", EchoMenuContent);

// src/editor/fields.ts
var MENU_ICON_CHOICES = [
  ["", "No icon"],
  ["mdi:view-dashboard", "Dashboard"],
  ["mdi:home", "Home"],
  ["mdi:cctv", "Cameras"],
  ["mdi:camera", "Camera"],
  ["mdi:lightbulb", "Lights"],
  ["mdi:thermometer", "Temperature"],
  ["mdi:sofa", "Living room"],
  ["mdi:food-fork-drink", "Kitchen"],
  ["mdi:bed", "Bedroom"],
  ["mdi:garage", "Garage"],
  ["mdi:door", "Door"],
  ["mdi:floor-plan", "Rooms"],
  ["mdi:shield-home", "Security"],
  ["mdi:television", "Media"],
  ["mdi:weather-sunny", "Weather"],
  ["mdi:dots-grid", "More"]
];
function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function tileCountLabel(count) {
  return `${count} ${count === 1 ? "tile" : "tiles"}`;
}
function iconChoiceMarkup(value, label) {
  return `<button type="button" data-menu-icon-choice="${escapeHtml(value)}" title="${escapeHtml(label)}">${value ? `<ha-icon icon="${escapeHtml(value)}"></ha-icon>` : `<span class="no-icon-mark">\xD7</span>`}<span>${escapeHtml(label)}</span></button>`;
}
function toggleIconChoiceMarkup(value, label) {
  return `<button type="button" data-toggle-icon-choice="${escapeHtml(value)}" title="${escapeHtml(label)}">${value ? `<ha-icon icon="${escapeHtml(value)}"></ha-icon>` : `<span class="no-icon-mark">\xD7</span>`}<span>${escapeHtml(label)}</span></button>`;
}
var entityOptionLabel = (state) => {
  const name = String(state?.attributes?.friendly_name || state?.entity_id || "");
  const value = String(state?.state ?? "unknown");
  const unit = String(state?.attributes?.unit_of_measurement || "").trim();
  return `${name} \u2014 ${value}${unit ? ` ${unit}` : ""} \u2014 ${String(state?.entity_id || "")}`;
};
function getIconStateEntities(states) {
  return Object.values(states || {}).filter((state) => String(state?.entity_id || "").includes(".")).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
}
var iconStateOptions = (listId, iconStateEntities) => `<datalist id="${escapeHtml(listId)}">${iconStateEntities.map((state) => `<option value="${escapeHtml(String(state.entity_id))}">${escapeHtml(entityOptionLabel(state))}</option>`).join("")}</datalist>`;

// src/editor/menu-model.ts
var tileHeightOptions = (height) => Array.from({ length: MAX_CONTENT_GRID_ROWS }, (_, index) => {
  const rows = index + 1;
  return `<option value="${rows}" ${rows === tileRowSpan(height) ? "selected" : ""}>${rows} ${rows === 1 ? "row" : "rows"}</option>`;
}).join("");
function menuTileLayoutMode(menu) {
  return menu?.layout_mode === "manual" ? "manual" : "auto";
}
function seedMenuCanvasOrder(menus) {
  return menus.map((menu) => {
    if (menu.action === "navigate" || menu.canvas_order?.length) return menu;
    const ids = [
      ...(menu.lights || []).map((id) => `light:${id}`),
      ...(menu.temperatures || []).map((id) => `sensor:${id}`),
      ...(menu.cameras || []).map((id) => `camera:${id}`),
      ...(menu.lovelace_card_ids || (menu.lovelace_card_id ? [menu.lovelace_card_id] : [])).map((id) => `card:${id}`)
    ];
    return ids.length ? { ...menu, canvas_order: ids } : menu;
  });
}
function migrateMenuLayoutModes(config) {
  const menus = config.menus || [];
  if (config.camera_layout_mode !== "manual" || !menus.length || menus.some((menu) => menu.layout_mode)) return config;
  return { ...config, menus: menus.map((menu, index) => ({ ...menu, layout_mode: index === 0 ? "manual" : "auto" })) };
}
function selectedLovelaceCardIds(menus) {
  return new Set(menus.flatMap((menu) => {
    if (menu.lovelace_card_ids?.length) return menu.lovelace_card_ids;
    return menu.lovelace_card_id ? [menu.lovelace_card_id] : [];
  }).map(String));
}
function moveCameraToPosition(order, entity, requestedPosition) {
  const next = [...order];
  const from = next.indexOf(entity);
  if (from < 0 || !Number.isFinite(requestedPosition)) return next;
  const to = Math.max(0, Math.min(next.length - 1, Math.trunc(requestedPosition)));
  if (from === to) return next;
  if (from < to) {
    for (let index = from; index < to; index += 1) next[index] = next[index + 1];
  } else {
    for (let index = from; index > to; index -= 1) next[index] = next[index - 1];
  }
  next[to] = entity;
  return next;
}
function moveCardToPosition(ids, cardId, requestedPosition) {
  const next = [...ids];
  const from = next.indexOf(cardId);
  if (from < 0 || !Number.isFinite(requestedPosition)) return next;
  const to = Math.max(0, Math.min(next.length - 1, Math.trunc(requestedPosition)));
  if (from === to) return next;
  const [card] = next.splice(from, 1);
  next.splice(to, 0, card);
  return next;
}
function normaliseMenuToggles(value) {
  const toggles = Array.isArray(value) ? value : [];
  const groups = { left: 0, right: 0 };
  return toggles.map((toggle, index) => {
    const placement = toggle?.placement === "right" ? "right" : "left";
    groups[placement] += 1;
    return {
      id: String(toggle?.id || `toggle-${index + 1}`),
      label: String(toggle?.label || `Toggle ${index + 1}`),
      on_label: String(toggle?.on_label || ""),
      off_label: String(toggle?.off_label || ""),
      icon: String(toggle?.icon || ""),
      icon_entity: String(toggle?.icon_entity || ""),
      icon_placement: toggle?.icon_placement === "center" || toggle?.icon_placement === "right" ? toggle.icon_placement : "left",
      state_entity: String(toggle?.state_entity || ""),
      placement,
      order: groups[placement],
      active_color: String(toggle?.active_color || "#13cde5"),
      on_service: String(toggle?.on_service || ""),
      on_service_data: String(toggle?.on_service_data || ""),
      off_service: String(toggle?.off_service || ""),
      off_service_data: String(toggle?.off_service_data || ""),
      sync_state: toggle?.sync_state !== false,
      type: toggle?.type === "automation" ? "automation" : "script",
      on_target: String(toggle?.on_target || ""),
      off_target: String(toggle?.off_target || ""),
      subtitle: String(toggle?.subtitle || ""),
      confirm: toggle?.confirm === true,
      off_long_press: toggle?.off_long_press === true,
      hide_unavailable: toggle?.hide_unavailable === true
    };
  });
}
function cardLayoutsFor(ids, existing) {
  return ids.reduce((layouts, id, index) => {
    const current = existing?.[id] || {};
    layouts[id] = {
      order: Math.max(1, Math.min(ids.length, Number(current.order) || index + 1)),
      width: Math.max(1, Math.min(3, Number(current.width) || 1)),
      height: Math.max(1, Math.min(2, Number(current.height) || 1))
    };
    return layouts;
  }, {});
}
function getMenuProfiles(config, cameras, lights, temperatures = []) {
  if (Array.isArray(config.menus)) {
    return config.menus.map((menu, index) => ({
      id: String(menu.id || `menu-${index + 1}`),
      label: String(menu.label || `Menu ${index + 1}`),
      // Old setups with no icon field keep their familiar default. A blank
      // icon field is intentional and must remain blank when the editor saves.
      icon: Object.prototype.hasOwnProperty.call(menu, "icon") ? String(menu.icon || "") : "mdi:view-dashboard",
      icon_entity: String(menu.icon_entity || ""),
      icon_placement: menu.icon_placement === "center" || menu.icon_placement === "right" ? menu.icon_placement : "left",
      cameras: Array.isArray(menu.cameras) ? menu.cameras : [],
      lights: Array.isArray(menu.lights) ? [...menu.lights].sort((a, b) => a === "light.office_lamp" ? -1 : b === "light.office_lamp" ? 1 : 0) : [],
      temperatures: Array.isArray(menu.temperatures) ? menu.temperatures : [],
      action: menu.action === "navigate" ? "navigate" : "view",
      destination: String(menu.destination || ""),
      source: "menu",
      lovelace_card_ids: Array.isArray(menu.lovelace_card_ids) ? menu.lovelace_card_ids.map(String) : menu.lovelace_card_id ? [String(menu.lovelace_card_id)] : [],
      lovelace_card_id: String(menu.lovelace_card_id || ""),
      lovelace_card_layouts: cardLayoutsFor(Array.isArray(menu.lovelace_card_ids) ? menu.lovelace_card_ids.map(String) : menu.lovelace_card_id ? [String(menu.lovelace_card_id)] : [], menu.lovelace_card_layouts),
      content_overflow: menu.content_overflow === "scroll" ? "scroll" : "fit",
      columns: Number(menu.columns) > 0 ? Math.max(1, Math.min(10, Number(menu.columns))) : void 0,
      // Scrollable content owns its height and therefore cannot also have a
      // fixed grid-row ceiling.  Keep the persisted model unambiguous.
      rows: Number(menu.rows) > 0 ? Math.max(1, Math.min(MAX_CONTENT_GRID_ROWS, Number(menu.rows))) : void 0,
      layout_mode: menu.layout_mode === "manual" ? "manual" : "auto",
      item_layouts: menu.item_layouts || {},
      canvas_order: Array.isArray(menu.canvas_order) ? menu.canvas_order.map(String) : void 0,
      canvas_layouts: menu.canvas_layouts || {}
    }));
  }
  const legacy = Array.isArray(config.menu) && config.menu.length ? config.menu : ["cameras"];
  return legacy.map((key, index) => ({
    id: key || `menu-${index + 1}`,
    label: key ? key[0].toUpperCase() + key.slice(1) : `Menu ${index + 1}`,
    icon: key === "cameras" ? "mdi:cctv" : key === "lights" ? "mdi:lightbulb" : "mdi:home",
    cameras: key === "cameras" ? config.included_cameras || cameras.map((camera) => camera.entityId) : [],
    lights: key === "lights" ? config.included_lights || lights.map((light) => light.entity_id) : [],
    temperatures: key === "temperature" ? config.included_temperatures || temperatures.map((sensor) => sensor.entity_id) : [],
    canvas_order: void 0,
    canvas_layouts: {},
    action: "view",
    destination: ""
  }));
}

// src/editor/preview-dialogs.ts
function bindPreviewDialogs(root, runtimeHost, state) {
  const { cameras, runtimeCameras, mountRuntimePreview, openBuilderDialog } = state;
  if (!runtimeHost.dataset.builderCanvasSettings) {
    runtimeHost.dataset.builderCanvasSettings = "1";
    runtimeHost.addEventListener("echo-builder-canvas-settings", (event) => {
      const { id = "", kind = "" } = event.detail || {};
      if (!id) return;
      if (kind === "camera") {
        runtimeHost.dispatchEvent(new CustomEvent("echo-builder-camera-action", { detail: { action: "settings", entity: String(id).slice(7) } }));
        return;
      }
      const currentMenu = state.getCurrentConfig().menus.find((entry) => entry.id === state.selectedMenuId);
      if (!currentMenu) return;
      root.querySelector(".canvas-tile-settings-modal")?.remove();
      const entity = String(id).replace(/^[^:]+:/, "");
      const initial = currentMenu.canvas_layouts?.[id] || currentMenu.item_layouts?.[entity] || currentMenu.lovelace_card_layouts?.[entity] || {};
      const modal = document.createElement("div");
      modal.className = "camera-settings-modal canvas-tile-settings-modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.innerHTML = `<section class="camera-settings-dialog"><header><h3>${escapeHtml(entity)} tile settings</h3><button type="button" class="camera-settings-close" aria-label="Close tile settings">\xD7</button></header><div class="row"><label>Tile width <select data-canvas-width>${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${n === (Number(initial.width) || 1) ? "selected" : ""}>${n} wide</option>`).join("")}</select></label><label>Tile height <select data-canvas-height>${tileHeightOptions(initial.height)}</select></label></div><button type="button" class="danger-action" data-canvas-remove>Remove from this menu</button></section>`;
      root.append(modal);
      const close = () => modal.remove();
      modal.querySelector(".camera-settings-close")?.addEventListener("click", close);
      modal.addEventListener("click", (click) => {
        if (click.target === modal) close();
      });
      const save = () => {
        const width = Number(modal.querySelector("[data-canvas-width]")?.value) || 1;
        const height = Number(modal.querySelector("[data-canvas-height]")?.value) || 1;
        const layouts = { ...currentMenu.canvas_layouts || {}, [id]: { ...currentMenu.canvas_layouts?.[id] || {}, width, height } };
        state.emit({ menus: state.getCurrentConfig().menus.map((entry) => entry.id === currentMenu.id ? { ...entry, canvas_layouts: layouts } : entry) }, true);
      };
      modal.querySelectorAll("select").forEach((select) => select.addEventListener("change", () => {
        save();
        close();
      }));
      modal.querySelector("[data-canvas-remove]")?.addEventListener("click", async () => {
        if (await openBuilderDialog({ title: `Remove \u201C${entity}\u201D from this menu?`, message: "This removes the selected tile from this Dash menu. It does not delete the Home Assistant entity or saved card.", kind: "confirm", confirmLabel: "Remove tile" }) !== true) return;
        const cleanId = String(id);
        const entityId = cleanId.replace(/^[^:]+:/, "");
        const menus = state.getCurrentConfig().menus.map((entry) => {
          if (entry.id !== currentMenu.id) return entry;
          const next = { ...entry, cameras: (entry.cameras || []).filter((value) => value !== entityId), lights: (entry.lights || []).filter((value) => value !== entityId), temperatures: (entry.temperatures || []).filter((value) => value !== entityId), lovelace_card_ids: (entry.lovelace_card_ids || []).filter((value) => value !== entityId), canvas_order: (entry.canvas_order || []).filter((value) => value !== cleanId) };
          const layouts = { ...next.canvas_layouts || {} };
          delete layouts[cleanId];
          next.canvas_layouts = layouts;
          return next;
        });
        close();
        state.emit({ menus }, true);
      });
    });
  }
  runtimeHost.querySelector(".preview-camera-overlay")?.remove();
  if (runtimeCameras.length && !runtimeHost.dataset.builderCameraActions) {
    runtimeHost.dataset.builderCameraActions = "1";
    runtimeHost.addEventListener("echo-builder-camera-action", (event) => {
      const detail = event.detail || {};
      const entity = String(detail.entity || "");
      const action = String(detail.action || "");
      if (!entity) return;
      if (action === "settings") {
        const exact = `${state.selectedMenuId}::${entity}`;
        const details = root.querySelector(`details[data-camera-appearance="${CSS.escape(exact)}"]`) || root.querySelector(`details[data-camera-appearance$="::${CSS.escape(entity)}"]`);
        if (details) {
          const camera = cameras.find((item) => item.entityId === entity);
          const settingsRow = details.querySelector(".camera-settings-row");
          if (settingsRow && !settingsRow.querySelector("[data-camera-tile-width]")) {
            const widthLabel = document.createElement("label");
            widthLabel.textContent = "Tile width";
            const width = document.createElement("select");
            width.dataset.cameraTileWidth = entity;
            [1, 2, 3].forEach((value) => {
              const option = document.createElement("option");
              option.value = String(value);
              option.textContent = `${value} ${value === 1 ? "box" : "boxes"}`;
              option.selected = Math.max(1, Math.min(3, Number(state.getCurrentConfig().menus.find((menu) => menu.id === state.selectedMenuId)?.canvas_layouts?.[`camera:${entity}`]?.width) || Number(state.config.camera_spans?.[entity]) || 1)) === value;
              width.append(option);
            });
            width.addEventListener("change", () => {
              const spans = { ...state.config.camera_spans || {} };
              spans[entity] = Math.max(1, Math.min(3, Number(width.value) || 1));
              const menus = state.getCurrentConfig().menus.map((menu) => menu.id === state.selectedMenuId ? { ...menu, canvas_layouts: { ...menu.canvas_layouts || {}, [`camera:${entity}`]: { ...menu.canvas_layouts?.[`camera:${entity}`] || {}, width: spans[entity], height: Number(menu.canvas_layouts?.[`camera:${entity}`]?.height) || Number(state.config.camera_heights?.[entity]) || 1 } } } : menu);
              state.emit({ camera_spans: spans, menus }, false);
              refreshPreview();
            });
            settingsRow.append(widthLabel);
            widthLabel.append(width);
            const heightLabel = document.createElement("label");
            heightLabel.textContent = "Tile height";
            const height2 = document.createElement("select");
            height2.dataset.cameraTileHeight = entity;
            height2.addEventListener("change", () => {
              const id = `camera:${entity}`;
              const tile = runtimeHost.querySelector("echo-menu-canvas")?.shadowRoot?.querySelector(`[data-canvas-item="${CSS.escape(id)}"]`);
              runtimeHost.dispatchEvent(new CustomEvent("echo-builder-canvas-resize", {
                detail: { id, width: Number(tile?.dataset.canvasWidth) || Number(width.value) || 1, height: tileRowSpan(height2.value) }
              }));
            });
            settingsRow.append(heightLabel);
            heightLabel.append(height2);
          }
          const refreshPreview = () => {
            const current = state.getCurrentConfig().menus.find((menu) => menu.id === state.selectedMenuId);
            if (current) void mountRuntimePreview(current);
          };
          const height = details.querySelector("[data-camera-tile-height]");
          const currentMenu = state.getCurrentConfig().menus.find((menu) => menu.id === state.selectedMenuId);
          if (height) height.innerHTML = tileHeightOptions(currentMenu?.canvas_layouts?.[`camera:${entity}`]?.height ?? state.config.camera_heights?.[entity]);
          if (!details.querySelector("[data-camera-zoom]")) {
            const zoomLabel = document.createElement("label");
            zoomLabel.textContent = "Image zoom (%)";
            const zoom = document.createElement("input");
            zoom.type = "number";
            zoom.inputMode = "numeric";
            zoom.min = "100";
            zoom.max = "300";
            zoom.step = "1";
            zoom.value = String(Math.max(100, Math.min(300, Number(state.config.camera_overlays?.[entity]?.zoom || 100))));
            zoom.dataset.cameraZoom = entity;
            const applyZoom = () => {
              const next = { ...state.config.camera_overlays || {} };
              const value = Math.max(100, Math.min(300, Number(zoom.value) || 100));
              zoom.value = String(value);
              next[entity] = { ...next[entity] || {}, zoom: value };
              state.emit({ camera_overlays: next }, false);
              void refreshPreview();
            };
            zoom.addEventListener("input", applyZoom);
            zoom.addEventListener("change", applyZoom);
            details.querySelector(".camera-settings-row")?.append(zoomLabel);
            zoomLabel.append(zoom);
          }
          if (!details.querySelector("[data-camera-offset-x]")) {
            const makeOffset = (axis) => {
              const label = document.createElement("label");
              label.className = "camera-offset-field";
              const heading2 = document.createElement("span");
              heading2.textContent = `Offset ${axis.toUpperCase()}`;
              const reset = document.createElement("button");
              reset.type = "button";
              reset.className = "camera-offset-reset";
              reset.textContent = "Reset";
              reset.setAttribute("aria-label", `Reset offset ${axis.toUpperCase()}`);
              label.append(heading2, reset);
              const input = document.createElement("input");
              input.type = "number";
              input.inputMode = "numeric";
              input.min = "-100";
              input.max = "100";
              input.step = "1";
              input.dataset[axis === "x" ? "cameraOffsetX" : "cameraOffsetY"] = entity;
              input.setAttribute("aria-label", `Move frame ${axis === "x" ? "horizontally" : "vertically"}`);
              input.value = String(Math.max(-100, Math.min(100, Number(state.config.camera_overlays?.[entity]?.[`offset_${axis}`] || 0))));
              const applyOffset = () => {
                const next = { ...state.config.camera_overlays || {} };
                const offset = Math.max(-100, Math.min(100, Number(input.value) || 0));
                input.value = String(offset);
                next[entity] = { ...next[entity] || {}, [`offset_${axis}`]: offset };
                state.emit({ camera_overlays: next }, false);
                void refreshPreview();
              };
              input.addEventListener("input", applyOffset);
              input.addEventListener("change", applyOffset);
              reset.addEventListener("click", () => {
                input.value = "0";
                input.dispatchEvent(new Event("change", { bubbles: true }));
              });
              settingsRow?.append(label);
              label.append(input);
            };
            makeOffset("x");
            makeOffset("y");
          }
          root.querySelector(".camera-settings-modal")?.remove();
          const placeholder = document.createComment("camera-settings-placeholder");
          details.parentNode?.insertBefore(placeholder, details);
          const modal = document.createElement("div");
          modal.className = "camera-settings-modal";
          modal.setAttribute("role", "dialog");
          modal.setAttribute("aria-modal", "true");
          const dialog = document.createElement("section");
          dialog.className = "camera-settings-dialog";
          const heading = document.createElement("header");
          heading.innerHTML = `<h3>${escapeHtml(cameras.find((camera2) => camera2.entityId === entity)?.label || entity)} settings</h3><div class="camera-settings-heading-actions"><button type="button" class="primary-action" data-camera-settings-save>Save settings</button><button type="button" class="danger-action" data-remove-camera-from-menu>Remove from this menu</button><button type="button" class="camera-settings-close" aria-label="Close camera settings">\xD7</button></div>`;
          dialog.append(heading, details);
          modal.append(dialog);
          root.append(modal);
          details.open = true;
          const close = () => {
            placeholder.parentNode?.insertBefore(details, placeholder.nextSibling);
            placeholder.remove();
            modal.remove();
          };
          heading.querySelector(".camera-settings-close")?.addEventListener("click", close);
          heading.querySelector("[data-camera-settings-save]")?.addEventListener("click", close);
          heading.querySelector("[data-remove-camera-from-menu]")?.addEventListener("click", async () => {
            if (await openBuilderDialog({ title: `Remove \u201C${entity}\u201D from this menu?`, message: "This removes the camera tile from the selected menu. It does not delete the Home Assistant camera.", kind: "confirm", confirmLabel: "Remove camera" }) !== true) return;
            const menus = state.getCurrentConfig().menus.map((menu) => menu.id === state.selectedMenuId ? { ...menu, cameras: (menu.cameras || []).filter((value) => value !== entity), canvas_order: (menu.canvas_order || []).filter((value) => value !== `camera:${entity}`), canvas_layouts: Object.fromEntries(Object.entries(menu.canvas_layouts || {}).filter(([key]) => key !== `camera:${entity}`)) } : menu);
            close();
            state.emit({ menus }, true);
          });
          modal.addEventListener("click", (click) => {
            if (click.target === modal) close();
          });
        }
        return;
      }
    });
  }
}

// src/editor/preview-frame.ts
var PREVIEW_WIDTH = 1280;
var PREVIEW_CONTENT_HEIGHT = 728;
var PREVIEW_PRESETS = {
  all: { label: "All Devices", width: 1280, contentHeight: 728, screenClass: "preview-all-devices" },
  show8: { label: "Show 8", width: 1280, contentHeight: 728, screenClass: "preview-show8" },
  show5: { label: "Show 5", width: 960, contentHeight: 408, screenClass: "preview-show5" }
};
function previewFrame({
  isSaving,
  getConfig,
  getHass,
  getPreset,
  orderedMenuCameras,
  cameras,
  cardLibrary,
  menuProfiles,
  selectedProfileId,
  header
}) {
  const { menuStatuses, menuToggles } = header;
  const requiredRowsForMenu = (menu) => {
    if (!menu || menu.action === "navigate") return 0;
    const ids = orderedMenuCameras(menu).filter((id) => cameras.some((camera) => camera.entityId === id));
    if (!ids.length) return 0;
    const positions = getConfig().camera_positions || {};
    const positioned = ids.filter((id) => positions[id] && Number(positions[id].row) > 0);
    const positionedRows = positioned.length ? Math.max(...positioned.map((id) => Math.max(1, Number(positions[id].row) || 1) + tileRowSpan(getConfig().camera_heights?.[id]) - 1)) : 0;
    const layout = cameraWallLayout(ids.map((id) => ({ span: Number(getConfig().camera_spans?.[id]) || 1, height: Number(getConfig().camera_heights?.[id]) || 1 })), PREVIEW_WIDTH, PREVIEW_CONTENT_HEIGHT, Number(menu.columns) || 0, Number(getConfig().min_tile_width || 180), Boolean((menu.lights || []).length || (menu.temperatures || []).length));
    return Math.max(positionedRows, layout?.rows || 0);
  };
  const menuPreviewMarkup = (menu) => {
    const selectedCameras = orderedMenuCameras(menu).filter((id) => cameras.some((camera) => camera.entityId === id));
    let tiles = menu?.action === "navigate" ? [{ label: "Opens another dashboard", span: 2, kind: "navigation" }] : [
      ...(menu?.lights || []).map((id) => ({ entity: id, label: String(getHass()?.states[id]?.attributes?.friendly_name || id), span: 1, kind: "light" })),
      ...(menu?.temperatures || []).map((id) => ({ entity: id, label: String(getHass()?.states[id]?.attributes?.friendly_name || id), span: 1, kind: "temperature" })),
      ...selectedCameras.map((id) => ({ entity: id, label: cameras.find((camera) => camera.entityId === id)?.label || id, image: String(getHass()?.states[id]?.attributes?.entity_picture || ""), span: Math.max(1, Math.min(3, Number(getConfig().camera_spans?.[id]) || 1)), kind: "camera" })),
      ...(menu?.lovelace_card_ids || []).map((id) => ({ entity: id, label: cardLibrary.find((card) => card.id === id)?.name || id, span: Math.max(1, Number(menu?.lovelace_card_layouts?.[id]?.width) || 1), kind: "card" }))
    ];
    if (menu && menu.action !== "navigate" && Array.isArray(menu.canvas_order) && menu.canvas_order.length) {
      const order = menu.canvas_order.map(String);
      tiles = [...tiles].sort((a, b) => {
        const key = (item) => item.kind === "camera" ? `camera:${item.entity}` : item.kind === "light" ? `light:${item.entity}` : item.kind === "temperature" ? `sensor:${item.entity}` : `card:${item.entity || item.label}`;
        return (order.indexOf(key(a)) < 0 ? 9999 : order.indexOf(key(a))) - (order.indexOf(key(b)) < 0 ? 9999 : order.indexOf(key(b)));
      });
    }
    const previewPreset = PREVIEW_PRESETS[getPreset()] || PREVIEW_PRESETS.all;
    const previewWidth = previewPreset.width, previewHeight = previewPreset.contentHeight;
    const compact = Boolean((menu?.lights || []).length || (menu?.temperatures || []).length);
    const minWidth = Number(getConfig().min_tile_width || 180);
    const requestedColumns = Number(menu?.columns) > 0 ? Math.max(1, Math.min(10, Number(menu?.columns))) : 0;
    const previewColumnValues = Array.from({ length: 10 }, (_, i) => i + 1);
    const requestedRows = Number(menu?.rows) > 0 ? Math.max(1, Math.min(MAX_CONTENT_GRID_ROWS, Number(menu?.rows))) : 0;
    const manualUnavailable = typeof window !== "undefined" && (window.innerWidth <= 601 || document.documentElement.clientWidth <= 601 || window.matchMedia?.("(max-width: 600px)").matches === true);
    const manualOptionLabel = manualUnavailable ? "Manual placement (desktop only)" : "Manual placement";
    const layoutMode = menuTileLayoutMode(menu);
    const best = cameraWallLayout(tiles, previewWidth, compact ? Math.min(previewHeight, 190) : previewHeight, requestedColumns, minWidth, compact) || { columns: 1, rowHeight: previewHeight, spans: tiles.map(() => 1), rows: 1 };
    best.spans = tiles.map((tile, index) => tile.kind === "camera" ? Math.max(1, Math.min(3, Number(tile.span) || 1)) : best.spans[index] || 1);
    const leftControls = [...menuStatuses.filter((item) => item.placement !== "right"), ...menuToggles.filter((item) => item.placement !== "right")].sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    const rightControls = [...menuToggles.filter((item) => item.placement === "right"), ...menuStatuses.filter((item) => item.placement === "right")].sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    const controls = (items) => items.map((item) => `<span class="preview-control">${escapeHtml(item.label || (item.type === "time" ? "Time" : "Status"))}</span>`).join("") || `<span class="preview-control">\u2014</span>`;
    const tileMarkup = tiles.map((tile, index) => {
      const fit = tile.kind === "camera" ? getConfig().camera_overlays?.[tile.entity || ""]?.fit || "adaptive" : "contain";
      const tileHeight = tile.kind === "camera" ? Math.max(1, Math.min(3, Number(getConfig().camera_heights?.[tile.entity || ""]) || 1)) : 1;
      const showName = tile.kind !== "camera" || getConfig().camera_overlays?.[tile.entity || ""]?.show !== false;
      return `<span data-camera-tile="${escapeHtml(tile.kind === "camera" ? tile.entity || "" : "")}" style="grid-column:span ${best.spans[index] || 1};grid-row:span ${tileHeight}" class="preview-tile-${tile.kind} fit-${fit}">${tile.kind === "camera" && tile.image ? `<img src="${escapeHtml(tile.image)}" alt="">` : ""}${showName ? `<b>${escapeHtml(tile.label)}</b>` : ""}${tile.kind === "camera" ? `<span class="preview-tile-actions"><button type="button" data-camera-settings="${escapeHtml(tile.entity || "")}" aria-label="Open ${escapeHtml(tile.label)} camera settings">\u2699</button></span><span class="preview-tile-resize" data-camera-resize="${escapeHtml(tile.entity || "")}" aria-label="Resize ${escapeHtml(tile.label)}"></span>` : ""}</span>`;
    }).join("");
    const renderedTileHeight = Math.floor(best.rowHeight * 0.625);
    const previewRows = requestedRows || best.rows || 0;
    const requiredRows = requiredRowsForMenu(menu);
    const rowWarning = menu?.content_overflow !== "scroll" && requestedRows > 0 && requiredRows > requestedRows ? `Current tile arrangement needs ${requiredRows} rows. Setting ${requestedRows} rows will compress/reflow the tiles to fit the menu height.` : "";
    const screenMode = `${previewRows ? " rows-fixed" : ""}${menu?.content_overflow === "scroll" ? "" : " fit-area"}`;
    return `<div class="preview-layout-settings" data-preview-settings="${escapeHtml(menu?.id || "")}"><label>Preview device <select data-preview-device-preset aria-label="Preview device"><option value="all" ${getPreset() === "all" ? "selected" : ""}>All Devices</option><option value="show8" ${getPreset() === "show8" ? "selected" : ""}>Show 8</option><option value="show5" ${getPreset() === "show5" ? "selected" : ""}>Show 5</option></select></label><label>Content below menu <select data-preview-content-overflow><option value="fit" ${menu?.content_overflow === "scroll" ? "" : "selected"}>Fit to remaining area</option><option value="scroll" ${menu?.content_overflow === "scroll" ? "selected" : ""}>Scrollable below menu</option></select></label><label>Grid columns <select data-preview-columns><option value="" ${!requestedColumns ? "selected" : ""}>Automatic</option>${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${requestedColumns === n ? "selected" : ""}>${n} ${n === 1 ? "column" : "columns"}</option>`).join("")}</select></label><label>Grid rows <select data-preview-rows><option value="" ${!requestedRows ? "selected" : ""}>Automatic</option>${Array.from({ length: MAX_CONTENT_GRID_ROWS }, (_, i) => i + 1).map((n) => `<option value="${n}" ${requestedRows === n ? "selected" : ""}>${n} ${n === 1 ? "row" : "rows"}</option>`).join("")}</select></label><label>Tile layout <select data-preview-layout-mode><option value="auto" ${layoutMode === "auto" ? "selected" : ""}>Auto arrange</option><option value="manual" ${layoutMode === "manual" ? "selected" : ""} ${manualUnavailable ? "disabled" : ""}>${manualOptionLabel}</option></select></label><button type="button" class="secondary-action preview-reset-layout" data-preview-reset-layout>Reset arrangement</button><button type="button" data-preview-save-draft class="primary-action" ${selectedProfileId && !isSaving() ? "" : "disabled"}>Save Draft</button><div class="preview-save-feedback" data-preview-save-status role="status"></div>${rowWarning ? `<div class="preview-row-warning" role="alert">\u26A0 ${escapeHtml(rowWarning)}</div>` : ""}</div><div class="echo-preview-screen${screenMode} ${previewPreset.screenClass}" data-preview-preset="${getPreset()}" data-virtual-tile-height="${Math.floor(best.rowHeight)}" data-preview-row-count="${previewRows}"><div class="echo-preview-nav"><div class="preview-control-group left">${controls(leftControls)}</div><div class="echo-preview-menu-buttons">${menuProfiles.map((item) => `<span class="${item.id === menu?.id ? "active" : ""}">${escapeHtml(item.label)}</span>`).join("")}</div><div class="preview-control-group right">${controls(rightControls)}</div></div><div class="echo-preview-content"><div class="echo-preview-tiles preview-cols-${best.columns}" style="--preview-tile-height:${renderedTileHeight}px;--preview-rows:${previewRows || "auto"};grid-template-columns:repeat(${best.columns},minmax(0,1fr))">${tileMarkup || `<span>No content selected</span>`}</div></div></div>`;
  };
  const includedItemsMarkup = (menu) => {
    const ids = orderedMenuCameras(menu).concat(menu?.lights || [], menu?.temperatures || [], menu?.lovelace_card_ids || []);
    const labelFor = (id) => cardLibrary.find((card) => card.id === id)?.name || cameras.find((camera) => camera.entityId === id)?.label || String(getHass()?.states[id]?.attributes?.friendly_name || id);
    return `<div class="included-items-panel"><div class="panel-heading"><div><span class="eyebrow">CONTENT</span><h4>Included items <em>${ids.length}</em></h4></div></div>${ids.length ? `<ol>${ids.slice(0, 12).map((id, index) => `<li><span class="item-order">${index + 1}</span><strong>${escapeHtml(labelFor(id))}</strong><small>${id.startsWith("camera.") ? cameras.some((camera) => camera.entityId === id) ? "Camera" : "Unavailable camera" : id.startsWith("light.") ? "Light" : id.startsWith("sensor.") ? "Sensor" : "Card"}</small></li>`).join("")}</ol>${ids.length > 12 ? `<div class="hint">+${ids.length - 12} more items</div>` : ""}` : `<p class="hint">Choose content for this menu in the editor above.</p>`}</div>`;
  };
  return { requiredRowsForMenu, menuPreviewMarkup, includedItemsMarkup };
}
function extendPreviewColumnOptions(scope) {
  scope?.querySelectorAll("[data-preview-columns]").forEach((select) => {
    for (let column = 7; column <= 10; column += 1) {
      if (!select.querySelector(`option[value="${column}"]`)) select.insertAdjacentHTML("beforeend", `<option value="${column}">${column} columns</option>`);
    }
  });
}
function preparePreviewRows(root, menuProfiles, requiredRowsForMenu) {
  root.querySelectorAll("[data-preview-settings]").forEach((settings) => {
    const overflow = settings.querySelector("[data-preview-content-overflow]")?.value;
    const rows = settings.querySelector("[data-preview-rows]");
    const previewMenu = menuProfiles.find((item) => item.id === settings.dataset.previewSettings);
    const requiredRows = requiredRowsForMenu(previewMenu);
    if (rows && requiredRows > 6 && !rows.querySelector(`option[value="${requiredRows}"]`)) {
      for (let row = 7; row <= requiredRows; row += 1) rows.append(new Option(`${row} rows`, String(row)));
    }
    if (rows && overflow === "scroll") {
      rows.disabled = false;
      settings.querySelector("[data-scroll-rows-hint]")?.remove();
    }
  });
}
function appendPreviewSettingsStyle(root, previewPanel) {
  const previewSettingsStyle = document.createElement("style");
  previewSettingsStyle.textContent = `
      .phone-preview-tile-settings { display:none }
      @media (max-width:601px) {
        .phone-preview-tile-settings { display:block; margin:12px 0 }
        .phone-preview-tile-settings > summary { display:flex; align-items:center; min-height:44px; cursor:pointer }
        .phone-preview-tile-settings > summary::after { content:"+"; margin-left:auto }
        .phone-preview-tile-settings[open] > summary::after { content:"\u2212" }
        .phone-preview-tile-settings button {
          display:block; inline-size:100%; min-height:44px; margin-bottom:4px;
          text-align:start; white-space:normal; overflow-wrap:anywhere
        }
        .camera-settings-modal label:has(:is([data-camera-tile-width], [data-camera-tile-height], [data-canvas-width], [data-canvas-height])),
        .canvas-tile-settings-modal .row:has([data-canvas-move]),
        .canvas-tile-settings-modal .row:has([data-canvas-width]) { display:none }
      }
    `;
  if (previewPanel) root.append(previewSettingsStyle);
}

// src/editor/live-preview.ts
function createLivePreview(context) {
  const {
    owner,
    root,
    menuSection,
    selectedMenu,
    cameras,
    menuProfiles,
    lights,
    temperatures,
    cardLibrary,
    headerControls,
    openBuilderDialog,
    orderedMenuCameras,
    resolveLovelaceCards: resolveLovelaceCards2
  } = context;
  let previewGeneration = 0;
  const mountRuntimePreview = async (menu) => {
    const generation = ++previewGeneration;
    const runtimePreview = menuSection?.querySelector("[data-menu-preview]");
    const runtimeHost = runtimePreview?.querySelector(".echo-preview-content");
    const runtimeScreen = runtimePreview?.querySelector(".echo-preview-screen");
    runtimePreview?.querySelector(".phone-preview-tile-settings")?.remove();
    const runtimeCameras = orderedMenuCameras(menu).map((id) => {
      const camera = cameras.find((item) => item.entityId === id);
      return camera ? { entity: camera.entityId, label: camera.label, span: owner.config.camera_spans?.[id], height: owner.config.camera_heights?.[id], position: owner.config.camera_positions?.[id], fit: owner.config.camera_overlays?.[id]?.fit || "adaptive", zoom: owner.config.camera_overlays?.[id]?.zoom || 100, name_overlay: owner.config.camera_overlays?.[id], refresh_interval: owner.config.camera_refresh_intervals?.[id] || owner.config.camera_refresh_interval || 3e3, detections: owner.config.camera_detections?.[id] || [] } : null;
    }).filter(Boolean);
    const runtimeRows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(menu?.rows) || Number(runtimePreview?.querySelector("[data-preview-rows]")?.value) || 0));
    if (!runtimeHost || !runtimeScreen) return;
    runtimeScreen.classList.toggle("rows-fixed", runtimeRows > 0);
    runtimeScreen.classList.toggle("fit-area", menu?.content_overflow !== "scroll");
    runtimeScreen.dataset.previewRowCount = String(runtimeRows);
    runtimeScreen.querySelector(".echo-preview-tiles")?.style.setProperty("--preview-rows", String(runtimeRows || "auto"));
    runtimeHost.style.width = "100%";
    runtimeHost.style.minWidth = "0";
    runtimeHost.style.alignSelf = "stretch";
    const previewScrollable = menu?.content_overflow === "scroll";
    runtimeHost.classList.toggle("preview-scrollable", previewScrollable);
    runtimeHost.classList.toggle("preview-fit", !previewScrollable);
    runtimeHost.style.overflow = previewScrollable ? "auto" : "visible";
    runtimeHost.style.overflowY = previewScrollable ? "auto" : "visible";
    runtimeHost.style.overflowX = previewScrollable ? "auto" : "visible";
    runtimeScreen.style.overflow = previewScrollable ? "hidden" : "visible";
    runtimeHost.querySelector(".echo-preview-tiles")?.style.setProperty("display", "none");
    runtimeScreen.querySelectorAll("echo-menu").forEach((node) => node.remove());
    runtimeHost.querySelectorAll(".runtime-preview-content, echo-light-controls, echo-temperature-readings, echo-card-layout, echo-menu-content, echo-menu").forEach((node) => node.remove());
    const runtimeMenu = document.createElement("echo-menu");
    runtimeMenu.className = "runtime-preview-menu";
    runtimeMenu.inert = true;
    runtimeMenu.style.pointerEvents = "none";
    const menuItems = menuProfiles.map((item) => ({ path: item.id, label: item.label, icon: item.icon, icon_entity: item.icon_entity, icon_placement: item.icon_placement, action: item.action, destination: item.destination }));
    const menuToggles = (Array.isArray(owner.config.menu_toggles) ? owner.config.menu_toggles : []).filter((toggle) => String(toggle?.state_entity || "").trim()).map((toggle, index) => ({ id: String(toggle.id || `toggle-${index + 1}`), label: String(toggle.label || `Toggle ${index + 1}`), on_label: String(toggle.on_label || ""), off_label: String(toggle.off_label || ""), icon: String(toggle.icon || ""), icon_entity: String(toggle.icon_entity || ""), icon_placement: toggle.icon_placement === "center" || toggle.icon_placement === "right" ? toggle.icon_placement : "left", state_entity: String(toggle.state_entity), placement: toggle.placement === "right" ? "right" : "left", order: Math.max(1, Number(toggle.order) || index + 1), active_color: String(toggle.active_color || ""), type: toggle.type === "automation" ? "automation" : "script", on_target: String(toggle.on_target || ""), off_target: String(toggle.off_target || ""), subtitle: String(toggle.subtitle || ""), confirm: toggle.confirm === true, off_long_press: toggle.off_long_press === true, hide_unavailable: toggle.hide_unavailable === true, sync_state: toggle.sync_state !== false }));
    const menuStatuses = (Array.isArray(owner.config.menu_statuses) ? owner.config.menu_statuses : []).map((status, index) => ({ id: String(status.id || `status-${index + 1}`), label: String(status.label || ""), icon: String(status.icon || ""), icon_entity: String(status.icon_entity || ""), type: status.type === "time" ? "time" : "entity", sensor_kind: status.sensor_kind === "temperature" ? "temperature" : status.sensor_kind === "sensor" ? "sensor" : void 0, time_format: status.time_format === "24" ? "24" : "12", entity: String(status.entity || ""), placement: status.placement === "right" ? "right" : "left", alignment: status.alignment === "center" || status.alignment === "right" ? status.alignment : "left", order: Math.max(1, Number(status.order) || index + 1), action: status.action === "navigate" ? "navigate" : status.action === "service" ? "service" : "none", destination: localDashboardPath(status.destination), service: String(status.service || "") }));
    menuStatuses.forEach((status, index) => {
      const raw = Array.isArray(owner.config.menu_statuses) ? owner.config.menu_statuses[index] : void 0;
      if (raw?.type === "call") Object.assign(status, { type: "call", call_device: String(raw.call_device || ""), call_type: raw.call_type === "video" ? "video" : "voice" });
    });
    runtimeMenu.setConfig?.({ items: menuItems, toggles: menuToggles, statuses: menuStatuses, stats_layout: owner.config.menu_bar_layout, call_source: owner.config.echo_target, active_path: menu?.id });
    runtimeMenu.hass = owner._hass;
    const fallbackNav = runtimeScreen.querySelector(".echo-preview-nav");
    if (fallbackNav) fallbackNav.remove();
    runtimeScreen.insertBefore(runtimeMenu, runtimeHost);
    let canvasConfig;
    const runtimeLights = (menu?.lights || []).map((id) => lights.find((item) => String(item.entity_id) === String(id))).filter(Boolean).map((item) => ({ entity: String(item.entity_id), label: String(item.attributes?.friendly_name || item.entity_id) }));
    const runtimeTemperatures = (menu?.temperatures || []).map((id) => temperatures.find((item) => String(item.entity_id) === String(id))).filter(Boolean).map((item) => ({ entity: String(item.entity_id), label: String(item.attributes?.friendly_name || item.entity_id) }));
    let resolvedCards = {};
    if (menu && Array.isArray(menu.lovelace_card_ids) && menu.lovelace_card_ids.length) {
      try {
        resolvedCards = await resolveLovelaceCards2((message) => owner.callWS(message), owner.config, [menu]);
      } catch (error) {
        const message = document.createElement("div");
        message.className = "preview-note";
        message.textContent = `Custom cards unavailable: ${String(error).replace(/^Error:\s*/, "")}`;
        runtimeContentPlaceholder(runtimeHost, message);
      }
      if (generation !== previewGeneration) return;
    }
    if (menu && menu.action !== "navigate" && customElements.get("echo-menu-canvas")) {
      const canvasItems = [];
      runtimeLights.forEach((light) => canvasItems.push({ id: `light:${light.entity}`, kind: "light", light, width: 1, height: 1 }));
      runtimeTemperatures.forEach((sensor) => canvasItems.push({ id: `sensor:${sensor.entity}`, kind: "temperature", sensor, width: 1, height: 1 }));
      runtimeCameras.forEach((camera) => canvasItems.push({ id: `camera:${camera.entity}`, kind: "camera", camera, width: Number(owner.config.camera_spans?.[camera.entity]) || 1, height: Number(owner.config.camera_heights?.[camera.entity]) || 1 }));
      Object.entries(resolvedCards).forEach(([id, config]) => {
        const layout = menu?.lovelace_card_layouts?.[id] || {};
        canvasItems.push({ id: `card:${id}`, kind: "card", card: { id, config, width: Number(layout.width) || 1, height: Number(layout.height) || 1 }, width: Number(layout.width) || 1, height: Number(layout.height) || 1 });
      });
      const byId = new Map(canvasItems.map((item) => [item.id, item]));
      const savedOrder = Array.isArray(menu.canvas_order) ? menu.canvas_order : [];
      const defaultOrder = canvasItems.map((item) => item.id);
      const order = [...savedOrder.filter((id) => byId.has(id)), ...defaultOrder.filter((id) => !savedOrder.includes(id))];
      const requestedCanvasColumns = Math.max(0, Math.min(10, Number(menu.columns) || 0));
      const canvasColumns = requestedCanvasColumns || cameraWallLayout(runtimeCameras.map((camera) => ({ span: Number(owner.config.camera_spans?.[camera.entity]) || 1, height: Number(owner.config.camera_heights?.[camera.entity]) || 1 })), PREVIEW_WIDTH, PREVIEW_CONTENT_HEIGHT, 0, Number(owner.config.min_tile_width || 180), Boolean(runtimeLights.length || runtimeTemperatures.length))?.columns || 3;
      const orderedItems = order.map((id) => {
        const item = byId.get(id);
        return item ? { ...item, layout: menu.canvas_layouts?.[id] || { width: item.width, height: item.height } } : null;
      }).filter(Boolean);
      canvasConfig = { items: orderedItems, columns: canvasColumns, rows: runtimeRows, layout_mode: menuTileLayoutMode(menu), builder_controls: true, content_overflow: previewScrollable ? "scroll" : "fit", detection_types: owner.config.detection_types || [] };
    }
    const runtimeContent = document.createElement("div");
    runtimeContent.className = "runtime-preview-content";
    Object.assign(runtimeContent.style, {
      display: "flex",
      flexDirection: "column",
      minHeight: "0",
      height: previewScrollable ? "auto" : "100%",
      flex: previewScrollable ? "0 0 auto" : "1 1 auto",
      overflow: previewScrollable ? "visible" : "hidden"
    });
    runtimeHost.append(runtimeContent);
    if (canvasConfig) {
      const card = document.createElement("echo-menu-canvas");
      if (!previewScrollable) {
        card.setAttribute("data-fit-preview", "");
        card.style.flex = "1 1 auto";
      }
      card.setConfig(canvasConfig);
      card.hass = owner._hass;
      runtimeContent.append(card);
      if (canvasConfig.items.length) {
        const settings = document.createElement("details");
        settings.className = "phone-preview-tile-settings";
        const summary = document.createElement("summary");
        summary.textContent = "Tile settings";
        settings.append(summary);
        for (const item of canvasConfig.items) {
          const label = String(item.camera?.label || item.light?.label || item.sensor?.label || cardLibrary.find((entry) => entry.id === item.card?.id)?.name || item.id);
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.setAttribute("aria-label", `Open ${label} settings`);
          button.addEventListener("click", () => runtimeHost.dispatchEvent(new CustomEvent(
            "echo-builder-canvas-settings",
            { detail: { id: item.id, kind: item.kind } }
          )));
          settings.append(button);
        }
        runtimeScreen.after(settings);
      }
    }
    if (!runtimeHost.dataset.builderCanvasLayout) {
      runtimeHost.dataset.builderCanvasLayout = "1";
      runtimeHost.addEventListener("echo-builder-canvas-place", (event) => {
        const { positions = {} } = event.detail || {};
        const selected = owner.getCurrentConfig().menus.find((entry) => entry.id === owner.selectedMenuId);
        if (!selected || !Object.keys(positions).length) return;
        const layouts = { ...selected.canvas_layouts || {} };
        for (const [id, position] of Object.entries(positions)) {
          layouts[id] = { ...layouts[id] || {}, ...position };
        }
        const canvas = runtimeHost.querySelector("echo-menu-canvas");
        const visible = Array.from(canvas?.shadowRoot?.querySelectorAll("[data-canvas-item]") || [], (tile) => tile.dataset.canvasItem || "").filter(Boolean);
        const canUpdateInPlace = selected.layout_mode === "manual" && Boolean(canvas?.updateItemPositions);
        owner.emit({ menus: owner.getCurrentConfig().menus.map((entry) => entry.id === selected.id ? { ...entry, layout_mode: "manual", canvas_order: visible, canvas_layouts: layouts } : entry) }, !canUpdateInPlace);
        if (canUpdateInPlace) canvas?.updateItemPositions?.(positions);
      });
      runtimeHost.addEventListener("echo-builder-canvas-resize", (event) => {
        const { id = "", width = 1, height = 1 } = event.detail || {};
        const selected = owner.getCurrentConfig().menus.find((entry) => entry.id === owner.selectedMenuId);
        if (!selected || !id) return;
        const liveCanvas = runtimeHost.querySelector("echo-menu-canvas");
        const applied = liveCanvas?.updateItemLayout?.(id, width, height) || { width, height };
        const layouts = { ...selected.canvas_layouts || {}, [id]: { ...selected.canvas_layouts?.[id] || {}, width: applied.width, height: applied.height } };
        owner.emit({ menus: owner.getCurrentConfig().menus.map((entry) => entry.id === selected.id ? { ...entry, canvas_layouts: layouts } : entry) }, false);
        if (!liveCanvas?.updateItemLayout) owner.render();
      });
      runtimeHost.addEventListener("echo-builder-canvas-move", (event) => {
        const { source = "", target = "" } = event.detail || {};
        const selected = owner.getCurrentConfig().menus.find((entry) => entry.id === owner.selectedMenuId);
        if (!selected || !source || !target || source === target) return;
        const visible = Array.from(runtimeHost.querySelector("echo-menu-canvas")?.shadowRoot?.querySelectorAll("[data-canvas-item]") || [], (tile) => tile.dataset.canvasItem || "").filter(Boolean);
        const order = [...(selected.canvas_order || []).filter((id) => visible.includes(id)), ...visible.filter((id) => !(selected.canvas_order || []).includes(id))];
        const from = order.indexOf(source), to = order.indexOf(target);
        if (from < 0 || to < 0) return;
        order.splice(from, 1);
        order.splice(to, 0, source);
        const layouts = Object.fromEntries(Object.entries(selected.canvas_layouts || {}).map(([id, layout]) => [id, { ...layout, row: void 0, column: void 0 }]));
        owner.emit({ menus: owner.getCurrentConfig().menus.map((entry) => entry.id === selected.id ? { ...entry, canvas_order: order, canvas_layouts: layouts } : entry) }, true);
      });
    }
    bindPreviewDialogs(root, runtimeHost, {
      cameras,
      runtimeCameras,
      mountRuntimePreview,
      get config() {
        return owner.config;
      },
      get selectedMenuId() {
        return owner.selectedMenuId;
      },
      getCurrentConfig: headerControls.getCurrentConfig,
      emit: headerControls.emit,
      openBuilderDialog: (options) => openBuilderDialog(options)
    });
    scalePreviewScreens(runtimePreview || root);
  };
  const runtimeContentPlaceholder = (host, node) => {
    host.append(node);
  };
  queueMicrotask(() => void mountRuntimePreview(selectedMenu));
  function scalePreviewScreens(scope = root) {
    scope.querySelectorAll(".echo-preview-screen").forEach((screen) => {
      const virtualWidth = screen.dataset.previewPreset === "show5" ? PREVIEW_PRESETS.show5.width : PREVIEW_WIDTH;
      const scale = Math.min(1, Math.max(0.2, screen.clientWidth / virtualWidth));
      screen.style.setProperty("--preview-scale", String(scale));
      const virtual = Number(screen.dataset.virtualTileHeight || 0);
      const tiles = screen.querySelector(".echo-preview-tiles");
      if (virtual && tiles) tiles.style.setProperty("--preview-tile-height", `${Math.max(40, Math.floor(virtual * scale))}px`);
    });
  }
  const previewResizeObserver = new ResizeObserver(() => scalePreviewScreens());
  root.querySelectorAll(".echo-preview-screen").forEach((screen) => previewResizeObserver.observe(screen));
  scalePreviewScreens();
  return { mountRuntimePreview, scalePreviewScreens, previewResizeObserver, runtimeContentPlaceholder };
}

// src/editor/preview-controls.ts
function bindPreviewDevicePreset(root, context) {
  const { owner, getShadowRoot, menuSection, menuPreviewMarkup, extendPreviewColumnOptions: extendPreviewColumnOptions2, mountRuntimePreview, scalePreviewScreens } = context;
  const refreshPreviewDevicePreset = (input) => {
    const next = input.value;
    if (next !== "all" && next !== "show8" && next !== "show5") return;
    owner.previewPreset = next;
    const preview = menuSection?.querySelector("[data-menu-preview]");
    const current = owner.getCurrentConfig().menus.find((menu) => menu.id === owner.selectedMenuId);
    if (preview) {
      preview.innerHTML = menuPreviewMarkup(current);
      extendPreviewColumnOptions2(preview);
      bindPreviewDevicePreset2(preview);
      void mountRuntimePreview(current);
      scalePreviewScreens(preview);
    }
  };
  const bindPreviewDevicePreset2 = (scope) => scope.querySelectorAll("[data-preview-device-preset]").forEach((input) => input.addEventListener("change", () => refreshPreviewDevicePreset(input)));
  bindPreviewDevicePreset2(root);
}
function bindPreviewSizing(root, context) {
  const { owner, getShadowRoot, mountRuntimePreview, requiredRowsForMenu } = context;
  root.querySelectorAll("[data-preview-content-overflow]").forEach((input) => input.addEventListener("change", () => {
    const rows = input.closest("[data-preview-settings]")?.querySelector("[data-preview-rows]");
    const warning = input.closest("[data-preview-settings]")?.querySelector(".preview-row-warning");
    if (rows) {
      rows.disabled = false;
    }
    if (warning) warning.hidden = input.value === "scroll";
    const current = owner.getCurrentConfig().menus.find((menu) => menu.id === owner.selectedMenuId);
    if (current) {
      void mountRuntimePreview(current);
    }
    if (input.value === "scroll") {
      setTimeout(() => {
        const settings = getShadowRoot()?.querySelector(`[data-preview-settings="${CSS.escape(owner.selectedMenuId || "")}"]`);
        settings?.querySelector(".preview-row-warning")?.setAttribute("hidden", "");
        settings?.querySelector("[data-row-confirm]")?.remove();
      }, 0);
    }
  }));
  root.querySelectorAll("[data-preview-rows]").forEach((input) => {
    input.dataset.lastRowValue = input.value;
    input.addEventListener("change", (event) => {
      const selectedRows = Number(input.value) || 0;
      const current = owner.getCurrentConfig().menus.find((menu) => menu.id === owner.selectedMenuId);
      const requiredRows = requiredRowsForMenu(current);
      if (selectedRows > 0 && requiredRows > selectedRows) {
        event.preventDefault();
        event.stopImmediatePropagation();
        input.value = String(selectedRows);
        const rowWarning = input.closest("[data-preview-settings]")?.querySelector(".preview-row-warning");
        if (rowWarning) rowWarning.textContent = `\u26A0 Current tile arrangement needs ${requiredRows} rows. Setting ${selectedRows} rows will compress/reflow the tiles to fit the menu height.`;
        const settings = input.closest("[data-preview-settings]");
        settings?.querySelector("[data-row-confirm]")?.remove();
        if (settings) {
          const prompt = document.createElement("div");
          prompt.dataset.rowConfirm = "true";
          prompt.setAttribute("role", "alertdialog");
          prompt.style.cssText = "grid-column:1/-1;padding:10px 11px;border:1px solid #e7b55a;border-radius:8px;background:#fff7df;color:#6e4b00;font-size:.78rem;line-height:1.35;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap";
          const message = document.createElement("span");
          message.textContent = `This arrangement needs ${requiredRows} rows. Reduce it to ${selectedRows} rows and compress/reflow the tiles?`;
          const actions = document.createElement("span");
          actions.style.cssText = "display:flex;gap:6px";
          const accept = document.createElement("button");
          accept.type = "button";
          accept.textContent = "Reduce rows";
          const keep = document.createElement("button");
          keep.type = "button";
          keep.textContent = `Keep ${requiredRows} rows`;
          actions.append(accept, keep);
          prompt.append(message, actions);
          settings.append(prompt);
          accept.addEventListener("click", () => {
            input.value = String(selectedRows);
            input.dataset.lastRowValue = input.value;
            prompt.remove();
            settings?.querySelector(".preview-row-warning")?.remove();
            owner.emitCurrentConfig();
            const next = owner.getCurrentConfig().menus.find((menu) => menu.id === owner.selectedMenuId);
            if (next) {
              next.rows = selectedRows;
              const savedMenu = (owner.config.menus || []).find((menu) => menu.id === owner.selectedMenuId);
              if (savedMenu) savedMenu.rows = selectedRows;
              owner.config.row_fit_overrides = { ...owner.config.row_fit_overrides || {}, [owner.selectedMenuId]: selectedRows };
              void mountRuntimePreview(next);
            }
          });
          keep.addEventListener("click", () => {
            if (!input.querySelector(`option[value="${requiredRows}"]`)) input.append(new Option(`${requiredRows} rows`, String(requiredRows)));
            input.value = String(requiredRows);
            input.dataset.lastRowValue = input.value;
            prompt.remove();
            owner.emitCurrentConfig();
            const next = owner.getCurrentConfig().menus.find((menu) => menu.id === owner.selectedMenuId);
            delete (owner.config.row_fit_overrides || {})[owner.selectedMenuId];
            if (next) void mountRuntimePreview(next);
          });
        }
        return;
      }
      input.dataset.lastRowValue = input.value;
    }, true);
  });
  root.querySelector("[data-preview-reset-layout]")?.addEventListener("click", () => {
    const menus = owner.getCurrentConfig().menus.map((menu) => menu.id === owner.selectedMenuId ? { ...menu, layout_mode: "auto", canvas_order: [], canvas_layouts: {} } : menu);
    owner.emit({ menus }, true);
  });
  root.querySelectorAll("[data-preview-columns]").forEach((input) => input.addEventListener("change", () => {
    const current = owner.getCurrentConfig().menus.find((menu) => menu.id === owner.selectedMenuId);
    if (current) current.columns = Math.max(0, Math.min(10, Number(input.value) || 0)) || void 0;
  }, true));
}

// src/editor/camera-fields.ts
function cameraFields(config, cameras, hass, entityAreas, openCameraSettings) {
  const overlays = config.camera_overlays || {};
  const spans = config.camera_spans || {};
  const cameraRefreshIntervals = config.camera_refresh_intervals || {};
  const cameraHeights = config.camera_heights || {};
  const detectionTypes = Array.isArray(config.detection_types) && config.detection_types.length ? config.detection_types : [
    { id: "person", label: "Person", match: "person", animation: "soft-pulse", color: "#ffc107", show_badge: false, badge_text: "Person" },
    { id: "dog", label: "Dog", match: "dog", animation: "soft-pulse", color: "#0876d1", show_badge: true, badge_text: "Dog" }
  ];
  const cameraDetections = { ...config.camera_detections || {} };
  for (const [camera, entity] of Object.entries(config.camera_person_entities || {})) {
    if (!cameraDetections[camera]?.length && entity) cameraDetections[camera] = [{ id: "person", type_id: "person", entity }];
  }
  const iconStateEntities = getIconStateEntities(hass?.states);
  const cameraRefreshInterval = Math.max(100, Number(config.camera_refresh_interval || config.refresh_interval || 3e3));
  const configuredOrder = Array.isArray(config.camera_order) ? config.camera_order : [];
  const cameraOrder = [...configuredOrder.filter((entity) => cameras.some((camera) => camera.entityId === entity)), ...cameras.filter((camera) => !configuredOrder.includes(camera.entityId)).map((camera) => camera.entityId)];
  const orderedCameras = [...cameras].sort((a, b) => cameraOrder.indexOf(a.entityId) - cameraOrder.indexOf(b.entityId));
  const actionLibrary = Array.isArray(config.action_library) ? config.action_library.map((action, index) => ({ id: String(action.id || `action-${index + 1}`), label: String(action.label || `Action ${index + 1}`), service: String(action.service || ""), target_entity: String(action.target_entity || ""), icon: String(action.icon || ""), enabled: action.enabled !== false })) : [];
  const cameraActionOptions = (entity) => {
    const assigned = Array.isArray(config.camera_actions?.[entity]) ? config.camera_actions[entity] : [];
    return `<div class="camera-actions" data-camera-actions="${escapeHtml(entity)}"><strong>Camera actions</strong><p class="hint">Reusable TECHO5 buttons assigned to this camera. Order is per camera.</p>${assigned.map((id, index) => {
      const action = actionLibrary.find((item) => item.id === id);
      return `<div class="camera-action-row"><select data-camera-action-select><option value="">No action</option>${actionLibrary.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === id ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}</select><button type="button" title="Move up" aria-label="Move action up" data-camera-action-move="up" data-camera-action-index="${index}">\u2191</button><button type="button" title="Move down" aria-label="Move action down" data-camera-action-move="down" data-camera-action-index="${index}">\u2193</button><button type="button" title="Remove action" aria-label="Remove action" data-camera-action-remove data-camera-action-index="${index}">\xD7</button>${action ? `<small>${escapeHtml(action.service)}${action.target_entity ? `:${escapeHtml(action.target_entity)}` : ""}</small>` : ""}</div>`;
    }).join("") || `<span class="hint">No buttons assigned.</span>`}<button type="button" data-camera-action-add="${escapeHtml(entity)}">Add action</button></div>`;
  };
  return {
    overlays,
    spans,
    cameraRefreshIntervals,
    cameraHeights,
    detectionTypes,
    cameraDetections,
    iconStateEntities,
    cameraRefreshInterval,
    cameraOrder,
    actionLibrary,
    cameraActionOptions,
    hass,
    entityAreas,
    openCameraSettings
  };
}
function cameraAppearance(fields, camera, menuId) {
  const {
    overlays,
    spans,
    cameraRefreshIntervals,
    cameraHeights,
    detectionTypes,
    cameraDetections,
    cameraRefreshInterval,
    cameraOrder,
    cameraActionOptions,
    hass,
    entityAreas,
    openCameraSettings
  } = fields;
  const o = overlays[camera.entityId] || {};
  const span = Math.max(1, Math.min(3, Number(spans[camera.entityId]) || 1));
  const height = tileRowSpan(cameraHeights[camera.entityId]);
  const refreshOverride = Number(cameraRefreshIntervals[camera.entityId]) || 0;
  const position = cameraOrder.indexOf(camera.entityId) + 1;
  const stateKey = `${menuId}::${camera.entityId}`;
  const settingsOpen = openCameraSettings[stateKey] ?? false;
  const cameraArea = entityAreas[camera.entityId] || "";
  const cameraWords = `${camera.entityId} ${camera.label}`.toLowerCase().replace(/[_-]+/g, " ").split(/\s+/).filter((word) => word.length > 2 && !["camera"].includes(word));
  const detectionOptions = (type) => Object.values(hass?.states || {}).filter((state) => {
    const entity = String(state.entity_id || "");
    const text = `${entity} ${state.attributes?.friendly_name || ""}`.toLowerCase().replace(/[_-]+/g, " ");
    const typeWords = String(type.match || type.label || "").toLowerCase().replace(/[_-]+/g, " ").split(/\s+/).filter(Boolean);
    const supportedSignal = entity.startsWith("binary_sensor.") || entity.startsWith("sensor.") && /(active\s+)?count|occupancy/i.test(text);
    return supportedSignal && typeWords.some((word) => text.includes(word)) && (cameraArea ? entityAreas[entity] === cameraArea : cameraWords.some((word) => text.includes(word)));
  }).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const detectionRows = detectionTypes.map((type) => {
    const choices = detectionOptions(type);
    const current = (cameraDetections[camera.entityId] || []).find((item) => item.type_id === type.id)?.entity || "";
    return `<label>${escapeHtml(type.label)} entity <select data-camera-detection="${escapeHtml(`${camera.entityId}::${type.id}`)}"><option value="">No ${escapeHtml(type.label)} alert</option>${choices.map((state) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === current ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}</select></label>`;
  }).join("");
  return `<details class="camera-appearance" data-camera-appearance="${escapeHtml(stateKey)}" ${settingsOpen ? "open" : ""}>
        <summary aria-label="Expand camera settings"></summary>
        <div class="camera-settings-row"><label>Show name <input type="checkbox" data-overlay-show="${escapeHtml(camera.entityId)}" ${o.show !== false ? "checked" : ""}></label>
        <label class="overlay-position ${o.show === false ? "overlay-position-hidden" : ""}">Name position <select data-overlay-h="${escapeHtml(camera.entityId)}"><option value="left" ${o.horizontal === "left" || !o.horizontal ? "selected" : ""}>Left</option><option value="center" ${o.horizontal === "center" ? "selected" : ""}>Centre</option><option value="right" ${o.horizontal === "right" ? "selected" : ""}>Right</option></select></label>
        <label class="overlay-position ${o.show === false ? "overlay-position-hidden" : ""}">Vertical position <select data-overlay-v="${escapeHtml(camera.entityId)}"><option value="top" ${o.vertical === "top" ? "selected" : ""}>Top</option><option value="bottom" ${o.vertical !== "top" ? "selected" : ""}>Bottom</option></select></label>
        
        <label>Image refresh <select data-camera-refresh="${escapeHtml(camera.entityId)}"><option value="0" ${refreshOverride === 0 ? "selected" : ""}>Use default (${cameraRefreshInterval < 1e3 ? `${cameraRefreshInterval} ms` : `${cameraRefreshInterval / 1e3}s`})</option>${[40, 100, 250, 500, 1e3, 2e3, 3e3, 5e3, 1e4, 15e3].map((value) => `<option value="${value}" ${refreshOverride === value ? "selected" : ""}>${value === 40 ? "40 ms (25 fps, maximum load)" : value === 100 ? "100 ms (10 fps)" : value === 250 ? "250 ms (4 fps)" : value === 500 ? "500 ms (2 fps)" : `${value / 1e3}s`}</option>`).join("")}</select></label><label>Image fit <select data-camera-fit="${escapeHtml(camera.entityId)}"><option value="adaptive" ${o.fit !== "contain" && o.fit !== "cover" ? "selected" : ""}>Adaptive (fill tile)</option><option value="contain" ${o.fit === "contain" ? "selected" : ""}>Contain (show whole feed)</option><option value="cover" ${o.fit === "cover" ? "selected" : ""}>Cover (fill and crop)</option></select></label>${detectionRows}</div>
        <div class="hint">These settings apply wherever this camera is used.</div>${cameraActionOptions(camera.entityId)}</details>`;
}
function detectionMarkup({ detectionTypes }) {
  return detectionTypes.map((type) => `<details class="toggle-config" data-detection-type="${escapeHtml(type.id)}"><summary>${escapeHtml(type.label)} detection style</summary><div class="row"><label>Type name <input type="text" data-detection-label value="${escapeHtml(type.label)}"></label><label>Match words <input type="text" data-detection-match value="${escapeHtml(type.match || type.label)}" placeholder="person, dog, car"></label><label>Animation <select data-detection-animation><option value="solid" ${type.animation === "solid" ? "selected" : ""}>Solid glow</option><option value="soft-pulse" ${!type.animation || type.animation === "soft-pulse" ? "selected" : ""}>Soft pulse</option><option value="beacon" ${type.animation === "beacon" ? "selected" : ""}>Beacon pulse</option><option value="corner" ${type.animation === "corner" ? "selected" : ""}>Corner indicator</option><option value="glow-badge" ${type.animation === "glow-badge" ? "selected" : ""}>Glow plus badge</option><option value="none" ${type.animation === "none" ? "selected" : ""}>None</option></select></label><label class="colour-field">Glow colour <input type="color" data-detection-color value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(type.color || "") ? type.color : "#ffc107")}"></label><label class="toggle-sync"><input type="checkbox" data-detection-badge ${type.show_badge ? "checked" : ""}> Show badge</label><label>Badge text <input type="text" data-detection-badge-text value="${escapeHtml(type.badge_text || type.label)}"></label></div><button type="button" data-remove-detection-type="${escapeHtml(type.id)}">Remove type</button></details>`).join("");
}
function setupMarkup({ detectionTypes, cameraRefreshInterval }, savedCardLibrary, detectionEditors) {
  return `<div class="section" id="system-setup"><h3>System Setup</h3>${savedCardLibrary}<div class="system-setup-card"><h4>Camera and detection defaults</h4><div class="row"><label>Default camera image refresh <select id="camera-refresh-default">${[100, 250, 500, 1e3, 2e3, 3e3, 5e3, 1e4, 15e3].map((value) => `<option value="${value}" ${cameraRefreshInterval === value ? "selected" : ""}>${value === 100 ? "Every 100 ms (10 fps, maximum load)" : value === 250 ? "Every 250 ms (4 fps, high load)" : value === 500 ? "Every 500 ms (2 fps)" : `Every ${value / 1e3} seconds`}</option>`).join("")}</select></label></div><div class="hint">Per-camera overrides remain inside each camera.</div><div class="detection-settings"><h4>Detection styles (${detectionTypes.length})</h4><div class="hint">Types are discovered from matching entity names.</div>${detectionEditors}<button id="add-detection-type" type="button">Add detection type</button></div></div></div>`;
}

// src/editor/menu-view.ts
function menuEditors({
  entities,
  fields,
  cardLibrary,
  config,
  areas,
  entityAreas,
  menuAreaFilters,
  areaRegistryLoading,
  areaRegistryError,
  dashboardDestinations,
  dashboardDestinationsError,
  dashboardDestinationsLoading,
  openMenuCards,
  openMenuPickers
}) {
  const { cameras, lights, temperatures, menuProfiles } = entities;
  const { spans, cameraHeights, iconStateEntities, cameraOrder } = fields;
  const orderedMenuCameras = (menu) => [...menu?.cameras || []].sort((a, b) => {
    const aIndex = cameraOrder.indexOf(a);
    const bIndex = cameraOrder.indexOf(b);
    return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
  });
  const rememberedOpenMenuId = menuProfiles.find((menu) => openMenuCards[menu.id])?.id || "";
  const markup = menuProfiles.map((menu, index) => {
    const isLightsMenu = /lights?/i.test(menu.label);
    const pickerOpen = openMenuPickers[menu.id] || {};
    const currentArea = menuAreaFilters[menu.id] || "";
    const matchesArea = (entityId) => currentArea === "" ? true : currentArea === "__no_area__" ? !entityAreas[entityId] : entityAreas[entityId] === currentArea;
    const menuCameras = cameras.filter((camera) => matchesArea(camera.entityId));
    const menuLights = lights.filter((light) => matchesArea(String(light.entity_id)));
    const menuTemperatures = temperatures.filter((sensor) => matchesArea(String(sensor.entity_id)));
    const areaSelect = `<label class="area-filter">Area filter <select data-menu-area><option value="" ${currentArea === "" ? "selected" : ""}>All areas</option><option value="__no_area__" ${currentArea === "__no_area__" ? "selected" : ""}>No area assigned</option>${areas.map((area) => `<option value="${escapeHtml(area.area_id)}" ${currentArea === area.area_id ? "selected" : ""}>${escapeHtml(area.name)}</option>`).join("")}</select></label>`;
    const destination = String(menu.destination || "");
    const destinationIsListed = dashboardDestinations.some((item) => item.path === destination);
    const destinationSelect = `<label>Dashboard/view <select data-menu-destination><option value="">Select a dashboard or view</option>${dashboardDestinations.map((item) => `<option value="${escapeHtml(item.path)}" ${item.path === destination ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}<option value="__custom__" ${destination && !destinationIsListed ? "selected" : ""}>Custom path\u2026</option></select></label>`;
    const customDestination = destination && !destinationIsListed ? `<label>Custom path <input type="text" data-menu-custom-destination value="${escapeHtml(destination)}" placeholder="/lovelace/0"></label>` : "";
    const selectedCards = new Set(Array.isArray(menu.lovelace_card_ids) && menu.lovelace_card_ids.length ? menu.lovelace_card_ids : menu.lovelace_card_id ? [menu.lovelace_card_id] : []);
    const lovelaceCards = cardLibrary.filter((card) => !card.missing || selectedCards.has(card.id));
    for (const id of selectedCards) {
      if (!lovelaceCards.some((card) => card.id === id)) {
        lovelaceCards.push({ id, name: id, fingerprint: "", source_dashboard: "", source_view: "", source_position: 0, card_type: "unknown", missing: true });
      }
    }
    const selectedCardIds = Array.from(selectedCards);
    const cardLayouts = cardLayoutsFor(selectedCardIds, menu.lovelace_card_layouts);
    const visualLayout = selectedCardIds.length ? `<div class="visual-layout" data-visual-layout-menu="${escapeHtml(menu.id)}"><strong>Arrange cards on the Echo</strong><p class="hint">Drag a card to move it. Use the buttons on a card to resize it. The preview uses the Echo grid and saves the layout immediately.</p><div class="visual-layout-grid">${[...selectedCardIds].sort((a, b) => (cardLayouts[a]?.order || 0) - (cardLayouts[b]?.order || 0)).map((id) => {
      const card = lovelaceCards.find((item) => item.id === id);
      const layout = cardLayouts[id] || { order: 1, width: 1, height: 1 };
      return `<article class="visual-layout-item span-${layout.width} row-${layout.height}" draggable="true" data-layout-drag="${escapeHtml(id)}" title="Drag to move ${escapeHtml(card?.name || id)}"><span class="visual-layout-name">${escapeHtml(card?.name || id)}</span><span class="visual-layout-type">Card</span><span class="visual-layout-size">${layout.width} wide \xB7 ${layout.height} high</span><div class="visual-layout-actions"><button type="button" data-layout-resize="narrower" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} narrower">\u2212</button><button type="button" data-layout-resize="wider" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} wider">+</button><button type="button" data-layout-resize="shorter" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} shorter">\u2212</button><button type="button" data-layout-resize="taller" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} taller">+</button></div></article>`;
    }).join("")}</div><div class="hint">Width: \u2212/+ \xB7 Height: \u2212/+ \xB7 Drag cards to change their order.</div></div>` : "";
    const selectedCameraIds = orderedMenuCameras(menu);
    const availableCameraIds = selectedCameraIds.filter((id) => cameras.some((camera) => camera.entityId === id));
    const unavailableCameraIds = selectedCameraIds.filter((id) => !cameras.some((camera) => camera.entityId === id));
    const cameraLayout = cameraWallLayout(
      availableCameraIds.map((id) => ({ span: Number(spans[id]) || 1, height: Number(cameraHeights[id]) || 1 })),
      PREVIEW_WIDTH,
      PREVIEW_CONTENT_HEIGHT,
      Number(menu.columns) || 0,
      Number(config.min_tile_width || 180),
      Boolean((menu.lights || []).length || (menu.temperatures || []).length)
    );
    const arrangerColumns = cameraLayout?.columns || Math.max(1, Number(menu.columns) || 3);
    const cameraVisualLayout = selectedCameraIds.length ? `<div class="visual-layout camera-visual-layout"><strong>Arrange cameras on the Echo</strong><p class="hint">The grid uses the same available cameras, columns, order and spans as the Echo preview. Selected cameras that are unavailable are listed separately and will not occupy a tile.</p><div class="visual-layout-grid" style="grid-template-columns:repeat(${arrangerColumns},minmax(0,1fr))">${availableCameraIds.map((id, cameraIndex) => {
      const camera = cameras.find((item) => item.entityId === id);
      const width = Math.max(1, Math.min(arrangerColumns, Number(spans[id]) || 1));
      const height = Math.max(1, Math.min(2, Number(cameraHeights[id]) || 1));
      const label = camera?.label || id;
      return `<article class="visual-layout-item span-${width} row-${height}" draggable="true" data-camera-layout="${escapeHtml(id)}" title="Drag to move ${escapeHtml(label)}"><span class="visual-layout-name">${escapeHtml(label)}</span><span class="visual-layout-type">Camera</span><span class="visual-layout-size">${width} wide \xB7 ${height} high</span><div class="visual-layout-actions"><button type="button" data-camera-move="up" data-camera-id="${escapeHtml(id)}" aria-label="Move ${escapeHtml(label)} earlier" ${cameraIndex === 0 ? "disabled" : ""}>\u2191</button><button type="button" data-camera-move="down" data-camera-id="${escapeHtml(id)}" aria-label="Move ${escapeHtml(label)} later" ${cameraIndex === availableCameraIds.length - 1 ? "disabled" : ""}>\u2193</button><button type="button" data-camera-size="narrower" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} narrower">\u2212</button><button type="button" data-camera-size="wider" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} wider">+</button><button type="button" data-camera-size="shorter" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} shorter">\u2212</button><button type="button" data-camera-size="taller" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} taller">+</button></div></article>`;
    }).join("")}</div>${unavailableCameraIds.length ? `<div class="visual-layout-unavailable"><strong>Unavailable cameras</strong><ul>${unavailableCameraIds.map((id) => `<li><span>${escapeHtml(id)}</span><small>Not available in Home Assistant; excluded from preview and Echo layout.</small></li>`).join("")}</ul></div>` : ""}</div>` : "";
    const nativeIds = [...menu.lights || [], ...menu.temperatures || []];
    const nativeVisualLayout = nativeIds.length ? `<div class="visual-layout native-visual-layout"><strong>Arrange controls on the Echo</strong><p class="hint">Use the same width, height and order controls for lights and temperature readings.</p><div class="visual-layout-grid">${nativeIds.map((id, itemIndex) => {
      const layout = menu.item_layouts?.[id] || {};
      const width = Math.max(1, Math.min(Number(menu.columns) || 3, Number(layout.width) || 1));
      const height = Math.max(1, Math.min(2, Number(layout.height) || 1));
      const item = lights.find((light) => light.entity_id === id) || temperatures.find((sensor) => sensor.entity_id === id);
      const itemType = lights.some((light) => light.entity_id === id) ? "Light" : "Temperature";
      const itemLabel = item?.attributes?.friendly_name || id;
      return `<article class="visual-layout-item span-${width} row-${height}"><span class="visual-layout-name">${escapeHtml(itemLabel)}</span><span class="visual-layout-type">${itemType}</span><span class="visual-layout-size">${width} wide \xB7 ${height} high</span><div class="visual-layout-actions"><button type="button" data-native-move="up" data-native-id="${escapeHtml(id)}" ${itemIndex === 0 ? "disabled" : ""}>\u2191</button><button type="button" data-native-move="down" data-native-id="${escapeHtml(id)}" ${itemIndex === nativeIds.length - 1 ? "disabled" : ""}>\u2193</button><button type="button" data-native-size="narrower" data-native-id="${escapeHtml(id)}">\u2212</button><button type="button" data-native-size="wider" data-native-id="${escapeHtml(id)}">+</button><button type="button" data-native-size="shorter" data-native-id="${escapeHtml(id)}">\u2212</button><button type="button" data-native-size="taller" data-native-id="${escapeHtml(id)}">+</button></div></article>`;
    }).join("")}</div></div>` : "";
    const canvasEntities = [
      ...(menu.lights || []).map((id) => ({ id: `light:${id}`, kind: "Light", label: lights.find((item) => item.entity_id === id)?.attributes?.friendly_name || id, image: "", width: Number(menu.item_layouts?.[id]?.width) || 1, height: Number(menu.item_layouts?.[id]?.height) || 1 })),
      ...(menu.temperatures || []).map((id) => ({ id: `sensor:${id}`, kind: "Temperature", label: temperatures.find((item) => item.entity_id === id)?.attributes?.friendly_name || id, image: "", width: Number(menu.item_layouts?.[id]?.width) || 1, height: Number(menu.item_layouts?.[id]?.height) || 1 })),
      ...availableCameraIds.map((id) => ({ id: `camera:${id}`, kind: "Camera", label: cameras.find((camera) => camera.entityId === id)?.label || id, image: cameras.find((camera) => camera.entityId === id)?.pictureUrl || "", width: Math.max(1, Math.min(arrangerColumns, Number(spans[id]) || 1)), height: tileRowSpan(cameraHeights[id]) })),
      ...(menu.lovelace_card_ids || []).map((id) => ({ id: `card:${id}`, kind: "Card", label: lovelaceCards.find((card) => card.id === id)?.name || id, image: "", width: Number(menu.lovelace_card_layouts?.[id]?.width) || 1, height: Number(menu.lovelace_card_layouts?.[id]?.height) || 1 }))
    ];
    const canvasIds = new Set(canvasEntities.map((item) => item.id));
    const canvasOrder = [...(menu.canvas_order || []).filter((id) => canvasIds.has(id)), ...canvasEntities.map((item) => item.id).filter((id) => !(menu.canvas_order || []).includes(id))];
    const unifiedCanvas = canvasEntities.length ? `<div class="visual-layout unified-canvas" data-unified-canvas="${escapeHtml(menu.id)}"><strong>Menu canvas</strong><p class="hint">Drag any camera, saved card, light, or temperature item to reorder it. Every item uses the same resize controls and the preview follows this canvas.</p><div class="visual-layout-grid" style="grid-template-columns:repeat(${arrangerColumns},minmax(0,1fr))">${canvasOrder.map((id) => {
      const item = canvasEntities.find((entry) => entry.id === id);
      const layout = menu.canvas_layouts?.[id] || item;
      return `<article class="visual-layout-item unified-canvas-item span-${Math.max(1, Math.min(arrangerColumns, Number(layout.width) || 1))} row-${Math.max(1, Math.min(3, Number(layout.height) || 1))}" draggable="true" data-canvas-item="${escapeHtml(id)}" title="Drag to move ${escapeHtml(item.label)}">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" aria-hidden="true">` : ""}<span class="visual-layout-name">${escapeHtml(item.label)}</span><span class="visual-layout-type">${escapeHtml(item.kind)}</span><span class="visual-layout-size">${Math.max(1, Number(layout.width) || 1)} wide \xB7 ${Math.max(1, Number(layout.height) || 1)} high</span><div class="visual-layout-actions"><button type="button" data-canvas-size="narrower" data-canvas-id="${escapeHtml(id)}">\u2212</button><button type="button" data-canvas-size="wider" data-canvas-id="${escapeHtml(id)}">+</button><button type="button" data-canvas-size="shorter" data-canvas-id="${escapeHtml(id)}">\u2212</button><button type="button" data-canvas-size="taller" data-canvas-id="${escapeHtml(id)}">+</button></div></article>`;
    }).join("")}</div></div>` : "";
    const cardPicker = menu.action === "navigate" ? "" : `<details class="content-picker card-content-picker" data-menu-picker="cards" ${pickerOpen.cards ?? false ? "open" : ""}><summary>Cards \xB7 ${selectedCards.size} selected</summary><div class="card-picker"><div class="hint">Choose saved cards to add as tiles in this menu. Standalone menu buttons are managed separately from saved cards.</div>${lovelaceCards.map((card) => {
      const selected = selectedCards.has(card.id);
      return `<div class="custom-card-choice" data-card-layout="${escapeHtml(card.id)}"><label class="camera"><input type="checkbox" data-menu-lovelace-card value="${escapeHtml(card.id)}" ${selected ? "checked" : ""}>${escapeHtml(card.name)}${card.missing ? " (missing from holder)" : ""}</label></div>`;
    }).join("") || `<div class="hint">No cards are available. Open the Custom Card Holder and Sync card library.</div>`}</div><div class="hint">Arrange cards with the other menu tiles in the canvas below.</div></details>`;
    const menuOpen = rememberedOpenMenuId === menu.id;
    return `<details class="menu-config" data-menu-card="${escapeHtml(menu.id)}" ${menuOpen ? "open" : ""}>
      <summary>Menu ${index + 1}: ${escapeHtml(menu.label)}<span class="menu-summary"> \xB7 ${menu.action === "navigate" ? "Navigation" : tileCountLabel((menu.cameras || []).length + (menu.lights || []).length + (menu.temperatures || []).length + selectedCardIds.length)} \xB7 Order ${index + 1}</span></summary>
      <section class="menu-editor-group menu-settings-panel"><header class="menu-editor-heading"><div><h3>Menu settings</h3><p>Set up the button that opens this Dash page.</p></div></header><div class="row"><label>Menu name <input type="text" data-menu-label value="${escapeHtml(menu.label)}"></label><label class="icon-field">Icon (optional)<span class="icon-control"><span class="icon-preview" data-icon-preview>${menu.icon ? `<ha-icon icon="${escapeHtml(menu.icon)}"></ha-icon>` : "No icon"}</span><input type="text" data-menu-icon value="${escapeHtml(menu.icon)}" placeholder="Leave blank for no icon"><details class="icon-picker"><summary>Choose icon</summary><label>Icon follows state (optional)<input type="text" list="menu-icon-state-entities-${escapeHtml(menu.id)}" data-menu-icon-entity value="${escapeHtml(menu.icon_entity || "")}" placeholder="Search by name or entity ID">${iconStateOptions(`menu-icon-state-entities-${menu.id}`, iconStateEntities)}</label><input type="search" data-icon-search placeholder="Search all Material Design icons"><div class="icon-options">${MENU_ICON_CHOICES.map(([value, label]) => iconChoiceMarkup(value, label)).join("")}</div><div class="icon-search-status hint"></div></details></span></label></div>
      <div class="row"><label>Action <select data-menu-action><option value="view" ${menu.action === "navigate" ? "" : "selected"}>Show this menu</option><option value="navigate" ${menu.action === "navigate" ? "selected" : ""}>Navigate to Dashboard</option></select></label>${menu.action === "navigate" ? `${destinationSelect}${customDestination}` : ""}</div>
      <div class="row"><label>Menu order <select data-menu-order>${menuProfiles.map((_, position) => `<option value="${position + 1}" ${position === index ? "selected" : ""}>${position + 1}</option>`).join("")}</select></label><label class="menu-default-choice"><input type="checkbox" data-menu-default ${config.default_menu_id && config.default_menu_id === menu.id || !config.default_menu_id && index === 0 ? "checked" : ""}> Default landing menu</label></div><div class="hint">The default landing menu opens first on the Echo. Choosing it here clears the previous default.</div>${menu.action === "navigate" ? `<div class="hint">Choose any available Home Assistant dashboard or view. Custom paths are limited to this Home Assistant instance and open in the current session without changing the Echo assignment.</div>${dashboardDestinationsLoading ? `<div class="hint">Loading dashboards and views\u2026</div>` : ""}${dashboardDestinationsError ? `<div class="hint">Could not load the dashboard list: ${escapeHtml(dashboardDestinationsError)}</div>` : ""}` : ""}
       <button type="button" data-remove-menu ${menuProfiles.length <= 1 ? "disabled" : ""}>Remove menu</button></section>${menu.action === "navigate" ? "" : `<section class="menu-editor-group dash-contents-panel"><header class="menu-editor-heading"><div><h3>Dash contents</h3><p>Choose the cards and Home Assistant items that appear on this menu.</p></div></header>${cardPicker}<div class="menu-entity-content"><header class="menu-editor-heading entity-content-heading"><div><h4>Home Assistant entities</h4><p>Choose cameras, lights, and temperature sensors. The area filter below applies only to these entities, never to saved cards.</p></div></header><div class="row">${areaSelect.replace("Area filter", "Entity area filter")}</div>${areaRegistryError ? `<div class="hint">Area filters are unavailable: ${escapeHtml(areaRegistryError)}</div>` : areaRegistryLoading ? `<div class="hint">Loading Home Assistant areas\u2026</div>` : `<div class="hint">Filter the entity lists by Home Assistant area, then choose what to show.</div>`}
       <details class="content-picker" data-menu-picker="cameras" ${pickerOpen.cameras ?? false ? "open" : ""}><summary>Cameras \xB7 ${(menu.cameras || []).length} selected</summary>${menuCameras.length ? menuCameras.map((camera) => `<div class="camera-choice"><label class="camera"><input type="checkbox" data-menu-camera value="${escapeHtml(camera.entityId)}" ${(menu.cameras || []).includes(camera.entityId) ? "checked" : ""}>${escapeHtml(camera.label)}</label>${cameraAppearance(fields, camera, menu.id)}</div>`).join("") : `<div class="hint">No cameras are available in this area.</div>`}</details>
      <details class="content-picker" data-menu-picker="lights" ${pickerOpen.lights ?? false ? "open" : ""}><summary>Choose lights \xB7 ${(menu.lights || []).length} selected</summary>${menuLights.length ? menuLights.map((light) => {
      const selected = (menu.lights || []).includes(light.entity_id);
      const order = selected ? (menu.lights || []).indexOf(light.entity_id) + 1 : 0;
      return `<div class="camera-choice"><label class="camera"><input type="checkbox" data-menu-light value="${escapeHtml(light.entity_id)}" ${selected ? "checked" : ""}>${escapeHtml(light.attributes?.friendly_name || light.entity_id)}</label>${selected ? `<label class="light-order">Order <select data-light-order data-light-id="${escapeHtml(light.entity_id)}">${(menu.lights || []).map((_, index2) => `<option value="${index2 + 1}" ${order === index2 + 1 ? "selected" : ""}>${index2 + 1}</option>`).join("")}</select></label>` : ""}</div>`;
    }).join("") : `<div class="hint">No lights are available in this area.</div>`}</details>
      <details class="content-picker" data-menu-picker="temperatures" ${pickerOpen.temperatures ?? false ? "open" : ""}><summary>Temperature sensors \xB7 ${(menu.temperatures || []).length} selected</summary>${menuTemperatures.length ? menuTemperatures.map((sensor) => `<label class="camera"><input type="checkbox" data-menu-temperature value="${escapeHtml(sensor.entity_id)}" ${(menu.temperatures || []).includes(sensor.entity_id) ? "checked" : ""}>${escapeHtml(sensor.attributes?.friendly_name || sensor.entity_id)}</label>`).join("") : `<div class="hint">No temperature sensors are available in this area.</div>`}</details></div></section>`}
      ${unifiedCanvas}${cameraVisualLayout}${nativeVisualLayout}${visualLayout}
    </details>`;
  }).join("");
  return { markup, orderedMenuCameras };
}
function menuStructure(menuProfiles, selectedMenuId) {
  return `<aside class="menu-workspace-list"><div class="panel-heading"><div><span class="eyebrow">STRUCTURE</span><h4>Dashboard menus <em>${menuProfiles.length}</em></h4></div></div><p class="hint">Choose a menu to edit its content.</p><ol>${menuProfiles.map((menu, index) => {
    const selected = menu.id === selectedMenuId;
    return `<li><button type="button" data-menu-focus="${escapeHtml(menu.id)}" class="${selected ? "selected" : ""}" ${selected ? 'aria-current="true"' : ""}><span class="menu-number">${index + 1}</span><span class="menu-list-copy"><strong>${escapeHtml(menu.label)}</strong><small>${menu.action === "navigate" ? "Navigation" : tileCountLabel((menu.cameras?.length || 0) + (menu.lights?.length || 0) + (menu.temperatures?.length || 0) + (menu.lovelace_card_ids?.length || 0))}</small></span></button></li>`;
  }).join("")}</ol><button type="button" id="add-menu" class="secondary-action">\uFF0B Add menu</button></aside>`;
}
function setMenuSelectionState(button, selected) {
  button.classList.toggle("selected", selected);
  if (selected) button.setAttribute("aria-current", "true");
  else button.removeAttribute("aria-current");
}
function menuContentMarkup(menuProfiles, menuWorkspaceList, menuEditors2) {
  return `<div class="section" id="dashboard-content"><h3>Menus &amp; Content (${menuProfiles.length})</h3><div class="hint">Choose a menu from the list, then edit its content in the panel beside it.</div><div class="menus-workspace">${menuWorkspaceList}<div class="menu-workspace-editor">${menuEditors2}</div></div></div>`;
}
function arrangeMenuPanels(root, selectedMenu, cameras, _hass, menuPreviewMarkup) {
  const menuSection = root.querySelector("#dashboard-content");
  menuSection?.querySelectorAll(".menus-workspace > .menu-workspace-list").forEach((node) => node.remove());
  const previewWorkspace = menuSection?.querySelector(".menus-workspace");
  if (previewWorkspace) {
    const previewPanels = Array.from(previewWorkspace.querySelectorAll(":scope > .menu-preview-panel"));
    previewPanels.slice(1).forEach((panel) => panel.remove());
    if (!previewPanels[0]) previewWorkspace.insertAdjacentHTML("beforeend", `<aside class="menu-preview-panel"><div class="panel-heading"><div><span class="eyebrow">PREVIEW</span><h4>Menu layout</h4></div></div><p class="hint">A scaled Show 8 preview using the draft menu layout.</p><div data-menu-preview>${menuPreviewMarkup(selectedMenu)}</div><div class="preview-note">The Echo uses the selected device and its available entities when this Dash is applied.</div></aside>`);
    extendPreviewColumnOptions(previewWorkspace);
  }
  const combinedPreviewPanel = menuSection?.querySelector(".menu-preview-panel");
  const combinedPreview = combinedPreviewPanel?.querySelector("[data-menu-preview]");
  if (combinedPreviewPanel && combinedPreview) {
    root.querySelectorAll("[data-menu-card] > .visual-layout").forEach((layout) => {
      layout.dataset.menuOwner = layout.closest("[data-menu-card]")?.dataset.menuCard || "";
      layout.hidden = layout.dataset.menuOwner !== (selectedMenu?.id || "");
      combinedPreviewPanel.insertBefore(layout, combinedPreview);
    });
    root.querySelectorAll(".camera-visual-layout [data-camera-layout]").forEach((tile) => {
      const actions = tile.querySelector(".visual-layout-actions");
      const id = tile.dataset.cameraLayout || "";
      const imageUrl = String(cameras.find((camera) => camera.entityId === id)?.pictureUrl || _hass?.states?.[id]?.attributes?.entity_picture || "");
      if (imageUrl && !tile.querySelector(".camera-arranger-image")) {
        tile.style.position = "relative";
        const image = document.createElement("img");
        image.className = "camera-arranger-image";
        image.src = imageUrl;
        image.alt = "";
        image.setAttribute("aria-hidden", "true");
        image.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.3;pointer-events:none;z-index:0";
        tile.prepend(image);
        Array.from(tile.children).forEach((child) => {
          if (child !== image) {
            child.style.position = "relative";
            child.style.zIndex = "1";
          }
        });
      }
      if (actions && id && !actions.querySelector("[data-camera-settings]")) actions.insertAdjacentHTML("beforeend", `<button type="button" class="camera-settings-cog" data-camera-settings="${escapeHtml(id)}" aria-label="Open camera settings">\u2699</button>`);
    });
  }
  const menuDefaultsPanel = menuSection?.querySelector(".menu-secondary-settings");
  const previewPanel = menuSection?.querySelector(".menu-preview-panel");
  if (menuDefaultsPanel && previewPanel) previewPanel.after(menuDefaultsPanel);
  return { menuSection, previewPanel };
}
function markSelectedMenu(menuSection, selectedMenu, selectedMenuId, menuProfiles) {
  menuSection?.querySelectorAll("[data-menu-card]").forEach((card) => {
    card.hidden = card.dataset.menuCard !== selectedMenuId;
  });
  const menuEditor = menuSection?.querySelector(".menu-workspace-editor");
  menuEditor?.insertAdjacentHTML("afterbegin", `<div class="selected-menu-heading" data-selected-menu-heading><div><span class="eyebrow">EDITING MENU</span><h4>${escapeHtml(selectedMenu?.label || "Choose a menu")}</h4><p>Configure the button and the content it shows on the Echo.</p></div><span class="editing-badge">Editing</span></div>`);
  const selectedMenuCard = menuEditor?.querySelector(`[data-menu-card="${CSS.escape(selectedMenuId)}"]`);
  const menuHeading = menuSection?.querySelector("h3");
  if (menuHeading) menuHeading.textContent = `Menus & Content (${menuProfiles.length})`;
  return selectedMenuCard;
}

// src/editor/workspace.ts
var BUILDER_VERSION = "0.2.22";
function workspaceMarkup(context) {
  const {
    builderPath,
    wantedBuilderPath,
    foundationCss: foundationCss2,
    workspaceCss: workspaceCss2,
    precedenceCss: precedenceCss2,
    menuWorkspaceList,
    savedProfiles,
    selectedProfileId,
    activeTarget,
    readinessItems,
    dependencyIssues,
    sectionNavCollapsed,
    libraryMarkup: libraryMarkup2,
    dialogMarkup: dialogMarkup2,
    menuContentMarkup: menuContentMarkup2,
    menuProfiles,
    menuMarkup,
    setupMarkup: setupMarkup2,
    fields,
    savedCardLibrary,
    detectionEditors,
    headerMarkup: headerMarkup2,
    header,
    actionLibrary,
    deploymentMarkup: deploymentMarkup2,
    deployment,
    managedDashboardList,
    staleCameraRefs,
    hass,
    deploymentError,
    standardDashboards
  } = context;
  return `<style>${foundationCss2}${workspaceCss2}${precedenceCss2}
      </style>
      <nav class="section-nav${sectionNavCollapsed ? " collapsed" : ""}" aria-label="Builder workspace"><button type="button" class="section-nav-toggle" data-toggle-section-nav aria-expanded="${!sectionNavCollapsed}" aria-label="${sectionNavCollapsed ? "Expand" : "Collapse"} workspace navigation"><ha-icon icon="${sectionNavCollapsed ? "mdi:menu" : "mdi:menu-open"}"></ha-icon></button><div class="dash-apply-context" aria-label="Dash being applied"><small>Dash being applied</small><strong>${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "No Dash selected")}</strong><span>${escapeHtml(activeTarget?.label || "No Echo selected")}</span></div><button type="button" data-section-target="overview"><span class="section-nav-icon">\u2302</span><span class="section-nav-label">Overview</span></button><button type="button" data-section-target="menus"><span class="section-nav-icon">\u25A6</span><span class="section-nav-label">Menus &amp; Content</span></button><button type="button" data-section-target="controls"><span class="section-nav-icon">\u2699</span><span class="section-nav-label">Menu Bar</span></button><button type="button" data-section-target="system-setup" aria-label="System Setup" title="System Setup"><span class="section-nav-icon">\u2692</span><span class="section-nav-label">System Setup</span></button><button type="button" data-section-target="deployment"><span class="section-nav-icon">\u25A3</span><span class="section-nav-label">Deployment</span></button></nav><div class="sidebar-menu-panel" hidden>${menuWorkspaceList}</div>
      <div class="section quick-start" id="quick-start"><h3>Overview</h3><div class="hint">Choose a saved Dash, arrange its menus and controls, then apply it to an Echo.</div><ol class="quick-steps"><li><button type="button" data-section-target="overview">Choose or add a Dash</button></li><li><button type="button" data-section-target="menus">Choose menus, entities and navigation</button></li><li><button type="button" data-section-target="controls">Add clock, temperature or actions</button></li><li><button type="button" data-section-target="deployment">Save and apply to one Echo</button></li></ol><div class="readiness-grid">${readinessItems.map((item) => `<span class="readiness ${item.ok ? "ready" : "needs-attention"}">${item.ok ? "\u2713" : "!"} ${escapeHtml(item.label)}</span>`).join("")}</div>${dependencyIssues.length ? `<div class="dependency-warning"><strong>Missing card dependencies:</strong> ${escapeHtml(dependencyIssues.join(", "))}. Sync the Content Library after installing those cards before applying this Dash.</div>` : `<div class="hint readiness-ok">No missing card dependencies detected.</div>`}</div>
      ${builderPath !== wantedBuilderPath ? `<div class="section"><h3>Builder dashboard address</h3><div class="hint">Move this master builder to /${wantedBuilderPath}. Its saved setups and preview are kept; Echo dashboards are not changed.</div><button id="move-builder-path" type="button">Use builder address</button><div id="move-builder-status" class="hint" aria-live="polite"></div></div>` : ""}
      ${libraryMarkup2(savedProfiles, selectedProfileId)}
      ${dialogMarkup2}
      ${menuContentMarkup2(menuProfiles, menuWorkspaceList, menuMarkup)}
      ${setupMarkup2(fields, savedCardLibrary, detectionEditors)}
      ${headerMarkup2(header, actionLibrary)}
      ${deploymentMarkup2(deployment, managedDashboardList, staleCameraRefs, deploymentError, standardDashboards, hass)}
      `;
}
function insertAppHeader(root, context) {
  const { owner, savedProfiles, selectedProfileId } = context;
  root.querySelector(".section-nav")?.insertAdjacentHTML("beforebegin", `<header class="builder-app-header"><div class="brand-mark" aria-hidden="true"><span></span><span></span></div><div class="brand-copy"><strong>Echo Dash Builder</strong><small>v${BUILDER_VERSION}</small></div><div class="header-spacer"></div><span class="header-dash-name">${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "Choose a Dash")}</span><button type="button" id="header-save-profile" ${selectedProfileId ? "" : "disabled"}>Save Draft</button><button type="button" data-section-target="menus">Edit menus</button><button type="button" data-section-target="deployment" class="primary-action">Review deployment <span aria-hidden="true">\u2197</span></button></header>`);
}
function decorateOverview(root, context) {
  const {
    owner,
    savedProfiles,
    selectedProfileId,
    activeTarget,
    menuProfiles,
    menuToggles,
    menuStatuses,
    dependencyIssues,
    selectedTarget,
    selectedMode,
    selectedKioskMode,
    managedPreview,
    escapeHtml: escapeHtml2,
    tileCountLabel: tileCountLabel2
  } = context;
  const overview = root.querySelector("#quick-start");
  overview?.querySelector(".overview-hero")?.remove();
  if (overview && !overview.querySelector(".overview-cards")) {
    overview.insertAdjacentHTML("afterbegin", `<div class="overview-cards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:8px 0 14px"><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Dash</span><strong style="display:block;margin-top:4px">${escapeHtml2(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "Not selected")}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Echo target</span><strong style="display:block;margin-top:4px">${escapeHtml2(activeTarget?.label || "Not selected")}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Menus</span><strong style="display:block;margin-top:4px">${menuProfiles.length}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Controls &amp; status</span><strong style="display:block;margin-top:4px">${menuToggles.length + menuStatuses.length}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Deployment</span><strong style="display:block;margin-top:4px">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready" : "Needs setup"}</strong></div></div>`);
    overview.insertAdjacentHTML("beforeend", `<div class="overview-panels"><div class="overview-panel"><div class="overview-panel-heading"><h4>Dashboard structure</h4><button type="button" data-section-target="menus">Edit menus</button></div>${menuProfiles.length ? `<ul>${menuProfiles.map((menu, index) => `<li><span>${index + 1}. ${escapeHtml2(menu.label)}</span><small>${menu.action === "navigate" ? "Navigation" : tileCountLabel2((menu.cameras?.length || 0) + (menu.lights?.length || 0) + (menu.temperatures?.length || 0) + (menu.lovelace_card_ids?.length || 0))}</small></li>`).join("")}</ul>` : `<p class="hint">No menus configured yet.</p>`}</div><div class="overview-panel"><div class="overview-panel-heading"><h4>Controls &amp; status</h4><button type="button" data-section-target="controls">Manage</button></div><ul><li><span>Menu-bar toggles</span><small>${menuToggles.length}</small></li><li><span>Status displays</span><small>${menuStatuses.length}</small></li></ul></div></div>`);
    overview.querySelectorAll(".overview-cards, .overview-card, .overview-card strong").forEach((item) => item.removeAttribute("style"));
    overview.insertAdjacentHTML("afterbegin", `<div class="overview-hero"><div><h2>Overview</h2><p class="overview-hero-dash">${escapeHtml2(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "Build your Echo dashboard")}</p><p>${escapeHtml2(activeTarget?.label || "No Echo selected")} \xB7 ${menuProfiles.length} menus \xB7 ${menuToggles.length + menuStatuses.length} controls and status displays</p></div><span class="hero-state ${selectedProfileId && selectedTarget && !dependencyIssues.length ? "ready" : "draft"}">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready to apply" : "Setup in progress"}</span></div>`);
    const quickSteps = overview.querySelector(".quick-steps");
    if (quickSteps) quickSteps.innerHTML = [
      ["Choose Dash", "overview", Boolean(selectedProfileId)],
      ["Add menus & content", "menus", menuProfiles.length > 0],
      ["Set controls", "controls", menuToggles.length + menuStatuses.length > 0],
      ["Assign Echo", "deployment", Boolean(selectedTarget)],
      ["Apply to Echo", "deployment", Boolean(managedPreview)]
    ].map(([label, page, complete]) => `<li class="${complete ? "complete" : ""}"><button type="button" data-section-target="${page}">${label}</button></li>`).join("");
    const main = document.createElement("div");
    main.className = "overview-main";
    while (overview.firstChild) main.appendChild(overview.firstChild);
    overview.appendChild(main);
    overview.insertAdjacentHTML("beforeend", `<aside class="overview-rail"><div class="rail-card"><div class="panel-heading"><div><span class="eyebrow">DEVICE</span><h4>Device &amp; presentation</h4></div></div><dl><div><dt>Echo assignment</dt><dd>${escapeHtml2(activeTarget?.label || "No device selected")}</dd></div><div><dt>Presentation</dt><dd>${escapeHtml2(selectedMode)}</dd></div><div><dt>Kiosk mode</dt><dd>${escapeHtml2(selectedKioskMode)}</dd></div></dl><button type="button" data-section-target="deployment">Configure device \u2192</button></div><div class="rail-card"><div class="panel-heading"><div><span class="eyebrow">PUBLISH</span><h4>Publish status</h4></div></div><div class="rail-status ${selectedProfileId && selectedTarget && !dependencyIssues.length ? "ready" : "draft"}">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready to apply" : "Needs setup"}</div><p>${!selectedProfileId || !selectedTarget ? "Choose a Dash and Echo to prepare a deployment." : dependencyIssues.length ? "Resolve the missing card references before applying this Dash." : "Your saved Dash can be applied to the selected Echo."}</p><button type="button" data-section-target="deployment">Review deployment \u2192</button></div></aside>`);
  }
  if (overview && !overview.querySelector(".overview-hero")) overview.insertAdjacentHTML("afterbegin", `<div class="overview-hero"><div><h2>Overview</h2><p class="overview-hero-dash">${escapeHtml2(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "Build your Echo dashboard")}</p><p>${escapeHtml2(activeTarget?.label || "No Echo selected")} \xB7 ${menuProfiles.length} menus \xB7 ${menuToggles.length + menuStatuses.length} controls and status displays</p></div><span class="hero-state ${selectedProfileId && selectedTarget && !dependencyIssues.length ? "ready" : "draft"}">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready to apply" : "Setup in progress"}</span></div>`);
  root.querySelector("#setup-library h3")?.insertAdjacentHTML("afterend", `<div class="dash-library-grid">${savedProfiles.map((profile) => `<button type="button" data-profile-tile="${escapeHtml2(profile.id)}" class="dash-library-tile ${profile.id === selectedProfileId ? "current" : ""}"><span class="dash-tile-icon">\u25A3</span><strong>${escapeHtml2(profile.name)}</strong>${profile.id === selectedProfileId ? `<small>Current</small>` : ""}</button>`).join("")}<button type="button" id="new-dash-tile" class="dash-library-tile add-tile"><span>\uFF0B</span><strong>New Dash</strong></button></div>`);
}
function bindWorkspace(root, context) {
  const {
    owner,
    appliedMenuBarDashboard,
    selectedTarget,
    menuBarLayoutKey: menuBarLayoutKey2,
    menuBarTroubleshooting,
    callWS,
    render,
    localDashboardPath: localDashboardPath2,
    setLastWorkspacePage,
    getSectionNavCollapsed,
    setSectionNavCollapsed,
    menuProfiles,
    menuPreviewMarkup,
    extendPreviewColumnOptions: extendPreviewColumnOptions2,
    scalePreviewScreens,
    previewResizeObserver,
    mountRuntimePreview
  } = context;
  const pageSections = {
    overview: ["quick-start", "setup-library"],
    menus: ["dashboard-content"],
    "system-setup": ["system-setup"],
    controls: ["menu-controls"],
    deployment: ["echo-deployment"]
  };
  const selectPage = (page, scroll = false) => {
    if (!pageSections[page]) return;
    owner.activeWorkspacePage = page;
    setLastWorkspacePage(page);
    root.querySelectorAll(".section").forEach((section) => {
      const isManaged = Boolean(section.querySelector("#managed-delete-status"));
      const isAddress = Boolean(section.querySelector("#move-builder-path"));
      section.hidden = !(pageSections[page].includes(section.id) || page === "deployment" && isManaged || page === "overview" && isAddress);
    });
    const sidebarMenus = root.querySelector(".sidebar-menu-panel");
    if (sidebarMenus) sidebarMenus.hidden = page !== "menus";
    root.querySelectorAll("[data-section-target]").forEach((item) => {
      item.classList.remove("active");
      item.removeAttribute("aria-current");
    });
    root.querySelectorAll(".section-nav [data-section-target]").forEach((item) => {
      if (item.dataset.sectionTarget === page) {
        item.classList.add("active");
        item.setAttribute("aria-current", "page");
      }
    });
    if (scroll) {
      const target = root.querySelector(`#${pageSections[page][0]}`);
      const headerHeight = root.querySelector(".builder-app-header")?.getBoundingClientRect().height || 0;
      if (target) {
        const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - headerHeight - 12);
        window.scrollTo({ top, behavior: "auto" });
      }
    }
    if (scroll && page === "controls" && appliedMenuBarDashboard) {
      const warning = root.querySelector("[data-menu-bar-deployment]");
      void owner.callWS({ type: "lovelace/config", url_path: appliedMenuBarDashboard.url_path }).then((dashboard) => {
        const strategy = dashboard?.strategy;
        if (warning?.isConnected && strategy?.type === "custom:echo-show" && strategy.echo_managed === true && strategy.echo_target === selectedTarget) {
          appliedMenuBarDashboard.menuBarKey = menuBarLayoutKey2(strategy);
          warning.innerHTML = menuBarTroubleshooting(appliedMenuBarDashboard.menuBarKey);
        }
      }).catch(() => {
        if (warning?.isConnected) warning.replaceChildren();
      });
    }
  };
  root.querySelectorAll("[data-section-target]").forEach((button) => button.addEventListener("click", () => selectPage(button.dataset.sectionTarget || "", true)));
  root.querySelector("[data-toggle-section-nav]")?.addEventListener("click", () => {
    setSectionNavCollapsed(!getSectionNavCollapsed());
    owner.render();
  });
  root.querySelector("#header-save-profile")?.addEventListener("click", () => root.querySelector("#save-profile")?.click());
  root.querySelectorAll("#dashboard-content, #menu-controls").forEach((section) => section.addEventListener("click", (event) => {
    const target = event.target;
    if (target.closest("[data-preview-save-draft]")) root.querySelector("#save-profile")?.click();
    if (target.closest("[data-review-menu-bar-deployment]")) selectPage("deployment", true);
  }));
  root.querySelectorAll("[data-profile-tile]").forEach((button) => button.addEventListener("click", () => {
    const select = root.querySelector("#saved-profile");
    if (select) {
      select.value = button.dataset.profileTile || "";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }));
  root.querySelector("#new-dash-tile")?.addEventListener("click", () => root.querySelector("#add-profile")?.click());
  root.querySelector("#open-applied-preview")?.addEventListener("click", (event) => {
    const path = localDashboardPath2(event.currentTarget.dataset.dashboardPath);
    if (path) window.open(path, "_blank", "noopener");
  });
  root.querySelectorAll("[data-menu-focus]").forEach((button) => button.addEventListener("click", () => {
    const card = root.querySelector(`[data-menu-card="${CSS.escape(button.dataset.menuFocus || "")}"]`);
    owner.selectedMenuId = button.dataset.menuFocus || "";
    owner.rememberSelectedMenu();
    root.querySelectorAll("[data-menu-focus]").forEach((item) => {
      setMenuSelectionState(item, item === button);
    });
    const preview = root.querySelector("[data-menu-preview]");
    const currentMenu = owner.config.menus?.find((menu) => menu.id === owner.selectedMenuId) || menuProfiles.find((menu) => menu.id === owner.selectedMenuId);
    if (preview) {
      preview.innerHTML = menuPreviewMarkup(currentMenu);
      extendPreviewColumnOptions2(preview);
      scalePreviewScreens(preview);
      preview.querySelectorAll(".echo-preview-screen").forEach((screen) => previewResizeObserver.observe(screen));
      preview.querySelectorAll("[data-preview-columns], [data-preview-rows], [data-preview-content-overflow], [data-preview-layout-mode]").forEach((input) => input.addEventListener("change", () => {
        const changedColumns = input.matches("[data-preview-columns]") ? Math.max(0, Math.min(10, Number(input.value) || 0)) : void 0;
        const changedRows = input.matches("[data-preview-rows]") ? Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(input.value) || 0)) : void 0;
        owner.emitCurrentConfig();
        const current = owner.getCurrentConfig().menus.find((menu) => menu.id === owner.selectedMenuId);
        if (!current) return;
        if (changedColumns !== void 0) current.columns = changedColumns || void 0;
        if (changedRows !== void 0) current.rows = changedRows || void 0;
        void mountRuntimePreview(current);
      }));
      void mountRuntimePreview(currentMenu);
    }
    const selectedHeading = root.querySelector("[data-selected-menu-heading] h4");
    if (selectedHeading) selectedHeading.textContent = currentMenu?.label || "Choose a menu";
    root.querySelectorAll("[data-menu-card]").forEach((item) => {
      item.hidden = item !== card;
      if (item !== card) item.open = false;
    });
    root.querySelectorAll(".menu-preview-panel .visual-layout").forEach((layout) => {
      layout.hidden = layout.dataset.menuOwner !== (card?.dataset.menuCard || "");
    });
    if (card) {
      card.open = true;
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }));
  return selectPage;
}

// src/editor/camera-actions.ts
function bindStaleCameras(root, state, staleCameraRefs, openBuilderDialog) {
  root.querySelector("#remove-stale-cameras")?.addEventListener("click", async () => {
    if (!staleCameraRefs.length) return;
    const confirmed = await openBuilderDialog({ title: "Remove unavailable cameras?", message: `This removes ${staleCameraRefs.length} unavailable camera reference${staleCameraRefs.length === 1 ? "" : "s"} from every menu and deletes their saved camera settings. Existing Echo dashboards are not changed until you apply the Dash again.`, kind: "confirm", confirmLabel: "Remove cameras" });
    if (confirmed !== true) return;
    const remove = new Set(staleCameraRefs);
    const nextMenus = (state.config.menus || []).map((menu) => ({ ...menu, cameras: (menu.cameras || []).filter((entity) => !remove.has(entity)) }));
    const strip = (value) => Object.fromEntries(Object.entries(value || {}).filter(([key]) => !remove.has(key)));
    state.emit({ menus: nextMenus, camera_order: (state.config.camera_order || []).filter((entity) => !remove.has(entity)), camera_overlays: strip(state.config.camera_overlays), camera_spans: strip(state.config.camera_spans), camera_heights: strip(state.config.camera_heights), camera_refresh_intervals: strip(state.config.camera_refresh_intervals), camera_detections: strip(state.config.camera_detections), camera_person_entities: strip(state.config.camera_person_entities) }, true);
  });
}
function bindCameraActions(root, state) {
  const readActionLibrary = () => state.getCurrentConfig().action_library || [];
  root.querySelector("#add-camera-action")?.addEventListener("click", () => {
    const next = readActionLibrary();
    let index = next.length + 1;
    while (next.some((action) => action.id === `action-${index}`)) index += 1;
    next.push({ id: `action-${index}`, label: `Button ${index}`, service: "", target_entity: "", enabled: true });
    state.emit({ action_library: next }, true);
  });
  root.querySelectorAll("[data-action-remove]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.actionRemove || "";
    const next = readActionLibrary().filter((action) => action.id !== id);
    const assignments = { ...state.config.camera_actions || {} };
    Object.keys(assignments).forEach((camera) => {
      assignments[camera] = assignments[camera].filter((actionId) => actionId !== id);
    });
    state.emit({ action_library: next, camera_actions: assignments }, true);
  }));
  root.querySelectorAll("[data-action-label], [data-action-service], [data-action-target], [data-action-icon]").forEach((input) => input.addEventListener("change", () => state.emit({ action_library: state.getCurrentConfig().action_library }, false)));
  root.querySelectorAll("[data-camera-action-add]").forEach((button) => button.addEventListener("click", () => {
    const camera = button.dataset.cameraActionAdd || "";
    const assignments = { ...state.config.camera_actions || {} };
    const current = [...assignments[camera] || []];
    const available = readActionLibrary().find((action) => !current.includes(action.id));
    if (!available) return;
    current.push(available.id);
    assignments[camera] = current;
    state.emit({ camera_actions: assignments }, true);
  }));
  root.querySelectorAll("[data-camera-action-select]").forEach((select) => select.addEventListener("change", () => state.emit({ camera_actions: state.getCurrentConfig().camera_actions }, false)));
  root.querySelectorAll("[data-camera-action-move]").forEach((button) => button.addEventListener("click", () => {
    const row = button.closest("[data-camera-actions]");
    if (!row) return;
    const entity = row.dataset.cameraActions;
    const index = Number(button.dataset.cameraActionIndex);
    if (!entity || !Number.isInteger(index)) return;
    const config = state.getCurrentConfig();
    const list = [...config.camera_actions?.[entity] || []];
    const next = button.dataset.cameraActionMove === "up" ? index - 1 : index + 1;
    if (index < 0 || index >= list.length || next < 0 || next >= list.length) return;
    [list[index], list[next]] = [list[next], list[index]];
    state.emit({ camera_actions: { ...config.camera_actions || {}, [entity]: list } }, false);
  }));
  root.querySelectorAll("[data-camera-action-remove]").forEach((button) => button.addEventListener("click", () => {
    const row = button.closest("[data-camera-actions]");
    if (!row) return;
    const entity = row.dataset.cameraActions;
    const index = Number(button.dataset.cameraActionIndex);
    if (!entity || !Number.isInteger(index)) return;
    const config = state.getCurrentConfig();
    const list = [...config.camera_actions?.[entity] || []];
    list.splice(index, 1);
    state.emit({ camera_actions: { ...config.camera_actions || {}, [entity]: list } }, false);
  }));
}
function bindOverlay(root, state, cameras) {
  const updateOverlay = (entity) => {
    const currentConfig = state.getCurrentConfig();
    const next = { ...currentConfig.camera_overlays || {} };
    const previous = { ...next[entity] || {} };
    const show = root.querySelector(`[data-overlay-show="${entity}"]`)?.checked !== false;
    next[entity] = { ...previous, show, horizontal: root.querySelector(`[data-overlay-h="${entity}"]`)?.value || previous.horizontal || "left", vertical: root.querySelector(`[data-overlay-v="${entity}"]`)?.value || previous.vertical || "bottom", fit: root.querySelector(`[data-camera-fit="${entity}"]`)?.value || previous.fit || "adaptive" };
    root.querySelectorAll(`[data-overlay-h="${entity}"], [data-overlay-v="${entity}"]`).forEach((select) => select.closest(".overlay-position")?.classList.toggle("overlay-position-hidden", !show));
    state.emit({ camera_overlays: next }, false);
    const previewTile = root.querySelector(`[data-camera-tile="${CSS.escape(entity)}"]`);
    if (previewTile) {
      let label = previewTile.querySelector("b");
      if (show && !label) {
        label = document.createElement("b");
        label.textContent = cameras.find((camera) => camera.entityId === entity)?.label || entity;
        previewTile.prepend(label);
      }
      if (label) label.hidden = !show;
    }
    const liveCanvas = root.querySelector("[data-menu-preview] echo-menu-canvas");
    if (liveCanvas?.config && liveCanvas.setConfig) {
      const nextItems = (liveCanvas.config.items || []).map((item) => item.kind === "camera" && item.camera?.entity === entity ? { ...item, camera: { ...item.camera, name_overlay: next[entity] } } : item);
      liveCanvas.setConfig({ ...liveCanvas.config, items: nextItems });
      liveCanvas.hass = state.getHass();
    }
  };
  root.querySelectorAll("[data-overlay-show]").forEach((input) => input.addEventListener("change", () => updateOverlay(input.dataset.overlayShow || "")));
  root.querySelectorAll("[data-overlay-h], [data-overlay-v]").forEach((input) => input.addEventListener("change", () => updateOverlay(input.dataset.overlayH || input.dataset.overlayV || "")));
}
function bindDetectionChanges(root, state, cameraOrder) {
  root.querySelectorAll("[data-camera-refresh]").forEach((input) => input.addEventListener("change", () => {
    const next = { ...state.config.camera_refresh_intervals || {} };
    const entity = input.dataset.cameraRefresh || "";
    if (Number(input.value) > 0) next[entity] = Number(input.value);
    else delete next[entity];
    state.emit({ camera_refresh_intervals: next }, false);
  }));
  root.querySelector("#camera-refresh-default")?.addEventListener("change", (event) => {
    state.emit({ camera_refresh_interval: Math.max(100, Number(event.target.value)) }, false);
  });
  const updateDetections = () => {
    const current = state.getCurrentConfig();
    state.emit({ detection_types: current.detection_types, camera_detections: current.camera_detections }, false);
  };
  root.querySelectorAll("[data-detection-label], [data-detection-match], [data-detection-animation], [data-detection-color], [data-detection-badge], [data-detection-badge-text], [data-camera-detection]").forEach((input) => input.addEventListener("change", updateDetections));
  root.querySelector("#add-detection-type")?.addEventListener("click", () => {
    const next = state.getCurrentConfig().detection_types || [];
    let index = next.length + 1;
    while (next.some((type) => type.id === `detection-${index}`)) index += 1;
    state.emit({ detection_types: [...next, { id: `detection-${index}`, label: `Detection ${index}`, match: "", animation: "soft-pulse", color: "#03a9f4", show_badge: true, badge_text: `Detection ${index}` }] }, true);
  });
  root.querySelectorAll("[data-remove-detection-type]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.removeDetectionType || "";
    state.emit({ detection_types: (state.getCurrentConfig().detection_types || []).filter((type) => type.id !== id) }, true);
  }));
  root.querySelectorAll("[data-order]").forEach((input) => input.addEventListener("change", () => {
    const entity = input.dataset.order || "";
    state.emit({ camera_order: moveCameraToPosition(cameraOrder, entity, Number(input.value) - 1) });
  }));
}

// src/editor/legacy-layout.ts
function bindVisualCards(root, menuProfiles, readMenuProfiles2, applyDraft) {
  root.querySelectorAll("[data-card-order], [data-card-width], [data-card-height]").forEach((select) => select.addEventListener("change", () => {
    const menuCard = select.closest("[data-menu-card]");
    const menuId = menuCard?.dataset.menuCard || "";
    const cardId = select.dataset.cardOrder || select.dataset.cardWidth || select.dataset.cardHeight || "";
    const current = readMenuProfiles2();
    const menu = current.find((item) => item.id === menuId);
    if (!menu || !cardId) return;
    const ids = menu.lovelace_card_ids || [];
    const layouts = cardLayoutsFor(ids, menuProfiles.find((item) => item.id === menuId)?.lovelace_card_layouts);
    if (select.dataset.cardOrder) {
      const reordered = moveCardToPosition([...ids].sort((a, b) => layouts[a].order - layouts[b].order), cardId, Number(select.value) - 1);
      menu.lovelace_card_ids = reordered;
      menu.lovelace_card_layouts = reordered.reduce((next, id, index) => {
        next[id] = { ...layouts[id], order: index + 1 };
        return next;
      }, {});
    } else {
      layouts[cardId] = { ...layouts[cardId], [select.dataset.cardWidth ? "width" : "height"]: Number(select.value) };
      menu.lovelace_card_layouts = layouts;
    }
    applyDraft(current);
  }));
  const changeVisualCard = (card, change) => {
    const menuId = card.closest("[data-menu-card]")?.dataset.menuCard || "";
    const cardId = card.dataset.layoutCard || card.dataset.layoutDrag || "";
    if (!menuId || !cardId) return;
    const current = readMenuProfiles2();
    const menu = current.find((item) => item.id === menuId);
    if (!menu) return;
    const ids = menu.lovelace_card_ids || [];
    const layouts = cardLayoutsFor(ids, menu.lovelace_card_layouts);
    change(layouts[cardId], ids);
    menu.lovelace_card_layouts = layouts;
    applyDraft(current);
  };
  root.querySelectorAll("[data-layout-resize]").forEach((button) => button.addEventListener("click", () => {
    const card = button.closest("[data-layout-card]");
    if (!card) return;
    const direction = button.dataset.layoutResize;
    changeVisualCard(card, (layout) => {
      if (direction === "wider") layout.width = Math.min(3, layout.width + 1);
      if (direction === "narrower") layout.width = Math.max(1, layout.width - 1);
      if (direction === "taller") layout.height = Math.min(2, layout.height + 1);
      if (direction === "shorter") layout.height = Math.max(1, layout.height - 1);
    });
  }));
  root.querySelectorAll("[data-layout-drag]").forEach((item) => {
    item.style.touchAction = "none";
    item.style.cursor = "grab";
    let pointerOrigin;
    let pointerMoved = false;
    let pointerTarget;
    const reorderTo = (target) => {
      const draggedId = item.dataset.layoutDrag || "";
      const targetId = target.dataset.layoutDrag || "";
      if (!draggedId || !targetId || draggedId === targetId) return;
      const menuId = target.closest("[data-menu-card]")?.dataset.menuCard || "";
      const current = readMenuProfiles2();
      const menu = current.find((entry) => entry.id === menuId);
      if (!menu) return;
      const ids = menu.lovelace_card_ids || [];
      const layouts = cardLayoutsFor(ids, menu.lovelace_card_layouts);
      const ordered = [...ids].sort((a, b) => layouts[a].order - layouts[b].order);
      const reordered = moveCardToPosition(ordered, draggedId, Math.max(0, ordered.indexOf(targetId)));
      menu.lovelace_card_ids = reordered;
      menu.lovelace_card_layouts = reordered.reduce((next, id, index) => {
        next[id] = { ...layouts[id], order: index + 1 };
        return next;
      }, {});
      applyDraft(current);
    };
    item.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest("button,select,input")) return;
      pointerOrigin = { x: event.clientX, y: event.clientY };
      pointerMoved = false;
      pointerTarget = void 0;
      try {
        item.setPointerCapture(event.pointerId);
      } catch {
      }
    });
    item.addEventListener("pointermove", (event) => {
      if (!pointerOrigin) return;
      pointerMoved || (pointerMoved = Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 8);
      if (!pointerMoved) return;
      event.preventDefault();
      item.style.opacity = "0.55";
      item.style.cursor = "grabbing";
      pointerTarget = Array.from(item.parentElement?.querySelectorAll("[data-layout-drag]") || []).find((candidate) => {
        if (candidate === item) return false;
        const bounds = candidate.getBoundingClientRect();
        return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      });
    });
    item.addEventListener("pointerup", (event) => {
      if (!pointerOrigin) return;
      pointerMoved || (pointerMoved = Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 8);
      const target = pointerTarget;
      pointerOrigin = void 0;
      pointerTarget = void 0;
      item.style.opacity = "";
      item.style.cursor = "grab";
      if (pointerMoved && target) {
        event.preventDefault();
        reorderTo(target);
      }
      pointerMoved = false;
    });
    item.addEventListener("pointercancel", () => {
      pointerOrigin = void 0;
      pointerTarget = void 0;
      pointerMoved = false;
      item.style.opacity = "";
      item.style.cursor = "grab";
    });
    item.addEventListener("dragstart", (event) => {
      event.dataTransfer?.setData("text/plain", item.dataset.layoutDrag || "");
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    item.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    });
    item.addEventListener("drop", (event) => {
      event.preventDefault();
      const draggedId = event.dataTransfer?.getData("text/plain") || "";
      const targetId = item.dataset.layoutDrag || "";
      if (!draggedId || !targetId || draggedId === targetId) return;
      const menuId = item.closest("[data-menu-card]")?.dataset.menuCard || "";
      const current = readMenuProfiles2();
      const menu = current.find((entry) => entry.id === menuId);
      if (!menu) return;
      const ids = menu.lovelace_card_ids || [];
      const layouts = cardLayoutsFor(ids, menu.lovelace_card_layouts);
      const ordered = [...ids].sort((a, b) => layouts[a].order - layouts[b].order);
      const reordered = moveCardToPosition(ordered, draggedId, Math.max(0, ordered.indexOf(targetId)));
      menu.lovelace_card_ids = reordered;
      menu.lovelace_card_layouts = reordered.reduce((next, id, index) => {
        next[id] = { ...layouts[id], order: index + 1 };
        return next;
      }, {});
      applyDraft(current);
    });
  });
}
function bindCameraLayout(root, cameraOrder, state) {
  const { menuPreviewMarkup, mountRuntimePreview } = state;
  root.querySelectorAll("[data-span]").forEach((input) => input.addEventListener("change", () => {
    const next = { ...state.config.camera_spans || {} };
    next[input.dataset.span || ""] = Number(input.value);
    state.emit({ camera_spans: next }, false);
    const preview = root.querySelector("[data-menu-preview]");
    if (preview) {
      const current = state.getCurrentConfig().menus.find((menu) => menu.id === state.selectedMenuId);
      preview.innerHTML = menuPreviewMarkup(current);
      extendPreviewColumnOptions(preview);
      void mountRuntimePreview(current);
    }
  }));
  root.querySelectorAll("[data-native-size]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.nativeId || "";
    const layouts = { ...state.config.menus?.find((m) => m.id === state.selectedMenuId)?.item_layouts || {} };
    const current = layouts[id] || {};
    const columns = Number(state.config.menus?.find((m) => m.id === state.selectedMenuId)?.columns) || 3;
    const action = button.dataset.nativeSize;
    layouts[id] = { ...current, width: Math.max(1, Math.min(columns, Number(current.width || 1) + (action === "wider" ? 1 : action === "narrower" ? -1 : 0))), height: Math.max(1, Math.min(2, Number(current.height || 1) + (action === "taller" ? 1 : action === "shorter" ? -1 : 0))) };
    state.emit({ menus: state.getCurrentConfig().menus.map((m) => m.id === state.selectedMenuId ? { ...m, item_layouts: layouts } : m) }, true);
  }));
  root.querySelectorAll("[data-native-move]").forEach((button) => button.addEventListener("click", () => {
    const menu = state.getCurrentConfig().menus.find((m) => m.id === state.selectedMenuId);
    const id = button.dataset.nativeId || "";
    if (!menu || !id) return;
    const items = [...menu.lights || [], ...menu.temperatures || []];
    const index = items.indexOf(id);
    const delta = button.dataset.nativeMove === "up" ? -1 : 1;
    const target = index + delta;
    if (index < 0 || target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    state.emit({ menus: state.getCurrentConfig().menus.map((m) => m.id === menu.id ? { ...m, lights: items.filter((item) => (m.lights || []).includes(item)), temperatures: items.filter((item) => (m.temperatures || []).includes(item)) } : m) }, true);
  }));
  root.querySelectorAll("[data-canvas-size]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.canvasId || "";
    const menuId = button.closest("[data-menu-card]")?.dataset.menuCard || state.selectedMenuId;
    const menu = state.getCurrentConfig().menus.find((entry) => entry.id === menuId);
    if (!menu || !id) return;
    const layouts = { ...menu.canvas_layouts || {} };
    const entityId = id.replace(/^[^:]+:/, "");
    const current = layouts[id] || (id.startsWith("camera:") ? { width: Number(state.config.camera_spans?.[entityId]) || 1, height: Number(state.config.camera_heights?.[entityId]) || 1 } : id.startsWith("card:") ? { width: Number(menu.lovelace_card_layouts?.[entityId]?.width) || 1, height: Number(menu.lovelace_card_layouts?.[entityId]?.height) || 1 } : { width: Number(menu.item_layouts?.[entityId]?.width) || 1, height: Number(menu.item_layouts?.[entityId]?.height) || 1 });
    const action = button.dataset.canvasSize;
    layouts[id] = { width: Math.max(1, Math.min(Number(menu.columns) || 6, Number(current.width || 1) + (action === "wider" ? 1 : action === "narrower" ? -1 : 0))), height: Math.max(1, Math.min(3, Number(current.height || 1) + (action === "taller" ? 1 : action === "shorter" ? -1 : 0))) };
    const order = Array.from(button.closest("[data-unified-canvas]")?.querySelectorAll("[data-canvas-item]") || []).map((item) => item.dataset.canvasItem || "").filter(Boolean);
    state.emit({ menus: state.getCurrentConfig().menus.map((entry) => entry.id === menuId ? { ...entry, canvas_order: order, canvas_layouts: layouts } : entry) }, true);
  }));
  root.querySelectorAll("[data-canvas-item]").forEach((item) => {
    item.style.touchAction = "none";
    let origin;
    let target;
    let moved = false;
    const finish = (dropTarget) => {
      const sourceId = item.dataset.canvasItem || "";
      const targetId = dropTarget?.dataset.canvasItem || "";
      origin = void 0;
      target = void 0;
      item.style.opacity = "";
      item.style.cursor = "grab";
      if (!moved || !sourceId || !targetId || sourceId === targetId) {
        moved = false;
        return;
      }
      const menuId = item.closest("[data-menu-card]")?.dataset.menuCard || state.selectedMenuId;
      const menus = state.getCurrentConfig().menus.map((entry) => {
        if (entry.id !== menuId) return entry;
        const ids = [...entry.canvas_order || []];
        const all = Array.from(item.parentElement?.querySelectorAll("[data-canvas-item]") || []).map((node) => node.dataset.canvasItem || "").filter(Boolean);
        const order = [...ids.filter((id) => all.includes(id)), ...all.filter((id) => !ids.includes(id))];
        const from = order.indexOf(sourceId);
        const to = order.indexOf(targetId);
        if (from < 0 || to < 0) return entry;
        order.splice(from, 1);
        order.splice(to, 0, sourceId);
        return { ...entry, canvas_order: order };
      });
      moved = false;
      state.emit({ menus }, true);
    };
    item.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest("button")) return;
      origin = { x: event.clientX, y: event.clientY };
      target = void 0;
      moved = false;
      try {
        item.setPointerCapture(event.pointerId);
      } catch {
      }
    });
    item.addEventListener("pointermove", (event) => {
      if (!origin) return;
      moved || (moved = Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8);
      if (!moved) return;
      event.preventDefault();
      item.style.opacity = ".55";
      item.style.cursor = "grabbing";
      target = Array.from(item.parentElement?.querySelectorAll("[data-canvas-item]") || []).find((candidate) => candidate !== item && (() => {
        const bounds = candidate.getBoundingClientRect();
        return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      })());
    });
    item.addEventListener("pointerup", () => finish(target));
    item.addEventListener("pointercancel", () => {
      origin = void 0;
      target = void 0;
      moved = false;
      item.style.opacity = "";
      item.style.cursor = "grab";
    });
  });
  root.querySelectorAll("[data-camera-height]").forEach((input) => input.addEventListener("change", () => {
    const next = { ...state.config.camera_heights || {} };
    next[input.dataset.cameraHeight || ""] = Number(input.value);
    state.emit({ camera_heights: next }, false);
  }));
  root.querySelectorAll("[data-camera-size]").forEach((button) => button.addEventListener("click", () => {
    const entity = button.dataset.cameraId || "";
    const spans = { ...state.config.camera_spans || {} };
    const heights = { ...state.config.camera_heights || {} };
    const current = button.dataset.cameraSize === "wider" || button.dataset.cameraSize === "narrower" ? Math.max(1, Math.min(3, Number(spans[entity]) || 1)) : Math.max(1, Math.min(2, Number(heights[entity]) || 1));
    const value = button.dataset.cameraSize === "wider" ? Math.min(3, current + 1) : button.dataset.cameraSize === "narrower" ? Math.max(1, current - 1) : button.dataset.cameraSize === "taller" ? Math.min(2, current + 1) : Math.max(1, current - 1);
    if (button.dataset.cameraSize === "wider" || button.dataset.cameraSize === "narrower") spans[entity] = value;
    else heights[entity] = value;
    state.emit({ camera_spans: spans, camera_heights: heights }, true);
  }));
  root.querySelectorAll("[data-camera-settings]").forEach((button) => button.addEventListener("click", () => {
    const entity = button.dataset.cameraSettings || "";
    const details = root.querySelector(`details[data-camera-appearance="${CSS.escape(`${state.selectedMenuId}::${entity}`)}"]`);
    if (details) {
      details.open = true;
      details.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }));
  root.querySelectorAll("[data-camera-resize]").forEach((handle) => {
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const tile = handle.closest("[data-camera-tile]");
      const wall = tile?.parentElement;
      if (!tile || !wall) return;
      event.preventDefault();
      const startX = event.clientX, startY = event.clientY;
      const startWidth = tile.getBoundingClientRect().width, startHeight = tile.getBoundingClientRect().height;
      const columns = Math.max(1, Number(getComputedStyle(wall).gridTemplateColumns.split(" ").length));
      const gap = Number.parseFloat(getComputedStyle(wall).columnGap) || 0;
      const cellWidth = (wall.clientWidth - gap * Math.max(0, columns - 1)) / columns;
      const entity = handle.dataset.cameraResize || "";
      const finish = (moveEvent) => {
        const nextSpan = Math.max(1, Math.min(3, Math.round((startWidth + moveEvent.clientX - startX + gap) / Math.max(1, cellWidth + gap))));
        const nextHeight = Math.max(1, Math.min(3, Math.round((startHeight + moveEvent.clientY - startY) / Math.max(1, startHeight))));
        const spans = { ...state.config.camera_spans || {} }, heights = { ...state.config.camera_heights || {} };
        spans[entity] = nextSpan;
        heights[entity] = nextHeight;
        const positions = state.config.camera_layout_mode === "manual" ? { ...state.config.camera_positions || {} } : void 0;
        state.emit({ camera_spans: spans, camera_heights: heights, ...positions && Object.keys(positions).length ? { camera_positions: positions, camera_layout_mode: "manual" } : {} }, true);
        window.removeEventListener("pointerup", finish);
      };
      window.addEventListener("pointerup", finish, { once: true });
    });
  });
  root.querySelectorAll("[data-camera-move]").forEach((button) => button.addEventListener("click", () => {
    const entity = button.dataset.cameraId || "";
    const currentOrder = Array.isArray(state.config.camera_order) ? [...state.config.camera_order] : [...cameraOrder];
    const index = currentOrder.indexOf(entity);
    if (index < 0) return;
    const nextIndex = button.dataset.cameraMove === "up" ? Math.max(0, index - 1) : Math.min(currentOrder.length - 1, index + 1);
    if (nextIndex === index) return;
    [currentOrder[index], currentOrder[nextIndex]] = [currentOrder[nextIndex], currentOrder[index]];
    state.emit({ camera_order: currentOrder }, true);
  }));
  root.querySelectorAll(".camera-visual-layout [data-camera-layout]").forEach((item) => {
    item.style.touchAction = "none";
    let origin;
    let moved = false;
    let target;
    const reorder = (dropTarget, sourceEntity = item.dataset.cameraLayout || "") => {
      const entity = sourceEntity;
      const targetEntity = dropTarget.dataset.cameraLayout || "";
      if (!entity || !targetEntity || entity === targetEntity) return;
      const currentOrder = Array.isArray(state.config.camera_order) ? [...state.config.camera_order] : [...cameraOrder];
      const from = currentOrder.indexOf(entity);
      const to = currentOrder.indexOf(targetEntity);
      if (from < 0 || to < 0 || from === to) return;
      currentOrder.splice(from, 1);
      currentOrder.splice(to, 0, entity);
      state.emit({ camera_order: currentOrder }, true);
    };
    item.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest("button")) return;
      origin = { x: event.clientX, y: event.clientY };
      moved = false;
      target = void 0;
      try {
        item.setPointerCapture(event.pointerId);
      } catch {
      }
    });
    item.addEventListener("pointermove", (event) => {
      if (!origin) return;
      moved || (moved = Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8);
      if (!moved) return;
      event.preventDefault();
      item.style.opacity = "0.55";
      item.style.cursor = "grabbing";
      target = Array.from(item.parentElement?.querySelectorAll("[data-camera-layout]") || []).find((candidate) => {
        if (candidate === item) return false;
        const bounds = candidate.getBoundingClientRect();
        return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      });
    });
    item.addEventListener("pointerup", (event) => {
      if (!origin) return;
      moved || (moved = Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8);
      const dropTarget = target;
      origin = void 0;
      target = void 0;
      item.style.opacity = "";
      item.style.cursor = "grab";
      if (moved && dropTarget) {
        event.preventDefault();
        reorder(dropTarget);
      }
      moved = false;
    });
    item.addEventListener("pointercancel", () => {
      origin = void 0;
      target = void 0;
      moved = false;
      item.style.opacity = "";
      item.style.cursor = "grab";
    });
    item.addEventListener("dragstart", (event) => {
      event.dataTransfer?.setData("text/plain", item.dataset.cameraLayout || "");
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    item.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    });
    item.addEventListener("drop", (event) => {
      event.preventDefault();
      const entity = event.dataTransfer?.getData("text/plain") || "";
      if (entity && entity !== item.dataset.cameraLayout) reorder(item, entity);
    });
  });
}

// src/editor/menu-actions.ts
function rememberOpenPickers(root, openMenuPickers) {
  root.querySelectorAll("[data-menu-card]").forEach((card) => {
    const id = card.dataset.menuCard || "";
    openMenuPickers[id] = Object.fromEntries(Array.from(card.querySelectorAll("details.content-picker[data-menu-picker]"), (picker) => [picker.dataset.menuPicker || "", picker.open]));
  });
}
function bindMenuBasics(root, state, emitCurrentConfig, getCurrentConfig, mountRuntimePreview) {
  const { readMenuProfiles: readMenuProfiles2, emit } = state;
  root.querySelectorAll("[data-menu-default]").forEach((input) => input.addEventListener("change", () => {
    const menus = readMenuProfiles2();
    const menuId = input.closest("[data-menu-card]")?.dataset.menuCard || "";
    const default_menu_id = input.checked ? menuId : menus[0]?.id || "";
    emit({ menus, default_menu_id }, true);
  }));
  root.querySelectorAll("[data-menu-order]").forEach((input) => input.addEventListener("change", () => {
    const menus = readMenuProfiles2();
    const menuId = input.closest("[data-menu-card]")?.dataset.menuCard || "";
    const from = menus.findIndex((menu) => menu.id === menuId);
    const to = Math.max(0, Math.min(menus.length - 1, Number(input.value) - 1));
    if (from < 0 || from === to) return;
    const [moved] = menus.splice(from, 1);
    menus.splice(to, 0, moved);
    emit({ menus }, true);
  }));
  root.querySelectorAll("[data-menu-action], [data-menu-destination], [data-menu-source], [data-menu-icon-placement], [data-menu-content-overflow], [data-menu-columns], [data-menu-rows], [data-preview-content-overflow], [data-preview-columns], [data-preview-rows], [data-preview-layout-mode], [data-order], [data-overlay-h], [data-overlay-v], [data-span], [data-camera-fit], [data-camera-refresh], #camera-refresh-default, #kiosk-mode").forEach((input) => input.addEventListener("change", () => {
    const changedColumns = input.matches("[data-preview-columns]") ? Math.max(0, Math.min(10, Number(input.value) || 0)) : void 0;
    const changedRows = input.matches("[data-preview-rows]") ? Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(input.value) || 0)) : void 0;
    emitCurrentConfig();
    if (input.matches("[data-camera-fit], [data-menu-columns], [data-menu-rows], [data-menu-content-overflow], [data-preview-columns], [data-preview-rows], [data-preview-content-overflow], [data-preview-layout-mode]")) {
      const current = getCurrentConfig().menus.find((menu) => menu.id === state.selectedMenuId);
      if (current) {
        if (changedColumns !== void 0) current.columns = changedColumns || void 0;
        if (changedRows !== void 0) current.rows = changedRows || void 0;
        void mountRuntimePreview(current);
      }
    }
  }));
}
function bindMenuUpdates(root, { readMenuProfiles: readMenuProfiles2, emit }) {
  const updateMenus = (rerender = false, persist = true) => {
    if (persist) emit({ menus: readMenuProfiles2() }, rerender);
    if (!rerender) {
      root.querySelectorAll("[data-menu-card]").forEach((card, index) => {
        const menu = readMenuProfiles2()[index];
        if (!menu) return;
        const counts = {
          cameras: ["[data-menu-camera]", "Cameras", menu.cameras?.length || 0],
          lights: ["[data-menu-light]", "Choose lights", menu.lights?.length || 0],
          temperatures: ["[data-menu-temperature]", "Temperature sensors", menu.temperatures?.length || 0],
          cards: ["[data-menu-lovelace-card]:checked", "Saved cards", menu.lovelace_card_ids?.length || 0]
        };
        card.querySelectorAll("details.content-picker[data-menu-picker]").forEach((picker) => {
          const [selector, name, count] = counts[picker.dataset.menuPicker || ""] || ["", "", 0];
          const title = picker.querySelector("summary");
          if (title) {
            title.textContent = `${name} \xB7 ${count} selected`;
          }
        });
      });
    }
  };
  root.querySelectorAll("[data-menu-label], [data-menu-icon], [data-menu-icon-entity], [data-menu-custom-destination]").forEach((input) => input.addEventListener("change", () => {
    const card = input.closest("[data-menu-card]");
    const index = Array.from(root.querySelectorAll("[data-menu-card]")).indexOf(card);
    const label = card?.querySelector("[data-menu-label]")?.value.trim() || `Menu ${index + 1}`;
    if (card) card.querySelector("summary").textContent = `Menu ${index + 1}: ${label}`;
    updateMenus();
  }));
  return updateMenus;
}
function bindInclusion(root, state, applyDraft) {
  const { readMenuProfiles: readMenuProfiles2, emit, rememberPickers } = state;
  root.querySelectorAll("[data-menu-action]").forEach((select) => select.addEventListener("change", () => {
    const menus = readMenuProfiles2();
    const menu = menus.find((item) => item.id === select.closest("[data-menu-card]")?.dataset.menuCard);
    emit({ menus }, true);
  }));
  root.querySelectorAll("[data-menu-lovelace-card], [data-menu-camera], [data-menu-light], [data-menu-temperature]").forEach((input) => input.addEventListener("change", () => {
    const card = input.closest("[data-menu-card]");
    const picker = input.closest("details[data-menu-picker]");
    picker?.querySelector(".tile-add-warning")?.remove();
    const current = readMenuProfiles2();
    const menu = current.find((item) => item.id === card?.dataset.menuCard);
    if (!menu) return;
    const kind = input.hasAttribute("data-menu-camera") ? "camera" : input.hasAttribute("data-menu-light") ? "light" : input.hasAttribute("data-menu-temperature") ? "sensor" : "card";
    if (input.checked) {
      const id = `${kind}:${input.value}`;
      const canvas = root.querySelector(".runtime-preview-content echo-menu-canvas");
      const grid = menu.id === state.selectedMenuId ? canvas?.getGridPlacement() : void 0;
      const reject = (message) => {
        input.checked = false;
        const warning = document.createElement("p");
        warning.className = "tile-add-warning";
        warning.setAttribute("role", "alert");
        warning.textContent = message;
        input.closest("label")?.after(warning);
      };
      if (!grid) {
        reject("The menu preview is loading. Try adding the tile again.");
        return;
      }
      const occupied = Object.values(grid.positions);
      const maxRows = menu.content_overflow === "scroll" ? grid.rows + 1 : Math.max(1, menu.rows || grid.rows);
      let free;
      for (let row = 1; row <= maxRows && !free; row++) {
        for (let column = 1; column <= grid.columns; column++) {
          if (occupied.some((tile) => row >= tile.row && row < tile.row + tile.height && column >= tile.column && column < tile.column + tile.width)) continue;
          free = { row, column, width: 1, height: 1 };
          break;
        }
      }
      if (!free) {
        reject("No room for this tile. Add grid rows or columns, or change Content below menu to Scrollable.");
        return;
      }
      if (occupied.length || menu.rows || menu.columns || menu.layout_mode === "manual") {
        menu.canvas_layouts = { ...menu.canvas_layouts, ...grid.positions, [id]: free };
        menu.canvas_order = [.../* @__PURE__ */ new Set([...menu.canvas_order || [], ...Object.keys(grid.positions), id])];
        menu.layout_mode = "manual";
        menu.columns = grid.columns;
      }
    }
    if (kind === "card") menu.lovelace_card_layouts = cardLayoutsFor(menu.lovelace_card_ids || [], menu.lovelace_card_layouts);
    rememberPickers();
    applyDraft(current);
  }));
}
function bindMenuOrdering(root, { readMenuProfiles: readMenuProfiles2, emit, rememberPickers }, filterArea) {
  root.querySelectorAll("[data-menu-destination]").forEach((select) => select.addEventListener("change", () => {
    emit({ menus: readMenuProfiles2() }, true);
  }));
  root.querySelectorAll("[data-light-order]").forEach((select) => select.addEventListener("change", () => {
    const card = select.closest("[data-menu-card]");
    const menuId = card?.dataset.menuCard || "";
    const lightId = select.dataset.lightId || "";
    if (!menuId || !lightId) return;
    const menus = readMenuProfiles2();
    const menu = menus.find((entry) => entry.id === menuId);
    if (!menu) return;
    menu.lights = moveCardToPosition([...menu.lights || []], lightId, Number(select.value) - 1);
    emit({ menus }, true);
  }));
  root.querySelectorAll("[data-menu-area]").forEach((select) => select.addEventListener("change", () => {
    const card = select.closest("[data-menu-card]");
    const menuId = card?.dataset.menuCard;
    if (!menuId) return;
    rememberPickers();
    filterArea(menuId, select.value);
  }));
}
function bindMenuList(root, state, openMenuCards) {
  const { readMenuProfiles: readMenuProfiles2, emit } = state;
  root.querySelectorAll("[data-remove-menu]").forEach((button) => button.addEventListener("click", () => {
    const removedId = button.closest("[data-menu-card]")?.dataset.menuCard;
    const next = readMenuProfiles2().filter((menu) => menu.id !== removedId);
    if (next.length) {
      state.selectedMenuId = next[0].id;
      const default_menu_id = state.defaultMenuId === removedId ? next[0].id : state.defaultMenuId || next[0].id;
      emit({ menus: next, default_menu_id }, true);
    }
  }));
  root.querySelector("#add-menu")?.addEventListener("click", () => {
    const next = readMenuProfiles2();
    let index = next.length + 1;
    while (next.some((menu) => menu.id === `menu-${index}`)) index += 1;
    next.push({ id: `menu-${index}`, label: `Menu ${index}`, icon: "mdi:view-dashboard", cameras: [], lights: [], temperatures: [], action: "view", destination: "" });
    state.selectedMenuId = `menu-${index}`;
    openMenuCards[`menu-${index}`] = true;
    emit({ menus: next, default_menu_id: state.defaultMenuId || next[0]?.id }, true);
    setTimeout(() => {
      const card = state.root?.querySelector(`[data-menu-card="${CSS.escape(`menu-${index}`)}"]`);
      if (card) {
        card.open = true;
        openMenuCards[`menu-${index}`] = true;
      }
    }, 0);
  });
}

// src/editor/icons.ts
async function loadMdiIconNames(cache) {
  if (cache.mdiIconNames.length) return cache.mdiIconNames;
  if (!cache.mdiIconLoad) cache.mdiIconLoad = fetch("https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.css").then((response) => response.ok ? response.text() : "").then((css) => Array.from(css.matchAll(/\.mdi-([a-z0-9-]+)::?before/g), (match) => `mdi:${match[1]}`)).then((names) => [...new Set(names)].sort()).catch(() => []);
  cache.mdiIconNames = await cache.mdiIconLoad;
  return cache.mdiIconNames;
}
function bindIconPickers(root, loadIcons, updateMenus, updateToggles) {
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") root.querySelectorAll(".icon-picker[open]").forEach((picker) => picker.removeAttribute("open"));
  });
  root.addEventListener("click", (event) => {
    const target = event.target;
    if (!target.closest(".icon-picker")) root.querySelectorAll(".icon-picker[open]").forEach((picker) => picker.removeAttribute("open"));
  });
  const showMenuIcon = (card, icon) => {
    const preview = card.querySelector("[data-icon-preview]");
    if (preview) preview.innerHTML = icon ? `<ha-icon icon="${escapeHtml(icon)}"></ha-icon>` : "No icon";
  };
  root.querySelectorAll("[data-menu-icon]").forEach((input) => input.addEventListener("input", () => {
    const card = input.closest("[data-menu-card]");
    if (card) showMenuIcon(card, input.value.trim());
  }));
  const bindIconChoice = (button) => button.addEventListener("click", () => {
    const card = button.closest("[data-menu-card]");
    const input = card?.querySelector("[data-menu-icon]");
    if (!card || !input) return;
    input.value = button.dataset.menuIconChoice || "";
    showMenuIcon(card, input.value);
    card.querySelector(".icon-picker")?.removeAttribute("open");
    updateMenus();
  });
  root.querySelectorAll("[data-menu-icon-choice]").forEach(bindIconChoice);
  root.querySelectorAll("[data-icon-search]").forEach((input) => input.addEventListener("input", async () => {
    const picker = input.closest(".icon-picker");
    const options = picker?.querySelector(".icon-options");
    const status = picker?.querySelector(".icon-search-status");
    const query = input.value.trim().toLowerCase();
    if (!options || !status) return;
    if (!query) {
      options.innerHTML = MENU_ICON_CHOICES.map(([value, label]) => iconChoiceMarkup(value, label)).join("");
      status.textContent = "";
      options.querySelectorAll("[data-menu-icon-choice]").forEach(bindIconChoice);
      return;
    }
    status.textContent = "Searching the Material Design icon library\u2026";
    const names = await loadIcons();
    if (input.value.trim().toLowerCase() !== query) return;
    const matches = names.filter((name) => name.includes(query)).slice(0, 48);
    options.innerHTML = matches.map((name) => iconChoiceMarkup(name, name.slice(4))).join("");
    status.textContent = matches.length ? `${matches.length} matching icons shown.` : names.length ? "No matching icons found." : "The full icon library could not be loaded; common choices remain available.";
    options.querySelectorAll("[data-menu-icon-choice]").forEach(bindIconChoice);
  }));
  const showToggleIcon = (card, icon) => {
    const preview = card.querySelector("[data-toggle-icon-preview]");
    if (preview) preview.innerHTML = icon ? `<ha-icon icon="${escapeHtml(icon)}"></ha-icon>` : "No icon";
  };
  root.querySelectorAll("[data-toggle-icon]").forEach((input) => input.addEventListener("input", () => {
    const card = input.closest("[data-toggle-card]");
    if (card) showToggleIcon(card, input.value.trim());
  }));
  const bindToggleIconChoice = (button) => button.addEventListener("click", () => {
    const card = button.closest("[data-toggle-card]");
    const input = card?.querySelector("[data-toggle-icon]");
    if (!card || !input) return;
    input.value = button.dataset.toggleIconChoice || "";
    showToggleIcon(card, input.value);
    card.querySelector(".icon-picker")?.removeAttribute("open");
    updateToggles();
  });
  root.querySelectorAll("[data-toggle-icon-choice]").forEach(bindToggleIconChoice);
  root.querySelectorAll("[data-toggle-icon-search]").forEach((input) => input.addEventListener("input", async () => {
    const picker = input.closest(".icon-picker");
    const options = picker?.querySelector(".icon-options");
    const status = picker?.querySelector(".icon-search-status");
    const query = input.value.trim().toLowerCase();
    if (!options || !status) return;
    if (!query) {
      options.innerHTML = MENU_ICON_CHOICES.map(([value, label]) => toggleIconChoiceMarkup(value, label)).join("");
      status.textContent = "";
      options.querySelectorAll("[data-toggle-icon-choice]").forEach(bindToggleIconChoice);
      return;
    }
    status.textContent = "Searching the Material Design icon library\u2026";
    const names = await loadIcons();
    if (input.value.trim().toLowerCase() !== query) return;
    const matches = names.filter((name) => name.includes(query)).slice(0, 48);
    options.innerHTML = matches.map((name) => toggleIconChoiceMarkup(name, name.slice(4))).join("");
    status.textContent = matches.length ? `${matches.length} matching icons shown.` : names.length ? "No matching icons found." : "The full icon library could not be loaded; common choices remain available.";
    options.querySelectorAll("[data-toggle-icon-choice]").forEach(bindToggleIconChoice);
  }));
}

// src/editor/clip-target.ts
function dashCastReady(hass) {
  return Boolean(hass?.services?.echo_dash_builder?.deploy_dashcast) && (hass?.states?.["sensor.echo_dash_builder_status"] ?? hass?.states?.["sensor.dashcast_deployment_status"])?.attributes?.credential_configured !== false;
}
function bindClipTarget(value, target, hass) {
  const visit = (node) => {
    if (Array.isArray(node)) return node.map(visit);
    if (!node || typeof node !== "object") return node;
    if (node.type === "custom:echo-frigate-events-card") {
      const services = hass?.services?.esphome || {};
      const name = [target.actionPrefix, target.key].map((prefix) => prefix + "_play_video").find((candidate) => Object.hasOwnProperty.call(services, candidate));
      if (!name) throw new Error(`${target.label} has no ESPHome play_video action. Choose another Echo or remove Clips.`);
      return { ...node, play_video_action: "esphome." + name };
    }
    return Object.fromEntries(Object.entries(node).map(([key, item]) => [key, visit(item)]));
  };
  return visit(value);
}

// src/editor/card-holder.ts
function newCardId() {
  return typeof crypto?.randomUUID === "function" ? `lovelace-${crypto.randomUUID()}` : `lovelace-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
async function createCardHolder(callWS, config) {
  const current = String(config.card_holder_url_path || "");
  const dashboards = await callWS({ type: "lovelace/dashboards/list" });
  const existing = Array.isArray(dashboards) ? dashboards.find((item) => item.url_path === current || item.url_path === "echo-show-custom-card-holder") : void 0;
  if (existing?.url_path) return String(existing.url_path);
  const urlPath = "echo-show-custom-card-holder";
  const created = await callWS({ type: "lovelace/dashboards/create", url_path: urlPath, title: "Echo Show Custom Card Holder", show_in_sidebar: false, require_admin: false });
  await callWS({ type: "lovelace/config/save", url_path: String(created.url_path || urlPath), config: {
    title: "Echo Show Custom Card Holder",
    views: [{ title: "Cards", path: "cards", cards: [] }]
  } });
  return String(created.url_path || urlPath);
}
async function syncCardLibrary(callWS, holderPath, readLibrary) {
  const holder = await callWS({ type: "lovelace/config", url_path: holderPath });
  const cards = [];
  (Array.isArray(holder?.views) ? holder.views : []).forEach((view, viewIndex) => {
    (Array.isArray(view?.cards) ? view.cards : []).forEach((config, position) => {
      if (config && typeof config === "object") cards.push({ config, view_path: String(view.path || viewIndex), position });
    });
  });
  const library = readLibrary();
  return reconcileCardLibrary(Array.isArray(library) ? library : [], cards, holderPath, newCardId);
}
async function resolveLovelaceCards(callWS, config, menus) {
  const selectedIds = selectedLovelaceCardIds(menus);
  if (!selectedIds.size) return {};
  const holderPath = String(config.card_holder_url_path || "");
  if (!holderPath) throw new Error("Open the Custom Card Holder and sync its card library before applying this setup.");
  const holder = await callWS({ type: "lovelace/config", url_path: holderPath });
  const cards = [];
  (Array.isArray(holder?.views) ? holder.views : []).forEach((view) => (Array.isArray(view?.cards) ? view.cards : []).forEach((card) => {
    if (card && typeof card === "object") cards.push(card);
  }));
  const library = Array.isArray(config.card_library) ? config.card_library : [];
  const resolved = {};
  for (const id of selectedIds) {
    const entry = library.find((item) => item.id === id);
    const card = entry && cards.find((item) => cardFingerprint(item) === entry.fingerprint);
    if (!entry || entry.missing || !card) throw new Error(`The selected Lovelace Card (${entry?.name || id}) is missing from the Custom Card Holder.`);
    resolved[id] = card;
  }
  return resolved;
}
function bindHolderActions(root, cardLibrary, menuProfiles, editor) {
  root.querySelectorAll("[data-card-library-name]").forEach((input) => input.addEventListener("change", async () => {
    const id = input.dataset.cardLibraryName || "";
    const name = input.value.trim();
    if (!id || !name) return;
    const nextLibrary = cardLibrary.map((card) => card.id === id ? { ...card, name } : card);
    const status = root.querySelector("#card-holder-status");
    try {
      await editor.persistBuilderConfig({ ...editor.getCurrentConfig(), card_library: nextLibrary });
      editor.config = { ...editor.config, card_library: nextLibrary };
      if (status) status.textContent = `Saved the display name for ${name}.`;
    } catch (error) {
      if (status) status.textContent = `Could not save that card name: ${String(error)}`;
    }
  }));
  root.querySelectorAll("[data-remove-missing-card]").forEach((button) => button.addEventListener("click", () => {
    const cardId = button.dataset.removeMissingCard || "";
    const card = cardLibrary.find((entry) => entry.id === cardId);
    if (!cardId || !card) return;
    const menusUsing = menuProfiles.filter((menu) => (menu.lovelace_card_ids || []).includes(cardId)).map((menu) => menu.label);
    const menuText = menusUsing.length ? ` from ${menusUsing.join(", ")}` : "";
    if (!window.confirm(`Remove the missing card \u201C${card.name || "Unnamed card"}\u201D${menuText}? This deletes its menu references.`)) return;
    const menus = editor.getCurrentConfig().menus.map((menu) => {
      const ids = Array.isArray(menu.lovelace_card_ids) ? menu.lovelace_card_ids.filter((id) => id !== cardId) : [];
      const layouts = { ...menu.lovelace_card_layouts || {} };
      delete layouts[cardId];
      const canvasLayouts = { ...menu.canvas_layouts || {} };
      delete canvasLayouts[`card:${cardId}`];
      return { ...menu, lovelace_card_ids: ids, lovelace_card_layouts: layouts, canvas_order: (menu.canvas_order || []).filter((id) => id !== `card:${cardId}`), canvas_layouts: canvasLayouts };
    });
    editor.emit({ menus, card_library: cardLibrary.filter((entry) => entry.id !== cardId) }, true);
  }));
  root.querySelector("#open-card-holder")?.addEventListener("click", async () => {
    const status = root.querySelector("#card-holder-status");
    try {
      if (status) status.textContent = "Opening the native Lovelace card holder\u2026";
      const holderPath = await createCardHolder(editor.callWS, editor.config);
      const next = { ...editor.getCurrentConfig(), card_holder_url_path: holderPath };
      await editor.persistBuilderConfig(next);
      window.location.assign(`/${holderPath}/cards`);
    } catch (error) {
      if (status) status.textContent = `Could not open the card holder: ${String(error)}`;
    }
  });
  root.querySelector("#sync-card-holder")?.addEventListener("click", async () => {
    const status = root.querySelector("#card-holder-status");
    const holderPath = String(editor.config.card_holder_url_path || "");
    if (!holderPath) return;
    try {
      if (status) status.textContent = "Syncing cards saved in the native Lovelace holder\u2026";
      const card_library = await syncCardLibrary(editor.callWS, holderPath, () => editor.config.card_library);
      const next = { ...editor.getCurrentConfig(), card_library };
      await editor.persistBuilderConfig(next);
      editor.config = next;
      editor.render();
      const nextStatus = editor.shadowRoot?.querySelector("#card-holder-status");
      if (nextStatus) nextStatus.textContent = `Synced ${card_library.filter((card) => !card.missing).length} cards.`;
    } catch (error) {
      if (status) status.textContent = `Could not sync the card library: ${String(error)}`;
    }
  });
}

// src/editor/presentation.ts
async function applyEchoPresentationControls(root, target, editor) {
  for (const control of target?.presentationControls || []) {
    const input = root.querySelector(`[data-echo-control="${CSS.escape(control.entity)}"]`);
    if (!input || !editor.hass?.callService) continue;
    if (control.domain === "switch") await editor.hass.callService("switch", input.checked ? "turn_on" : "turn_off", { entity_id: control.entity });
    else if (control.domain === "number" || control.domain === "input_number") {
      const value = Number(input.value);
      if (Number.isFinite(value)) await editor.hass.callService(control.domain, "set_value", { entity_id: control.entity, value });
    } else if (control.domain === "select" && input.value) {
      await editor.hass.callService("select", "select_option", { entity_id: control.entity, option: input.value });
    }
  }
}
function bindTargetAndStandard(root, targets2, editor) {
  const { emit } = editor;
  root.querySelector("#echo-target")?.addEventListener("change", (event) => {
    const key = event.target.value;
    const target = targets2.find((item) => item.key === key);
    editor.clearDeploymentError();
    emit({
      echo_target: key,
      echo_mode: "Streamed",
      echo_dashboard_when_idle: Boolean(target && editor.hass?.states[target.idle]?.state === "on")
    });
  });
  root.querySelector("#echo-apply-standard")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const status = root.querySelector("#standard-dashboard-status");
    const target = targets2.find((item) => item.key === (root.querySelector("#echo-target")?.value || ""));
    const title = root.querySelector("#standard-dashboard")?.value || "";
    if (!target || !title) {
      if (status) status.textContent = "Select an Echo Show and a dashboard first.";
      return;
    }
    button.disabled = true;
    if (status) status.textContent = "Assigning the standard dashboard\u2026";
    try {
      const dashboard = editor.standardDashboards.find((item) => item.title === title);
      if (!dashboard?.url_path) throw new Error(`The selected dashboard \u201C${title}\u201D no longer exists.`);
      const mode = "Streamed";
      const idle = root.querySelector("#echo-idle")?.checked || false;
      await editor.hass?.callService?.("select", "select_option", { entity_id: target.dashboard, option: mode });
      await editor.hass?.callService?.("switch", idle ? "turn_on" : "turn_off", { entity_id: target.idle });
      await applyEchoPresentationControls(root, target, editor);
      if (target.attachMode === "service") {
        const backendDeploy = dashCastReady(editor.hass);
        if (backendDeploy) {
          await editor.hass?.callService?.("echo_dash_builder", "deploy_dashcast", { device: target.actionPrefix, dashboard_path: `/${dashboard.url_path}`, mode, dashboard_entity: target.dashboard });
        } else {
          await editor.hass?.callService?.("esphome", `${target.actionPrefix}_dashboard_path`, { path: `/${dashboard.url_path}` });
          await editor.hass?.callService?.("esphome", `${target.actionPrefix}_dashboard_show`, {});
        }
      } else {
        const options = editor.hass?.states?.[target.dashboardToShow]?.attributes?.options || [];
        if (!options.includes(title)) throw new Error(`Home Assistant has not listed \u201C${title}\u201D in this Echo\u2019s Dashboard to show options yet.`);
        await editor.hass?.callService?.("select", "select_option", { entity_id: target.dashboardToShow, option: title });
      }
      if (status) status.textContent = `Applied standard dashboard \u201C${title}\u201D to ${target.label}.`;
    } catch (error) {
      if (status) status.textContent = `Could not apply the standard dashboard: ${String(error)}`;
    } finally {
      button.disabled = false;
    }
  });
}
function bindConnectionFields(root, emit) {
  root.querySelector("#dashcast-enabled")?.addEventListener("change", (event) => emit({ dashcast_enabled: event.target.checked }, false));
  root.querySelector("#dashcast-url")?.addEventListener("change", (event) => {
    const address = event.target.value.trim().replace(/^https?:\/\//i, "");
    emit({ dashcast_server_address: address, dashcast_url: address }, false);
  });
  root.querySelector("#dashcast-test")?.addEventListener("click", async () => {
    const status = root.querySelector("#dashcast-status");
    const url = root.querySelector("#dashcast-url")?.value.trim() || "";
    if (!/^(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\]):(?:[1-9][0-9]{0,4})$/.test(url)) {
      if (status) status.textContent = "Enter the DashCast address as host:port, for example dashcast.example:9555.";
      return;
    }
    if (status) status.textContent = "Testing connection\u2026";
    try {
      if (status) status.textContent = "Address format accepted. TECHO5 will verify the encrypted connection when the Echo connects.";
    } catch (error) {
      if (status) status.textContent = `Address validation failed: ${String(error).replace(/^Error:\s*/, "")}`;
    }
  });
  root.querySelector("#echo-idle")?.addEventListener("change", (event) => emit({ echo_dashboard_when_idle: event.target.checked }));
}

// src/editor/profile-model.ts
var profileSettings = (profile) => profile.settings || {
  menus: profile.menus || [],
  default_menu_id: profile.default_menu_id || profile.menus?.[0]?.id,
  menu_toggles: profile.menu_toggles || [],
  menu_statuses: profile.menu_statuses || [],
  menu_bar_layout: profile.menu_bar_layout || {},
  menu_bar_active_color: profile.menu_bar_active_color || "#03a9f4",
  camera_order: profile.camera_order || [],
  camera_layout_mode: profile.camera_layout_mode || "auto",
  camera_positions: profile.camera_positions || {},
  camera_overlays: profile.camera_overlays || {},
  camera_spans: profile.camera_spans || {},
  camera_heights: profile.camera_heights || {},
  camera_refresh_interval: profile.camera_refresh_interval || 3e3,
  camera_refresh_intervals: profile.camera_refresh_intervals || {},
  camera_person_entities: profile.camera_person_entities || {},
  person_detection: profile.person_detection || {},
  detection_types: profile.detection_types || [],
  camera_detections: profile.camera_detections || {},
  action_library: profile.action_library || [],
  camera_actions: profile.camera_actions || {},
  kiosk_mode: profile.kiosk_mode || "inherit",
  echo_target: profile.echo_target || "",
  echo_mode: "Streamed",
  echo_dashboard_when_idle: Boolean(profile.echo_dashboard_when_idle)
};
var dashSettings = (config) => ({
  menus: config.menus || [],
  default_menu_id: config.default_menu_id || config.menus?.[0]?.id,
  menu_toggles: config.menu_toggles || [],
  menu_statuses: config.menu_statuses || [],
  menu_bar_layout: config.menu_bar_layout || {},
  menu_bar_active_color: config.menu_bar_active_color || "#03a9f4",
  camera_order: config.camera_order || [],
  camera_layout_mode: config.camera_layout_mode || "auto",
  camera_positions: config.camera_positions || {},
  camera_overlays: config.camera_overlays || {},
  camera_spans: config.camera_spans || {},
  camera_heights: config.camera_heights || {},
  camera_refresh_interval: config.camera_refresh_interval || 3e3,
  camera_refresh_intervals: config.camera_refresh_intervals || {},
  camera_person_entities: config.camera_person_entities || {},
  person_detection: config.person_detection || {},
  detection_types: config.detection_types || [],
  camera_detections: config.camera_detections || {},
  action_library: config.action_library || [],
  camera_actions: config.camera_actions || {},
  kiosk_mode: kioskModeSetting(config.kiosk_mode, "inherit"),
  echo_target: config.echo_target || "",
  echo_mode: "Streamed",
  echo_dashboard_when_idle: Boolean(config.echo_dashboard_when_idle),
  dashcast_url: String(config.dashcast_url || ""),
  dashcast_enabled: Boolean(config.dashcast_enabled)
});

// src/editor/device-resolution.ts
function targetClipResolution(target) {
  const value = `${target?.key || ""} ${target?.label || ""}`.toLowerCase();
  return /show\s*5|echo\s*5/.test(value) ? "show5" : "show8";
}
function targetClipResolutionLabel(target) {
  return targetClipResolution(target) === "show5" ? "960 \xD7 480" : "1280 \xD7 800";
}

// src/editor/apply.ts
function deploymentErrorMessage(error) {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const details = error;
    for (const value of [details.message, details.error, details.description]) {
      if (typeof value === "string" && value.trim()) return value;
    }
    try {
      return JSON.stringify(error);
    } catch {
    }
  }
  return String(error);
}
function bindManagedApply(root, context, editor) {
  const { canApplyDash, targets: targets2, selectedProfileId, savedProfiles, openBuilderDialog, cameras, lights, temperatures } = context;
  root.querySelector("#echo-create-dashboard")?.addEventListener("click", async (event) => {
    if (!canApplyDash) return;
    const button = event.currentTarget;
    let status = root.querySelector("#echo-create-status");
    const target = targets2.find((item) => item.key === (root.querySelector("#echo-target")?.value || ""));
    if (!target) {
      if (status) status.textContent = "Select an Echo Show first.";
      return;
    }
    if (!target.canAttach) {
      if (status) status.textContent = "This Echo is not ready to attach. Open Troubleshooting for the missing controls.";
      return;
    }
    if (!selectedProfileId || !savedProfiles.some((profile) => profile.id === selectedProfileId)) {
      if (status) status.textContent = "Select a Dash from the Dash Library before applying it to an Echo.";
      return;
    }
    const confirmed = await openBuilderDialog({ title: `Apply this Dash to ${target.label}?`, message: "This will create or update the builder dashboard for this Echo and make it the active dashboard.", kind: "confirm", confirmLabel: "Apply Dash" });
    if (!confirmed) return;
    button.disabled = true;
    if (status) status.textContent = "Applying this setup\u2026";
    let created;
    let reusedExisting = false;
    let attached = false;
    let showError = "";
    let previousDashboardConfig = null;
    let urlPath = "";
    const priorDeviceState = {
      dashboard: editor.hass?.states?.[target.dashboard]?.state,
      idle: editor.hass?.states?.[target.idle]?.state,
      dashboardToShow: editor.hass?.states?.[target.dashboardToShow]?.state,
      presentation: Object.fromEntries((target.presentationControls || []).map((control) => [control.entity, editor.hass?.states?.[control.entity]?.state]))
    };
    let priorManagedDashboards = [];
    try {
      const currentDraft = editor.getCurrentConfig();
      const workingConfig = { ...currentDraft, menus: seedMenuCanvasOrder(currentDraft.menus || []) };
      const selectedDash = savedProfiles.find((profile) => profile.id === selectedProfileId);
      const savedDash = { ...selectedDash, menus: workingConfig.menus || [], settings: dashSettings(workingConfig) };
      const currentConfig = {
        ...workingConfig,
        saved_profiles: [...savedProfiles.filter((profile) => profile.id !== savedDash.id), savedDash],
        active_profile_id: savedDash.id
      };
      const configuredMenus = getMenuProfiles(currentConfig, cameras, lights, temperatures);
      const invalidNavigation = configuredMenus.find((menu) => menu.action === "navigate" && !localDashboardPath(menu.destination));
      if (invalidNavigation) throw new Error(`Menu \u201C${invalidNavigation.label}\u201D needs a valid Home Assistant destination path, such as /lovelace/0.`);
      const lovelaceCards = bindClipTarget(await resolveLovelaceCards((message) => editor.callWS(message), currentConfig, configuredMenus), target, editor.hass);
      await editor.persistBuilderConfig(currentConfig);
      editor.config = { ...currentConfig, echo_managed: false };
      const existing = await editor.callWS({ type: "lovelace/dashboards/list" });
      const storageDashboards = (Array.isArray(existing) ? existing : []).filter((item) => item.mode === "storage" && item.id && item.url_path);
      const managedForTarget = await Promise.all(storageDashboards.map(async (dashboard) => {
        const saved = await editor.callWS({ type: "lovelace/config", url_path: dashboard.url_path });
        const strategy = saved?.strategy;
        return strategy?.type === "custom:echo-show" && strategy.echo_managed === true && String(strategy.echo_target || "") === target.key ? { id: String(dashboard.id), title: String(dashboard.title || dashboard.url_path), url_path: String(dashboard.url_path), target: target.key } : null;
      }));
      priorManagedDashboards = managedForTarget.filter((dashboard) => Boolean(dashboard));
      const savedProfile = savedProfiles.find((item) => item.id === selectedProfileId);
      const profileName = savedProfile?.name || "";
      const baseTitle = [target.label.trim() || "Echo Show", profileName].filter(Boolean).join(" \u2014 ");
      const slug = baseTitle.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "echo-show";
      const selectedDashboardTitle = String(editor.hass?.states[target.dashboardToShow]?.state || "");
      const existingForTarget = priorManagedDashboards.find((dashboard) => dashboard.title === selectedDashboardTitle) || priorManagedDashboards[0];
      let title;
      if (existingForTarget) {
        created = existingForTarget;
        reusedExisting = true;
        urlPath = existingForTarget.url_path;
        title = existingForTarget.title;
        previousDashboardConfig = await editor.callWS({ type: "lovelace/config", url_path: urlPath });
      } else {
        const usedPaths = new Set(storageDashboards.map((item) => String(item.url_path || "")));
        urlPath = slug;
        let suffix = 2;
        while (usedPaths.has(urlPath)) urlPath = `${slug}-${suffix++}`;
        title = suffix === 2 ? baseTitle : `${baseTitle} ${suffix - 1}`;
        created = await editor.callWS({ type: "lovelace/dashboards/create", url_path: urlPath, title, show_in_sidebar: false, require_admin: false });
      }
      const menus = configuredMenus.map((menu) => ({
        ...menu,
        frigate_override: { ...menu.frigate_override, resolution: targetClipResolution(target) }
      }));
      const strategyConfig = {
        type: "custom:echo-show",
        title,
        menus,
        menu_toggles: currentConfig.menu_toggles,
        menu_statuses: currentConfig.menu_statuses,
        menu_bar_layout: currentConfig.menu_bar_layout,
        echo_managed: true,
        included_cameras: currentConfig.included_cameras,
        included_lights: currentConfig.included_lights,
        menu: currentConfig.menu,
        lovelace_cards: lovelaceCards,
        frigate_defaults: { ...currentConfig.frigate_defaults, resolution: targetClipResolution(target) },
        kiosk_mode: kioskModeSetting(currentConfig.kiosk_mode, "enabled"),
        camera_overlays: currentConfig.camera_overlays,
        camera_spans: currentConfig.camera_spans,
        camera_heights: currentConfig.camera_heights,
        min_tile_width: currentConfig.min_tile_width,
        camera_layout_mode: currentConfig.camera_layout_mode,
        camera_positions: currentConfig.camera_positions,
        camera_order: currentConfig.camera_order,
        camera_refresh_interval: currentConfig.camera_refresh_interval,
        camera_refresh_intervals: currentConfig.camera_refresh_intervals,
        camera_person_entities: currentConfig.camera_person_entities,
        person_detection: currentConfig.person_detection,
        detection_types: currentConfig.detection_types,
        camera_detections: currentConfig.camera_detections,
        echo_target: target.key,
        echo_dashboard: title,
        echo_mode: "Streamed",
        echo_dashboard_when_idle: currentConfig.echo_dashboard_when_idle
      };
      await editor.callWS({ type: "lovelace/config/save", url_path: urlPath, config: { strategy: strategyConfig } });
      const mode = "Streamed";
      const idle = root.querySelector("#echo-idle")?.checked || false;
      if (!editor.hass?.callService) throw new Error("Home Assistant device controls are unavailable.");
      await editor.hass.callService("select", "select_option", { entity_id: target.dashboard, option: mode });
      await editor.hass.callService("switch", idle ? "turn_on" : "turn_off", { entity_id: target.idle });
      await applyEchoPresentationControls(root, target, editor);
      const backendDeploy = dashCastReady(editor.hass);
      if (backendDeploy) {
        await editor.hass.callService("echo_dash_builder", "deploy_dashcast", { device: target.actionPrefix, dashboard_path: `/${urlPath}`, mode, dashboard_entity: target.dashboard });
      }
      if (target.attachMode === "service") {
        if (!backendDeploy) {
          await editor.hass.callService("esphome", `${target.actionPrefix}_dashboard_path`, { path: `/${urlPath}` });
          await editor.hass.callService("esphome", `${target.actionPrefix}_dashboard_show`, {});
        }
      } else {
        const options = editor.hass.states?.[target.dashboardToShow]?.attributes?.options || [];
        if (!options.includes(title)) throw new Error(`Home Assistant has not listed \u201C${title}\u201D in this Echo\u2019s Dashboard to show options yet.`);
        await editor.hass.callService("select", "select_option", { entity_id: target.dashboardToShow, option: title });
      }
      attached = true;
      const retained = [];
      const removalErrors = [];
      for (const previous of priorManagedDashboards) {
        if (previous.id === String(created.id)) continue;
        try {
          await editor.callWS({ type: "lovelace/dashboards/delete", dashboard_id: previous.id });
        } catch (error) {
          retained.push(previous);
          removalErrors.push(`${previous.title}: ${String(error)}`);
        }
      }
      editor.managedDashboards = [
        ...editor.managedDashboards.filter((dashboard) => dashboard.target !== target.key),
        ...retained,
        { id: String(created.id), title, url_path: urlPath, target: target.key, menuBarKey: menuBarLayoutKey(strategyConfig) }
      ];
      editor.managedDashboardsLoaded = true;
      editor.deploymentError = "";
      editor.render();
      status = editor.shadowRoot?.querySelector("#echo-create-status") || null;
      if (status) {
        status.textContent = (removalErrors.length ? `Applied the setup to ${target.label}. Home Assistant could not remove every previous builder dashboard, so those are still listed for removal: ${removalErrors.join("; ")}` : priorManagedDashboards.length ? `Applied the setup to ${target.label}; its previous builder dashboard${priorManagedDashboards.length === 1 ? " was" : "s were"} replaced. Your saved setups and builder preview remain.` : `Applied the setup to ${target.label}. Your saved setups and builder preview remain.`) + (showError ? ` The dashboard was attached, but could not be shown immediately: ${showError}` : "");
      }
    } catch (error) {
      editor.deploymentError = deploymentErrorMessage(error);
      if (reusedExisting && previousDashboardConfig && !attached) {
        try {
          await editor.callWS({ type: "lovelace/config/save", url_path: urlPath, config: previousDashboardConfig });
        } catch (rollbackError) {
          editor.deploymentError += ` Rollback of the previous dashboard also failed: ${String(rollbackError)}`;
        }
      }
      if (!attached && editor.hass?.callService) {
        const rollbackErrors = [];
        const restore = async (label, operation) => {
          try {
            await operation();
          } catch (restoreError) {
            rollbackErrors.push(`${label}: ${String(restoreError)}`);
          }
        };
        if (priorDeviceState.dashboard) await restore("dashboard mode", () => editor.hass.callService("select", "select_option", { entity_id: target.dashboard, option: priorDeviceState.dashboard }));
        if (priorDeviceState.idle) await restore("idle switch", () => editor.hass.callService("switch", priorDeviceState.idle === "on" ? "turn_on" : "turn_off", { entity_id: target.idle }));
        if (target.attachMode !== "service" && priorDeviceState.dashboardToShow) await restore("dashboard selection", () => editor.hass.callService("select", "select_option", { entity_id: target.dashboardToShow, option: priorDeviceState.dashboardToShow }));
        for (const control of target.presentationControls || []) {
          const previous = priorDeviceState.presentation?.[control.entity];
          if (previous === void 0 || previous === null || previous === "unknown" || previous === "unavailable") continue;
          await restore(control.label, () => {
            if (control.domain === "switch") return editor.hass.callService("switch", previous === "on" ? "turn_on" : "turn_off", { entity_id: control.entity });
            if (control.domain === "select") return editor.hass.callService("select", "select_option", { entity_id: control.entity, option: previous });
            if (control.domain === "number" || control.domain === "input_number") return editor.hass.callService(control.domain, "set_value", { entity_id: control.entity, value: Number(previous) });
            return Promise.resolve();
          });
        }
        if (rollbackErrors.length) editor.deploymentError += ` Rollback of device presentation also failed: ${rollbackErrors.join("; ")}`;
      }
      if (created?.id && !attached && !reusedExisting) {
        try {
          await editor.callWS({ type: "lovelace/dashboards/delete", dashboard_id: created.id });
          if (status) status.textContent = `Could not apply the dashboard to ${target.label}; the unattached dashboard was removed. ${String(error)}`;
        } catch (cleanupError) {
          editor.managedDashboards.push({ id: String(created.id), title: String(created.title || target.label), url_path: String(created.url_path || ""), target: target.key });
          editor.managedDashboardsLoaded = true;
          editor.render();
          status = editor.shadowRoot?.querySelector("#echo-create-status") || null;
          if (status) status.textContent = `The dashboard could not be attached, and Home Assistant could not remove it. It is listed below so you can remove it. ${String(error)} (${String(cleanupError)})`;
        }
      } else if (created?.id && attached) {
        editor.managedDashboards = [
          ...editor.managedDashboards.filter((dashboard) => dashboard.target !== target.key),
          ...priorManagedDashboards,
          { id: String(created.id), title: String(created.title || target.label), url_path: String(created.url_path || ""), target: target.key }
        ];
        editor.managedDashboardsLoaded = true;
        editor.render();
        status = editor.shadowRoot?.querySelector("#echo-create-status") || null;
        if (status) status.textContent = `The dashboard was attached to ${target.label}, but its status could not be refreshed: ${String(error)}`;
      } else if (status) status.textContent = `Could not create the dashboard: ${editor.deploymentError}`;
      const feedback = status?.textContent || `Could not apply the dashboard: ${editor.deploymentError}`;
      editor.render();
      status = editor.shadowRoot?.querySelector("#echo-create-status") || null;
      if (status) status.textContent = feedback;
    } finally {
      const currentButton = editor.shadowRoot?.querySelector("#echo-create-dashboard");
      if (currentButton === button) button.disabled = !canApplyDash;
    }
  });
}

// src/editor/builder-storage.ts
async function ensureBuilderTitle(callWS, location) {
  const urlPath = location.pathname.split("/").filter(Boolean)[0];
  const wantedBuilderPath = "echo-show-dash-builder";
  const legacyBuilderPath = "echo-show-html-dash-builder";
  if (urlPath === legacyBuilderPath) {
    try {
      const dashboards = await callWS({ type: "lovelace/dashboards/list" });
      if (!Array.isArray(dashboards)) return;
      if (!dashboards.some((item) => String(item.url_path) === wantedBuilderPath)) {
        const source = await callWS({ type: "lovelace/config", url_path: legacyBuilderPath });
        await callWS({ type: "lovelace/dashboards/create", url_path: wantedBuilderPath, title: "Echo Show Dash Builder", show_in_sidebar: true, require_admin: false });
        await callWS({ type: "lovelace/config/save", url_path: wantedBuilderPath, config: source });
      }
      const old = dashboards.find((item) => String(item.url_path) === legacyBuilderPath);
      if (old?.id) await callWS({ type: "lovelace/dashboards/delete", dashboard_id: old.id });
      location.assign(`/${wantedBuilderPath}/home`);
    } catch {
    }
    return;
  }
  if (urlPath !== wantedBuilderPath) return;
  const title = "Echo Show Dash Builder";
  try {
    const dashboards = await callWS({ type: "lovelace/dashboards/list" });
    const dashboard = Array.isArray(dashboards) ? dashboards.find((item) => String(item.url_path) === urlPath) : void 0;
    if (dashboard?.id && dashboard.title !== title) {
      await callWS({ type: "lovelace/dashboards/update", dashboard_id: dashboard.id, title, icon: dashboard.icon || null, show_in_sidebar: dashboard.show_in_sidebar !== false, require_admin: dashboard.require_admin === true });
    }
    const config = await callWS({ type: "lovelace/config", url_path: urlPath });
    if ((config?.strategy?.type === "custom:echo-show" || config?.strategy?.type === "custom:echo-show-editor") && (config.strategy.title !== title || config.strategy.type !== "custom:echo-show" || config.strategy.echo_managed !== false)) {
      await callWS({ type: "lovelace/config/save", url_path: urlPath, config: { strategy: { ...config.strategy, type: "custom:echo-show", title, echo_managed: false } } });
    }
  } catch {
  }
}
async function persistBuilderConfig(callWS, location, config) {
  const masterUrlPath = location.pathname.split("/").filter(Boolean)[0];
  if (!masterUrlPath) throw new Error("Could not identify this builder dashboard to save the current setup.");
  const masterDashboard = await callWS({ type: "lovelace/config", url_path: masterUrlPath });
  if (masterDashboard?.strategy?.type !== "custom:echo-show" || masterDashboard.strategy.echo_managed) {
    throw new Error("This setup can only be saved from the Echo dashboard builder.");
  }
  await callWS({
    type: "lovelace/config/save",
    url_path: masterUrlPath,
    config: { strategy: { ...masterDashboard.strategy, ...config, echo_managed: false } }
  });
}
function bindDashboardMaintenance(root, editor) {
  const { callWS, location, builderPath, wantedBuilderPath, openBuilderDialog } = editor;
  root.querySelectorAll("[data-delete-managed]").forEach((button) => button.addEventListener("click", async () => {
    const dashboard = editor.managedDashboards.find((item) => item.id === button.dataset.deleteManaged);
    if (!dashboard || await openBuilderDialog({ title: `Remove \u201C${dashboard.title}\u201D?`, message: `This removes the managed dashboard at ${dashboard.url_path}. It does not remove the Echo device.`, kind: "confirm", confirmLabel: "Remove dashboard" }) !== true) return;
    try {
      await callWS({ type: "lovelace/dashboards/delete", dashboard_id: dashboard.id });
      editor.managedDashboards = editor.managedDashboards.filter((item) => item.id !== dashboard.id);
      editor.render();
      const message = editor.shadowRoot?.querySelector("#managed-delete-status");
      if (message) message.textContent = `Removed \u201C${dashboard.title}\u201D.`;
    } catch (error) {
      const message = editor.shadowRoot?.querySelector("#managed-delete-status");
      if (message) message.textContent = `Could not remove \u201C${dashboard.title}\u201D: ${String(error)}`;
    }
  }));
  root.querySelector("#move-builder-path")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const status = root.querySelector("#move-builder-status");
    button.disabled = true;
    if (status) status.textContent = "Moving the builder dashboard\u2026";
    try {
      const dashboards = await callWS({ type: "lovelace/dashboards/list" });
      if (!Array.isArray(dashboards)) throw new Error("Home Assistant did not return the dashboard list.");
      if (dashboards.some((dashboard) => String(dashboard.url_path) === wantedBuilderPath)) throw new Error(`/${wantedBuilderPath} is already in use.`);
      const source = await callWS({ type: "lovelace/config", url_path: builderPath });
      await callWS({ type: "lovelace/dashboards/create", url_path: wantedBuilderPath, title: "Echo Show Dash Builder", show_in_sidebar: true, require_admin: false });
      await callWS({ type: "lovelace/config/save", url_path: wantedBuilderPath, config: source });
      const old = dashboards.find((dashboard) => String(dashboard.url_path) === builderPath);
      if (old?.id) await callWS({ type: "lovelace/dashboards/delete", dashboard_id: old.id });
      location.assign(`/${wantedBuilderPath}/home`);
    } catch (error) {
      if (status) status.textContent = `Could not move the builder address: ${String(error)}`;
      button.disabled = false;
    }
  });
}

// src/editor/event-settings.ts
var defaults = {
  enabled: true,
  frigate_client_id: "frigate",
  cameras: [],
  labels: [],
  event_count: 20,
  history_hours: 0,
  columns: 4,
  refresh_seconds: 30,
  duration: 180,
  resolution: "720p",
  acceleration: "auto",
  show_boxes: true,
  show_confidence: true,
  show_camera: true,
  show_time: true
};
function bindEventSettings(root, config, hass, read, emit) {
  const setup = root.querySelector("#system-setup");
  if (!setup) return;
  const status = Object.values(hass?.states || {}).find((state) => state.attributes?.frigate_sources && "credential_configured" in state.attributes);
  const sources = status?.attributes?.frigate_sources || {};
  const panel = document.createElement("section");
  panel.className = "system-setup-card";
  panel.innerHTML = `<h4>Frigate Events</h4>
    <p class="hint">Set defaults for Echo Frigate Events cards. Save Draft, then apply each Dash to update its Echo. Standalone cards keep their own settings.</p>
    <div class="row"><label>Settings for <select></select></label></div>
    <div class="event-fields" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));gap:14px;align-items:end"></div>
    <p class="hint">Leave cameras or detections empty for all. History of 0 includes all available events. Screen fit preserves proportions. GPU requires NVIDIA export support. Playback settings use the native integration.</p>`;
  setup.querySelector(".saved-card-library")?.before(panel);
  if (!panel.parentElement) setup.append(panel);
  const scope = panel.querySelector("select");
  scope.add(new Option("All Dashes", ""));
  for (const menu of config.menus || []) scope.add(new Option("This Dash \xB7 " + menu.label, menu.id));
  const fields = panel.querySelector(".event-fields");
  function render() {
    const current = read();
    const menu = current.menus?.find((m) => m.id === scope.value);
    const values = { ...defaults, ...current.frigate_defaults, ...menu?.frigate_override };
    fields.replaceChildren();
    function save(key, value) {
      const now = read();
      if (!menu) emit({ frigate_defaults: { ...now.frigate_defaults, [key]: value } });
      else emit({ menus: now.menus?.map((m) => m.id === menu.id ? { ...m, frigate_override: { ...m.frigate_override, [key]: value } } : m) });
    }
    function field(title, control) {
      const label = document.createElement("label");
      label.style.cssText = "display:grid;gap:5px;min-width:0";
      control.style.minWidth = "0";
      label.append(title, control);
      fields.append(label);
    }
    function choose(title, key, choices) {
      const select = document.createElement("select");
      for (const [id, text] of Object.entries(choices)) select.add(new Option(text, id));
      select.value = String(values[key]);
      select.onchange = () => {
        save(key, select.value);
        if (key === "frigate_client_id") {
          save("cameras", []);
          save("labels", []);
          render();
        }
      };
      field(title, select);
    }
    function number(title, key, min, max) {
      const input = document.createElement("input");
      input.type = "number";
      input.min = String(min);
      input.max = String(max);
      input.value = String(values[key]);
      input.onchange = () => {
        const n = Math.min(max, Math.max(min, Math.round(input.valueAsNumber || min)));
        input.value = String(n);
        save(key, n);
      };
      field(title, input);
    }
    function toggle(title, key) {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = Boolean(values[key]);
      input.onchange = () => save(key, input.checked);
      const label = document.createElement("label");
      label.style.cssText = "display:flex;gap:8px;align-items:center;min-height:40px";
      label.append(input, title);
      fields.append(label);
    }
    toggle("Enable Frigate Events", "enabled");
    const ids = /* @__PURE__ */ new Set([...Object.keys(sources), values.frigate_client_id]);
    if (Object.keys(sources).length) choose("Frigate instance", "frigate_client_id", Object.fromEntries([...ids].map((id) => [id, id])));
    else {
      const input = document.createElement("input");
      input.type = "text";
      input.value = values.frigate_client_id;
      input.onchange = () => {
        if (/^[\w-]+$/.test(input.value)) save("frigate_client_id", input.value);
        else input.value = values.frigate_client_id;
      };
      field("Frigate instance ID", input);
    }
    for (const key of ["cameras", "labels"]) {
      const options = sources[values.frigate_client_id]?.[key] || [];
      const title = key === "cameras" ? "Cameras" : "Detection types";
      if (!options.length) {
        const input = document.createElement("input");
        input.type = "text";
        input.placeholder = "All \xB7 comma-separated names";
        input.value = values[key].join(", ");
        input.onchange = () => save(key, input.value.split(",").map((s) => s.trim()).filter(Boolean));
        field(title, input);
        continue;
      }
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      details.append(summary);
      const selected = new Set(values[key]);
      const refresh = () => {
        summary.textContent = title + " \xB7 " + (selected.size || "All");
      };
      refresh();
      for (const name of /* @__PURE__ */ new Set([...options, ...selected])) {
        const label = document.createElement("label");
        label.style.display = "block";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = selected.has(name);
        input.onchange = () => {
          if (input.checked) selected.add(name);
          else selected.delete(name);
          save(key, [...selected]);
          refresh();
        };
        label.append(input, " " + name);
        details.append(label);
      }
      fields.append(details);
    }
    number("Event limit", "event_count", 1, 100);
    number("History (hours)", "history_hours", 0, 8760);
    number("Gallery columns", "columns", 1, 6);
    number("Refresh (seconds)", "refresh_seconds", 10, 3600);
    number("Maximum clip (seconds)", "duration", 3, 180);
    choose("Playback resolution", "resolution", { "480p": "480p", "720p": "720p", show5: "Show 5 \xB7 960 \xD7 480", show8: "Show 8 \xB7 1280 \xD7 800" });
    choose("Hardware acceleration", "acceleration", { auto: "Auto", gpu: "GPU (NVIDIA)", cpu: "CPU" });
    toggle("Bounding boxes", "show_boxes");
    toggle("Detection confidence", "show_confidence");
    toggle("Camera name", "show_camera");
    toggle("Timestamp", "show_time");
    if (menu) {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.textContent = "Use global defaults";
      reset.onclick = () => {
        emit({ menus: read().menus?.map((m) => m.id === menu.id ? { ...m, frigate_override: void 0 } : m) });
        render();
      };
      fields.append(reset);
    }
  }
  scope.onchange = render;
  render();
}

// src/editor/discovery.ts
async function scanManaged(callWS, complete) {
  let result;
  try {
    const dashboards = await callWS({ type: "lovelace/dashboards/list" });
    const storageDashboards = (Array.isArray(dashboards) ? dashboards : []).filter((dashboard) => dashboard.mode === "storage" && dashboard.id && dashboard.url_path);
    const managed = await Promise.all(storageDashboards.map(async (dashboard) => {
      try {
        const saved = await callWS({ type: "lovelace/config", url_path: dashboard.url_path });
        const strategy = saved?.strategy;
        if (strategy?.type === "custom:echo-show" && strategy.echo_managed === true) {
          if (dashboard.show_in_sidebar !== false) await callWS({ type: "lovelace/dashboards/update", dashboard_id: dashboard.id, title: dashboard.title || dashboard.url_path, icon: dashboard.icon || null, show_in_sidebar: false, require_admin: dashboard.require_admin === true });
          return { id: String(dashboard.id), title: String(dashboard.title || dashboard.url_path), url_path: String(dashboard.url_path), target: String(strategy.echo_target || ""), menuBarKey: menuBarLayoutKey(strategy) };
        }
        return null;
      } catch {
        return null;
      }
    }));
    result = { ok: true, value: managed.filter((dashboard) => dashboard !== null) };
  } catch (error) {
    result = { ok: false, error };
  }
  complete(result);
}
async function listDestinations(callWS, publishStandard, complete) {
  let result;
  try {
    const dashboards = await callWS({ type: "lovelace/dashboards/list" });
    const listed = Array.isArray(dashboards) ? dashboards : [];
    const standard = [{ title: "Overview", url_path: "lovelace" }, ...listed.filter((dashboard) => dashboard?.url_path && String(dashboard.url_path) !== "echo-show-dash-builder").map((dashboard) => ({ title: String(dashboard.title || dashboard.url_path), url_path: String(dashboard.url_path) }))].filter((dashboard, index, array) => array.findIndex((item) => item.title === dashboard.title) === index).sort((a, b) => a.title.localeCompare(b.title));
    publishStandard(standard);
    const destinations = [{ path: "/lovelace/0", label: "Overview \u2014 /lovelace/0" }];
    for (const dashboard of listed) {
      const urlPath = String(dashboard?.url_path || "").trim();
      if (!urlPath) continue;
      const title = String(dashboard?.title || urlPath);
      try {
        const config = await callWS({ type: "lovelace/config", url_path: urlPath });
        const views = Array.isArray(config?.views) ? config.views : [];
        if (views.length) {
          views.forEach((view, index) => {
            const viewPath = String(view?.path || index);
            destinations.push({ path: `/${urlPath}/${viewPath}`, label: `${title} \u2014 ${String(view?.title || viewPath)} \u2014 /${urlPath}/${viewPath}` });
          });
        } else {
          destinations.push({ path: `/${urlPath}/0`, label: `${title} \u2014 /${urlPath}/0` });
        }
      } catch {
        destinations.push({ path: `/${urlPath}/0`, label: `${title} \u2014 /${urlPath}/0` });
      }
    }
    result = { ok: true, value: Array.from(new Map(destinations.map((item) => [item.path, item])).values()).sort((a, b) => a.label.localeCompare(b.label)) };
  } catch (error) {
    result = { ok: false, error };
  }
  complete(result);
}
async function listAreas(callWS, complete) {
  let result;
  try {
    const [areas, entities, devices] = await Promise.all([
      callWS({ type: "config/area_registry/list" }),
      callWS({ type: "config/entity_registry/list" }),
      callWS({ type: "config/device_registry/list" })
    ]);
    const areasByName = (Array.isArray(areas) ? areas : []).filter((area) => area?.area_id).map((area) => ({ area_id: String(area.area_id), name: String(area.name || area.area_id) })).sort((a, b) => a.name.localeCompare(b.name));
    const deviceAreas = /* @__PURE__ */ new Map();
    for (const device of Array.isArray(devices) ? devices : []) {
      if (device?.id && device?.area_id) deviceAreas.set(String(device.id), String(device.area_id));
    }
    const entityAreas = {};
    for (const entity of Array.isArray(entities) ? entities : []) {
      if (!entity?.entity_id) continue;
      const areaId = entity.area_id || (entity.device_id ? deviceAreas.get(String(entity.device_id)) : "");
      if (areaId) entityAreas[String(entity.entity_id)] = String(areaId);
    }
    result = { ok: true, value: { areas: areasByName, entityAreas } };
  } catch (error) {
    result = { ok: false, error };
  }
  complete(result);
}
function targets(hass) {
  const states = hass?.states || {};
  const esphomeServices = hass?.services?.esphome || {};
  const dashboardEntities = Object.keys(states).filter((entity) => entity.startsWith("select.") && entity.endsWith("_dashboard_to_show"));
  return dashboardEntities.map((dashboardToShow) => {
    const key = dashboardToShow.slice("select.".length, -"_dashboard_to_show".length);
    const dashboard = `select.${key}_dashboard`;
    const idle = `switch.${key}_dashboard_when_idle`;
    const friendly = String(states[dashboardToShow]?.attributes?.friendly_name || key.replace(/_/g, " "));
    const hasPathAndShow = (prefix) => Boolean(esphomeServices[`${prefix}_dashboard_path`] && esphomeServices[`${prefix}_dashboard_show`]);
    const aliases = Object.keys(esphomeServices).filter((name) => name.endsWith("_dashboard_path")).map((name) => name.slice(0, -"_dashboard_path".length)).filter((prefix) => key.endsWith(`_${prefix}`) && hasPathAndShow(prefix));
    const actionPrefix = hasPathAndShow(key) ? key : aliases.length === 1 ? aliases[0] : key;
    const hasServices = hasPathAndShow(actionPrefix);
    const hasServerService = hasServices && Boolean(esphomeServices[`${actionPrefix}_dashboard_server`]);
    const hasDashboardEntities = Boolean(states[dashboard] && states[dashboardToShow] && Array.isArray(states[dashboardToShow]?.attributes?.options));
    return { key, actionPrefix, label: friendly.replace(/ dashboard to show$/i, ""), dashboard, dashboardToShow, idle, canAttach: hasServices || hasDashboardEntities, attachMode: hasServices ? "service" : "entities", hasServices, hasServerService, presentationControls: [] };
  }).filter((target) => states[target.dashboard] || states[target.dashboardToShow]);
}
function editorEntities(hass, config) {
  const cameras = hass ? listAvailableCameras(hass) : [];
  const lights = Object.values(hass?.states || {}).filter((state) => String(state.entity_id).startsWith("light.")).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const isTemperatureSensor = (state) => {
    if (!state || !String(state.entity_id || "").startsWith("sensor.")) return false;
    if (state.attributes?.device_class === "temperature") return true;
    const unit = String(state.attributes?.unit_of_measurement || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (/^(?:°\s*)?(?:c|f|k)$/.test(unit) || /^(?:degrees?\s+)?(?:celsius|fahrenheit|kelvin)$/.test(unit)) return true;
    const names = [state.entity_id, state.attributes?.friendly_name, state.attributes?.name, ...Array.isArray(state.attributes?.aliases) ? state.attributes.aliases : []];
    return names.some((value) => /(^|[\s_.-])temp(?:erature)?($|[\s_.-])/i.test(String(value || "").replace(/_/g, " ")));
  };
  const temperatures = Object.values(hass?.states || {}).filter((state) => {
    const entity = String(state.entity_id || "");
    return entity.startsWith("sensor.") && isTemperatureSensor(state);
  }).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const menuProfiles = getMenuProfiles(config, cameras, lights, temperatures);
  const availableCameraIds = new Set(cameras.map((camera) => camera.entityId));
  const staleCameraRefs = [...new Set(menuProfiles.flatMap((menu) => (menu.cameras || []).filter((entity) => !availableCameraIds.has(entity))))];
  return { cameras, lights, temperatures, menuProfiles, isTemperatureSensor, staleCameraRefs };
}

// src/editor/header-view.ts
function headerChoices(config, hass) {
  const menuToggles = normaliseMenuToggles(config.menu_toggles);
  const menuStatuses = Array.isArray(config.menu_statuses) ? config.menu_statuses : [];
  const toggleEntities = Object.values(hass?.states || {}).filter((state) => /^(input_boolean|switch)\./.test(String(state.entity_id || ""))).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const scripts = Object.values(hass?.states || {}).filter((state) => String(state.entity_id || "").startsWith("script.")).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const automations = Object.values(hass?.states || {}).filter((state) => String(state.entity_id || "").startsWith("automation.")).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  return { menuToggles, menuStatuses, toggleEntities, scripts, automations };
}
function headerModel(choices, context) {
  const { menuToggles, menuStatuses, toggleEntities, scripts, automations } = choices;
  const {
    config,
    hass,
    menuProfiles,
    isTemperatureSensor,
    selectedTarget,
    activeTarget,
    managedDashboards,
    selectedProfileId,
    savingDraft
  } = context;
  const toggleEditors = menuToggles.map((toggle) => {
    const kind = toggle.type === "automation" ? "automation" : "script";
    const actionTargets = kind === "automation" ? automations : scripts;
    const actionName = kind === "automation" ? "automation" : "script";
    const targetOptions = (selected, placeholder) => `<option value="">${placeholder}</option>${actionTargets.map((state) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === selected ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}`;
    const iconPlacement = toggle.icon_placement === "center" || toggle.icon_placement === "right" ? toggle.icon_placement : "left";
    return `<details class="toggle-config" data-toggle-card="${escapeHtml(toggle.id)}"><summary>${escapeHtml(toggle.label)} toggle</summary>
        <div class="row"><label>Button text <input type="text" data-toggle-label value="${escapeHtml(toggle.label)}"></label><label>Text when on <input type="text" data-toggle-on-label value="${escapeHtml(toggle.on_label)}" placeholder="Meeting mode on"></label><label>Text when off <input type="text" data-toggle-off-label value="${escapeHtml(toggle.off_label)}" placeholder="Meeting mode"></label></div>
        <div class="row"><label class="icon-field">Icon (optional)<span class="icon-control"><span class="icon-preview" data-toggle-icon-preview>${toggle.icon ? `<ha-icon icon="${escapeHtml(toggle.icon)}"></ha-icon>` : "No icon"}</span><input type="text" data-toggle-icon value="${escapeHtml(toggle.icon)}" placeholder="Leave blank for no icon"><details class="icon-picker"><summary>Choose icon</summary><input type="search" data-toggle-icon-search placeholder="Search all Material Design icons"><div class="icon-options">${MENU_ICON_CHOICES.map(([value, label]) => toggleIconChoiceMarkup(value, label)).join("")}</div><div class="icon-search-status hint"></div></details></span></label><label>Icon follows state (optional)<input type="text" data-toggle-icon-entity value="${escapeHtml(toggle.icon_entity || "")}" placeholder="weather.home"></label><label class="state-field">State entity <select data-toggle-state><option value="">Select a toggle/helper</option>${toggleEntities.map((state) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === toggle.state_entity ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}</select></label><label class="colour-field">On colour <input type="color" data-toggle-color value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(toggle.active_color || "") ? toggle.active_color : "#13cde5")}"></label><label>Subtitle (optional) <input type="text" data-toggle-subtitle value="${escapeHtml(toggle.subtitle)}" placeholder="Lights dimmed"></label></div>
        <div class="row"><label class="toggle-sync"><input type="checkbox" data-toggle-sync ${toggle.sync_state !== false ? "checked" : ""}> Update the state entity after the action</label></div>
        <div class="toggle-actions"><strong>Actions</strong><div class="row"><label>Button type <select data-toggle-type><option value="script" ${kind === "script" ? "selected" : ""}>Script toggle</option><option value="automation" ${kind === "automation" ? "selected" : ""}>Automation toggle</option></select></label><label>When turning on <select data-toggle-on-target>${targetOptions(toggle.on_target || "", `Select ${actionName}`)}</select></label><label>When turning off <select data-toggle-off-target>${targetOptions(toggle.off_target || "", `Select ${actionName}`)}</select></label></div><div class="row"><label class="toggle-sync"><input type="checkbox" data-toggle-confirm ${toggle.confirm ? "checked" : ""}> Confirm before changing</label><label class="toggle-sync"><input type="checkbox" data-toggle-long-press ${toggle.off_long_press ? "checked" : ""}> Hold 0.7s to turn off</label><label class="toggle-sync"><input type="checkbox" data-toggle-hide-unavailable ${toggle.hide_unavailable ? "checked" : ""}> Hide if the state entity is unavailable</label></div><div class="hint">Scripts run with <code>script.turn_on</code>; automations run with <code>automation.trigger</code>. The state entity controls the label and colour.</div></div>
        <button type="button" data-remove-toggle="${escapeHtml(toggle.id)}">Remove toggle</button>
      </details>`;
  }).join("");
  const statusEntities = Object.values(hass?.states || {}).filter((state) => String(state.entity_id || "").startsWith("sensor.")).sort((a, b) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const statusTemperatureSensors = statusEntities.filter((state) => isTemperatureSensor(state));
  const statusGenericSensors = statusEntities.filter((state) => !isTemperatureSensor(state));
  const statusOptions = (status, kind) => {
    const current = status.entity ? hass?.states?.[status.entity] : void 0;
    const states = [...kind === "temperature" ? statusTemperatureSensors : statusGenericSensors];
    if (current && isTemperatureSensor(current) === (kind === "temperature") && !states.some((state) => state.entity_id === status.entity)) states.unshift(current);
    const placeholder = kind === "temperature" ? "Choose a temperature sensor" : "Choose a sensor";
    const missing = !current && status.entity ? `<option value="${escapeHtml(status.entity)}" selected>Unavailable sensor \u2014 ${escapeHtml(status.entity)}</option>` : "";
    return `${missing}<option value="">${placeholder}</option>${states.map((state) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === status.entity ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}`;
  };
  const statusEditors = menuStatuses.map((status, index) => {
    const isTime = status.type === "time";
    const isCall = status.type === "call";
    const currentSensor = status.entity ? hass?.states?.[status.entity] : void 0;
    const sensorKind = currentSensor ? isTemperatureSensor(currentSensor) ? "temperature" : "sensor" : status.sensor_kind || "sensor";
    const name = isTime ? "Time" : isCall ? "Call" : sensorKind === "temperature" ? "Temperature" : "Sensor value";
    const sourceControl = isTime ? `<label>Time display <select data-status-time-format><option value="12" ${status.time_format !== "24" ? "selected" : ""}>12-hour (Perth)</option><option value="24" ${status.time_format === "24" ? "selected" : ""}>24-hour (Perth)</option></select></label>` : isCall ? `<label>Call type <select data-status-call-type><option value="voice" selected>Voice</option><option value="video" disabled>Video (unavailable)</option></select></label><label>Echo to call <select data-status-call-device><option value="">Show available Echos</option>${echoCallDevices(hass?.services?.esphome).map((device) => `<option value="${escapeHtml(device.id)}">${escapeHtml(device.name)}</option>`).join("")}</select></label>` : `<label>Find ${sensorKind === "temperature" ? "temperature" : "sensor"} <input type="search" data-status-entity-search placeholder="Search name or entity ID"></label><label>${sensorKind === "temperature" ? "Temperature sensor" : "Sensor"} <select data-status-entity>${statusOptions(status, sensorKind)}</select></label>`;
    const iconPlaceholder = isTime ? "mdi:clock-outline" : isCall ? "mdi:phone" : sensorKind === "temperature" ? "mdi:thermometer" : "mdi:chart-line";
    const labelPlaceholder = isTime ? "Clock" : isCall ? "Call" : sensorKind === "temperature" ? "Outdoor" : "Sensor value";
    return `<details class="toggle-config" data-status-card="${escapeHtml(status.id)}" data-status-kind="${isTime ? "time" : sensorKind}"><summary>${escapeHtml(status.label ? `${status.label} \xB7 ${name}` : name)}</summary><div class="row"><label>Label <input type="text" data-status-label value="${escapeHtml(status.label || "")}" placeholder="${labelPlaceholder}"></label><label class="icon-field">Icon (optional)<span class="icon-control"><span class="icon-preview" data-status-icon-preview>${status.icon ? `<ha-icon icon="${escapeHtml(status.icon)}"></ha-icon>` : "No icon"}</span><input type="text" data-status-icon value="${escapeHtml(status.icon || "")}" placeholder="${iconPlaceholder}"></span></label><label>Icon follows state (optional)<input type="text" data-status-icon-entity value="${escapeHtml(status.icon_entity || "")}" placeholder="weather.home"></label></div><div class="row">${sourceControl}</div><div class="row"><label>Tap action <select data-status-action><option value="none" ${!status.action || status.action === "none" ? "selected" : ""}>No action</option><option value="navigate" ${status.action === "navigate" ? "selected" : ""}>Navigate</option><option value="service" ${status.action === "service" ? "selected" : ""}>Run service</option></select></label><label>Destination / service <input type="text" data-status-destination value="${escapeHtml(status.destination || status.service || "")}" placeholder="/dashboard-home or script.example"></label></div><button type="button" data-remove-status="${escapeHtml(status.id)}">Remove stat</button></details>`;
  }).join("");
  const menuBarLayout = config.menu_bar_layout || {};
  const menuBarItems = [
    ...menuStatuses.map((status) => ({ id: `status:${status.id}`, kind: "menu-stat", label: String(status.label || (status.type === "time" ? "Time" : status.sensor_kind === "temperature" || (status.entity ? isTemperatureSensor(hass?.states?.[status.entity]) : false) ? "Temperature" : "Sensor value")).replace(/\s*[—-]\s*$/, ""), icon: status.icon || (status.type === "time" ? "mdi:clock-outline" : "mdi:thermometer"), status: status.type === "call" ? void 0 : status, width: 1, height: 1 })),
    ...menuProfiles.map((menu) => ({ id: `menu:${menu.id}`, kind: "menu-heading", label: menu.label, icon: menu.icon || "", iconPlacement: menu.icon_placement || "left", active: menu.id === menuProfiles.find((entry) => entry.action !== "navigate")?.id, activeColor: config.menu_bar_active_color || "#03a9f4", layout: menuBarLayout.item_layouts?.[`menu:${menu.id}`], width: 1, height: 1 })),
    ...menuToggles.flatMap((toggle) => {
      const state = hass?.states[toggle.state_entity]?.state;
      if (!toggle.state_entity.trim() || toggle.hide_unavailable && (!state || state === "unavailable" || state === "unknown")) return [];
      const active = ["on", "true", "home", "open", "active"].includes(String(state || "").toLowerCase());
      return [{ id: `toggle:${toggle.id}`, kind: "menu-toggle", label: (active ? toggle.on_label : toggle.off_label) || toggle.label, icon: toggle.icon || "", active, activeColor: toggle.active_color, width: 1, height: 1 }];
    })
  ];
  const menuBarIds = menuBarItems.map(({ id }) => id);
  const { columns: menuBarColumns, rows: menuBarRows, positions: menuBarPositions } = menuBarGrid(menuBarIds, menuBarLayout);
  const currentMenuBarKey = menuBarLayoutKey({ menus: menuProfiles, menu_statuses: menuStatuses, menu_toggles: menuToggles, menu_bar_layout: menuBarLayout });
  const targetDashboardTitle = activeTarget?.dashboardToShow ? hass?.states?.[activeTarget.dashboardToShow]?.state : "";
  const targetDashboards = managedDashboards.filter((dashboard) => dashboard.target === selectedTarget);
  const selectedDashboardHasTitle = activeTarget?.attachMode === "entities" && targetDashboardTitle && !["automatic", "unknown", "unavailable"].includes(targetDashboardTitle.toLowerCase());
  const appliedMenuBarDashboard = selectedDashboardHasTitle ? targetDashboards.find((dashboard) => dashboard.title === targetDashboardTitle) : targetDashboards.find((dashboard) => dashboard.title === targetDashboardTitle) || targetDashboards[0];
  const menuBarTroubleshooting = (appliedKey) => appliedKey && appliedKey !== currentMenuBarKey ? `<section class="menu-bar-troubleshooting"><div role="status"><strong>Menu bar changes are pending</strong><p>The dashboard assigned to ${escapeHtml(activeTarget?.label || "this Echo")} has a different menu bar layout. Apply this Dash from Deployment to update it.</p></div><button type="button" data-review-menu-bar-deployment>Review deployment</button></section>` : "";
  const outsideMenuBarRows = menuBarItems.filter((item) => menuBarPositions[item.id].row + menuBarPositions[item.id].height - 1 > menuBarRows);
  const menuBarFitMessage = outsideMenuBarRows.length && menuBarLayout.overflow !== "scroll" ? `Fixed height hides items outside the grid: ${outsideMenuBarRows.map((item) => item.label).join(", ")}. Increase rows or choose Scroll when full.` : outsideMenuBarRows.length ? `Items beyond the visible rows are available by scrolling: ${outsideMenuBarRows.map((item) => item.label).join(", ")}.` : "";
  const menuBarPreviewMarkup = `<section class="menu-preview-panel menu-bar-preview-panel" style="grid-column:1/-1"><div class="panel-heading"><div><span class="eyebrow">PREVIEW</span><h4>Menu bar</h4></div></div><div class="menu-bar-preview-tools"><label>Grid columns <select data-menu-bar-columns>${Array.from({ length: MENU_BAR_MAX_COLUMNS }, (_, i) => i + 1).map((n) => `<option value="${n}" ${menuBarColumns === n ? "selected" : ""}>${n} columns</option>`).join("")}</select></label><label>Grid rows <select data-menu-bar-rows>${Array.from({ length: MENU_BAR_MAX_ROWS }, (_, i) => i + 1).map((n) => `<option value="${n}" ${menuBarRows === n ? "selected" : ""}>${n} ${n === 1 ? "row" : "rows"}</option>`).join("")}</select></label><label>Overflow <select data-menu-bar-overflow><option value="fixed" ${menuBarLayout.overflow !== "scroll" ? "selected" : ""}>Fixed height</option><option value="scroll" ${menuBarLayout.overflow === "scroll" ? "selected" : ""}>Scroll when full</option></select></label><button type="button" data-preview-save-draft class="primary-action" ${selectedProfileId && !savingDraft ? "" : "disabled"}>Save Draft</button></div><div class="preview-save-feedback" data-preview-save-status role="status"></div><div data-menu-bar-deployment>${menuBarTroubleshooting(appliedMenuBarDashboard?.menuBarKey)}</div><div class="menu-bar-preview-frame"><echo-menu-canvas id="menu-bar-layout-canvas"></echo-menu-canvas></div>${menuBarFitMessage ? `<div class="hint menu-bar-overflow-note" role="status">${escapeHtml(menuBarFitMessage)}</div>` : ""}<p class="hint menu-bar-preview-help">Drag a corner or use its arrow keys to resize. Drag one menu button onto another in the same row to swap them.</p></section>`;
  return {
    menuToggles,
    menuStatuses,
    toggleEditors,
    statusEditors,
    menuBarPreviewMarkup,
    menuBarLayout,
    menuBarItems,
    menuBarIds,
    menuBarColumns,
    menuBarRows,
    menuBarPositions,
    appliedMenuBarDashboard,
    menuBarTroubleshooting
  };
}
function headerMarkup(model, actionLibrary) {
  const { menuToggles, menuStatuses, statusEditors, toggleEditors, menuBarPreviewMarkup } = model;
  return `<div class="section" id="menu-controls"><h3>Menu Bar</h3><div class="hint">Arrange the menu buttons, live stats, and toggles shown across this Dash.</div><div class="menu-toggles menu-bar-stats"><h4>Menu-bar stats (${menuStatuses.length})</h4><div class="hint">Add a clock, choose from temperature sensors, or choose another sensor. Temperature sensors are left out of the general sensor list.</div>${statusEditors}<div class="row"><button id="add-menu-time" type="button">Add time</button><button id="add-menu-temperature" type="button">Add temperature</button><button id="add-menu-sensor" type="button">Add sensor value</button></div></div><div class="menu-toggles"><h4>Menu-bar toggles (${menuToggles.length})</h4><div class="hint">Add stateful controls such as Meeting mode. Their colour and text follow the chosen helper or switch, and you can run separate actions when turning on and off.</div>${toggleEditors}<button id="add-menu-toggle" type="button">Add toggle</button></div><div class="menu-toggles action-library"><h4>Actions Library (${actionLibrary.length})</h4><div class="hint">Create reusable TECHO5 camera buttons once, then assign and order them per camera in Camera settings.</div>${actionLibrary.map((action) => `<div class="action-library-item" data-action-library-item="${escapeHtml(action.id)}"><div class="row"><label>Label <input type="text" data-action-label value="${escapeHtml(action.label)}"></label><label>Service <input type="text" data-action-service value="${escapeHtml(action.service)}" placeholder="light.toggle"></label><label>Target entity <input type="text" data-action-target value="${escapeHtml(action.target_entity || "")}" placeholder="light.porch"></label><label>Icon <input type="text" data-action-icon value="${escapeHtml(action.icon || "")}" placeholder="mdi:lightbulb"></label></div><button type="button" data-action-remove="${escapeHtml(action.id)}">Remove</button></div>`).join("")}<button id="add-camera-action" type="button">Add reusable action</button></div>${menuBarPreviewMarkup}</div>`;
}

// src/editor/header-controls.ts
function bindHeaderCanvas(root, header, menuProfiles, { getCurrentConfig, getHass, emit }, iconStateEntities, getRoot, loadIcons, openBuilderDialog) {
  const {
    menuToggles,
    menuStatuses,
    menuBarLayout,
    menuBarItems,
    menuBarIds,
    menuBarColumns,
    menuBarRows,
    menuBarPositions
  } = header;
  const menuBarCanvas = root.querySelector("#menu-bar-layout-canvas");
  if (menuBarCanvas?.setConfig) {
    menuBarCanvas.setConfig({
      items: menuBarItems.map((item) => ({ ...item, layout: { ...menuBarPositions[item.id], ...item.layout || {} } })),
      columns: menuBarColumns,
      rows: menuBarRows,
      layout_mode: "manual",
      content_overflow: menuBarLayout.overflow === "scroll" ? "scroll" : "fit",
      builder_controls: true,
      header_grid: true,
      cell_height: 46,
      max_item_height: MENU_BAR_MAX_ROWS,
      gap: 4
    });
    menuBarCanvas.hass = getHass();
    menuBarCanvas.addEventListener("echo-builder-canvas-place", (event) => {
      const { positions = {} } = event.detail || {};
      const current = getCurrentConfig().menu_bar_layout || {};
      const item_layouts = { ...current.item_layouts || {} };
      for (const [id, position] of Object.entries(positions)) item_layouts[id] = { ...item_layouts[id] || {}, ...position };
      emit({ menu_bar_layout: { ...current, item_layouts } }, true);
    });
    menuBarCanvas.addEventListener("echo-builder-canvas-resize", (event) => {
      const { id = "", width = 1, height = 1 } = event.detail || {};
      if (!id) return;
      const current = getCurrentConfig().menu_bar_layout || {};
      const focused = menuBarCanvas.shadowRoot?.activeElement?.classList.contains("canvas-resize-handle");
      const proposed = { ...current, item_layouts: { ...current.item_layouts, [id]: { ...menuBarPositions[id], width, height } } };
      const { positions } = menuBarGrid(menuBarIds, proposed, id);
      emit({ menu_bar_layout: { ...current, item_layouts: { ...current.item_layouts, ...positions } } }, true);
      if (focused) getRoot()?.querySelector("#menu-bar-layout-canvas")?.shadowRoot?.querySelector(`[data-canvas-item="${CSS.escape(id)}"] .canvas-resize-handle`)?.focus({ preventScroll: true });
    });
    menuBarCanvas.addEventListener("echo-builder-canvas-settings", (event) => {
      const { id = "", kind = "" } = event.detail || {};
      if (!id) return;
      const openMenuBarItemModal = (itemId, itemKind) => {
        root.querySelector(".menu-bar-item-settings-modal")?.remove();
        const currentConfig = getCurrentConfig();
        const modal = document.createElement("div");
        modal.className = "camera-settings-modal menu-bar-item-settings-modal";
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        const removeLabel = itemKind === "menu-heading" ? "Remove menu button" : itemKind === "menu-toggle" ? "Remove toggle" : "Remove stat";
        const itemLabel = itemKind === "menu-heading" ? menuProfiles.find((entry) => `menu:${entry.id}` === itemId)?.label || "Menu button" : itemKind === "menu-toggle" ? menuToggles.find((entry) => `toggle:${entry.id}` === itemId)?.label || "Toggle" : menuStatuses.find((entry) => `status:${entry.id}` === itemId)?.label || "Menu-bar stat";
        const detailsSelector = itemKind === "menu-heading" ? `[data-menu-card="${CSS.escape(itemId.replace(/^menu:/, ""))}"]` : itemKind === "menu-toggle" ? `[data-toggle-card="${CSS.escape(itemId.replace(/^toggle:/, ""))}"]` : `[data-status-card="${CSS.escape(itemId.replace(/^status:/, ""))}"]`;
        const detail = root.querySelector(detailsSelector);
        const summaryText = detail?.querySelector("summary")?.textContent?.trim() || itemLabel;
        const layout = currentConfig.menu_bar_layout?.item_layouts?.[itemId] || {};
        const sourceItem = itemKind === "menu-heading" ? menuProfiles.find((entry) => `menu:${entry.id}` === itemId) : itemKind === "menu-toggle" ? menuToggles.find((entry) => `toggle:${entry.id}` === itemId) : menuStatuses.find((entry) => `status:${entry.id}` === itemId);
        const alignment = sourceItem?.icon_placement || layout.alignment || "left";
        const fontSize = Number(layout.font_size) || 18;
        const color = /^#[0-9a-f]{6}$/i.test(String(layout.color || "")) ? layout.color : "#f5f7fa";
        const iconValue = String(sourceItem?.icon || "");
        const iconEntity = String(sourceItem?.icon_entity || "");
        const activeColor = String(layout.active_color || "");
        const activeColorMode = /^#[0-9a-f]{6}$/i.test(activeColor) ? "custom" : "default";
        modal.innerHTML = `<section class="camera-settings-dialog"><header><div><span class="eyebrow">MENU BAR ITEM</span><h3>${escapeHtml(summaryText)}</h3></div><button type="button" class="camera-settings-close" aria-label="Close settings">\xD7</button></header><div class="row menu-bar-item-fields"><label>Label <input type="text" data-menu-bar-field="label" value="${escapeHtml(sourceItem?.label || itemLabel)}"></label><label class="icon-field">Icon <span class="icon-control"><span class="icon-preview" data-menu-bar-icon-preview>${iconValue ? `<ha-icon icon="${escapeHtml(iconValue)}"></ha-icon>` : "No icon"}</span><input type="text" data-menu-bar-field="icon" value="${escapeHtml(iconValue)}" placeholder="mdi:view-dashboard"><details class="icon-picker"><summary>Choose icon</summary><label>Icon follows state (optional)<input type="text" list="menu-bar-icon-state-entities" data-menu-bar-field="icon_entity" value="${escapeHtml(iconEntity)}" placeholder="Search by name or entity ID"></label><input type="search" data-menu-bar-icon-search placeholder="Search all Material Design icons"><div class="icon-options">${MENU_ICON_CHOICES.map(([value, label]) => iconChoiceMarkup(value, label)).join("")}</div><div class="icon-search-status hint"></div></details></span></label><label>Alignment <select data-menu-bar-field="alignment"><option value="left" ${alignment === "left" ? "selected" : ""}>Left</option><option value="center" ${alignment === "center" ? "selected" : ""}>Centre</option><option value="right" ${alignment === "right" ? "selected" : ""}>Right</option></select></label><label>Font size <select data-menu-bar-field="font_size"><option value="14" ${fontSize === 14 ? "selected" : ""}>14 px</option><option value="16" ${fontSize === 16 ? "selected" : ""}>16 px</option><option value="18" ${fontSize === 18 ? "selected" : ""}>18 px</option><option value="20" ${fontSize === 20 ? "selected" : ""}>20 px</option><option value="22" ${fontSize === 22 ? "selected" : ""}>22 px</option></select></label><label>Text colour <input type="color" data-menu-bar-field="color" value="${color}"></label><label>Active colour <select data-menu-bar-field="active_color_mode"><option value="default" ${activeColorMode === "default" ? "selected" : ""}>Default from System Setup</option><option value="custom" ${activeColorMode === "custom" ? "selected" : ""}>Select colour</option></select><input type="color" data-menu-bar-field="active_color" value="${/^#[0-9a-f]{6}$/i.test(activeColor) ? activeColor : "#03a9f4"}" ${activeColorMode === "default" ? "disabled hidden" : ""}></label></div><div class="row"><button type="button" class="danger-action" data-remove-menu-bar-item>${removeLabel}</button></div>${iconStateOptions("menu-bar-icon-state-entities", iconStateEntities)}</section>`;
        root.append(modal);
        const dialog = modal.querySelector(".camera-settings-dialog");
        const placeholder = detail && itemKind !== "menu-heading" ? document.createComment("menu-bar-item-settings-placeholder") : null;
        if (detail && placeholder && dialog) {
          detail.parentNode?.insertBefore(placeholder, detail);
          dialog.append(detail);
          detail.setAttribute("open", "");
        }
        const close = () => {
          if (detail && placeholder) {
            placeholder.parentNode?.insertBefore(detail, placeholder.nextSibling);
            placeholder.remove();
          }
          modal.remove();
        };
        modal.querySelector(".camera-settings-close")?.addEventListener("click", close);
        modal.addEventListener("click", (click) => {
          if (click.target === modal) close();
        });
        const updateMenuBarIconPreview = (icon) => {
          const preview = modal.querySelector("[data-menu-bar-icon-preview]");
          if (preview) preview.innerHTML = icon ? `<ha-icon icon="${escapeHtml(icon)}"></ha-icon>` : "No icon";
        };
        const commitMenuBarIcon = (icon) => {
          const input = modal.querySelector('[data-menu-bar-field="icon"]');
          if (input) input.value = icon;
          updateMenuBarIconPreview(icon);
          const layoutCurrent = getCurrentConfig().menu_bar_layout || {};
          if (itemKind === "menu-heading") {
            const menuId = itemId.replace(/^menu:/, "");
            emit({ menus: getCurrentConfig().menus.map((entry) => entry.id === menuId ? { ...entry, icon } : entry) }, true);
          } else if (itemKind === "menu-toggle") {
            const toggleId = itemId.replace(/^toggle:/, "");
            emit({ menu_toggles: (getCurrentConfig().menu_toggles || []).map((entry) => entry.id === toggleId ? { ...entry, icon } : entry) }, true);
          } else {
            const statusId = itemId.replace(/^status:/, "");
            emit({ menu_statuses: (getCurrentConfig().menu_statuses || []).map((entry) => entry.id === statusId ? { ...entry, icon } : entry) }, true);
          }
          emit({ menu_bar_layout: { ...layoutCurrent, item_layouts: { ...layoutCurrent.item_layouts || {}, [itemId]: { ...layoutCurrent.item_layouts?.[itemId] || {}, icon } } } }, true);
        };
        modal.querySelector('[data-menu-bar-field="icon"]')?.addEventListener("input", (event2) => updateMenuBarIconPreview(event2.target.value.trim()));
        modal.querySelector(".icon-picker")?.addEventListener("click", (event2) => {
          const button = event2.target.closest("[data-menu-icon-choice]");
          if (!button) return;
          commitMenuBarIcon(button.dataset.menuIconChoice || "");
          modal.querySelector(".icon-picker")?.removeAttribute("open");
        });
        modal.querySelector("[data-menu-bar-icon-search]")?.addEventListener("input", async (event2) => {
          const input = event2.target;
          const picker = input.closest(".icon-picker");
          const options = picker?.querySelector(".icon-options");
          const status = picker?.querySelector(".icon-search-status");
          if (!options || !status) return;
          const query = input.value.trim().toLowerCase();
          const names = await loadIcons();
          if (input.value.trim().toLowerCase() !== query) return;
          const matches = (query ? names.filter((name) => name.includes(query)) : MENU_ICON_CHOICES.map(([value]) => value)).slice(0, 48);
          options.innerHTML = matches.map((name) => iconChoiceMarkup(name, name.slice(4))).join("");
          status.textContent = query ? `${matches.length} matching icons shown.` : "";
          options.querySelectorAll("[data-menu-icon-choice]").forEach((button) => button.addEventListener("click", () => {
            commitMenuBarIcon(button.dataset.menuIconChoice || "");
            picker?.removeAttribute("open");
          }));
        });
        modal.querySelectorAll("[data-menu-bar-field]").forEach((field) => field.addEventListener("change", (event2) => {
          const key = field.dataset.menuBarField || "";
          const value = event2.target.value;
          if (itemKind === "menu-heading") {
            const menuId = itemId.replace(/^menu:/, "");
            const menus = getCurrentConfig().menus.map((entry) => entry.id === menuId ? { ...entry, ...key === "label" ? { label: value } : key === "icon" ? { icon: value } : key === "alignment" ? { icon_placement: value } : {} } : entry);
            emit({ menus }, true);
          } else if (itemKind === "menu-toggle") {
            const id2 = itemId.replace(/^toggle:/, "");
            const menu_toggles = (getCurrentConfig().menu_toggles || []).map((entry) => entry.id === id2 ? { ...entry, ...key === "label" ? { label: value } : key === "icon" ? { icon: value } : key === "alignment" ? { icon_placement: value } : {} } : entry);
            emit({ menu_toggles }, true);
          } else {
            const id2 = itemId.replace(/^status:/, "");
            const menu_statuses = (getCurrentConfig().menu_statuses || []).map((entry) => entry.id === id2 ? { ...entry, ...key === "label" ? { label: value } : key === "icon" ? { icon: value } : key === "alignment" ? { alignment: value } : {} } : entry);
            emit({ menu_statuses }, true);
          }
          if (key === "icon_entity") {
            const updateIconEntity = (entry) => ({ ...entry, icon_entity: value });
            if (itemKind === "menu-heading") {
              const id2 = itemId.replace(/^menu:/, "");
              emit({ menus: getCurrentConfig().menus.map((entry) => entry.id === id2 ? updateIconEntity(entry) : entry) }, true);
            } else if (itemKind === "menu-toggle") {
              const id2 = itemId.replace(/^toggle:/, "");
              emit({ menu_toggles: (getCurrentConfig().menu_toggles || []).map((entry) => entry.id === id2 ? updateIconEntity(entry) : entry) }, true);
            } else {
              const id2 = itemId.replace(/^status:/, "");
              emit({ menu_statuses: (getCurrentConfig().menu_statuses || []).map((entry) => entry.id === id2 ? updateIconEntity(entry) : entry) }, true);
            }
          }
          if (key === "active_color_mode" || key === "active_color") {
            const layoutCurrent = getCurrentConfig().menu_bar_layout || {};
            const item_layouts = { ...layoutCurrent.item_layouts || {}, [itemId]: { ...layoutCurrent.item_layouts?.[itemId] || {}, active_color: key === "active_color_mode" && value === "default" ? "" : key === "active_color" ? value : layoutCurrent.item_layouts?.[itemId]?.active_color || "" } };
            emit({ menu_bar_layout: { ...layoutCurrent, item_layouts } }, true);
            if (key === "active_color_mode") {
              const input = modal.querySelector('[data-menu-bar-field="active_color"]');
              if (input) input.disabled = value !== "custom";
            }
          }
          if (["font_size", "color", "alignment"].includes(key)) {
            const layoutCurrent = getCurrentConfig().menu_bar_layout || {};
            const item_layouts = { ...layoutCurrent.item_layouts || {}, [itemId]: { ...layoutCurrent.item_layouts?.[itemId] || {}, ...key === "font_size" ? { font_size: Number(value) } : key === "color" ? { color: value } : { alignment: value } } };
            emit({ menu_bar_layout: { ...layoutCurrent, item_layouts } }, true);
          }
        }));
        modal.querySelector("[data-remove-menu-bar-item]")?.addEventListener("click", async () => {
          if (await openBuilderDialog({ title: `Remove \u201C${itemLabel}\u201D from the menu bar?`, message: "This removes the item from this Dash configuration. It does not delete the underlying menu or sensor.", kind: "confirm", confirmLabel: "Remove item" }) !== true) return;
          const next = itemKind === "menu-heading" ? { menus: currentConfig.menus.filter((entry) => `menu:${entry.id}` !== itemId) } : itemKind === "menu-toggle" ? { menu_toggles: (currentConfig.menu_toggles || []).filter((entry) => `toggle:${entry.id}` !== itemId) } : { menu_statuses: (currentConfig.menu_statuses || []).filter((entry) => `status:${entry.id}` !== itemId) };
          close();
          emit(next, true);
        });
      };
      if (kind === "menu-heading") {
        const menuId = String(id).replace(/^menu:/, "");
        openMenuBarItemModal(String(id), kind);
        return;
      }
      openMenuBarItemModal(String(id), kind);
    });
  }
  root.querySelectorAll("[data-menu-bar-columns]").forEach((select) => select.querySelectorAll("option").forEach((option) => {
    const value = Number(option.value);
    if (Number.isFinite(value) && value > 0) option.textContent = `${value} ${value === 1 ? "column" : "columns"}`;
  }));
  root.querySelectorAll("[data-menu-bar-columns], [data-menu-bar-rows], [data-menu-bar-overflow]").forEach((select) => select.addEventListener("change", () => {
    const current = getCurrentConfig().menu_bar_layout || {};
    const next = { ...current };
    if (select.matches("[data-menu-bar-columns]")) next.columns = Math.max(1, Math.min(MENU_BAR_MAX_COLUMNS, Number(select.value) || 1));
    if (select.matches("[data-menu-bar-rows]")) next.rows = tileRowSpan(select.value, MENU_BAR_MAX_ROWS);
    if (select.matches("[data-menu-bar-overflow]")) next.overflow = select.value === "scroll" ? "scroll" : "fixed";
    emit({ menu_bar_layout: next }, true);
  }));
}
function mountHeaderDefaults(root, config, { emit }) {
  const systemSetup = root.querySelector("#system-setup");
  if (systemSetup && !systemSetup.querySelector("[data-menu-bar-active-color]")) {
    const defaults2 = document.createElement("div");
    defaults2.className = "system-setup-card menu-bar-defaults";
    defaults2.innerHTML = `<h4>Menu bar defaults</h4><div class="row"><label>Active menu button colour <input type="color" data-menu-bar-active-color value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(config.menu_bar_active_color || "") ? config.menu_bar_active_color : "#03a9f4")}"></label></div><p class="hint">Used when the current menu is highlighted in the menu bar. Individual item styling is available from each menu-bar item\u2019s cog.</p>`;
    systemSetup.insertBefore(defaults2, systemSetup.firstElementChild?.nextElementSibling || null);
    defaults2.querySelector("[data-menu-bar-active-color]")?.addEventListener("change", (event) => {
      emit({ menu_bar_active_color: event.target.value }, true);
    });
  }
}
function bindStatusControls(root, { getCurrentConfig, getHass, emit }) {
  const readMenuToggles = () => normaliseMenuToggles(getCurrentConfig().menu_toggles);
  const readMenuStatuses = () => getCurrentConfig().menu_statuses || [];
  const nextStatusId = (statuses, preferred) => {
    if (!statuses.some((status) => status.id === preferred)) return preferred;
    let index = statuses.length + 1;
    while (statuses.some((status) => status.id === `status-${index}`)) index += 1;
    return `status-${index}`;
  };
  const sensorButton = root.querySelector("#add-menu-sensor");
  if (sensorButton && !root.querySelector("#add-menu-call")) {
    const callButton = document.createElement("button");
    callButton.id = "add-menu-call";
    callButton.type = "button";
    callButton.textContent = "Add call";
    sensorButton.insertAdjacentElement("afterend", callButton);
  }
  root.querySelector("#add-menu-time")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-time"), label: "", icon: "mdi:clock-outline", type: "time", time_format: "12", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelector("#add-menu-temperature")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-temperature"), label: "", icon: "mdi:thermometer", type: "entity", sensor_kind: "temperature", entity: "", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelector("#add-menu-sensor")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-sensor"), label: "", icon: "", type: "entity", sensor_kind: "sensor", entity: "", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelector("#add-menu-call")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-call"), label: "Call", icon: "mdi:phone", type: "call", call_type: "voice", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelectorAll("[data-remove-status]").forEach((button) => button.addEventListener("click", () => emit({ menu_statuses: readMenuStatuses().filter((status) => status.id !== button.dataset.removeStatus) }, true)));
  root.querySelectorAll("[data-status-label], [data-status-icon], [data-status-icon-entity], [data-status-destination]").forEach((input) => input.addEventListener("change", () => emit({ menu_statuses: readMenuStatuses() }, true)));
  const filterStatusSensors = (card) => {
    const select = card?.querySelector("[data-status-entity]");
    const search = card?.querySelector("[data-status-entity-search]")?.value.trim().toLowerCase() || "";
    select?.querySelectorAll("option").forEach((option, index) => {
      const matchesText = !search || option.text.toLowerCase().includes(search);
      option.hidden = index > 0 && !matchesText;
    });
  };
  root.querySelectorAll("[data-status-entity-search]").forEach((input) => input.addEventListener("input", () => filterStatusSensors(input.closest("[data-status-card]"))));
  root.querySelectorAll("[data-status-time-format], [data-status-action]").forEach((input) => input.addEventListener("change", () => emit({ menu_statuses: readMenuStatuses() }, true)));
  root.querySelectorAll("[data-status-entity]").forEach((input) => input.addEventListener("change", () => {
    const card = input.closest("[data-status-card]");
    const label = card?.querySelector("[data-status-label]");
    const selected = input.value ? getHass()?.states?.[input.value] : void 0;
    if (label && !label.value.trim() && selected) label.value = String(selected.attributes?.friendly_name || selected.entity_id || "");
    emit({ menu_statuses: readMenuStatuses() }, true);
  }));
  root.querySelector("#add-menu-toggle")?.addEventListener("click", () => {
    const next = readMenuToggles();
    let index = next.length + 1;
    while (next.some((toggle) => toggle.id === `toggle-${index}`)) index += 1;
    const leftOrder = next.filter((toggle) => toggle.placement !== "right").length + 1;
    next.push({ id: `toggle-${index}`, label: `Toggle ${index}`, on_label: "", off_label: "", icon: "mdi:toggle-switch", state_entity: "", placement: "left", order: leftOrder, active_color: "#13cde5", type: "script", on_target: "", off_target: "", subtitle: "", confirm: false, off_long_press: false, hide_unavailable: false, sync_state: true });
    emit({ menu_toggles: next }, true);
  });
  return readMenuToggles;
}
function bindToggleControls(root, { emit }, readMenuToggles) {
  root.querySelectorAll("[data-remove-toggle]").forEach((button) => button.addEventListener("click", () => {
    emit({ menu_toggles: readMenuToggles().filter((toggle) => toggle.id !== button.dataset.removeToggle) }, true);
  }));
  root.querySelectorAll("[data-toggle-label], [data-toggle-on-label], [data-toggle-off-label], [data-toggle-icon], [data-toggle-icon-entity], [data-toggle-color], [data-toggle-subtitle], [data-toggle-sync], [data-toggle-confirm], [data-toggle-long-press], [data-toggle-hide-unavailable]").forEach((input) => input.addEventListener("change", () => emit({ menu_toggles: readMenuToggles() }, false)));
  root.querySelectorAll("[data-toggle-state], [data-toggle-icon-placement], [data-toggle-on-target], [data-toggle-off-target]").forEach((input) => input.addEventListener("change", () => emit({ menu_toggles: readMenuToggles() }, false)));
  root.querySelectorAll("[data-toggle-type]").forEach((input) => input.addEventListener("change", () => emit({ menu_toggles: readMenuToggles() }, true)));
}

// src/editor/deployment-view.ts
function deploymentReadiness(targets2, hass, config, profileId, menuProfiles) {
  const backendDashcastAvailable = dashCastReady(hass);
  const selectedTarget = String(config.echo_target || "");
  const selectedProfileId = String(profileId || config.active_profile_id || "");
  const cardLibrary = Array.isArray(config.card_library) ? config.card_library : [];
  const missingCards = cardLibrary.filter((card) => card.missing);
  const missingCardRows = missingCards.map((card) => {
    const menus = menuProfiles.filter((menu) => (menu.lovelace_card_ids || []).includes(card.id)).map((menu) => menu.label);
    return `<div class="missing-card-row"><div><strong>${escapeHtml(card.name || "Unnamed card")}</strong><small>Used in: ${escapeHtml(menus.length ? menus.join(", ") : "No menu")}</small></div><button type="button" data-remove-missing-card="${escapeHtml(card.id)}">Remove missing card</button></div>`;
  }).join("");
  const missingCardSection = missingCards.length ? `<section class="card-library-errors" role="alert" style="margin-top:14px;padding:12px;border:1px solid #e7a7a7;border-radius:8px;background:#fff7f7"><h5 style="margin:0 0 6px;color:#a12626">Missing cards</h5><p class="hint">These card references no longer have a saved card in the library. Removing one deletes its references from the menus listed below.</p>${missingCardRows}</section>` : "";
  const savedCardLibrary = `<div class="system-setup-card saved-card-library"><h4>Saved card library</h4><p class="hint">Cards are managed in the Custom Card Holder. Choose saved cards as tiles inside each menu\u2019s Dash contents section.</p><div class="row"><button id="open-card-holder" type="button">Open Custom Card Holder</button><button id="sync-card-holder" type="button" ${config.card_holder_url_path ? "" : "disabled"}>Sync saved cards</button></div><div id="card-holder-status" class="hint" aria-live="polite"></div>${missingCardSection}</div>`;
  const dependencyIssues = [...selectedLovelaceCardIds(menuProfiles)].flatMap((id) => {
    const card = cardLibrary.find((entry) => entry.id === id);
    return card && !card.missing ? [] : [card ? `${card.name} (${card.card_type})` : id];
  });
  const readinessItems = [
    { label: "Dash selected", ok: Boolean(selectedProfileId) },
    { label: "Echo selected", ok: Boolean(selectedTarget) },
    { label: "Echo attach actions available", ok: Boolean(targets2.find((target) => target.key === selectedTarget)?.canAttach && (!backendDashcastAvailable || targets2.find((target) => target.key === selectedTarget)?.hasServerService !== false)) },
    { label: "Menus configured", ok: menuProfiles.length > 0 },
    { label: "Card library ready", ok: dependencyIssues.length === 0 }
  ];
  const activeTarget = targets2.find((target) => target.key === selectedTarget);
  const missingAttachActions = activeTarget ? [
    ...activeTarget.hasServices === false && !activeTarget.canAttach ? [`esphome.${activeTarget.key}_dashboard_path`, `esphome.${activeTarget.key}_dashboard_show`] : [],
    ...backendDashcastAvailable && activeTarget.hasServerService === false ? [`esphome.${activeTarget.key}_dashboard_server`] : []
  ] : [];
  const targetReady = Boolean(activeTarget?.canAttach && (!backendDashcastAvailable || activeTarget.hasServerService !== false));
  const canApplyDash = targetReady && Boolean(selectedProfileId) && dependencyIssues.length === 0;
  const selectedMode = "Streamed";
  const selectedIdle = config.echo_dashboard_when_idle === void 0 ? Boolean(activeTarget && hass?.states[activeTarget.idle]?.state === "on") : Boolean(config.echo_dashboard_when_idle);
  const selectedKioskMode = kioskModeSetting(config.kiosk_mode, config.echo_managed ? "enabled" : "inherit");
  const presentationControlMarkup = (activeTarget?.presentationControls || []).map((control) => {
    const state = hass?.states?.[control.entity];
    const value = String(state?.state || "unknown");
    const isBoolean = control.domain === "switch";
    return `<div class="row"><label for="echo-control-${escapeHtml(control.key)}">${escapeHtml(control.label)}</label>${isBoolean ? `<input id="echo-control-${escapeHtml(control.key)}" type="checkbox" data-echo-control="${escapeHtml(control.entity)}" ${value === "on" ? "checked" : ""}>` : `<input id="echo-control-${escapeHtml(control.key)}" type="number" step="1" min="0" data-echo-control="${escapeHtml(control.entity)}" value="${escapeHtml(value === "unknown" || value === "unavailable" ? "" : value)}" placeholder="Unavailable">`}</div>`;
  }).join("");
  return {
    targets: targets2,
    selectedTarget,
    selectedProfileId,
    cardLibrary,
    savedCardLibrary,
    dependencyIssues,
    readinessItems,
    activeTarget,
    canApplyDash,
    selectedMode,
    selectedKioskMode,
    selectedIdle,
    backendDashcastAvailable,
    missingAttachActions,
    presentationControlMarkup,
    clipResolution: targetClipResolution(activeTarget),
    clipResolutionLabel: targetClipResolutionLabel(activeTarget)
  };
}
function managedListMarkup(managedDashboards, managedDashboardsError, targets2) {
  return managedDashboards.length ? `<ul>${managedDashboards.map((dashboard) => `<li class="camera"><span>${escapeHtml(dashboard.title)}${dashboard.target ? ` \u2014 ${escapeHtml(targets2.find((target) => target.key === dashboard.target)?.label || dashboard.target)}` : ""}</span><button type="button" data-delete-managed="${escapeHtml(dashboard.id)}">Remove</button></li>`).join("")}</ul>` : `<div class="hint">${managedDashboardsError ? `Could not load managed dashboards: ${escapeHtml(managedDashboardsError)}` : "Dashboards created here will appear in this list."}</div>`;
}
function findManagedPreview(managedDashboards, selectedTarget) {
  return managedDashboards.find((dashboard) => dashboard.target === selectedTarget);
}
function deploymentMarkup(view, managedDashboardList, staleCameraRefs, deploymentError, standardDashboards, hass) {
  const {
    targets: targets2,
    selectedTarget,
    selectedProfileId,
    dependencyIssues,
    readinessItems,
    activeTarget,
    canApplyDash,
    selectedKioskMode,
    selectedIdle,
    backendDashcastAvailable,
    missingAttachActions,
    presentationControlMarkup,
    clipResolutionLabel
  } = view;
  return `<div class="section" id="echo-deployment"><h3>Deployment</h3><div class="save-explainer">Save Dash stores this named Dash in the library. Apply Dash to Echo saves it, creates or replaces the selected Echo dashboard, and attaches it to that device.</div><div class="hint">Your setups are saved in this builder and previewed here. Applying one creates its Echo dashboard; the previous dashboard made here for that Echo is removed after the new one is attached. The builder stays available for editing and preview.</div>
        <div class="deployment-layout"><div class="deployment-settings-panel"><h4>Device &amp; presentation</h4>
        <div class="row"><label for="echo-target">Echo Show</label><select id="echo-target" size="${Math.min(Math.max(targets2.length + 1, 2), 5)}">${targets2.length ? `<option value="">Select a device</option>${targets2.map((target) => {
    const ready = target.canAttach && (!backendDashcastAvailable || target.hasServerService !== false);
    return `<option value="${target.key}" ${target.key === selectedTarget ? "selected" : ""}>${escapeHtml(target.label)}${ready ? "" : " \u2014 setup needed"}</option>`;
  }).join("")}` : `<option value="">No TECHO5 devices discovered</option>`}</select></div>
        <div class="row"><label>Presentation</label><div class="fixed-setting" role="status">Streamed <span class="hint">(required for EchoShowDashBuilder)</span></div></div>
        <div class="row"><label>Frigate event video size</label><div class="fixed-setting" role="status">${escapeHtml(clipResolutionLabel)} <span class="hint">(based on the selected Echo)</span></div></div>
        <div class="row"><input id="echo-idle" type="checkbox" ${selectedIdle ? "checked" : ""}><label for="echo-idle">Dashboard when idle</label></div>${presentationControlMarkup}
        <div class="row"><label for="kiosk-mode">Kiosk on this Echo</label><select id="kiosk-mode"><option value="enabled" ${selectedKioskMode === "enabled" ? "selected" : ""}>Enabled</option><option value="disabled" ${selectedKioskMode === "disabled" ? "selected" : ""}>Disabled</option><option value="inherit" ${selectedKioskMode === "inherit" ? "selected" : ""}>Inherit</option></select></div><div class="hint">This setting is used only when applying this Dash to an Echo. It never changes the builder dashboard.</div></div><div class="dashcast-settings"><h4>DashCast connection</h4><div class="hint">DashCast server settings are managed centrally in <strong>Settings \u2192 Devices &amp; services \u2192 Echo Dash Builder</strong>. The server address and encrypted key are never edited or displayed in this Dash.</div>${backendDashcastAvailable ? `<div class="dashcast-backend-status" role="status">Central server profile available. Choose <strong>Streamed</strong> and save this Dash to use it.</div>` : `<div class="dashcast-backend-status" role="status">DashCast is optional. Apply uses the Echo\u2019s direct controls when DashCast is off.</div>`}</div><div class="deployment-publish-panel"><h4>Readiness &amp; publish</h4><ul class="deployment-readiness">${readinessItems.map((item) => `<li class="${item.ok ? "ready" : "needs-attention"}">${item.ok ? "\u2713" : "!"} ${escapeHtml(item.label)}</li>`).join("")}</ul>
        <div class="row deployment-actions"><button id="save-profile" type="button" ${selectedProfileId ? "" : "disabled"}>Save Dash</button><button id="echo-create-dashboard" type="button" ${dependencyIssues.length ? 'aria-describedby="deployment-troubleshooting-title"' : ""} ${canApplyDash ? "" : "disabled"}>Apply Dash to Echo</button><div class="action-feedback hint" aria-live="polite"><span id="save-profile-status"></span><span id="echo-create-status"></span></div></div>
        <div class="save-explainer">Save Dash updates the selected Dash in the library. Apply Dash to Echo saves that Dash, then creates or replaces the selected Echo dashboard.</div></div><div class="deployment-history-panel deployment-history-inline"><div><strong>Deployment history</strong><div class="hint">Applying a new setup replaces the previous builder dashboard for that same Echo.</div></div>${managedDashboardList}<div id="managed-delete-status" class="hint" aria-live="polite"></div></div></div>
        ${dependencyIssues.length || staleCameraRefs.length || missingAttachActions.length || deploymentError ? `<section class="deployment-troubleshooting" aria-labelledby="deployment-troubleshooting-title"><h4 id="deployment-troubleshooting-title">Troubleshooting</h4>${deploymentError ? `<div class="troubleshooting-item" role="alert"><strong>Apply failed</strong><p>${escapeHtml(deploymentError)}</p></div>` : ""}${dependencyIssues.length ? `<div class="troubleshooting-item"><strong>Apply is blocked because this Dash uses missing cards</strong><ul>${dependencyIssues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("")}</ul><p>Restore the listed cards in the Custom Card Holder, or replace their references in Menus &amp; Content. Then sync the card library.</p></div>` : ""}${staleCameraRefs.length ? `<p>These saved camera references are no longer registered in Home Assistant. They are excluded from the Echo layout, but their saved menu and camera settings remain until you remove them.</p><ul>${staleCameraRefs.map((entity) => `<li><code>${escapeHtml(entity)}</code></li>`).join("")}</ul><button type="button" id="remove-stale-cameras">Remove unavailable cameras</button><span id="stale-camera-status" class="hint" aria-live="polite"></span>` : ""}${missingAttachActions.length ? `<div class="troubleshooting-item"><strong>This Echo is discovered but not ready to attach</strong><p>Home Assistant is missing these live controls for this device:</p><ul>${missingAttachActions.map((action) => `<li><code>${escapeHtml(action)}</code></li>`).join("")}</ul><p>Update or reload this Echo\u2019s ESPHome firmware/integration so the listed control is exposed, confirm the device is online, then reload this builder. Apply will enable when all required controls are available.</p></div>` : ""}</section>` : ""}
        <details class="menu-toggles"><summary>Apply a standard Home Assistant dashboard</summary><div class="hint">This assigns an existing dashboard without changing it or adding a kiosk override.</div><div class="row"><label>Dashboard <select id="standard-dashboard">${standardDashboards.map((dashboard) => `<option value="${escapeHtml(dashboard.title)}">${escapeHtml(dashboard.title)}</option>`).join("")}</select></label><button id="echo-apply-standard" type="button" ${activeTarget ? "" : "disabled"}>Apply standard dashboard</button></div><div id="standard-dashboard-status" class="hint" aria-live="polite"></div></details>
        <div class="hint">Current assignment: ${activeTarget ? `${String(hass?.states[activeTarget.dashboard]?.state || "unknown")} / ${String(hass?.states[activeTarget.dashboardToShow]?.state || "unknown")} / idle ${String(hass?.states[activeTarget.idle]?.state || "unknown")}` : "Select a device to read its current settings."}</div>
      </div>`;
}
function decorateDeployment(root, { activeTarget, selectedProfileId, selectedMode }, savedProfiles, menuProfiles, managedPreview) {
  const deploymentHeading = root.querySelector("#echo-deployment h3");
  if (deploymentHeading) deploymentHeading.textContent = "Deployment";
  root.querySelector(".deployment-publish-panel")?.insertAdjacentHTML("beforebegin", `<aside class="deployment-preview-panel deployment-context-panel"><div class="panel-heading"><div><span class="eyebrow">DEPLOYMENT CONTEXT</span><h4>${escapeHtml(activeTarget?.label || "No Echo selected")}</h4></div></div><dl class="deployment-context-list"><div><dt>Saved Dash</dt><dd>${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "None selected")}</dd></div><div><dt>Presentation</dt><dd>${escapeHtml(selectedMode)}</dd></div><div><dt>Applied dashboard</dt><dd>${managedPreview ? "Available" : "Not applied yet"}</dd></div></dl>${managedPreview ? `<button type="button" id="open-applied-preview" data-dashboard-path="/${escapeHtml(managedPreview.url_path)}/home">Open applied dashboard</button>` : `<p class="hint">Apply this Dash to create or replace the managed Echo dashboard.</p>`}</aside>`);
  const deploymentLayout = root.querySelector(".deployment-layout");
  if (deploymentLayout && !deploymentLayout.querySelector(".deployment-column")) {
    const left = document.createElement("div");
    left.className = "deployment-column deployment-column-left";
    const right = document.createElement("div");
    right.className = "deployment-column deployment-column-right";
    [".deployment-context-panel", ".deployment-settings-panel", ".deployment-history-inline"].forEach((selector) => {
      const panel = deploymentLayout.querySelector(selector);
      if (panel) left.appendChild(panel);
    });
    [".dashcast-settings", ".deployment-publish-panel"].forEach((selector) => {
      const panel = deploymentLayout.querySelector(selector);
      if (panel) right.appendChild(panel);
    });
    deploymentLayout.replaceChildren(left, right);
    const standardDetails = root.querySelector("#echo-apply-standard")?.closest("details");
    const standardAssignment = standardDetails?.nextElementSibling instanceof HTMLElement && standardDetails.nextElementSibling.classList.contains("hint") ? standardDetails.nextElementSibling : null;
    if (standardDetails && standardAssignment) {
      const standardPanel = document.createElement("section");
      standardPanel.className = "deployment-history-panel deployment-standard-panel";
      standardPanel.append(standardDetails, standardAssignment);
      left.insertBefore(standardPanel, left.querySelector(".deployment-settings-panel"));
    }
  }
  root.querySelector(".deployment-readiness")?.insertAdjacentHTML("afterend", `<div class="publish-summary"><strong>Publish summary</strong><dl><div><dt>Saved Dash</dt><dd>${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "None selected")}</dd></div><div><dt>Target Echo</dt><dd>${escapeHtml(activeTarget?.label || "None selected")}</dd></div><div><dt>Menus</dt><dd>${menuProfiles.length}</dd></div><div><dt>Device dashboard</dt><dd>${managedPreview ? "Replace current builder dashboard" : "Create new dashboard"}</dd></div></dl></div>`);
}

// src/editor/dialog.ts
var dialogMarkup = `<div id="builder-dialog" class="builder-dialog" hidden role="dialog" aria-modal="true" aria-labelledby="builder-dialog-title"><div class="builder-dialog-card"><h3 id="builder-dialog-title"></h3><p id="builder-dialog-message"></p><label id="builder-dialog-input-label" for="builder-dialog-input">Name</label><input id="builder-dialog-input" type="text" autocomplete="off"><div id="builder-dialog-error" class="builder-dialog-error" aria-live="polite"></div><div class="builder-dialog-actions"><button id="builder-dialog-cancel" type="button">Cancel</button><button id="builder-dialog-confirm" type="button">Continue</button></div></div></div>`;
function bindDialog(root, savedProfiles) {
  const builderDialog = root.querySelector("#builder-dialog");
  const dialogTitle = root.querySelector("#builder-dialog-title");
  const dialogMessage = root.querySelector("#builder-dialog-message");
  const dialogInput = root.querySelector("#builder-dialog-input");
  const dialogInputLabel = root.querySelector("#builder-dialog-input-label");
  const dialogError = root.querySelector("#builder-dialog-error");
  const dialogConfirm = root.querySelector("#builder-dialog-confirm");
  const dialogCancel = root.querySelector("#builder-dialog-cancel");
  let resolveDialog;
  let dialogTrigger = null;
  const closeBuilderDialog = (value) => {
    if (!builderDialog) return;
    builderDialog.hidden = true;
    const resolve = resolveDialog;
    resolveDialog = void 0;
    resolve?.(value);
    dialogTrigger?.focus();
    dialogTrigger = null;
  };
  const openBuilderDialog = (options) => new Promise((resolve) => {
    if (!builderDialog || !dialogTitle || !dialogMessage || !dialogConfirm || !dialogInput || !dialogInputLabel) {
      resolve(void 0);
      return;
    }
    resolveDialog = resolve;
    const shadowActive = root.activeElement;
    dialogTrigger = shadowActive instanceof HTMLElement ? shadowActive : document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogTitle.textContent = options.title;
    dialogMessage.textContent = options.message;
    dialogConfirm.textContent = options.confirmLabel || (options.kind === "name" ? "Continue" : "Confirm");
    dialogInputLabel.hidden = options.kind !== "name";
    dialogInput.hidden = options.kind !== "name";
    dialogInput.value = options.initial || "";
    if (dialogError) dialogError.textContent = "";
    builderDialog.hidden = false;
    (options.kind === "name" ? dialogInput : dialogConfirm).focus();
  });
  dialogCancel?.addEventListener("click", () => closeBuilderDialog(void 0));
  dialogConfirm?.addEventListener("click", () => {
    if (dialogInput && !dialogInput.hidden) {
      const value = dialogInput.value.trim();
      if (!value) {
        if (dialogError) dialogError.textContent = "Enter a name to continue.";
        dialogInput.focus();
        return;
      }
      if (savedProfiles.some((profile) => profile.name.localeCompare(value, void 0, { sensitivity: "accent" }) === 0)) {
        if (dialogError) dialogError.textContent = `A Dash named \u201C${value}\u201D already exists. Names must be unique.`;
        dialogInput.focus();
        return;
      }
      closeBuilderDialog(value);
      return;
    }
    closeBuilderDialog(true);
  });
  builderDialog?.addEventListener("click", (event) => {
    if (event.target === builderDialog) closeBuilderDialog(void 0);
  });
  builderDialog?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeBuilderDialog(void 0);
      return;
    }
    if (event.key === "Tab") {
      const focusables = [dialogInput, dialogCancel, dialogConfirm].filter((item) => Boolean(item && !item.hidden && !item.disabled));
      if (!focusables.length) return;
      const active = root.activeElement || document.activeElement;
      const index = focusables.indexOf(active);
      const next = focusables[(index + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length];
      event.preventDefault();
      next?.focus();
      return;
    }
    if (event.key === "Enter" && (event.target === dialogInput || root.activeElement === dialogInput)) {
      event.preventDefault();
      dialogConfirm?.click();
    }
  });
  return openBuilderDialog;
}

// src/editor/profiles.ts
function libraryMarkup(savedProfiles, selectedProfileId) {
  return `<div class="section" id="setup-library"><h3>Dash Library (${savedProfiles.length})</h3><div class="hint">A Dash name is permanent. Select it to edit its own settings, add a blank Dash, or copy the selected Dash under a new name.</div>
        <div class="row"><label for="saved-profile">Dash name</label><select id="saved-profile"><option value="">Select a Dash</option>${savedProfiles.map((profile) => `<option value="${escapeHtml(profile.id)}" ${profile.id === selectedProfileId ? "selected" : ""}>${escapeHtml(profile.name)}</option>`).join("")}</select></div>
        <div class="row"><button id="add-profile" type="button">Add Dash</button><button id="copy-profile" type="button" ${selectedProfileId ? "" : "disabled"}>Copy Dash</button><button id="remove-profile" type="button" ${selectedProfileId ? "" : "disabled"}>Delete Dash</button></div><div id="dash-library-status" class="hint" aria-live="polite"></div></div>`;
}
function bindProfileActions(root, savedProfiles, selectedProfileId, editor) {
  root.querySelector("#saved-profile")?.addEventListener("change", (event) => {
    event.stopPropagation();
    const id = event.target.value;
    editor.selectProfile(id, true);
    const profile = savedProfiles.find((item) => item.id === id);
    if (profile) {
      editor.setLocalConfig({ ...profileSettings(profile), saved_profiles: savedProfiles, active_profile_id: profile.id });
    } else {
      editor.setLocalConfig({ saved_profiles: savedProfiles, active_profile_id: "" });
    }
  });
  const openBuilderDialog = bindDialog(root, savedProfiles);
  const requestDashName = async (title, message) => {
    const result = await openBuilderDialog({ title, message, kind: "name", confirmLabel: "Use name" });
    if (typeof result !== "string" || !result) return void 0;
    return result;
  };
  root.querySelector("#add-profile")?.addEventListener("click", async () => {
    const name = await requestDashName("Create a new Dash", "Choose a permanent name for this blank Dash.");
    if (!name) return;
    const id = `dash-${Date.now()}`;
    const profile = { id, name, menus: [], settings: { menus: [], menu_toggles: [], menu_statuses: [], camera_order: [], camera_overlays: {}, camera_spans: {}, camera_refresh_interval: 3e3, camera_refresh_intervals: {}, camera_person_entities: {}, person_detection: { animation: "soft-pulse", color: "#ffc107", show_badge: false, badge_text: "Person" }, detection_types: [{ id: "person", label: "Person", match: "person", animation: "soft-pulse", color: "#ffc107", show_badge: false, badge_text: "Person" }, { id: "dog", label: "Dog", match: "dog", animation: "soft-pulse", color: "#0876d1", show_badge: true, badge_text: "Dog" }], camera_detections: {}, kiosk_mode: "inherit", echo_target: "", echo_mode: "Streamed", echo_dashboard_when_idle: false } };
    editor.selectProfile(id);
    editor.emit({ ...profileSettings(profile), saved_profiles: [...savedProfiles, profile], active_profile_id: id }, true);
  });
  root.querySelector("#copy-profile")?.addEventListener("click", async () => {
    const source = savedProfiles.find((profile) => profile.id === selectedProfileId);
    if (!source) return;
    const name = await requestDashName(`Copy \u201C${source.name}\u201D`, "Choose a new permanent name for the copied Dash.");
    if (!name) return;
    const id = `dash-${Date.now()}`;
    const copied = { ...JSON.parse(JSON.stringify(source)), id, name };
    editor.selectProfile(id);
    editor.emit({ ...profileSettings(copied), saved_profiles: [...savedProfiles, copied], active_profile_id: id }, true);
  });
  root.querySelector("#remove-profile")?.addEventListener("click", async () => {
    const profile = savedProfiles.find((item) => item.id === selectedProfileId);
    if (!profile || await openBuilderDialog({ title: `Delete Dash \u201C${profile.name}\u201D?`, message: "This removes it from the builder library. Existing Echo dashboards will not be changed.", kind: "confirm", confirmLabel: "Delete Dash" }) !== true) return;
    const next = savedProfiles.filter((item) => item.id !== profile.id);
    editor.selectProfile("");
    editor.emit({ saved_profiles: next, active_profile_id: "" }, true);
  });
  root.querySelector("#save-profile")?.addEventListener("click", () => {
    const previous = savedProfiles.find((profile2) => profile2.id === selectedProfileId);
    if (editor.savingDraft) return;
    const showSaveStatus = (message) => root.querySelectorAll("#save-profile-status, [data-preview-save-status]").forEach((status) => {
      status.textContent = message;
    });
    if (!previous) {
      showSaveStatus("Select or add a Dash first.");
      return;
    }
    const current = editor.getCurrentConfig();
    const canvasMenus = seedMenuCanvasOrder(current.menus || []);
    const profile = {
      ...previous,
      menus: canvasMenus,
      settings: dashSettings(current)
    };
    const next = { ...current, menus: canvasMenus, saved_profiles: [...savedProfiles.filter((item) => item.id !== profile.id), profile], active_profile_id: profile.id };
    editor.beginSave();
    showSaveStatus("Saving draft\u2026");
    void editor.persistBuilderConfig(next).then(() => {
      editor.commitSave(next, profile.id);
      showSaveStatus(`Saved Dash \u201C${profile.name}\u201D.`);
    }).catch((error) => {
      editor.rejectSave();
      showSaveStatus(`Could not save this Dash: ${String(error)}`);
    }).finally(() => {
      editor.finishSave();
      root.querySelectorAll("[data-preview-save-draft]").forEach((button) => {
        button.disabled = false;
      });
    });
  });
  return openBuilderDialog;
}

// src/editor/read-draft.ts
function readCurrentConfig(root, config) {
  if (!root) return config;
  const menus = Array.from(root.querySelectorAll("[data-menu-card]")).map((card, index) => {
    const id = card.dataset.menuCard || `menu-${index + 1}`;
    const existing = (config.menus || []).find((menu) => menu.id === id);
    const selected = (selector, previous = []) => {
      const inputs = Array.from(card.querySelectorAll(selector));
      const visibleIds = new Set(inputs.map((input) => input.value));
      return [...previous.filter((entity) => !visibleIds.has(entity)), ...inputs.filter((input) => input.checked).map((input) => input.value)];
    };
    return {
      id,
      ...existing?.frigate_override ? { frigate_override: existing.frigate_override } : {},
      label: card.querySelector("[data-menu-label]")?.value.trim() || `Menu ${index + 1}`,
      icon: card.querySelector("[data-menu-icon]")?.value.trim() || "",
      icon_entity: card.querySelector("[data-menu-icon-entity]")?.value.trim() || "",
      icon_placement: card.querySelector("[data-menu-icon-placement]")?.value === "center" ? "center" : card.querySelector("[data-menu-icon-placement]")?.value === "right" ? "right" : "left",
      cameras: selected("[data-menu-camera]", existing?.cameras),
      lights: selected("[data-menu-light]", existing?.lights),
      temperatures: selected("[data-menu-temperature]", existing?.temperatures),
      action: card.querySelector("[data-menu-action]")?.value || "view",
      destination: card.querySelector("[data-menu-destination]")?.value === "__custom__" ? card.querySelector("[data-menu-custom-destination]")?.value.trim() || "" : card.querySelector("[data-menu-destination]")?.value || "",
      source: "menu",
      lovelace_card_ids: selected("[data-menu-lovelace-card]", existing?.lovelace_card_ids),
      lovelace_card_layouts: existing?.lovelace_card_layouts || {},
      // The active Preview controls are the live source of truth. The menu
      // form retains a legacy copy for compatibility, but it can be stale
      // after a camera/light checkbox causes the editor to rebuild. Reading
      // the preview first prevents adding a new item from silently changing
      // Scrollable back to Fit (or restoring old columns/rows).
      content_overflow: (root?.querySelector(`[data-preview-settings="${existing?.id || ""}"] [data-preview-content-overflow]`) || card.querySelector("[data-menu-content-overflow]"))?.value === "scroll" ? "scroll" : "fit",
      columns: Math.max(0, Math.min(10, Number((root?.querySelector(`[data-preview-settings="${existing?.id || ""}"] [data-preview-columns]`) || card.querySelector("[data-menu-columns]"))?.value || existing?.columns || 0))) || void 0,
      rows: Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number((root?.querySelector(`[data-preview-settings="${existing?.id || ""}"] [data-preview-rows]`) || card.querySelector("[data-menu-rows]"))?.value || existing?.rows || 0))) || void 0,
      layout_mode: (() => {
        const input = root?.querySelector(`[data-preview-settings="${existing?.id || ""}"] [data-preview-layout-mode]`);
        return input ? input.value === "manual" ? "manual" : "auto" : menuTileLayoutMode(existing);
      })(),
      item_layouts: existing?.item_layouts || {},
      canvas_order: existing?.canvas_order || [],
      canvas_layouts: existing?.canvas_layouts || {}
    };
  });
  const orderInputs = Array.from(root.querySelectorAll("[data-order]"));
  const cameraOrder = orderInputs.length ? orderInputs.sort((a, b) => Number(a.value) - Number(b.value)).map((select) => select.dataset.order || "") : [...config.camera_order || []];
  const cameraOverlays = { ...config.camera_overlays || {} };
  root.querySelectorAll("[data-overlay-show]").forEach((input) => {
    const entity = input.dataset.overlayShow || "";
    cameraOverlays[entity] = {
      show: input.checked,
      horizontal: root.querySelector(`[data-overlay-h="${entity}"]`)?.value || "left",
      vertical: root.querySelector(`[data-overlay-v="${entity}"]`)?.value || "bottom",
      fit: root.querySelector(`[data-camera-fit="${entity}"]`)?.value || "adaptive"
    };
  });
  const cameraSpans = { ...config.camera_spans || {} };
  root.querySelectorAll("[data-span]").forEach((select) => {
    cameraSpans[select.dataset.span || ""] = Number(select.value);
  });
  const cameraHeights = { ...config.camera_heights || {} };
  root.querySelectorAll("[data-camera-height]").forEach((select) => {
    cameraHeights[select.dataset.cameraHeight || ""] = Number(select.value);
  });
  const cameraRefreshIntervals = { ...config.camera_refresh_intervals || {} };
  root.querySelectorAll("[data-camera-refresh]").forEach((select) => {
    const entity = select.dataset.cameraRefresh || "";
    if (Number(select.value) > 0) cameraRefreshIntervals[entity] = Number(select.value);
    else delete cameraRefreshIntervals[entity];
  });
  const detectionTypes = Array.from(root.querySelectorAll("[data-detection-type]")).map((card, index) => ({
    id: card.dataset.detectionType || `detection-${index + 1}`,
    label: card.querySelector("[data-detection-label]")?.value.trim() || `Detection ${index + 1}`,
    match: card.querySelector("[data-detection-match]")?.value.trim() || "",
    animation: card.querySelector("[data-detection-animation]")?.value || "soft-pulse",
    color: card.querySelector("[data-detection-color]")?.value || "#ffc107",
    show_badge: card.querySelector("[data-detection-badge]")?.checked === true,
    badge_text: card.querySelector("[data-detection-badge-text]")?.value.trim() || ""
  }));
  const cameraDetections = {};
  root.querySelectorAll("[data-camera-detection]").forEach((select) => {
    if (!select.value) return;
    const [camera, typeId] = String(select.dataset.cameraDetection || "").split("::");
    if (!camera || !typeId) return;
    (cameraDetections[camera] || (cameraDetections[camera] = [])).push({ id: typeId, type_id: typeId, entity: select.value });
  });
  const actionLibrary = Array.from(root.querySelectorAll("[data-action-library-item]"), (card) => ({
    id: card.dataset.actionLibraryItem || "",
    label: card.querySelector("[data-action-label]")?.value.trim() || "",
    service: card.querySelector("[data-action-service]")?.value.trim() || "",
    target_entity: card.querySelector("[data-action-target]")?.value.trim() || "",
    icon: card.querySelector("[data-action-icon]")?.value.trim() || "",
    enabled: card.querySelector("[data-action-enabled]")?.checked !== false
  })).filter((action) => action.id && action.label && action.service);
  const cameraActions = { ...config.camera_actions || {} };
  root.querySelectorAll("[data-camera-actions]").forEach((row) => {
    const camera = row.dataset.cameraActions || "";
    if (camera) cameraActions[camera] = Array.from(row.querySelectorAll("[data-camera-action-select]"), (select) => select.value).filter(Boolean);
  });
  const menuToggles = Array.from(root.querySelectorAll("[data-toggle-card]")).map((card, index) => {
    const existing = normaliseMenuToggles(config.menu_toggles).find((toggle) => toggle.id === card.dataset.toggleCard);
    return {
      id: card.dataset.toggleCard || `toggle-${index + 1}`,
      label: card.querySelector("[data-toggle-label]")?.value.trim() || `Toggle ${index + 1}`,
      on_label: card.querySelector("[data-toggle-on-label]")?.value.trim() || "",
      off_label: card.querySelector("[data-toggle-off-label]")?.value.trim() || "",
      icon: card.querySelector("[data-toggle-icon]")?.value.trim() || "",
      icon_entity: card.querySelector("[data-toggle-icon-entity]")?.value.trim() || "",
      icon_placement: card.querySelector("[data-toggle-icon-placement]")?.value === "center" ? "center" : card.querySelector("[data-toggle-icon-placement]")?.value === "right" ? "right" : "left",
      state_entity: card.querySelector("[data-toggle-state]")?.value || "",
      placement: existing?.placement || "left",
      order: existing?.order || index + 1,
      active_color: card.querySelector("[data-toggle-color]")?.value.trim() || "#13cde5",
      type: card.querySelector("[data-toggle-type]")?.value === "automation" ? "automation" : "script",
      on_target: card.querySelector("[data-toggle-on-target]")?.value || "",
      off_target: card.querySelector("[data-toggle-off-target]")?.value || "",
      subtitle: card.querySelector("[data-toggle-subtitle]")?.value.trim() || "",
      confirm: card.querySelector("[data-toggle-confirm]")?.checked === true,
      off_long_press: card.querySelector("[data-toggle-long-press]")?.checked === true,
      hide_unavailable: card.querySelector("[data-toggle-hide-unavailable]")?.checked === true,
      on_service: card.querySelector("[data-toggle-on-service]")?.value.trim() || "",
      on_service_data: card.querySelector("[data-toggle-on-data]")?.value.trim() || "",
      off_service: card.querySelector("[data-toggle-off-service]")?.value.trim() || "",
      off_service_data: card.querySelector("[data-toggle-off-data]")?.value.trim() || "",
      sync_state: card.querySelector("[data-toggle-sync]")?.checked !== false
    };
  });
  const menuStatuses = Array.from(root.querySelectorAll("[data-status-card]")).map((card, index) => ({
    id: card.dataset.statusCard || `status-${index + 1}`,
    label: card.querySelector("[data-status-label]")?.value.trim() || "",
    icon: card.querySelector("[data-status-icon]")?.value.trim() || "",
    icon_entity: card.querySelector("[data-status-icon-entity]")?.value.trim() || "",
    type: card.querySelector("[data-status-call-device]") ? "call" : card.dataset.statusKind === "time" ? "time" : card.dataset.statusKind === "call" ? "call" : "entity",
    sensor_kind: card.dataset.statusKind === "temperature" ? "temperature" : card.dataset.statusKind === "sensor" ? "sensor" : void 0,
    time_format: card.querySelector("[data-status-time-format]")?.value === "24" ? "24" : "12",
    entity: card.querySelector("[data-status-entity]")?.value || "",
    action: card.querySelector("[data-status-action]")?.value === "navigate" ? "navigate" : card.querySelector("[data-status-action]")?.value === "service" ? "service" : "none",
    destination: card.querySelector("[data-status-destination]")?.value.trim() || "",
    service: card.querySelector("[data-status-service]")?.value.trim() || "",
    call_device: card.querySelector("[data-status-call-device]")?.value || "",
    call_type: card.querySelector("[data-status-call-type]")?.value === "video" ? "video" : "voice"
  }));
  return {
    ...config,
    menus,
    menu_toggles: normaliseMenuToggles(menuToggles),
    menu_statuses: menuStatuses,
    camera_order: cameraOrder,
    camera_layout_mode: config.camera_layout_mode || "auto",
    camera_positions: { ...config.camera_positions || {} },
    camera_overlays: cameraOverlays,
    camera_spans: cameraSpans,
    camera_heights: cameraHeights,
    camera_refresh_interval: Math.max(100, Number(root.querySelector("#camera-refresh-default")?.value || config.camera_refresh_interval || 3e3)),
    camera_refresh_intervals: cameraRefreshIntervals,
    detection_types: detectionTypes,
    camera_detections: cameraDetections,
    action_library: actionLibrary,
    camera_actions: cameraActions,
    echo_target: root.querySelector("#echo-target")?.value || "",
    echo_mode: "Streamed",
    echo_dashboard_when_idle: root.querySelector("#echo-idle")?.checked || false,
    kiosk_mode: kioskModeSetting(root.querySelector("#kiosk-mode")?.value, config.echo_managed ? "enabled" : "inherit")
  };
}
function readMenuProfiles(root, shadowRoot, config, menuProfiles) {
  return Array.from(root.querySelectorAll("[data-menu-card]")).map((card, index) => {
    const id = card.dataset.menuCard || `menu-${index + 1}`;
    const existing = config.menus?.find((menu) => menu.id === id) || menuProfiles.find((menu) => menu.id === id);
    const readSelection = (selector, previous = []) => {
      const visible = Array.from(card.querySelectorAll(selector));
      const visibleIds = new Set(visible.map((input) => input.value));
      return [
        ...previous.filter((entity) => !visibleIds.has(entity)),
        ...visible.filter((input) => input.checked).map((input) => input.value)
      ];
    };
    const readLightSelection = () => {
      const selected = readSelection("[data-menu-light]", existing?.lights);
      const order = new Map(Array.from(card.querySelectorAll("[data-light-order]"), (select) => [select.dataset.lightId || "", Number(select.value) || 999]));
      return selected.sort((a, b) => (order.get(a) || 999) - (order.get(b) || 999));
    };
    return {
      id,
      ...existing?.frigate_override ? { frigate_override: existing.frigate_override } : {},
      label: card.querySelector("[data-menu-label]")?.value.trim() || `Menu ${index + 1}`,
      icon: card.querySelector("[data-menu-icon]")?.value.trim() || "",
      icon_placement: card.querySelector("[data-menu-icon-placement]")?.value === "center" ? "center" : card.querySelector("[data-menu-icon-placement]")?.value === "right" ? "right" : "left",
      cameras: readSelection("[data-menu-camera]", existing?.cameras),
      lights: readLightSelection(),
      temperatures: readSelection("[data-menu-temperature]", existing?.temperatures),
      action: card.querySelector("[data-menu-action]")?.value || "view",
      destination: card.querySelector("[data-menu-destination]")?.value === "__custom__" ? card.querySelector("[data-menu-custom-destination]")?.value.trim() || "" : card.querySelector("[data-menu-destination]")?.value || "",
      source: "menu",
      lovelace_card_ids: readSelection("[data-menu-lovelace-card]", existing?.lovelace_card_ids),
      lovelace_card_layouts: existing?.lovelace_card_layouts || {},
      item_layouts: existing?.item_layouts,
      canvas_order: existing?.canvas_order,
      canvas_layouts: existing?.canvas_layouts,
      // Checkbox changes rebuild the editor locally. Preserve the active
      // Preview layout settings instead of dropping them and falling back
      // to Fit/Automatic when a new camera or light is selected.
      content_overflow: shadowRoot?.querySelector(`[data-preview-settings="${id}"] [data-preview-content-overflow]`)?.value === "fit" ? "fit" : shadowRoot?.querySelector(`[data-preview-settings="${id}"] [data-preview-content-overflow]`)?.value === "scroll" || existing?.content_overflow === "scroll" ? "scroll" : "fit",
      columns: Math.max(0, Math.min(10, Number(shadowRoot?.querySelector(`[data-preview-settings="${id}"] [data-preview-columns]`)?.value || existing?.columns || 0))) || void 0,
      rows: Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(shadowRoot?.querySelector(`[data-preview-settings="${id}"] [data-preview-rows]`)?.value || existing?.rows || 0))) || void 0,
      layout_mode: (() => {
        const input = shadowRoot?.querySelector(`[data-preview-settings="${id}"] [data-preview-layout-mode]`);
        return input ? input.value === "manual" ? "manual" : "auto" : menuTileLayoutMode(existing);
      })()
    };
  });
}

// src/editor/styles/foundation.ts
var foundationCss = `
      :host{--primary-color:#13cde5!important;--builder-accent:#0876d1;--builder-cyan:#13cde5;--builder-navy:#062653;--builder-soft:#e8faff}
      .section-nav{background:color-mix(in srgb,var(--card-background-color,var(--primary-background-color)) 92%,#13cde5 8%)!important}
      .section-nav button.active{background:#e8faff!important;color:#075bb0!important}
      .section-nav button:hover,.section-nav button:focus{border-color:#13cde5!important;background:color-mix(in srgb,#13cde5 12%,transparent)!important}
      .section-nav.collapsed .section-nav-toggle{color:#0876d1!important}
      .quick-start{background:color-mix(in srgb,#13cde5 5%,var(--card-background-color,var(--primary-background-color)))!important}
      .visual-layout,.menu-editor-group,.menu-content-source,.camera-appearance,.toggle-config{background:color-mix(in srgb,#13cde5 5%,var(--card-background-color,var(--primary-background-color)))!important}
      .save-explainer,.dash-contents-panel{border-left-color:#13cde5!important;background:color-mix(in srgb,#13cde5 6%,var(--card-background-color,var(--primary-background-color)))!important}
      .primary-action,#save-profile,#header-save-profile,#menu-controls .menu-bar-preview-tools>.primary-action{background:#0876d1!important;border-color:#0876d1!important;color:#fff!important}
      .primary-action:hover,#save-profile:hover,#header-save-profile:hover{background:#075bb0!important}
      .builder-app-header{border-bottom-color:rgba(19,205,229,.28)!important;background:linear-gradient(135deg,#062653 0%,#0a3970 62%,#0876d1 100%)!important;color:#fff!important;box-shadow:0 8px 24px rgba(6,38,83,.18)}
      .builder-app-header small,.builder-app-header .header-dash-name{color:rgba(255,255,255,.78)!important}
      .builder-app-header button:not(.primary-action){border-color:rgba(255,255,255,.28)!important;background:rgba(255,255,255,.1)!important;color:#fff!important}
      .builder-app-header button:not(.primary-action):hover{background:rgba(19,205,229,.22)!important;border-color:#13cde5!important}
      .section,.overview-card,.deployment-panel,.menu-workspace-list,.menu-secondary-settings,.deployment-history-panel{border-color:rgba(8,118,209,.22)!important;box-shadow:0 4px 16px rgba(6,38,83,.06)}
      button.primary-action,#save-profile,#header-save-profile{border-radius:8px!important;box-shadow:0 4px 12px rgba(8,118,209,.22)}
      input:focus,select:focus,textarea:focus{border-color:#13cde5!important;box-shadow:0 0 0 2px rgba(19,205,229,.18)!important;outline:none!important}
      .brand-mark{position:relative;display:grid!important;grid-template-columns:repeat(2,1fr);grid-template-rows:repeat(2,1fr);gap:3px;width:34px!important;height:34px!important;padding:4px;border-radius:8px;background:#062653!important;box-shadow:0 0 0 4px rgba(19,205,229,.16),0 6px 16px rgba(8,118,209,.25)}.brand-mark span{border-radius:3px;background:linear-gradient(145deg,#13cde5,#0876d1)!important;opacity:1!important}
      .builder-app-header button:not(.primary-action),.section-nav button,.menu-config button:not(.visual-layout-actions button),#setup-library .row button,.menu-secondary-settings button,.deployment-history-panel button,.builder-dialog-actions button,.camera-settings-close{color:#075bb0!important}.section-nav button.active,.sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{background:#e8faff!important;color:#075bb0!important}.section-nav button.active{border-left-color:#13cde5!important}.quick-steps button::before{background:#e8faff!important;color:#075bb0!important}.item-order{color:#0876d1!important}.builder-dialog-actions button:last-child,#echo-deployment #echo-create-dashboard{background:#0876d1!important;border-color:#0876d1!important}.builder-dialog-actions button:last-child:hover,#echo-deployment #echo-create-dashboard:hover{background:#075bb0!important}
      .overview-card strong,.dash-apply-context strong{color:#062653}
      .tile-add-warning{margin:6px 0;padding:8px 10px;border:1px solid #d9a25d;border-radius:8px;background:#fff4e4;color:#664315;font-size:.86rem}.preview-save-feedback{grid-column:1/-1;font-size:.84rem}.preview-save-feedback:empty{display:none}
      .preview-layout-settings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}.preview-layout-settings label{display:grid;gap:4px;font-size:.82rem;font-weight:650;color:var(--builder-muted)}.preview-layout-settings select{width:100%}.echo-preview-screen.rows-fixed,.echo-preview-screen.fit-area{min-height:360px}.echo-preview-screen.rows-fixed .echo-preview-content,.echo-preview-screen.fit-area .echo-preview-content{display:flex;min-height:0}.echo-preview-screen.rows-fixed .echo-preview-tiles,.echo-preview-screen.fit-area .echo-preview-tiles{flex:1;min-height:0;height:100%}.echo-preview-screen.fit-area .echo-preview-tiles{grid-auto-rows:minmax(0,1fr)}.echo-preview-screen.fit-area .echo-preview-tiles span{aspect-ratio:auto}.echo-preview-screen.fit-area .runtime-preview-wall{height:100%;flex:1;display:block}.echo-preview-screen.rows-fixed:not(.fit-area) .echo-preview-content{overflow:auto!important}.echo-preview-screen.rows-fixed:not(.fit-area) .runtime-preview-wall{height:auto;display:block}.echo-preview-screen.rows-fixed .echo-preview-tiles{grid-template-rows:repeat(var(--preview-rows),minmax(0,1fr));grid-auto-rows:minmax(0,1fr);align-content:stretch}@media(max-width:600px){.preview-layout-settings{grid-template-columns:1fr}.preview-layout-settings label{font-size:.78rem}}
      .echo-preview-screen.fit-area{scrollbar-width:none}.echo-preview-screen.fit-area .echo-preview-content,.echo-preview-screen.fit-area .runtime-preview-content{overflow:visible!important;overflow-y:visible!important;overflow-x:visible!important}.echo-preview-screen.fit-area *::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}
      #menu-controls .action-library #add-camera-action{min-height:44px!important}
      .camera-visual-layout,.native-visual-layout,.menu-config>.visual-layout:not(.unified-canvas){display:none!important}.menu-preview-panel>.visual-layout,.unified-canvas{display:none!important}.unified-canvas .visual-layout-item{position:relative;overflow:hidden}.unified-canvas .visual-layout-item>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.32;pointer-events:none}.unified-canvas .visual-layout-item>*:not(img){position:relative;z-index:1}.visual-layout-actions{display:flex!important}.preview-tile-actions button:not([data-camera-settings]){display:none!important}.preview-tile-resize{position:absolute;right:3px;bottom:3px;width:16px;height:16px;cursor:nwse-resize;border-right:2px solid #fff;border-bottom:2px solid #fff;opacity:.85;z-index:3}.preview-tile-resize:hover{opacity:1}
      :host{display:block;font-family:Arial,sans-serif;padding:16px;box-sizing:border-box;color:var(--primary-text-color);--builder-line:var(--divider-color,rgba(127,127,127,.35));--builder-accent:#0876d1;--builder-cyan:#13cde5;--builder-navy:#062653;--builder-soft:#e8faff}
      /* Home Assistant renders strategy editors inside a narrow Add-dashboard
         dialog.  Use the host's actual width (rather than the outer viewport)
         so the builder cannot keep its desktop two-column geometry in that
         dialog and overlap its fixed footer. */
      :host(.embedded-community){padding:10px;font-size:14px}
      :host(.embedded-community) .section-nav{float:none;position:static;width:auto;margin:0 0 10px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;overflow:visible}
      :host(.embedded-community) .section-nav button{width:100%;min-width:0;min-height:40px;padding:7px 5px;white-space:normal;text-align:center;line-height:1.15;font-size:.82rem}
      :host(.embedded-community) .section{margin:0;padding:12px 0 16px;clear:both}
      :host(.embedded-community) .quick-start:not([hidden]){display:block}
      :host(.embedded-community) .quick-steps{grid-template-columns:1fr;gap:5px;padding:10px 4px}
      :host(.embedded-community) .quick-steps li:not(:last-child)::after{display:none}
      :host(.embedded-community) .overview-cards,
      :host(.embedded-community) .overview-rail{grid-template-columns:minmax(0,1fr)}
      :host(.embedded-community) .overview-rail{margin-top:10px}
      :host(.embedded-community) .menus-workspace,
      :host(.embedded-community) .deployment-layout{grid-template-columns:minmax(0,1fr)}
      :host(.embedded-community) .menu-preview-panel{grid-column:auto;position:static}
      :host(.embedded-community) .menu-workspace-list{position:static}
      :host(.embedded-community) .menu-config>.row,
      :host(.embedded-community) .menu-config .row:has(.menu-default-choice){grid-template-columns:minmax(0,1fr)}
      :host(.embedded-community) .deployment-layout>.section{margin:0}
      :host(.embedded-community) .builder-app-header{flex-wrap:wrap;gap:8px;padding:10px 0}
      :host(.embedded-community) .builder-app-header .header-actions{width:100%;display:flex;flex-wrap:wrap;gap:6px}
      :host(.embedded-community) .builder-app-header .header-actions button{flex:1 1 120px;min-width:0;white-space:normal}
      :host(.embedded-community) .section-nav,
      :host(.embedded-community) .sidebar-menu-panel{float:none;width:100%!important;margin-inline:0!important;box-sizing:border-box}
      :host(.embedded-community) .section,
      :host(.embedded-community) .section-nav.collapsed~.section{margin-inline:0!important;min-width:0;transform:none}
      :host(.embedded-community) #menu-controls:not([hidden]),
      :host(.embedded-community) .deployment-settings-panel>.row{grid-template-columns:minmax(0,1fr)}
      :host(.embedded-community) .deployment-settings-panel>.row:has(input[type=checkbox]){grid-template-columns:minmax(0,1fr) auto}
      .section-nav{position:sticky;top:8px;z-index:5;float:left;width:170px;display:flex;flex-direction:column;gap:6px;margin:0 18px 18px 0;padding:8px;background:var(--card-background-color,var(--primary-background-color));border:1px solid var(--builder-line);border-radius:10px}.section-nav button{text-align:left;padding:9px 10px;border:1px solid transparent;border-radius:7px;background:transparent;color:inherit;cursor:pointer;font-size:.9em}.section-nav button:hover,.section-nav button:focus{border-color:var(--builder-cyan,#13cde5);background:color-mix(in srgb,var(--builder-cyan,#13cde5) 9%,transparent);outline:none}.section{margin-left:200px}.quick-start{border:1px solid var(--builder-line);border-radius:10px}.quick-steps{display:flex;gap:8px;flex-wrap:wrap;padding-left:24px}.quick-steps button{padding:7px 9px;border:1px solid var(--builder-line);border-radius:7px;background:var(--card-background-color,var(--primary-background-color));color:inherit;cursor:pointer}.readiness-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px;margin-top:10px}.readiness{padding:7px 9px;border-radius:7px;font-size:.88em}.readiness.ready{background:color-mix(in srgb,var(--builder-cyan,#13cde5) 16%,transparent);color:var(--builder-navy,#062653)}.readiness.needs-attention{background:color-mix(in srgb,#f39c12 15%,transparent);color:#8a5500}.dependency-warning{margin-top:10px;padding:9px 10px;border-left:3px solid #f39c12;background:color-mix(in srgb,#f39c12 10%,transparent)}@media(max-width:700px){.section-nav{float:none;width:auto;position:sticky;top:0;flex-direction:row;overflow:auto;margin:0 0 10px;border-radius:0}.section-nav button{white-space:nowrap}.section{margin-left:0}.quick-steps{display:block}.quick-steps li{margin:6px 0}}
      .section{margin-left:200px;padding:22px 0 24px;border-top:2px solid var(--builder-line)}.section:first-of-type{border-top:0;padding-top:4px}.section[hidden]{display:none}.section-nav button.active{background:color-mix(in srgb,var(--primary-color,#0876d1) 15%,transparent);color:var(--primary-color,#0876d1);font-weight:700}.overview-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:12px 0 18px}.overview-card{padding:16px;border:1px solid var(--builder-line);border-radius:12px;background:var(--card-background-color,var(--primary-background-color));min-width:0}.overview-card span{font-size:.8em;opacity:.72}.overview-card strong{display:block;margin-top:6px;font-size:1.05em;overflow-wrap:anywhere}.quick-start{background:color-mix(in srgb,var(--primary-color,#0876d1) 3%,var(--card-background-color,var(--primary-background-color)))}@media(max-width:700px){.section{margin-left:0}}
      .overview-panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-top:18px}.overview-panel{padding:14px;border:1px solid var(--builder-line);border-radius:10px;background:var(--card-background-color,var(--primary-background-color))}.overview-panel-heading{display:flex;justify-content:space-between;align-items:center;gap:8px}.overview-panel h4{margin:0}.overview-panel ul{list-style:none;margin:10px 0 0;padding:0}.overview-panel li{display:flex;justify-content:space-between;gap:10px;padding:9px 2px;border-top:1px solid var(--builder-line)}.overview-panel small{opacity:.7;white-space:nowrap}.overview-panel button{cursor:pointer}
      /* Workspace polish: keep the editor visually calm and scannable. */
      /* Keep status and active-state surfaces on the approved cyan/navy palette. */
      .section-nav button.active,.sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{background:#e8faff!important;color:#062653!important;border-color:#13cde5!important}
      .readiness.ready,.deployment-readiness li.ready,.rail-status.ready,.hero-state.ready{background:#e8faff!important;color:#062653!important}
      .builder-dialog-actions button:last-child,#echo-deployment #echo-create-dashboard,.deployment-publish-panel button{background:#0876d1!important;border-color:#0876d1!important;color:#fff!important}
      .item-order,.editing-badge,.dash-library-tile.add-tile,.dash-tile-icon{color:#075bb0!important}.editing-badge,.dash-tile-icon{background:#e8faff!important}
      .section-nav-toggle{display:flex!important;justify-content:center!important;align-items:center!important;min-height:28px!important;padding:3px!important;font-size:1.1rem!important;color:var(--builder-muted)!important}.section-nav-icon{display:none;width:24px;text-align:center;font-size:1.35rem;line-height:1}.section-nav.collapsed{width:54px;align-items:center}.section-nav.collapsed button:not(.section-nav-toggle){display:flex;justify-content:center;align-items:center;min-height:46px;padding:9px 4px}.section-nav.collapsed .section-nav-icon{display:inline-block}.section-nav.collapsed .section-nav-label{display:none}.section-nav.collapsed~.section{margin-left:76px}
      .section-nav{float:left;width:190px;position:sticky;top:8px;display:flex;flex-direction:column;gap:5px;margin:0 22px 18px 0;padding:8px;background:color-mix(in srgb,var(--card-background-color,var(--primary-background-color)) 94%,var(--primary-color,#0876d1) 6%);box-shadow:0 2px 8px rgba(0,0,0,.08);border-radius:12px}.section-nav button{width:100%;text-align:left;font-weight:600;white-space:nowrap}.section{margin-left:212px;padding:18px 0 22px;border-top:1px solid var(--builder-line)}.section:first-of-type{padding-top:0}.section>h3{margin:0 0 6px;font-size:1.18em}.section>.hint{max-width:78ch;line-height:1.45}.quick-start{padding:16px;border:1px solid var(--builder-line);box-shadow:0 1px 3px rgba(0,0,0,.05)}.overview-card{padding:13px;border-radius:10px}.overview-cards{gap:8px;margin:12px 0 16px}.menu-config,.toggle-config{box-shadow:0 1px 3px rgba(0,0,0,.04)}
      @media(max-width:700px){.section-nav{float:none;width:auto;position:sticky;top:0;flex-direction:row;overflow:auto;margin:0 0 10px;border-radius:0}.section-nav button{width:auto;flex:0 0 auto;text-align:center}.section{margin-left:0;padding-top:14px}}
      .section h3{margin:0 0 10px;font-size:1.18rem;line-height:1.3}
      .row{display:flex;gap:8px;align-items:end;margin:8px 0;flex-wrap:wrap}
      .row>label{flex:1 1 170px}.row button{min-height:34px}
      input[type=text],select{max-width:100%;box-sizing:border-box;padding:7px 8px;min-height:34px;border:1px solid var(--builder-line);border-radius:6px;background:var(--card-background-color,var(--primary-background-color));color:inherit}
      input[type=text]{width:100%}label{cursor:pointer}.hint{opacity:.78;font-size:.92em;line-height:1.45;max-width:75ch;margin:4px 0 10px}
      .icon-control{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px;align-items:center;margin-top:5px;position:relative}.icon-preview{display:grid;place-items:center;width:34px;height:34px;border:1px solid var(--builder-line);border-radius:6px;color:var(--primary-text-color);font-size:.68em;text-align:center}.icon-preview ha-icon{--mdc-icon-size:22px}.icon-picker{position:relative;z-index:20;min-width:0}.icon-picker>summary{cursor:pointer;font-weight:600;white-space:nowrap;padding:7px 8px;border:1px solid var(--builder-line);border-radius:6px;background:var(--card-background-color,var(--primary-background-color));list-style:none}.icon-picker>summary::-webkit-details-marker{display:none}.icon-picker[open]{position:absolute;top:calc(100% + 5px);right:0;width:min(440px,calc(100vw - 32px));padding:8px;border:1px solid var(--builder-line);border-radius:8px;background:var(--card-background-color,var(--primary-background-color));box-shadow:0 6px 18px rgba(0,0,0,.22)}.icon-picker[open]>summary{padding:3px 0 8px;border:0;border-radius:0;background:transparent}.icon-picker input[type=search]{width:100%;box-sizing:border-box;padding:8px;border:1px solid var(--builder-line);border-radius:6px;background:var(--card-background-color,var(--primary-background-color));color:inherit}.icon-options{display:grid;grid-template-columns:repeat(auto-fill,minmax(86px,1fr));gap:6px;margin-top:8px;max-height:320px;overflow:auto}.icon-options button{display:grid;place-items:center;gap:3px;min-height:66px;padding:6px;border:1px solid var(--builder-line);border-radius:6px;background:var(--card-background-color,var(--primary-background-color));color:inherit;cursor:pointer}.icon-options button:hover{border-color:var(--primary-color,#03a9f4);background:color-mix(in srgb,var(--primary-color,#03a9f4) 8%,transparent)}.icon-options ha-icon{--mdc-icon-size:28px}.icon-options button span:last-child{font-size:.78em}.no-icon-mark{font-size:28px;line-height:28px}
      .menu-config{border:1px solid var(--builder-line);border-radius:8px;padding:9px 11px;margin:8px 0;background:var(--card-background-color,rgba(127,127,127,.04))}
      .menu-editor-group{margin:14px 0;padding:14px 16px;border:1px solid var(--builder-line);border-radius:10px;background:color-mix(in srgb,var(--card-background-color,var(--primary-background-color)) 96%,var(--primary-color,#0876d1) 4%)}.menu-editor-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 0 10px}.menu-editor-heading h3{margin:0;color:var(--primary-text-color);font-size:1rem}.menu-editor-heading p{margin:3px 0 0;color:var(--builder-muted);font-size:.88rem;line-height:1.4}.menu-settings-panel>.row{margin:10px 0}.menu-settings-panel>[data-remove-menu]{margin-top:10px}.dash-contents-panel{background:color-mix(in srgb,var(--primary-color,#03a9f4) 3%,var(--card-background-color,var(--primary-background-color)))}.menu-content-source{margin:10px 0 12px;padding:12px 14px;border:1px solid var(--builder-line);border-radius:8px;background:color-mix(in srgb,var(--primary-color,#03a9f4) 4%,transparent)}.menu-content-source>label{display:grid;gap:5px;font-weight:650}.menu-content-source select{width:100%}.menu-content-source>.hint{margin:6px 0 0}.menu-entity-content{margin:12px 0 0;padding-top:12px;border-top:1px solid var(--builder-line)}.menu-entity-content>.row{margin-left:0;margin-right:0}.menu-entity-content>.content-picker{margin-left:0;margin-right:0}
      .menu-toggles{margin-top:14px;padding-top:12px;border-top:2px solid var(--builder-line)}.menu-toggles h4{margin:0 0 6px}.toggle-config{margin:8px 0;padding:8px 10px;border:1px solid var(--builder-line);border-radius:8px;background:color-mix(in srgb,var(--primary-color,#03a9f4) 4%,transparent)}.toggle-actions{margin:8px 0;padding:8px;border-top:1px solid var(--builder-line);border-radius:6px;background:var(--card-background-color,rgba(127,127,127,.04))}.toggle-sync{display:flex;gap:6px;align-items:center}.camera-actions{margin-top:12px;padding-top:12px;border-top:1px solid var(--builder-line);display:grid;gap:8px}.camera-action-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:6px;align-items:center}.camera-action-row small{grid-column:1/-1;color:var(--builder-muted)}.camera-actions button,.action-library button{min-height:44px;padding:8px 12px}.action-library-item{margin:10px 0;padding:10px;border:1px solid var(--builder-line);border-radius:8px}.action-library-item>.row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.action-library-item label{display:grid;gap:4px}input[type=color]{height:34px;min-width:46px;padding:3px;border:1px solid var(--builder-line);border-radius:6px;background:transparent}
      .menu-config>summary,.content-picker>summary,.toggle-config>summary{cursor:pointer;font-weight:600;min-height:28px;display:flex;align-items:center;gap:6px;list-style:none}.menu-config>summary::-webkit-details-marker,.content-picker>summary::-webkit-details-marker,.toggle-config>summary::-webkit-details-marker{display:none}.menu-config>summary::after,.content-picker>summary::after,.toggle-config>summary::after{content:"\u2304";margin-left:auto;font-size:1.15em;transition:transform .15s ease}.menu-config[open]>summary::after,.content-picker[open]>summary::after,.toggle-config[open]>summary::after{transform:rotate(180deg)}
      .content-picker{margin:10px 0;padding:8px 10px;border-top:1px solid var(--builder-line)}
      .content-picker[open]{background:color-mix(in srgb,var(--primary-color,#03a9f4) 5%,transparent);border-radius:6px}
      .menu-config .row label{flex:1 1 145px}.menu-config .row .order-field,.menu-config .row .placement-field{flex:0 1 118px}.menu-config .row .icon-field,.toggle-config .row .icon-field{flex:0 1 185px}.toggle-config .row .state-field{flex:0 1 310px}.toggle-config .row .colour-field{flex:0 1 74px}.camera{display:flex;gap:10px;padding:8px 4px;align-items:center;flex-wrap:wrap;border-bottom:1px solid var(--builder-line)}
      .camera:last-child{border-bottom:0}.camera strong{flex:1 1 180px}.camera label{display:flex;gap:6px;align-items:center}
      .camera-choice{border-bottom:1px solid var(--builder-line);padding:3px 0}.camera-choice:last-child{border-bottom:0}.camera-choice>.camera{border:0}
      .camera-appearance{margin:0 8px 10px;padding:8px 10px;border-top:1px solid var(--builder-line);background:color-mix(in srgb,var(--primary-color,#03a9f4) 4%,transparent);border-radius:6px}
      .camera-appearance>summary{cursor:pointer;font-weight:600;min-height:30px;display:flex;align-items:center}
      .camera-settings-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.camera-settings-row>label{display:flex;gap:6px;align-items:center;flex:1 1 150px}.camera-settings-row select{min-width:82px}
      .custom-card-choice{display:flex;gap:10px;align-items:center;flex-wrap:wrap;border-bottom:1px solid var(--builder-line);padding:5px 4px}.custom-card-choice:last-child{border-bottom:0}.custom-card-choice>.camera{border:0;flex:1 1 260px}.card-layout-inline{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:5px 8px;background:color-mix(in srgb,var(--primary-color,#03a9f4) 4%,transparent);border-radius:6px}.card-layout-inline[aria-disabled=true]{opacity:.5;background:transparent}.card-layout-inline>label{display:flex;gap:6px;align-items:center}
      .deployment-actions{align-items:center;min-height:42px}.deployment-actions .action-feedback{flex:1 1 300px;min-height:20px;margin:0;display:flex;align-items:center}.deployment-actions .action-feedback:empty{visibility:hidden}#managed-delete-status{display:block;margin:8px 0}
      .save-explainer{padding:9px 10px;border-left:3px solid var(--primary-color,#03a9f4);background:color-mix(in srgb,var(--primary-color,#03a9f4) 7%,transparent);font-size:.92em;line-height:1.4}.menu-summary{opacity:.75;font-weight:400;font-size:.9em;margin-left:8px}.visual-layout{margin:10px 0;padding:12px;border:1px solid var(--builder-line);border-radius:8px;background:color-mix(in srgb,var(--primary-color,#0876d1) 5%,transparent)}.visual-layout p{margin:4px 0 10px}.visual-layout-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:58px;gap:6px;min-height:64px;padding:6px;border:1px dashed var(--builder-line);background:var(--card-background-color,var(--primary-background-color));border-radius:6px}.visual-layout-item{grid-column:span 1;grid-row:span 1;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;padding:5px;border:2px solid var(--primary-color,#03a9f4);border-radius:6px;background:color-mix(in srgb,var(--primary-color,#03a9f4) 15%,transparent);cursor:grab;user-select:none;min-width:0}.visual-layout-item.span-2{grid-column:span 2}.visual-layout-item.span-3{grid-column:span 3}.visual-layout-item.span-4{grid-column:span 4}.visual-layout-item.span-5{grid-column:span 5}.visual-layout-item.span-6{grid-column:span 6}.visual-layout-item.row-2{grid-row:span 2}.visual-layout-item.row-3{grid-row:span 3}.visual-layout-item:active{cursor:grabbing}.visual-layout-name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}.visual-layout-type{font-size:.66em;opacity:.72;text-transform:uppercase;letter-spacing:.04em}.visual-layout-size{font-size:.75em;opacity:.75}.visual-layout-actions{display:flex;gap:3px}.visual-layout-actions button{min-width:22px;height:22px;padding:0;line-height:1}.visual-layout-actions button:nth-child(3){margin-left:5px}.visual-layout-unavailable{margin-top:8px;padding:8px;border:1px solid color-mix(in srgb,#d97706 45%,var(--builder-line));border-radius:6px;background:color-mix(in srgb,#d97706 7%,transparent)}.visual-layout-unavailable ul{margin:5px 0 0;padding-left:18px}.visual-layout-unavailable li{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:.78em}.visual-layout-unavailable small{opacity:.72}@media(max-width:600px){.section-nav{margin:0 -4px}.section-nav a{font-size:.8em}.row>label{flex-basis:100%}.visual-layout-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      .menus-workspace{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}.menu-workspace-list,.menu-secondary-settings,.deployment-history-panel{padding:12px;border:1px solid var(--builder-line);border-radius:10px;background:var(--card-background-color,var(--primary-background-color))}.menu-workspace-list{position:sticky;top:8px}.menu-workspace-list h4{margin:0 0 4px}.menu-workspace-list ol{list-style:none;margin:10px 0;padding:0}.menu-workspace-list li+li{border-top:1px solid var(--builder-line)}.menu-workspace-list button[data-menu-focus]{display:flex;gap:8px;width:100%;padding:9px 4px;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer}.menu-workspace-list button[data-menu-focus] span{opacity:.65;min-width:18px}.menu-workspace-list button[data-menu-focus]:hover{color:var(--primary-color,#03a9f4)}.menu-workspace-editor{min-width:0}.menu-secondary-settings{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:12px}.menu-secondary-settings strong{flex-basis:100%}.menu-secondary-settings label{display:flex;align-items:center;gap:8px}.deployment-history-panel{display:grid;gap:10px}@media(max-width:700px){.menus-workspace{grid-template-columns:1fr}.menu-workspace-list{position:static}}
      .menu-workspace-list button[data-menu-focus].selected{background:color-mix(in srgb,var(--primary-color,#03a9f4) 14%,transparent);color:var(--primary-color,#03a9f4);font-weight:700;border-left:3px solid var(--primary-color,#03a9f4);padding-left:7px}.menu-workspace-list button[data-menu-focus].selected span{opacity:1}.deployment-panel{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;padding:12px;border:1px solid var(--builder-line);border-radius:10px;background:var(--card-background-color,var(--primary-background-color))}#echo-deployment>.row{padding:10px;border:1px solid var(--builder-line);border-radius:8px;background:color-mix(in srgb,var(--primary-color,#03a9f4) 3%,transparent)}#echo-deployment>.save-explainer{margin:8px 0}
      .menu-secondary-settings{display:block;margin-top:14px}.menu-secondary-settings>summary{cursor:pointer;font-weight:700}.menu-secondary-settings .menu-toggles{margin-top:12px}.deployment-layout{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:14px;margin:16px 0}.deployment-settings-panel,.deployment-publish-panel,.dashcast-settings{padding:14px;border:1px solid var(--builder-line);border-radius:10px;background:var(--card-background-color,var(--primary-background-color));min-width:0;box-sizing:border-box}.deployment-layout h4{margin:0 0 8px;line-height:1.2}.deployment-readiness{list-style:none;margin:0 0 14px;padding:0}.deployment-readiness li{padding:8px 0;border-bottom:1px solid var(--builder-line)}.deployment-readiness .ready{color:#075bb0}.deployment-readiness .needs-attention{color:#8a5500}
      :host{--builder-line:#e1e5f2;--builder-accent:#0876d1;--builder-accent-strong:#075bb0;--builder-cyan:#13cde5;--builder-navy:#062653;--builder-ink:#20243a;--builder-muted:#66708c;--builder-surface:#fff;--builder-soft:#e8faff;--builder-button-text:#006b9e;--builder-focus:#13cde5;display:block;padding:0 0 32px;background:linear-gradient(135deg,#fafbff 0%,#f3f5fc 68%,var(--builder-soft) 100%);color:var(--builder-ink);font-family:Inter,"Segoe UI",Arial,sans-serif;min-height:100vh}
      /* Shared Builder defaults: component styles should override these only for layout or state. */
      button{font:inherit;color:var(--builder-button-text);background:var(--builder-surface);border:1px solid var(--builder-line);cursor:pointer}button:hover{border-color:var(--builder-focus)}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--builder-focus);outline-offset:2px}.eyebrow,.panel-heading .eyebrow{color:var(--builder-button-text)}.primary-action{color:#fff;background:var(--builder-accent);border-color:var(--builder-accent)}.primary-action:hover{background:var(--builder-accent-strong);border-color:var(--builder-accent-strong)}.hint{color:var(--builder-muted)}
      .deployment-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.deployment-actions>button{min-height:40px;padding:9px 14px;border-radius:8px;font-weight:700;line-height:1.15}.deployment-actions>#echo-create-dashboard{color:#fff;background:var(--builder-accent);border-color:var(--builder-accent)}.deployment-actions>#echo-create-dashboard:hover{background:var(--builder-accent-strong);border-color:var(--builder-accent-strong)}.deployment-actions>button:disabled{color:#74809a;background:#edf1f7;border-color:#d8deea;cursor:not-allowed;opacity:1}.deployment-actions .action-feedback{flex:1 1 100%;margin:0}
      .builder-app-header{position:sticky;top:0;z-index:20}
      .builder-app-header button:not(.primary-action){min-height:40px;padding:9px 14px;border:1px solid #8adbea;border-radius:8px;background:rgba(255,255,255,.08);color:#eafcff;font-weight:700}.builder-app-header button:not(.primary-action):hover{background:rgba(19,205,229,.18);border-color:var(--builder-cyan)}.builder-app-header button:not(.primary-action):disabled{color:#7290aa;background:rgba(255,255,255,.06);border-color:rgba(138,219,234,.35);cursor:not-allowed;opacity:1}
      .builder-app-header button:not(.primary-action):not(:disabled){color:#eafcff!important;background:rgba(255,255,255,.08)!important;border-color:#8adbea!important}.builder-app-header button:not(.primary-action):not(:disabled):hover{color:#fff!important;background:rgba(19,205,229,.18)!important;border-color:var(--builder-cyan)!important}.rail-card button,.overview-panel button,.deployment-publish-panel button,.deployment-preview-panel button{color:var(--builder-button-text)!important;background:var(--builder-surface)!important;border-color:#8adbea!important}.rail-card button:hover,.overview-panel button:hover,.deployment-publish-panel button:hover,.deployment-preview-panel button:hover{color:var(--builder-accent-strong)!important;background:var(--builder-soft)!important;border-color:var(--builder-cyan)!important}
      .builder-app-header{display:flex;align-items:center;gap:12px;min-height:76px;padding:12px 28px;background:#fff;border-bottom:1px solid #e6e8f3;box-shadow:0 1px 6px #25305d0b}.brand-mark{display:flex;gap:3px;width:34px;height:28px}.brand-mark span{display:block;flex:1;border-radius:4px;background:linear-gradient(145deg,#13cde5,#0876d1)}.brand-mark span:first-child{opacity:.77}.brand-copy{display:grid;gap:1px}.brand-copy strong{font-size:1.12rem;letter-spacing:-.02em}.header-spacer{flex:1}.header-dash-name{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--builder-muted);font-size:.88rem}.primary-action{padding:11px 18px;border:0;border-radius:9px;background:linear-gradient(135deg,#0876d1,#062653);color:#fff;font-weight:700;box-shadow:0 5px 12px #06265330;cursor:pointer}
      .section-nav{float:left;width:190px;top:98px;margin:22px 22px 0 20px;padding:10px;background:#fff;border:1px solid #e6e8f3;border-radius:14px;box-shadow:0 8px 24px #26305a0a}.section-nav button{min-height:46px;padding:11px 12px;border-radius:9px;color:#404962;font-size:.91rem}.section-nav button.active{background:#e8faff;color:#0876d1;box-shadow:inset 3px 0 #0876d1}.section-nav button:hover{background:#e8faff;color:#0876d1}
      .section{margin-left:232px;margin-right:24px;padding:0 0 24px;border:0}.section>h3{font-size:1.45rem;letter-spacing:-.025em;margin:4px 0 5px}.section>.hint{color:var(--builder-muted);font-size:.9rem}.section[hidden]{display:none}.section .hint{line-height:1.45;color:var(--builder-muted)}
      #system-setup,#menu-controls{scroll-margin-block-start:64px}.system-setup-card{max-width:960px;padding:16px 18px;background:#fff;border:1px solid #e1e5f2;border-radius:14px;box-shadow:0 6px 20px #26305a0b}.system-setup-card+.system-setup-card{margin-top:14px}.saved-card-library>p{margin:0 0 12px}.system-setup-card>h4{margin:0 0 12px;font-size:1.08rem}.system-setup-card>.row{margin:0 0 8px}.system-setup-card .detection-settings{margin-top:14px;padding-top:14px;border-top:1px solid #e1e5f2}.system-setup-card .detection-settings>h4{margin:0 0 6px;font-size:1rem}.system-setup-card .detection-settings>.hint{margin-bottom:8px}
      .quick-start{padding:0;background:transparent;border:0;box-shadow:none}.overview-hero{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:16px}.overview-hero h2{margin:5px 0;font-size:2rem;letter-spacing:-.04em;line-height:1.1}.overview-hero p{margin:0;color:var(--builder-muted);font-size:.9rem}.eyebrow{font-size:.7rem;font-weight:800;letter-spacing:.12em;color:#0876d1}.hero-state{padding:9px 13px;border-radius:999px;background:#fff2e2;color:#925c0d;font-size:.82rem;font-weight:700;white-space:nowrap}.hero-state.ready{background:#e8faff;color:#075bb0}
      .overview-cards{grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px;margin:0 0 16px}.overview-card{padding:17px 18px;border:1px solid #e1e5f2;border-radius:13px;background:#fff;box-shadow:0 5px 17px #26305a0b}.overview-card span{color:var(--builder-muted);font-weight:600}.overview-card strong{font-size:1.07rem}.quick-start>h3{margin-top:20px}.quick-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:12px 0;padding:0;list-style:none;counter-reset:step}.quick-steps li{counter-increment:step}.quick-steps button{width:100%;min-height:74px;padding:12px;text-align:left;background:#fff;border:1px solid #e1e5f2;border-radius:11px;box-shadow:0 3px 10px #26305a08;font-weight:650}.quick-steps button::before{content:counter(step);display:inline-grid;place-items:center;width:24px;height:24px;margin-right:8px;border-radius:7px;background:#e8faff;color:#0876d1;font-size:.8rem;font-weight:800}.readiness-grid{gap:10px}.readiness{border-radius:9px;font-weight:650}.overview-panels{gap:14px}.overview-panel,#setup-library,.menu-workspace-list,.menu-preview-panel,.deployment-settings-panel,.deployment-publish-panel,.deployment-history-panel,#menu-controls>.menu-toggles{background:#fff;border:1px solid #e1e5f2;border-radius:14px;box-shadow:0 6px 20px #26305a0b}.overview-panel{padding:18px}.overview-panel h4{font-size:1.08rem}.overview-panel li{align-items:center}.overview-panel small{padding:5px 8px;background:#f0f1f7;border-radius:8px;color:#45506c;opacity:1}.overview-panel button{padding:7px 10px;border:1px solid #d8dcee;border-radius:8px;background:#fff;color:#0876d1;font-weight:700}
      #setup-library{padding:20px;margin-top:16px}#setup-library h3{font-size:1.12rem}#setup-library .row{gap:10px}#setup-library select{min-width:240px}button{font-family:inherit}button:not(.primary-action):not([data-menu-focus]){cursor:pointer}input:not([type=checkbox]):not([type=color]),select{min-height:38px;padding:7px 10px;border:1px solid #d7dcec;border-radius:8px;background:#fff;color:var(--builder-ink);box-sizing:border-box}input:focus-visible,select:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid #0876d1;outline-offset:2px}
      .menus-workspace{grid-template-columns:minmax(180px,215px) minmax(320px,1fr) minmax(235px,275px);gap:14px;margin-top:16px}.menu-workspace-list,.menu-preview-panel{padding:18px;min-width:0}.menu-workspace-list{top:18px}.panel-heading{display:flex;justify-content:space-between;align-items:center}.panel-heading h4{margin:4px 0 0;font-size:1.1rem}.panel-heading em{padding:3px 7px;margin-left:5px;border-radius:7px;background:#e8faff;color:#0876d1;font-style:normal;font-size:.74rem}.menu-workspace-list .hint,.menu-preview-panel .hint{font-size:.83rem}.menu-workspace-list li+li{border-top:0}.menu-workspace-list button[data-menu-focus]{align-items:center;gap:10px;padding:10px;margin:3px 0;border-radius:9px}.menu-number{display:grid;place-items:center;width:26px;height:26px;flex:none;border-radius:7px;background:#e8faff;color:#0876d1;font-size:.82rem;font-weight:800;opacity:1}.menu-list-copy{display:grid;gap:3px}.menu-list-copy strong{font-size:.9rem}.menu-list-copy small{font-size:.72rem;color:var(--builder-muted)}.menu-workspace-list button[data-menu-focus].selected{border-left:0;padding-left:10px;background:#e8faff;box-shadow:inset 3px 0 #0876d1}.menu-workspace-list button[data-menu-focus].selected .menu-number{background:#0876d1;color:#fff}.secondary-action{width:100%;padding:10px;border:1px dashed #b8ecf7;border-radius:9px;background:#e8faff;color:#0876d1;font-weight:750}
      .menu-workspace-editor>.menu-config{display:block;margin-bottom:10px;background:#fff;border:1px solid #e1e5f2;border-radius:12px;box-shadow:0 5px 18px #26305a0a}.menu-config>summary{padding:15px 16px;font-weight:750}.menu-config[open]{border-color:#b8ecf7}.menu-config[open]>summary{border-bottom:1px solid #e5e7f1;color:#0876d1}.menu-config>.row,.menu-config>.hint,.menu-config>.content-picker,.menu-config>.card-picker,.menu-config>.visual-layout{margin-left:16px;margin-right:16px}.menu-secondary-settings{padding:15px 17px;background:#fff;border-radius:12px}.menu-secondary-settings>summary{color:#0876d1}.menu-preview-panel{position:sticky;top:18px}.echo-preview-screen{overflow:hidden;margin:16px 0 12px;border:9px solid #252937;border-radius:22px;min-height:240px;background:linear-gradient(135deg,#d8e9fb,#e8faff);box-shadow:0 12px 20px #1319312d}.echo-preview-nav{display:grid;grid-template-columns:1fr 1.25fr 1fr;gap:3px;padding:8px 6px;background:#283048;color:#fff;align-items:center}.echo-preview-menu-buttons{display:flex;gap:3px;min-width:0;justify-content:center}.echo-preview-nav span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:5px 3px;text-align:center;font-size:.6rem;border-radius:5px}.echo-preview-menu-buttons span{flex:1;min-width:0}.echo-preview-nav span.active{background:#0876d1}.preview-control{opacity:.7;text-align:center}.echo-preview-content{padding:12px}.echo-preview-content>strong{font-size:.9rem}.echo-preview-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:10px}.echo-preview-tiles span{display:grid;place-items:center;min-height:46px;padding:5px;border:1px solid #fff;background:#ffffffde;border-radius:7px;text-align:center;font-size:.67rem;overflow-wrap:anywhere}.echo-preview-content small{display:block;margin-top:6px;color:#59647e}.preview-note{padding:10px;border-radius:8px;background:#e8faff;color:#4e5980;font-size:.76rem;line-height:1.4}
      .echo-preview-screen.fit-area{display:flex;flex-direction:column}.echo-preview-screen.fit-area .echo-preview-content{display:flex;flex:1;min-height:0}.echo-preview-screen.fit-area .echo-preview-tiles{flex:1;min-height:0;height:100%;grid-auto-rows:minmax(0,1fr);align-content:stretch}
      .menu-config[hidden]{display:none}.menu-config .row:has(.menu-default-choice){display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:end}.menu-default-choice{display:inline-flex!important;flex:0 1 auto!important;width:auto!important;min-width:0!important;max-width:100%!important;align-items:center;justify-content:flex-start;gap:8px;align-self:end;min-height:38px;white-space:nowrap}.menu-default-choice input{width:auto!important;height:auto!important;margin:0;flex:0 0 auto}
      #menu-controls:not([hidden]){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}#menu-controls>h3,#menu-controls>.hint{grid-column:1/-1}#menu-controls>.menu-toggles{padding:18px;min-width:0}#menu-controls h4{margin-top:0}.deployment-settings-panel>.row{display:grid;grid-template-columns:minmax(150px,1fr) minmax(190px,230px);align-items:center;gap:8px}.deployment-settings-panel>.row>select{width:100%;min-width:0}.deployment-settings-panel>.row:has(#echo-idle){grid-template-columns:minmax(150px,1fr) auto}.deployment-settings-panel>.row:has(#echo-idle) label{grid-column:1;grid-row:1}.deployment-settings-panel>.row:has(#echo-idle) #echo-idle{grid-column:2;grid-row:1}.dashcast-settings{margin-top:0;display:grid;gap:8px}.dashcast-settings h4{margin:0}.dashcast-settings label:not(.dashcast-toggle){display:grid;gap:5px}.dashcast-settings input[type=url]{width:100%;box-sizing:border-box}.deployment-history-panel>div:not(:first-child){display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #e1e5f2}.deployment-history-panel>div:not(:first-child) button{justify-self:end}@media(max-width:700px){.deployment-settings-panel>.row{grid-template-columns:1fr}.deployment-history-panel>div:not(:first-child){grid-template-columns:1fr}.deployment-history-panel>div:not(:first-child) button{justify-self:start}}.deployment-layout{gap:12px}.deployment-settings-panel,.deployment-publish-panel,.deployment-history-panel{padding:14px}.deployment-layout h4{font-size:1.12rem}.deployment-readiness li{font-weight:650}.deployment-actions button{padding:10px 14px;border-radius:8px}.deployment-actions #echo-create-dashboard{border:0;background:#0876d1;color:#fff;font-weight:750}.deployment-history-panel{margin-top:0}#echo-deployment>.deployment-layout{margin:10px 0}#echo-deployment>.section:has(.deployment-history-panel){margin-top:10px;padding-top:0}#echo-deployment>.section:has(.deployment-history-panel) .deployment-history-panel{width:100%;box-sizing:border-box;display:grid;align-content:start;gap:2px;padding:8px;min-height:0}#echo-deployment>.section:has(.deployment-history-panel) .deployment-history-panel>div:not(:first-child){padding:3px 0!important;min-height:0!important;margin:0!important;line-height:1.25}#echo-deployment>.section:has(.deployment-history-panel) .deployment-history-panel>div:first-child{line-height:1.25}
      .preview-control-group{display:flex;gap:3px;min-width:0}.preview-control-group.right{justify-content:flex-end}.preview-control{min-width:0}.echo-preview-tiles{grid-auto-rows:var(--preview-tile-height,auto)}
      @media(max-width:1380px){.menus-workspace{grid-template-columns:minmax(180px,220px) minmax(0,1fr)}.menu-preview-panel{grid-column:1/-1;position:static}.echo-preview-screen{max-width:430px}}
      @media(max-width:900px){.builder-app-header{padding:10px 16px}.header-dash-name{display:none}.section-nav{float:none;width:auto;position:sticky;top:0;z-index:10;flex-direction:row;overflow:auto;margin:0 0 16px;padding:8px;border-radius:0}.section-nav button{width:auto;white-space:nowrap}.section{margin:0 16px}.menus-workspace{grid-template-columns:1fr}.menu-workspace-list{position:static}.menu-preview-panel{grid-column:auto}#menu-controls:not([hidden]){grid-template-columns:1fr}.quick-steps{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:560px){.primary-action{padding:9px 10px;font-size:.76rem}.overview-hero{align-items:flex-start;flex-direction:column}.overview-hero h2{font-size:1.55rem}.quick-steps{grid-template-columns:1fr}.deployment-layout{grid-template-columns:1fr}.section{margin:0 12px}}
      .builder-app-header button:not(.primary-action){padding:9px 13px;border:1px solid #dce0ef;border-radius:8px;background:#fff;color:#29314b;font-weight:650}.builder-app-header button:disabled{opacity:.45;cursor:not-allowed}.overview-main{min-width:0}.quick-start:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:16px;align-items:start}.overview-rail{display:grid;gap:14px}.rail-card{padding:18px;border:1px solid #e1e5f2;border-radius:14px;background:#fff;box-shadow:0 6px 20px #26305a0b}.rail-card h4{margin:4px 0 12px;font-size:1.04rem}.rail-card dl{margin:0}.rail-card dl>div{padding:9px 0;border-bottom:1px solid #edf0f7}.rail-card dt{font-size:.75rem;color:var(--builder-muted)}.rail-card dd{margin:4px 0 0;font-size:.89rem;font-weight:700;overflow-wrap:anywhere}.rail-card button{margin-top:13px;padding:8px 10px;border:1px solid #d9dcf0;border-radius:8px;background:#e8faff;color:#0876d1;font-weight:700}.rail-card p{font-size:.82rem;line-height:1.45;color:var(--builder-muted)}.rail-status{padding:11px 12px;border-radius:9px;font-weight:750}.rail-status.ready{background:#e8faff;color:#075bb0}.rail-status.draft{background:#fff2e3;color:#915a0b}
      .quick-steps{position:relative;gap:0;padding:16px 4px;border:1px solid #e1e5f2;border-radius:13px;background:#fff;box-shadow:0 5px 17px #26305a0b}.quick-steps li{position:relative;min-width:0;text-align:center}.quick-steps li:not(:last-child)::after{content:"";position:absolute;top:15px;left:calc(50% + 20px);right:calc(-50% + 20px);height:2px;background:#d9dded}.quick-steps li.complete:not(:last-child)::after{background:#0876d1}.quick-steps button{display:grid;justify-items:center;align-content:start;gap:7px;width:100%;min-height:65px;padding:0 4px;border:0;background:transparent;box-shadow:none;text-align:center;color:#48506b;font-size:.77rem;line-height:1.25}.quick-steps button::before{display:grid;width:30px;height:30px;margin:0;border-radius:9px;background:#eff0f7;color:#636b84;font-size:.88rem}.quick-steps .complete button::before{content:"\u2713";background:#e8faff;color:#075bb0}.quick-steps .complete button{color:#29334b;font-weight:750}
      .dash-library-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:11px;margin:16px 0}.dash-library-tile{display:flex;align-items:center;gap:9px;min-height:74px;padding:12px;border:1px solid #dce1ef;border-radius:10px;background:#fff;color:#25304b;text-align:left}.dash-library-tile strong{font-size:.83rem;line-height:1.25;overflow-wrap:anywhere}.dash-library-tile small{margin-left:auto;padding:4px 6px;border-radius:6px;background:#e8faff;color:#0876d1;font-size:.68rem}.dash-library-tile.current{border-color:#0876d1;background:#e8faff;box-shadow:0 0 0 1px #0876d1}.dash-tile-icon{display:grid;place-items:center;width:30px;height:30px;flex:none;border-radius:7px;background:#e8faff;color:#0876d1;font-size:1rem}.dash-library-tile.add-tile{justify-content:center;border-style:dashed;color:#0876d1}.dash-tile-icon{font-size:1.2rem}.dash-library-tile.add-tile span{font-size:1.2rem}
      .selected-menu-heading,.included-items-panel{padding:16px 18px;border:1px solid #e1e5f2;border-radius:12px;background:#fff;box-shadow:0 5px 18px #26305a0a}.selected-menu-heading{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}.selected-menu-heading h4{margin:4px 0;font-size:1.15rem}.selected-menu-heading p{margin:0;color:var(--builder-muted);font-size:.78rem}.editing-badge{padding:6px 9px;border-radius:7px;background:#e8faff;color:#0876d1;font-size:.72rem;font-weight:800}.included-items-panel{margin:12px 0}.included-items-panel h4{margin:4px 0;font-size:1rem}.included-items-panel h4 em{margin-left:5px;padding:3px 7px;border-radius:7px;background:#e8faff;color:#0876d1;font-size:.74rem;font-style:normal}.included-items-panel ol{list-style:none;margin:12px 0 0;padding:0}.included-items-panel li{display:flex;align-items:center;gap:10px;min-height:37px;padding:5px 0;border-top:1px solid #edf0f7}.included-items-panel li strong{flex:1;font-size:.82rem}.included-items-panel li small{padding:4px 7px;border-radius:7px;background:#f0f1f6;color:#58617b;font-size:.69rem}.item-order{font-size:.75rem;color:#0876d1;font-weight:800}
      .deployment-layout{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}.deployment-layout>.section{margin:0;padding:0;border:0}.deployment-layout>.section>h3{display:none}.deployment-preview-panel{padding:20px;border:1px solid #e1e5f2;border-radius:14px;background:#fff;box-shadow:0 6px 20px #26305a0b;min-width:0}.deployment-preview-panel h4{margin:4px 0}.deployment-device-frame{max-width:520px;margin:20px auto;padding:13px;border:8px solid #292b31;border-radius:32px;background:#17191f;box-shadow:0 18px 28px #151a3450}.deployment-device-screen{overflow:hidden;min-height:265px;padding:18px;border-radius:16px;background:linear-gradient(135deg,#b8cbf6,#0876d1 55%,#b8ecf7);color:#fff}.device-topline{display:flex;justify-content:space-between;gap:10px;font-size:.8rem}.device-menu-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:24px 0}.device-menu-grid>div{display:grid;gap:4px;min-height:58px;padding:11px;border-radius:10px;background:#ffffffe6;color:#252944;box-shadow:0 4px 8px #312c6a26}.device-menu-grid strong{font-size:.8rem}.device-menu-grid small{font-size:.69rem;color:#5f6784}.device-bottom-nav{display:flex;gap:3px;padding:7px;border-radius:10px;background:#ffffffd9;color:#3c3e62}.device-bottom-nav span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;font-size:.58rem}.deployment-preview-panel>#open-applied-preview{padding:9px 12px;border:1px solid #d8dcef;border-radius:8px;background:#fff;color:#0876d1;font-weight:700}
      @media(min-width:1101px){.menus-workspace{grid-template-columns:minmax(0,1fr)}.menu-preview-panel{grid-column:1/-1;position:static}}
      @media(max-width:1220px){.quick-start:not([hidden]){display:block}.overview-main,.overview-rail{width:100%;min-width:0}.overview-rail{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:14px}}
      @media(max-width:900px){.section{clear:both;margin-top:14px}.quick-start{margin-top:14px}.deployment-layout{grid-template-columns:1fr}.overview-rail{grid-template-columns:1fr}.quick-steps{grid-template-columns:repeat(5,minmax(0,1fr))}}
      @media(max-width:560px){.builder-app-header button:not(.primary-action){display:none}.quick-steps{grid-template-columns:1fr;gap:6px}.quick-steps li:not(:last-child)::after{display:none}.quick-steps button{display:flex;align-items:center;text-align:left;min-height:40px}.dash-library-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      .publish-summary{margin:14px 0;padding:14px;border:1px solid #e7e9f2;border-radius:10px;background:#fafbff}.publish-summary>strong{font-size:.9rem}.publish-summary dl{margin:8px 0 0}.publish-summary dl>div{display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-top:1px solid #ebedf5}.publish-summary dt{font-size:.76rem;color:var(--builder-muted)}.publish-summary dd{margin:0;text-align:right;font-size:.78rem;font-weight:700}
      /* A single visual system for editor actions and fields. */
      .menu-workspace-editor,.menu-config,.menu-config .row,.menu-config label,.camera-choice,.camera-appearance,.camera-settings-row,.camera-settings-row>label,#setup-library{min-width:0;max-width:100%;box-sizing:border-box}
      .menu-config input:not([type=checkbox]):not([type=color]),.menu-config select,.menu-config .icon-control,#setup-library select{min-width:0;max-width:100%;box-sizing:border-box}
      .camera-settings-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px;align-items:start}
      @media(min-width:1101px){.camera-settings-row{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 12px}}
      .camera-settings-row>label{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;align-items:start;min-width:0;overflow-wrap:anywhere;font-size:.8rem;font-weight:650;color:#45506c}
      .camera-settings-row select{width:100%;min-width:0;max-width:100%;font-size:.82rem;font-weight:500;color:var(--builder-ink)}
      .camera-settings-row input[type=checkbox]{justify-self:start;margin:8px 0}
      .camera-appearance{margin:5px 0 12px;padding:12px;border:1px solid #e1e6f3;border-radius:10px;background:#f7f9fd}
      .camera-appearance>summary{color:#353b63;font-size:.83rem}
      .echo-preview-tiles .wide{grid-column:span 2}
      .menu-config button:not(.visual-layout-actions button),#setup-library .row button,.menu-secondary-settings button,.deployment-history-panel button{min-height:38px;padding:8px 12px;border:1px solid #d7dcef;border-radius:8px;background:#fff;color:#0876d1;font:inherit;font-size:.82rem;font-weight:700;box-shadow:none}
      .menu-config button:not(.visual-layout-actions button):hover,#setup-library .row button:hover,.menu-secondary-settings button:hover{border-color:#0876d1;background:#e8faff}
      .menu-config [data-remove-menu],#remove-profile{color:#a23b53!important;border-color:#efd1d9!important;background:#fff9fa!important}
      #setup-library .row:has(#saved-profile){display:grid;grid-template-columns:1fr;gap:6px}
      #setup-library .row:has(#add-profile){display:flex;align-items:center;gap:9px}
      #setup-library .row select{min-width:0;width:100%}
      #setup-library .row button{white-space:nowrap}
      .overlay-position-hidden{display:none!important}.order-field,.card-layout-inline label:first-child{display:none!important}
      #setup-library{margin-left:15px;padding-left:5px}
      @media(min-width:1101px) and (max-width:1450px){.section-nav{width:154px;margin-left:14px;margin-right:16px}.section{margin-left:188px;margin-right:16px}.menus-workspace{grid-template-columns:minmax(0,1fr);gap:12px}.menu-workspace-list,.menu-preview-panel{padding:13px}.menu-preview-panel{grid-column:1/-1;position:static}.menu-preview-panel .echo-preview-screen{max-width:none;width:100%}.menu-config{padding:8px}.menu-config>.row,.menu-config>.hint,.menu-config>.content-picker,.menu-config>.card-picker,.menu-config>.visual-layout{margin-left:9px;margin-right:9px}}
      @media(max-width:1100px){.menus-workspace{grid-template-columns:1fr}.menu-preview-panel{grid-column:1/-1;position:static}}
      @media(max-width:900px){.section{margin:0 16px}.menus-workspace{grid-template-columns:1fr}.menu-preview-panel{grid-column:auto}}
      @media(max-width:560px){.camera-settings-row{grid-template-columns:1fr}#setup-library .row button{white-space:normal}}
      @media(max-width:700px){#setup-library{margin-left:0;padding-left:14px}}`;

// src/editor/styles/workspace.ts
var workspaceCss = `
      .camera-settings-heading-actions{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
      @media(max-width:700px){
        .section-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;overflow:visible;align-items:stretch;padding:8px;margin:0 0 12px;position:static;max-height:none}
        .section-nav button{width:100%;min-height:42px;padding:8px 7px;white-space:normal;text-align:center;font-size:.8rem;line-height:1.15}
        .sidebar-menu-panel{float:none;width:calc(100vw - 24px)!important;clear:both;margin:0 0 12px;max-height:none;overflow:visible;box-sizing:border-box}
        .sidebar-menu-panel .menu-workspace-list{padding:5px}
        .sidebar-menu-panel .menu-workspace-list ol{display:flex;flex-wrap:nowrap;gap:4px;margin:4px 0;overflow-x:auto;scrollbar-width:none}
        .sidebar-menu-panel .menu-workspace-list ol::-webkit-scrollbar{display:none}
        .sidebar-menu-panel .menu-workspace-list li+li{border-top:0}
        .sidebar-menu-panel .menu-workspace-list button[data-menu-focus]{min-height:30px;padding:4px 6px;border-radius:7px;font-size:.76rem;white-space:nowrap}
        .section-nav.collapsed + .sidebar-menu-panel{width:calc(100vw - 24px)!important;max-height:none;overflow:visible;margin:0 0 12px;padding:6px 8px;box-sizing:border-box}
        .section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list{display:flex!important;align-items:center;gap:8px;padding:0!important}
        .section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list ol{display:flex!important;flex:1 1 auto;flex-direction:row!important;flex-wrap:nowrap!important;align-items:center;overflow:visible;gap:6px;margin:0!important}
        .section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list li{flex:0 0 auto}
        .section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list button[data-menu-focus]{min-height:32px;padding:5px 8px}
        .section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list .menu-list-copy{display:none}
        .section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list>.secondary-action{flex:1 1 auto;min-width:0;width:auto;margin:0!important;white-space:nowrap;box-sizing:border-box}
        .icon-picker[open] .icon-options{width:100%;max-width:100%;min-width:0;box-sizing:border-box;left:0;right:auto}
        .camera-settings-row{grid-template-columns:1fr}
        .visual-layout{padding:9px}
        .visual-layout-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;grid-auto-rows:minmax(74px,auto);gap:6px;padding:5px}
        .visual-layout-item{min-height:74px;padding:6px 4px;border-width:1px;background:#e8faff;color:#25304b}
        .visual-layout-name{font-size:.78rem;text-align:center}
        .visual-layout-actions{flex-wrap:wrap;justify-content:center;gap:4px}
        .visual-layout-actions button{min-width:30px;height:30px;font-size:1rem;border:1px solid #b8ecf7;border-radius:5px;background:#fff;color:#0876d1}
        .visual-layout-unavailable li{display:block;padding:4px 0}
        .included-items-panel ol{max-height:220px;overflow:auto;padding-right:4px}
        .icon-picker[open]{left:0;right:auto;width:min(360px,calc(100vw - 60px));max-width:calc(100vw - 60px);box-sizing:border-box;background:#fff;color:#25304b}
        .icon-options{grid-template-columns:repeat(3,minmax(0,1fr));max-height:260px}
        .icon-picker[open]{z-index:1001!important}
        .visual-layout{padding:12px!important}.visual-layout>*{display:none!important}.visual-layout::before{content:"Layout editing is available on a PC for easier placement and sizing.";display:block!important;color:var(--builder-muted);font-size:.82rem;line-height:1.4}
        /* Keep the compact runtime preview available on phones too; it is a
           validation surface, not an editing surface. */
        .menu-preview-panel .echo-preview-screen{display:block!important}.menu-preview-panel .preview-note{display:block}
        /* Keep the mobile editor in normal document flow.  The desktop
           runtime preview mounts a flex-height camera wall; when that wall is
           hidden at phone width its inline 100% heights could still leave a
           large empty scroll region below Menus & Content. */
        #dashboard-content,.menus-workspace,.menu-workspace-editor,.menu-preview-panel,.visual-layout{height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important}
        #dashboard-content .menu-preview-panel{width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;overflow:hidden!important}
        #dashboard-content .menu-preview-panel .echo-preview-screen{display:block!important;width:100%!important;min-width:0!important;min-height:300px!important;height:300px!important;max-width:100%!important;max-height:none!important;box-sizing:border-box!important;overflow:hidden!important}
        #dashboard-content .menu-preview-panel .echo-preview-screen.fit-area{display:flex!important}
        .sidebar-menu-panel{max-width:100%;min-width:0;box-sizing:border-box}
        .sidebar-menu-panel .menu-list{min-width:0}
      }
      .quick-steps{grid-template-columns:repeat(5,minmax(0,1fr))}
      .quick-steps li:not(:last-child)::after{right:calc(-50% + 20px)}
      #menu-controls button:not(.icon-options button),.saved-card-library button,#echo-deployment button{min-height:38px;padding:8px 12px;border:1px solid #d7dcef;border-radius:8px;background:#fff;color:#0876d1;font:inherit;font-size:.82rem;font-weight:700;box-shadow:none}
      #menu-controls button:not(.icon-options button):hover,.saved-card-library button:hover,#echo-deployment button:hover{border-color:#0876d1;background:#e8faff}
      #menu-controls [data-remove-toggle],#menu-controls [data-remove-status],.menu-secondary-settings [data-remove-detection-type]{color:#a23b53!important;border-color:#efd1d9!important;background:#fff9fa!important}
      #echo-deployment #echo-create-dashboard{background:#0876d1;color:#fff;border-color:#0876d1;box-shadow:0 4px 10px #0876d126}
      #echo-deployment #echo-create-dashboard:enabled:hover{background:#0876d1;border-color:#0876d1}
      #echo-deployment #echo-create-dashboard:disabled{background:var(--secondary-background-color,#edf1f7);color:var(--secondary-text-color,#555e72);border-color:var(--builder-line,#dce0ef);box-shadow:none;cursor:not-allowed}
      #menu-controls .toggle-config .row label,#menu-controls .toggle-config select,#menu-controls .toggle-config .icon-control{min-width:0;max-width:100%;box-sizing:border-box}
      #menu-controls .toggle-config select{width:100%}.menu-card-choice{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--builder-line)}.menu-card-choice:last-of-type{border-bottom:0}.menu-card-choice-copy{display:grid;gap:4px;min-width:0}.menu-card-choice-copy label{display:grid;grid-template-columns:auto minmax(130px,1fr);gap:8px;align-items:center;font-size:.82rem;font-weight:650}.menu-card-choice-copy input{min-width:0}.menu-card-choice small{display:block;color:var(--builder-muted);margin-top:2px}.menu-card-choice button{min-height:44px;white-space:nowrap}
      @media(max-width:900px){.quick-steps{grid-template-columns:repeat(5,minmax(0,1fr))}}
      @media(max-width:560px){.quick-steps{grid-template-columns:1fr}.quick-steps li:not(:last-child)::after{display:none}}
      .echo-preview-screen{aspect-ratio:16/10;min-height:0;box-sizing:border-box;display:flex;flex-direction:column;background:#fff;border-radius:18px;overflow:hidden}.echo-preview-screen.preview-show5{aspect-ratio:20/9}
      .echo-preview-nav{flex:none;padding:0;background:#20252b;min-height:calc(46px * var(--preview-scale,.6));display:flex;align-items:stretch}
      .echo-preview-nav span{padding:4px 2px}
      .echo-preview-content.preview-fit{overflow:hidden!important;scrollbar-width:none}.echo-preview-content.preview-fit::-webkit-scrollbar{display:none;width:0;height:0}
      .echo-preview-content{min-height:0;min-width:0;width:100%;box-sizing:border-box;flex:1;padding:4px;overflow:auto;background:#fff!important;color:#111}.echo-preview-content::-webkit-scrollbar{width:7px}.echo-preview-content{scrollbar-width:thin}.preview-scroll-hint{display:block;position:static;padding:4px 6px;border-radius:5px;background:#e8faff;color:#4e5980}.runtime-preview-menu{display:block;width:100%;flex:none;background:#20252b}.runtime-preview-menu .menu-bar{width:100%;max-width:none;margin:0;padding:0 4px;gap:4px;background:#20252b}.runtime-preview-menu .menu-bar button{min-height:calc(46px * var(--preview-scale,.6));padding:calc(8px * var(--preview-scale,.6)) calc(10px * var(--preview-scale,.6));font-size:clamp(8px,calc(18px * var(--preview-scale,.6)),18px);border-radius:calc(10px * var(--preview-scale,.6))}.runtime-preview-content{background:#fff!important;color:#111!important;border-radius:4px;min-width:0;width:100%;max-width:100%;box-sizing:border-box;overflow:hidden}.runtime-preview-content echo-light-controls,.runtime-preview-content echo-temperature-readings,.runtime-preview-content echo-card-layout{background:#fff!important}.runtime-preview-wall{display:block;width:100%;min-height:0;background:#fff}.runtime-preview-wall~.echo-preview-tiles{display:none}
      .echo-preview-content>strong{font-size:.78rem}
      .echo-preview-tiles{grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:5px}
      .echo-preview-tiles.preview-cols-1{grid-template-columns:1fr}.echo-preview-tiles.preview-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.echo-preview-tiles.preview-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.echo-preview-tiles.preview-cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.echo-preview-tiles.preview-cols-5{grid-template-columns:repeat(5,minmax(0,1fr))}.echo-preview-tiles.preview-cols-6{grid-template-columns:repeat(6,minmax(0,1fr))}.echo-preview-tiles span{min-height:0;aspect-ratio:16/9;padding:3px;font-size:.58rem;position:relative}.echo-preview-tiles span.span-2{grid-column:span 2}.echo-preview-tiles span.span-3{grid-column:span 3}.echo-preview-tiles span img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#090b0d;opacity:.72}.echo-preview-tiles span.fit-adaptive img,.echo-preview-tiles span.fit-cover img{object-fit:cover}.echo-preview-tiles span.fit-contain img{object-fit:contain}.echo-preview-tiles span b{position:relative;z-index:1;padding:2px 4px;border-radius:3px;background:#0009;color:#fff;font-size:.58rem}
      .echo-preview-content small{margin-top:4px;font-size:.62rem}
      .deployment-device-screen{aspect-ratio:16/10;min-height:0;box-sizing:border-box;padding:clamp(8px,2vw,18px)}
      .device-menu-grid{gap:7px;margin:12px 0}
      .device-menu-grid>div{min-height:0;padding:7px}
      @media(min-width:901px) and (max-width:1450px){.menus-workspace{grid-template-columns:minmax(0,1fr);gap:12px}.menu-preview-panel{grid-column:1/-1;position:static}.menu-preview-panel .echo-preview-screen{width:100%;max-width:none}}
      @media(min-width:1451px) and (max-width:1800px){.menus-workspace{grid-template-columns:minmax(0,1fr);gap:12px}.menu-preview-panel{grid-column:1/-1;position:static}.menu-preview-panel .echo-preview-screen{width:100%;max-width:none}}
      .icon-preview:not(:has(ha-icon)){font-size:0}
      .icon-preview:not(:has(ha-icon))::after{content:"\u2014";font-size:1rem;color:#8790aa}
      @media(max-width:900px){.section-nav{scrollbar-width:none}.section-nav::-webkit-scrollbar{display:none}}
      .builder-dialog[hidden]{display:none}.builder-dialog{position:fixed;inset:0;z-index:3000;display:grid;place-items:center;padding:20px;background:#1c214766}.builder-dialog-card{width:min(420px,100%);padding:22px;border:1px solid #dfe3f0;border-radius:14px;background:#fff;box-shadow:0 20px 60px #20264a40}.builder-dialog-card h3{margin:0 0 8px}.builder-dialog-card p{margin:0 0 14px;color:var(--builder-muted);line-height:1.45}.builder-dialog-card input{width:100%;margin:4px 0 6px}.builder-dialog-error{min-height:20px;color:#a23b53;font-size:.82rem}.builder-dialog-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:14px}.builder-dialog-actions button{min-height:38px;padding:8px 13px;border:1px solid #d7dcef;border-radius:8px;background:#fff;color:#0876d1;font:inherit;font-weight:700}.builder-dialog-actions button:last-child{border-color:#0876d1;background:#0876d1;color:#fff}
      .large-preview-card{width:min(960px,96vw);max-height:92vh;overflow:auto;padding:20px;border:1px solid #dfe3f0;border-radius:16px;background:#fff;box-shadow:0 20px 60px #20264a40}.large-preview-card .panel-heading{margin-bottom:12px}.large-preview-card .panel-heading h3{margin:0}.large-preview-card .panel-heading button{border:0;background:transparent;font-size:1.8rem;line-height:1;cursor:pointer}.large-preview-card .echo-preview-screen{width:min(800px,100%);max-width:none;margin:0 auto;aspect-ratio:16/10;min-height:0}.large-preview-card .echo-preview-content{overflow:auto}.large-preview-card .preview-scroll-hint{position:static;background:transparent}
      .menus-workspace>.menu-workspace-list{display:none}.sidebar-menu-panel{float:left;clear:left;width:190px;margin:12px 22px 18px 0;padding:8px;background:color-mix(in srgb,var(--card-background-color,var(--primary-background-color)) 94%,var(--primary-color,#0876d1) 6%);border:1px solid var(--builder-line);border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.05)}.sidebar-menu-panel .menu-workspace-list{position:static;padding:10px;background:transparent;border:0}.sidebar-menu-panel .menu-workspace-list .panel-heading,.sidebar-menu-panel .menu-workspace-list>.hint{display:none}.sidebar-menu-panel .menu-workspace-list ol{margin:6px 0}.card-picker .custom-card-choice{padding:5px 0;border-bottom:1px solid var(--builder-line)}.card-picker .custom-card-choice .camera{font-size:.85rem}.card-picker .card-layout-inline{display:none}
      .section-nav.collapsed + .sidebar-menu-panel{width:54px;padding:6px;margin-right:22px}.section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list{padding:0}.section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list ol{display:flex;flex-direction:column;gap:4px}.section-nav.collapsed + .sidebar-menu-panel .menu-workspace-list button[data-menu-focus]{justify-content:center;padding:8px 4px}.section-nav.collapsed + .sidebar-menu-panel .menu-list-copy{display:none}.section-nav.collapsed + .sidebar-menu-panel .menu-number{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px}
      .visual-layout-grid{grid-auto-rows:86px}.visual-layout-name{width:100%;text-align:center;font-weight:700}.card-picker{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}.card-picker>strong,.card-picker>.hint{grid-column:1/-1}.custom-card-choice{min-width:0}.content-picker{max-height:260px;overflow:auto}.content-picker>.camera{display:inline-flex;width:calc(33.333% - 8px);min-height:30px;vertical-align:top;padding:4px 6px;box-sizing:border-box}@media(max-width:700px){.visual-layout-grid{grid-auto-rows:minmax(150px,auto)!important}.visual-layout-item{min-height:140px}.visual-layout-actions{flex-wrap:wrap;justify-content:center}}
      .visual-layout-grid{grid-auto-rows:120px}.visual-layout-item{min-height:112px}.visual-layout-name{line-height:1.25;overflow:visible;text-overflow:clip}@media(max-width:700px){.visual-layout-grid{grid-auto-rows:minmax(150px,auto)!important}.visual-layout-item{min-height:140px}}
      .visual-layout-name{flex-shrink:0;line-height:1.25;overflow:visible;text-overflow:clip}.menu-settings-panel{padding-bottom:14px}.menu-settings-panel>.row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:12px;margin:0 0 12px}.menu-settings-panel>.row>label{display:grid;gap:5px;align-content:start;min-width:0}.menu-settings-panel>.row input,.menu-settings-panel>.row select{width:100%;box-sizing:border-box}.menu-settings-panel .icon-control{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:7px;align-items:center}.menu-settings-panel .icon-control .icon-picker{grid-column:1/-1;width:100%;min-width:0}.menu-settings-panel .menu-default-choice{display:flex;align-items:center;gap:8px;min-height:40px}.menu-settings-panel .menu-default-choice input{width:auto}.menu-settings-panel>[data-remove-menu]{margin-top:2px;border-color:#d98a9a;color:#a23b53;background:#fff7f8;font-weight:700}.menu-settings-panel>[data-remove-menu]:hover{background:#a23b53;color:#fff}.content-picker[open]{max-height:none;overflow:visible}.camera-choice{padding:5px 0;border-bottom:1px solid var(--builder-line)}
      .camera-settings-modal{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:18px;background:rgba(11,18,32,.48)}.camera-settings-modal[hidden]{display:none}.camera-settings-dialog{width:min(680px,calc(100vw - 32px));max-height:min(90vh,720px);overflow:auto;padding:16px;background:var(--card-background-color,#fff);border:1px solid #d7dcef;border-radius:12px;box-shadow:0 18px 50px rgba(15,25,50,.28)}.camera-settings-dialog>header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}.camera-settings-dialog h3{margin:0;color:var(--primary-text-color,#1d2540);font-size:1.05rem}.camera-settings-close{min-width:34px!important;width:34px;height:34px;padding:0!important;border:1px solid #d7dcef;border-radius:7px;background:#fff;color:#0876d1;font-size:1.2rem;cursor:pointer}.camera-settings-dialog .camera-appearance{margin:0!important;border:0!important;background:transparent!important;padding:0!important}.camera-settings-dialog .camera-appearance>summary{display:none}.camera-settings-dialog .camera-settings-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}.camera-settings-dialog .camera-settings-row>label{display:grid;gap:5px;align-content:start}.camera-settings-dialog .camera-settings-row input,.camera-settings-dialog .camera-settings-row select{width:100%;min-width:0;box-sizing:border-box}.camera-settings-dialog .icon-control{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px;align-items:center}.camera-settings-dialog .icon-picker[open]{position:relative;top:auto;right:auto;grid-column:1/-1;width:100%;max-width:none;box-sizing:border-box;margin-top:6px;box-shadow:none}.camera-settings-dialog .icon-picker[open] .icon-options{max-height:260px;overflow:auto}
      .content-picker>summary{width:100%;box-sizing:border-box;display:flex!important;justify-content:space-between!important}.camera-choice{display:flex;align-items:center;flex-wrap:wrap}.camera-choice>.camera{flex:1 1 auto;min-width:0}.camera-choice>.camera-appearance{display:block;width:30px;flex:0 0 30px;margin:0 0 0 8px!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important}.camera-choice>.camera-appearance>summary{display:flex;justify-content:center;align-items:center;min-height:0;width:30px;height:28px;padding:0!important;border:0!important;background:transparent!important;color:var(--builder-muted);font-size:.78rem}.camera-choice>.camera-appearance>summary::after{content:"\u2304";margin:0;font-size:1.15em}.camera-choice>.camera-appearance[open]>summary::after{transform:rotate(180deg)}.camera-choice>.camera-appearance[open]{display:block;width:100%;flex:1 0 100%;margin:6px 0 2px!important;padding:8px 10px!important;border:1px solid #e1e6f3!important;border-radius:10px!important;background:#f7f9fd!important}.camera-choice>.camera-appearance[open]>summary{display:flex;width:30px;margin-left:auto}
      @media(min-width:701px){.content-picker[open]:has(> .camera-choice){display:block}.content-picker[open]:has(> .camera-choice)>summary,.content-picker[open]:has(> .camera-choice)>.hint{display:block;width:100%}.content-picker[open]>.camera-choice{display:inline-block;vertical-align:top;width:calc(50% - 9px);margin-right:14px;min-width:0;box-sizing:border-box}.content-picker[open]>.camera-choice:nth-of-type(2n+1){margin-right:0}.content-picker[open]>.camera-choice>.camera-appearance[open]{margin:6px 0 2px}}
      @media(max-width:700px){.camera-visual-layout .visual-layout-grid,.native-visual-layout .visual-layout-grid{display:flex;flex-direction:column}.camera-visual-layout .visual-layout-item,.native-visual-layout .visual-layout-item{width:100%;min-height:105px}.camera-visual-layout .visual-layout-actions,.native-visual-layout .visual-layout-actions{flex-wrap:wrap}}
      .menu-bar-item-settings-modal{box-sizing:border-box;min-height:0}
      .menu-bar-item-settings-modal .camera-settings-dialog{width:min(620px,100%);max-height:calc(100dvh - 36px);min-height:0;padding:18px}
      .menu-bar-item-settings-modal .menu-bar-item-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:12px 16px;margin:0}
      .menu-bar-item-fields>label{display:grid;gap:5px;min-width:0;margin:0}
      .menu-bar-item-fields input:not([hidden]),.menu-bar-item-fields select{margin:0;min-width:0;width:100%;box-sizing:border-box}
      .menu-bar-item-fields input[type=color]:not([hidden]){width:52px;height:38px}
      .menu-bar-item-fields .icon-control{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:6px;margin:0}
      .menu-bar-item-fields .icon-picker>summary{white-space:nowrap}
      .menu-bar-item-fields .icon-picker[open]{grid-column:1/-1;margin-top:0}
      .menu-bar-item-fields .icon-field:has(.icon-picker[open]){grid-column:1/-1;grid-row:auto}
      .menu-bar-item-fields .icon-picker[open] .icon-options{max-height:none;overflow:visible}
      .menu-bar-item-settings-modal .menu-bar-item-fields+.row{margin:14px 0 0;padding-top:12px;border-top:1px solid var(--builder-line)}
      .menu-bar-item-settings-modal [data-remove-menu-bar-item]{min-height:38px;padding:7px 12px;border:1px solid #eacbd2;border-radius:8px;background:#fff7f8;color:#a23b53;font:inherit;font-weight:700;cursor:pointer}
      .menu-bar-item-settings-modal [data-remove-menu-bar-item]:hover{background:#fbe9ed}
      @media(max-width:560px){.menu-bar-item-settings-modal{place-items:start center;padding:8px;overflow:auto}.menu-bar-item-settings-modal .menu-bar-item-fields{grid-template-columns:minmax(0,1fr)}.menu-bar-item-settings-modal .camera-settings-dialog{width:100%;max-height:calc(100dvh - 16px);overflow:auto;padding:14px}.menu-bar-item-settings-modal .icon-field,.menu-bar-item-settings-modal .icon-control{min-width:0;width:100%}.menu-bar-item-settings-modal .icon-control{grid-template-columns:34px minmax(0,1fr);align-items:start}.menu-settings-panel .icon-picker[open],.menu-bar-item-settings-modal .icon-picker[open]{position:fixed!important;display:block;inset:8px 8px auto 8px;grid-column:auto!important;width:auto!important;max-width:none!important;min-width:0;max-height:calc(100dvh - 16px);overflow:auto;box-sizing:border-box;margin:0;padding:10px;z-index:2000}.menu-settings-panel .icon-picker[open] .icon-options,.menu-bar-item-settings-modal .icon-picker[open] .icon-options{max-height:none;overflow:visible}}
      .menu-bar-preview-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:8px 0}
      .menu-bar-preview-tools>label{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0}
      .menu-bar-preview-tools>[data-preview-save-draft]{margin-inline-start:auto}
      #menu-controls .menu-bar-preview-tools>.primary-action{background:#0876d1;border-color:#0876d1;color:#fff}
      #menu-controls .menu-bar-preview-tools>.primary-action:hover{background:#075bb0;color:#fff}
      .menu-bar-preview-frame{background:#111;overflow:hidden}
      .menu-bar-preview-panel .menu-bar-preview-help,.menu-bar-overflow-note{margin:6px 0 0}
      .menu-bar-troubleshooting{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:8px 12px;margin:0 0 8px;border:1px solid #e4a24b;border-radius:8px;background:#fffaf0;color:#664315}
      .menu-bar-troubleshooting>div{flex:1 1 240px}.menu-bar-troubleshooting p{margin:2px 0 0}
      .menu-bar-preview-panel [data-preview-save-status]:not(:empty){margin:0 0 8px}
      .deployment-troubleshooting{grid-column:1/-1;padding:14px 16px;margin-top:14px;border:1px solid #e4a24b;border-radius:10px;background:#fffaf0}.deployment-troubleshooting h4{margin:0 0 6px}.deployment-troubleshooting p{margin:0 0 8px;line-height:1.45}.deployment-troubleshooting ul{margin:6px 0 12px}.deployment-troubleshooting code{font-family:ui-monospace,monospace}.deployment-troubleshooting button{margin-top:4px}
      .section-nav{position:static!important}.sidebar-menu-panel{background:var(--card-background-color,var(--primary-background-color))}.sidebar-menu-panel .menu-number{width:26px;height:26px;background:#e8faff;color:#075bb0}.sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{background:#e8faff;box-shadow:inset 3px 0 #13cde5}.sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected .menu-number{background:#0876d1;color:#fff}@media(min-width:701px){.section-nav,.sidebar-menu-panel{width:212px!important;box-sizing:border-box;margin-left:20px}.section-nav{float:left;display:flex;flex-direction:column;overflow:visible;position:static!important}.section-nav.collapsed,.section-nav.collapsed + .sidebar-menu-panel{width:76px!important;margin-left:20px}}@media(min-width:701px) and (max-width:900px){.section{margin-left:252px;margin-right:16px;margin-top:0;padding-top:0;transform:translateY(-500px)}.section .menu-workspace-list{position:static!important}.section-nav.collapsed~.section{margin-left:276px}.sidebar-menu-panel{float:left;clear:left}.section-nav.collapsed + .sidebar-menu-panel{margin-left:20px}}@media(max-width:700px){.sidebar-menu-panel{width:calc(100vw - 10px)!important;margin-left:0!important}.section-nav.collapsed + .sidebar-menu-panel{width:calc(100vw - 34px)!important;margin-left:12px!important}}.section-nav-toggle{border-bottom:1px solid #e6e8f3!important;border-radius:0!important;margin-bottom:6px}.content-picker[open]>.camera-choice{display:flex;align-items:center;flex-wrap:wrap}.content-picker[open]>.camera-choice>.camera-appearance[open]{display:block;flex:1 0 100%;width:100%}
      /* Inspector palette closure: override legacy violet/green chrome in one place. */
      .builder-app-header .brand-mark span{background:linear-gradient(145deg,#13cde5,#0876d1)!important}.primary-action,#menu-controls .primary-action{background:#0876d1!important;border-color:#0876d1!important}.quick-steps li.complete:not(:last-child)::after{background:#13cde5!important}.quick-steps .complete button::before{background:#e8faff!important;color:#075bb0!important}.dash-library-tile small,.editing-badge,.included-items-panel h4 em{background:#e8faff!important;color:#075bb0!important}.dash-library-tile.current{border-color:#13cde5!important;background:#f2fcff!important;box-shadow:0 0 0 1px #13cde5!important}.dash-tile-icon,.sidebar-menu-panel .menu-number{background:#e8faff!important;color:#075bb0!important}.section-nav button.active,.sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{background:#e8faff!important;color:#062653!important;border-color:#13cde5!important}.readiness.ready,.deployment-readiness .ready,.rail-status.ready,.hero-state.ready{background:#e8faff!important;color:#062653!important}.menu-config button:not(.visual-layout-actions button),#menu-controls button:not(.icon-options button),.saved-card-library button,#echo-deployment button,.camera-settings-close,.builder-dialog-actions button{color:#075bb0!important}.menu-config button:not(.visual-layout-actions button):hover,#menu-controls button:not(.icon-options button):hover,.saved-card-library button:hover,#echo-deployment button:hover{border-color:#13cde5!important;background:#e8faff!important}
      .eyebrow,.panel-heading .eyebrow,.editing-badge{color:#006b9e!important}.section-nav button.active,.selected-menu-heading,.section-nav button:hover,.section-nav button:focus{color:#006b9e!important;border-color:#13cde5!important}.builder-app-header button:not(.primary-action),.rail-card button,.overview-panel button,.deployment-publish-panel button,.deployment-preview-panel button{color:#006b9e!important;border-color:#8adbea!important}.readiness.ready,.rail-status.ready{background:#d8f7ff!important;color:#063b5d!important}.dash-library-tile.current{border-color:#13cde5!important;background:#e8faff!important;box-shadow:0 0 0 1px #13cde5!important}
      .dash-apply-context{display:grid;gap:2px;margin:4px 2px 2px;padding:8px 9px;border:1px solid #dfe3f2;border-radius:9px;background:#e8faff;line-height:1.2}.dash-apply-context small{font-size:.66rem;letter-spacing:.04em;text-transform:uppercase;color:#6b7190}.dash-apply-context strong{font-size:.82rem;color:#062653;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dash-apply-context span{font-size:.72rem;color:#68708b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.section-nav.collapsed .dash-apply-context{display:none}
      .echo-preview-tiles>span{position:relative;overflow:hidden}.preview-tile-actions{position:absolute;top:5px;right:5px;display:flex;gap:2px;z-index:2}.preview-tile-actions button{min-width:22px;height:22px;padding:1px 4px;border:1px solid #fff8;border-radius:4px;background:#101820cc;color:#fff;font-size:.72rem;line-height:1}.preview-tile-actions button:hover{background:#0b7f9e}
      @media(min-width:701px) and (max-width:900px){.section-nav.collapsed~.section{margin-left:118px}}
      .camera-settings-cog{font-size:.9rem!important;line-height:1!important;padding:3px 5px!important}
      .preview-camera-overlay{position:absolute;inset:0;display:grid;grid-auto-rows:minmax(54px,1fr);align-content:stretch;gap:6px;padding:10px;pointer-events:none;z-index:20}.preview-camera-overlay-tile{position:relative;min-width:0;min-height:0;pointer-events:none}.preview-camera-overlay-actions{position:absolute;top:4px;right:4px;display:flex;flex-wrap:nowrap;gap:1px;padding:2px;border-radius:5px;background:#101820b8;pointer-events:auto}.preview-camera-overlay-actions button{min-width:18px;width:18px;height:18px;padding:0;border:1px solid #fff8;border-radius:3px;background:#101820e6;color:#fff;font-size:.62rem;line-height:1;cursor:pointer}.preview-camera-overlay-actions button:hover{background:#0b7f9e}
      @media(min-width:701px){.content-picker[open]>.camera-choice{display:inline-flex!important;vertical-align:top;width:calc(50% - 9px);margin-right:14px;align-items:center;flex-wrap:wrap}.content-picker[open]>.camera-choice:nth-of-type(2n+1){margin-right:0}.content-picker[open]>.camera-choice>.camera{flex:1 1 auto;min-width:0}.content-picker[open]>.camera-choice>.camera-appearance{flex:0 0 30px;width:30px}.content-picker[open]>.camera-choice>.camera-appearance[open]{display:block;flex:1 0 100%;width:100%;margin:6px 0 2px!important}}
      @media(max-width:700px){.content-picker[open]>.camera-choice{display:flex!important;width:100%;margin-right:0}.content-picker[open]>.camera-choice>.camera-appearance[open]{display:block;flex:1 0 100%;width:100%}}
      @media(min-width:1201px){.content-picker[open]>.camera-choice{width:calc(25% - 12px);margin-right:16px}.content-picker[open]>.camera-choice:nth-of-type(2n+1){margin-right:16px}.content-picker[open]>.camera-choice:nth-of-type(4n){margin-right:0}}
      @media(min-width:701px) and (max-width:1200px){.content-picker[open]>.camera-choice{width:calc(50% - 9px);margin-right:14px}.content-picker[open]>.camera-choice:nth-of-type(2n){margin-right:0}}
      .deployment-history-panel>ul{list-style:none;margin:0;padding:0}.deployment-history-panel>ul>li{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:0!important;margin:0!important;padding:6px 0!important;border-top:1px solid #e1e5f2;line-height:1.25}.deployment-history-panel>ul>li>span{min-width:0;overflow-wrap:anywhere}.deployment-history-panel>ul>li>button{flex:0 0 auto}.deployment-history-panel>#managed-delete-status{min-height:0!important;margin:0!important;padding:2px 0!important}
      .deployment-column{display:flex;flex-direction:column;gap:12px;min-width:0}.deployment-layout>.deployment-column-left,.deployment-layout>.deployment-column-right{grid-column:auto}.deployment-publish-panel{grid-column:auto}.deployment-history-inline{grid-column:auto;align-self:stretch}
      .camera-offset-value{font-variant-numeric:tabular-nums;color:var(--primary-text-color,#1d2540);font-weight:700}.camera-offset-reset{justify-self:start;padding:2px 7px!important;min-height:24px!important;font-size:.72rem!important}
      .camera-settings-dialog{box-sizing:border-box;max-width:calc(100vw - 24px)!important}.camera-offset-field{grid-template-columns:minmax(0,1fr) auto auto!important;align-items:center!important}.camera-offset-field>span{grid-column:1/-1}.camera-offset-field>input{min-width:0}.camera-offset-field .camera-offset-reset{justify-self:end}
      @media(max-width:700px){.section-nav.collapsed{float:none;width:calc(100% - 24px);height:54px;box-sizing:border-box;display:flex;flex-direction:row;align-items:center;overflow:hidden;margin:0 12px 10px;padding:6px}.section-nav.collapsed .section-nav-toggle{width:44px;flex:0 0 44px}.section-nav.collapsed button:not(.section-nav-toggle){min-height:40px;flex:0 0 40px}.section-nav.collapsed~.section{margin-left:0;padding-top:14px}#echo-deployment{margin-left:12px!important;margin-right:12px!important}.deployment-history-panel{width:100%;box-sizing:border-box}.deployment-layout>.deployment-column{grid-column:1/-1}}`;

// src/editor/styles/precedence.ts
var precedenceCss = `
      /* Canonical semantic element layer. Component rules provide layout; visual variants live here. */
      :host{--ui-text:#20243a;--ui-muted:#66708c;--ui-surface:#fff;--ui-border:#d8e1ef;--ui-accent:#0876d1;--ui-accent-strong:#075bb0;--ui-cyan:#13cde5;--ui-soft:#e8faff;--ui-danger:#a23b53;--ui-danger-soft:#fff7f8}
      button{box-sizing:border-box;min-height:40px;border:1px solid var(--ui-border);border-radius:8px;background:var(--ui-surface);color:var(--ui-accent-strong);font:inherit;font-weight:700;line-height:1.15;cursor:pointer}button:hover:not(:disabled){border-color:var(--ui-cyan);background:var(--ui-soft);color:var(--ui-accent-strong)}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--ui-cyan);outline-offset:2px}button:disabled{color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;cursor:not-allowed;opacity:1!important}
      .primary-action,#echo-create-dashboard,.deployment-actions>#echo-create-dashboard{color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important}.primary-action:hover:not(:disabled),#echo-create-dashboard:hover:not(:disabled){color:#fff!important;background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important}
      .danger-action,[data-remove-menu-bar-item],#remove-profile{color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important}.danger-action:hover:not(:disabled),[data-remove-menu-bar-item]:hover:not(:disabled),#remove-profile:hover:not(:disabled){background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important}
      .builder-app-header button:not(.primary-action):not(:disabled){color:#eafcff!important;background:rgba(255,255,255,.08)!important;border-color:#8adbea!important}.builder-app-header button:not(.primary-action):not(:disabled):hover{color:#fff!important;background:rgba(19,205,229,.18)!important;border-color:var(--ui-cyan)!important}
      .section-nav button,.menu-config button,#menu-controls button,.saved-card-library button,.rail-card button,.overview-panel button,.deployment-publish-panel button,.deployment-preview-panel button,.deployment-history-panel button,.builder-dialog-actions button,.camera-settings-close{color:var(--ui-accent-strong)!important;background:var(--ui-surface)!important;border-color:var(--ui-border)!important}.section-nav button:hover:not(:disabled),.menu-config button:hover:not(:disabled),#menu-controls button:hover:not(:disabled),.saved-card-library button:hover:not(:disabled),.rail-card button:hover:not(:disabled),.overview-panel button:hover:not(:disabled),.deployment-publish-panel button:hover:not(:disabled),.deployment-preview-panel button:hover:not(:disabled),.deployment-history-panel button:hover:not(:disabled),.builder-dialog-actions button:hover:not(:disabled),.camera-settings-close:hover:not(:disabled){color:var(--ui-accent-strong)!important;background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important}
      .eyebrow,.panel-heading .eyebrow{color:#006b9e!important}.editing-badge,.dash-library-tile small,.included-items-panel h4 em{color:var(--ui-accent-strong)!important;background:var(--ui-soft)!important}.readiness.ready,.deployment-readiness .ready,.rail-status.ready,.hero-state.ready{color:#063b5d!important;background:#d8f7ff!important}.section-nav button.active,.sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{color:#062653!important;background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important}.dash-library-tile.current{border-color:var(--ui-cyan)!important;background:#f2fcff!important;box-shadow:0 0 0 1px var(--ui-cyan)!important}
      .section-nav-toggle{min-height:32px!important;padding:4px 8px!important;border:0!important;border-bottom:1px solid var(--builder-line)!important;border-radius:0!important;background:transparent!important;color:var(--ui-accent-strong)!important}.section-nav-toggle:hover:not(:disabled){background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important}
      /* Shared page-heading hierarchy across Overview, Menus, Menu Bar, Setup and Deployment. */
      .section>h3,.quick-start>h3,#menu-controls>h3,#system-setup>h3,#echo-deployment>h3{margin:0 0 6px!important;color:var(--ui-text)!important;font-size:2rem!important;font-weight:800!important;letter-spacing:-.04em!important;line-height:1.1!important}.section>.hint,.quick-start>.hint,#menu-controls>.hint,#system-setup>.hint,#echo-deployment>.hint{margin:0 0 16px!important;color:var(--ui-muted)!important;font-size:.9rem!important;line-height:1.45!important}.overview-hero h2{margin:0 0 6px!important;color:var(--ui-text)!important;font-size:2rem!important;font-weight:800!important;letter-spacing:-.04em!important;line-height:1.1!important}.overview-hero-dash{margin:0 0 4px!important;color:var(--ui-accent-strong)!important;font-size:1.05rem!important;font-weight:700!important;line-height:1.25!important}.overview-hero>div>p:last-child{margin:0!important}
      /* The page heading is the single Overview title; suppress legacy hero markup
         that can survive a component refresh and otherwise duplicates it. */
      #quick-start>.overview-hero{display:none!important}
      /* Final palette closure for legacy deployment preview fallbacks. */
      .deployment-device-screen{background:linear-gradient(135deg,#b8cbf6,#0876d1 55%,#b8ecf7)!important}
      #echo-deployment #echo-create-dashboard:disabled{background:#edf1f7!important}
      .dash-apply-context strong{color:#062653!important}
      /* Menu-bar stat removal uses the same compact action contract as every
         other section button; destructive meaning comes from the label and
         placement, not an isolated pink/red visual variant. */
      #menu-controls [data-remove-status]{min-height:40px!important;padding:8px 12px!important;border:1px solid var(--ui-accent)!important;border-radius:8px!important;background:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;font:inherit!important;font-weight:700!important;line-height:1.15!important;opacity:1!important}
      #menu-controls [data-remove-status]:hover:not(:disabled){border-color:var(--ui-accent-strong)!important;background:var(--ui-accent-strong)!important;color:#fff!important;-webkit-text-fill-color:#fff!important}
      /* Keep the workspace shell in normal flow at tablet widths; the old
         lift caused oversized wrapper artifacts and content overlap. */
      @media(min-width:701px) and (max-width:900px){.section{transform:none!important}}
      /* Overview is a reading surface: retain white outlined cards while
         reserving saturated blue for explicit actions and active states. */
      .quick-start .quick-steps button,#setup-library .dash-library-tile{background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;border:1px solid var(--ui-border)!important;box-shadow:none!important}
      .quick-start .quick-steps button:hover:not(:disabled),#setup-library .dash-library-tile:hover:not(:disabled){background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important;color:var(--ui-accent-strong)!important}
      .section-nav button.active{box-shadow:none!important;border-left-color:var(--ui-cyan)!important}
      /* Reference-matched overview stepper: white cards, cyan progress rail,
         and light check badges instead of five solid blue tiles. */
      .quick-start .quick-steps{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:10px!important;padding:0!important;list-style:none!important}
      .quick-start .quick-steps li{position:relative;min-width:0}
      .quick-start .quick-steps li:not(:last-child)::after{content:"";position:absolute;top:16px;right:-5px;width:10px;height:2px;background:var(--ui-cyan)!important;z-index:0}
      .quick-start .quick-steps button{position:relative;z-index:1;display:flex!important;align-items:center;justify-content:center;gap:8px;width:100%!important;min-height:74px!important;padding:12px!important;text-align:center!important;background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;border:1px solid var(--ui-border)!important;border-radius:11px!important;box-shadow:none!important}
      .quick-start .quick-steps button::before{content:"\u2713"!important;display:inline-grid!important;place-items:center;width:28px;height:28px;margin:0!important;border-radius:8px;background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;font-size:.9rem;font-weight:900}
      .menu-workspace-list button[data-menu-focus]{background:var(--ui-surface)!important;color:var(--ui-text)!important;border:1px solid var(--ui-border)!important;border-radius:8px!important}
      .menu-workspace-list button[data-menu-focus].selected{background:var(--ui-soft)!important;color:var(--ui-text)!important;border-color:var(--ui-cyan)!important;box-shadow:inset 3px 0 var(--ui-cyan)!important}
      .menu-workspace-list button[data-menu-focus]:hover:not(:disabled){background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;border-color:var(--ui-cyan)!important}
      /* One attached active rail for both page navigation and menu selectors. */
      .section-nav button[data-section-target],
      .menu-workspace-list button[data-menu-focus]{position:relative!important;overflow:hidden!important;box-shadow:none!important}
      .section-nav button[data-section-target],
      .menu-workspace-list button[data-menu-focus]{margin:0!important;border-left:1px solid transparent!important;border-radius:8px!important}
      .section-nav button[data-section-target],
      .menu-workspace-list button[data-menu-focus]{box-sizing:border-box!important;border-left:4px solid transparent!important}
      .section-nav button[data-section-target]::before,
      .menu-workspace-list button[data-menu-focus]::before{content:""!important;position:absolute!important;left:0!important;top:4px!important;bottom:4px!important;width:4px!important;border-radius:0 999px 999px 0!important;background:transparent!important;transform:none!important}
      .section-nav button[data-section-target].active::before,
      .menu-workspace-list button[data-menu-focus].selected::before{background:var(--ui-cyan)!important}
      .section-nav button[data-section-target].active{border-color:var(--ui-cyan)!important;background:var(--ui-soft)!important;color:var(--ui-text)!important}
      .menu-workspace-list button[data-menu-focus].selected{border-color:var(--ui-cyan)!important;background:var(--ui-soft)!important;color:var(--ui-text)!important;box-shadow:none!important}
      .section-nav button[data-section-target]::before,
      .menu-workspace-list button[data-menu-focus]::before{display:none!important}
      .section-nav button[data-section-target].active,
      .menu-workspace-list button[data-menu-focus].selected{border-left-color:var(--ui-cyan)!important;box-shadow:none!important}
      /* Only the current page may carry the active visual treatment. */
      .section-nav button[data-section-target].active:not([aria-current="page"]),
      .section-nav button[data-section-target]:focus:not([aria-current="page"]),
      .section-nav button[data-section-target]:hover:not([aria-current="page"]){
        background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;
        border-color:var(--ui-border)!important;border-left-color:transparent!important;
        box-shadow:none!important
      }
      /* The persistent menu selector has an outer panel plus an inner list.
         Keep one effective 10px inset, matching page navigation exactly. */
      .sidebar-menu-panel .menu-workspace-list{padding:2px!important}
      /* Deployment must reflow before the viewport can clip the right column. */
      #echo-deployment{min-width:0!important;overflow:visible!important}
      #echo-deployment .deployment-layout{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;min-width:0!important}
      #echo-deployment .deployment-layout>*{min-width:0!important;max-width:100%!important;box-sizing:border-box!important}
      #echo-deployment .deployment-settings-panel select,
      #echo-deployment .deployment-settings-panel input,
      #echo-deployment .deployment-settings-panel textarea{max-width:100%!important;min-width:0!important;box-sizing:border-box!important}
      @media(max-width:900px){
        #echo-deployment .deployment-layout{grid-template-columns:minmax(0,1fr)!important;display:grid!important}
        #echo-deployment .deployment-layout>.deployment-column-left,
        #echo-deployment .deployment-layout>.deployment-column-right,
        #echo-deployment .deployment-layout>.deployment-settings-panel,
        #echo-deployment .deployment-layout>.dashcast-settings,
        #echo-deployment .deployment-layout>.deployment-publish-panel{grid-column:1/-1!important;width:100%!important}
        #echo-deployment .deployment-settings-panel>.row{grid-template-columns:minmax(0,1fr)!important;width:100%!important}
        #echo-deployment .deployment-settings-panel>.row>label,
        #echo-deployment .deployment-settings-panel>.row>select{min-width:0!important;width:100%!important}
        #echo-deployment .deployment-settings-panel .row:has(#echo-idle){display:flex!important;align-items:center!important;justify-content:space-between!important}
      }
      /* Tablet widths use the same non-overlapping flow as mobile. */
      @media(min-width:701px) and (max-width:900px){
        .section-nav{float:none!important;position:static!important;width:100%!important;margin:0 0 14px!important;box-sizing:border-box!important}
        .sidebar-menu-panel{float:none!important;clear:both!important;width:100%!important;margin:0 0 14px!important;box-sizing:border-box!important}
        .sidebar-menu-panel,.sidebar-menu-panel .menu-workspace-list{height:auto!important;min-height:0!important;max-height:none!important}
        .sidebar-menu-panel{background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important}
        .sidebar-menu-panel .menu-workspace-list{background:var(--ui-surface)!important;border:1px solid var(--ui-border)!important;box-shadow:none!important}
        .section-nav.collapsed{width:100%!important;margin:0 0 14px!important}
        .section-nav.collapsed + .sidebar-menu-panel{width:100%!important;margin:0 0 14px!important}
        .section-nav ~ .section,
        #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{display:block!important;clear:both!important;float:none!important;width:100%!important;max-width:none!important;margin-left:0!important;margin-right:0!important;transform:none!important;box-sizing:border-box!important}
      }
      .sidebar-menu-panel[hidden]{display:none!important}
      @media(max-width:700px){.quick-start .quick-steps{grid-template-columns:1fr!important}.quick-start .quick-steps li:not(:last-child)::after{display:none!important}}
      #quick-start ol.quick-steps>li>button{background:#fff!important;background-color:#fff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      #quick-start ol.quick-steps>li>button::before{content:"\u2713"!important;background:#e8faff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important}
      #dashboard-content .menu-workspace-list button[data-menu-focus]{background:#fff!important;background-color:#fff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      #dashboard-content .menu-workspace-list button[data-menu-focus].selected{background:#e8faff!important;background-color:#e8faff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border-color:#13cde5!important;box-shadow:inset 3px 0 #13cde5!important}
      #dashboard-content .menu-workspace-list button[data-menu-focus] strong,#dashboard-content .menu-workspace-list button[data-menu-focus] small,#dashboard-content .menu-workspace-list button[data-menu-focus] span{color:inherit!important;-webkit-text-fill-color:inherit!important}
      #dashboard-content .menu-workspace-list #add-menu{background:#fff!important;background-color:#fff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important;border:1px dashed #13cde5!important}
      :host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus]{background:#fff!important;background-color:#fff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      :host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{background:#e8faff!important;background-color:#e8faff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border-color:#13cde5!important;box-shadow:inset 3px 0 #13cde5!important}
      :host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] strong,:host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] small,:host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] span{color:inherit!important;-webkit-text-fill-color:inherit!important}
      :host .sidebar-menu-panel .menu-workspace-list #add-menu{background:#fff!important;background-color:#fff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important;border:1px dashed #13cde5!important}
      button[data-menu-focus]{background:#fff!important;background-color:#fff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      button[data-menu-focus].selected{background:#e8faff!important;background-color:#e8faff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border-color:#13cde5!important;box-shadow:inset 3px 0 #13cde5!important}
      button[data-menu-focus] strong,button[data-menu-focus] small,button[data-menu-focus] span{color:inherit!important;-webkit-text-fill-color:inherit!important}
      /* Keep detection editors readable across browsers/themes.  Do not rely on
         inherited HA surface/text variables for an expanded details panel. */
      .detection-settings details.toggle-config{background:var(--ui-surface)!important;color:var(--ui-text)!important;border:1px solid var(--ui-border)!important}
      .detection-settings details.toggle-config>summary{color:var(--ui-text)!important;background:var(--ui-surface)!important}
      .detection-settings details.toggle-config label{color:var(--ui-text)!important}
      .detection-settings details.toggle-config input[type=text],.detection-settings details.toggle-config select{background:#fff!important;color:var(--ui-text)!important;border-color:var(--ui-border)!important}
      /* Custom colour overrides are intentionally disabled; all UI colour comes
         from the shared palette tokens. */
      input[type=color]{display:none!important;pointer-events:none!important}
      /* One button contract across every Builder page. Only semantic variants and compact icon controls may differ. */
      button:not([data-menu-focus]):not(.section-nav-toggle):not(.section-nav button):not(.menu-bar-preview button):not(.header-grid button):not(.echo-preview-tiles button):not(.primary-action):not(.danger-action):not(.camera-settings-cog):not([data-camera-move]):not([data-camera-size]):not([data-native-move]):not([data-native-size]):not(.preview-tile-actions button):not(.preview-camera-overlay-actions button){min-height:40px!important;padding:9px 14px!important;border:1px solid var(--ui-accent)!important;border-radius:8px!important;background:var(--ui-accent)!important;color:#fff!important;font:inherit!important;font-size:.82rem!important;font-weight:700!important;line-height:1.15!important;box-shadow:none!important}button:not([data-menu-focus]):not(.section-nav-toggle):not(.section-nav button):not(.menu-bar-preview button):not(.header-grid button):not(.echo-preview-tiles button):not(.primary-action):not(.danger-action):not(:disabled):not(.camera-settings-cog):not([data-camera-move]):not([data-camera-size]):not([data-native-move]):not([data-native-size]):not(.preview-tile-actions button):not(.preview-camera-overlay-actions button):hover{background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important;color:#fff!important}.primary-action,#header-save-profile{min-width:140px!important;min-height:40px!important;padding:9px 14px!important;border-radius:8px!important;font-size:.82rem!important;font-weight:700!important;line-height:1.15!important}.menu-bar-preview-tools>[data-preview-save-draft],.preview-layout-settings>[data-preview-save-draft],.preview-layout-settings>.preview-reset-layout{width:auto!important;min-width:140px!important;justify-self:end}.danger-action,[data-remove-menu-bar-item]{min-height:40px!important;padding:9px 14px!important;border-radius:8px!important;font-size:.82rem!important;font-weight:700!important;line-height:1.15!important}
      #setup-library #add-profile,#setup-library #copy-profile,#setup-library #remove-profile{color:#fff!important;-webkit-text-fill-color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important}
      #setup-library button:disabled{color:#fff!important;-webkit-text-fill-color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;opacity:1!important}
      /* Final contrast corrections for workspace menu rows and deployment preview actions. */
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus],
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected,
      .sidebar-menu-panel .menu-workspace-list #add-menu {
        background:var(--ui-surface)!important;border-color:var(--ui-border)!important;color:var(--ui-text)!important;-webkit-text-fill-color:var(--ui-text)!important
      }
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected {
        background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important;box-shadow:inset 3px 0 var(--ui-cyan)!important
      }
      #echo-deployment #open-applied-preview {
        background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important
      }
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] strong,
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] small,
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] span,
      .sidebar-menu-panel .menu-workspace-list #add-menu {
        color:var(--ui-text)!important;-webkit-text-fill-color:var(--ui-text)!important;opacity:1!important
      }
      .sidebar-menu-panel .menu-workspace-list #add-menu { color:var(--ui-accent-strong)!important;-webkit-text-fill-color:var(--ui-accent-strong)!important;border-style:dashed!important;border-color:var(--ui-cyan)!important }
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] .menu-number {
        color:var(--ui-text)!important;-webkit-text-fill-color:var(--ui-text)!important;font-weight:900!important;opacity:1!important
      }
      #echo-deployment #open-applied-preview:disabled,
      #echo-deployment .deployment-preview-panel button:disabled {
        background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;opacity:1!important
      }
      /* Final section-action contract: section controls are blue with readable white labels.
         Workspace navigation and compact preview/icon controls intentionally keep their own treatment. */
      #system-setup button:not(.section-nav-toggle),
      #menu-controls .menu-toggles > button,
      #menu-controls .menu-toggles .row > button,
      #menu-controls .menu-toggles .action-library-item > button,
      .menu-config > .row > button,
      .menu-config .content-picker button,
      #echo-deployment .deployment-actions > button,
      #echo-deployment .deployment-context button,
      #echo-deployment .deployment-history-panel button,
      #echo-deployment details button,
      #setup-library #add-profile,#setup-library #copy-profile,#setup-library #remove-profile {
        min-height:40px!important;padding:9px 14px!important;border:1px solid var(--ui-accent)!important;border-radius:8px!important;
        background:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;font:inherit!important;
        font-size:.82rem!important;font-weight:700!important;line-height:1.15!important;box-shadow:none!important
      }
      #system-setup button:hover:not(:disabled),
      #menu-controls .menu-toggles > button:hover:not(:disabled),
      #menu-controls .menu-toggles .row > button:hover:not(:disabled),
      #menu-controls .menu-toggles .action-library-item > button:hover:not(:disabled),
      .menu-config > .row > button:hover:not(:disabled),
      .menu-config .content-picker button:hover:not(:disabled),
      #echo-deployment .deployment-actions > button:hover:not(:disabled),
      #echo-deployment .deployment-context button:hover:not(:disabled),
      #echo-deployment .deployment-history-panel button:hover:not(:disabled),
      #echo-deployment details button:hover:not(:disabled),
      #setup-library #add-profile:hover:not(:disabled),#setup-library #copy-profile:hover:not(:disabled),#setup-library #remove-profile:hover:not(:disabled) {
        background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important;color:#fff!important;-webkit-text-fill-color:#fff!important
      }
      #system-setup button:disabled,
      #menu-controls .menu-toggles > button:disabled,
      #menu-controls .menu-toggles .row > button:disabled,
      #echo-deployment .deployment-actions > button:disabled,
      #echo-deployment .deployment-context button:disabled,
      #echo-deployment .deployment-history-panel button:disabled,
      #echo-deployment details button:disabled,
      #setup-library button:disabled {
        background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;opacity:1!important
      }
      /* Keep the rail in normal flow at tablet widths; it must never cover page content. */
      @media(min-width:701px) and (max-width:900px){.section{margin-left:252px!important;margin-top:0!important;padding-top:18px!important;transform:none!important}}
      /* Final visual precedence: these selectors intentionally sit after the
         broad canonical button contract so the Overview and menu selectors
         cannot be recolored by a later high-specificity fallback. */
      .quick-start .quick-steps{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:10px!important;padding:0!important;list-style:none!important}
      .quick-start .quick-steps li{position:relative;min-width:0}
      .quick-start .quick-steps li:not(:last-child)::after{content:""!important;position:absolute!important;top:16px!important;right:-5px!important;width:10px!important;height:2px!important;background:var(--ui-cyan)!important;z-index:0!important}
      .quick-start .quick-steps button{position:relative!important;z-index:1!important;display:flex!important;align-items:center!important;justify-content:center!important;gap:8px!important;width:100%!important;min-height:74px!important;padding:12px!important;text-align:center!important;background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;border:1px solid var(--ui-border)!important;border-radius:11px!important;box-shadow:none!important}
      .quick-start .quick-steps button::before{content:"\u2713"!important;display:inline-grid!important;place-items:center!important;width:28px!important;height:28px!important;margin:0!important;border-radius:8px!important;background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;font-size:.9rem!important;font-weight:900!important}
      .menu-workspace-list button[data-menu-focus]{background:var(--ui-surface)!important;color:var(--ui-text)!important;border:1px solid var(--ui-border)!important;border-radius:8px!important}
      .menu-workspace-list button[data-menu-focus].selected{background:var(--ui-soft)!important;color:var(--ui-text)!important;border-color:var(--ui-cyan)!important;box-shadow:inset 3px 0 var(--ui-cyan)!important}
      .menu-workspace-list button[data-menu-focus]:hover:not(:disabled){background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;border-color:var(--ui-cyan)!important}
      @media(max-width:700px){.quick-start .quick-steps{grid-template-columns:1fr!important}.quick-start .quick-steps li:not(:last-child)::after{display:none!important}}
      .deployment-standard-panel{gap:8px!important}.deployment-standard-panel details{margin:0;padding:0;background:transparent;border:0;box-shadow:none}.deployment-standard-panel details>summary{padding:0;font-weight:750;color:var(--ui-text)}.deployment-standard-panel details[open]>summary{margin-bottom:8px}.deployment-standard-panel>.hint{margin:0;padding:8px 0 0;border-top:1px solid var(--ui-border);line-height:1.35}
       /* The persistent menu selector and page section are layout wrappers,
          not cards. Keep their own surface/shadow out of the content flow so
          only the selector, editor, and preview panels carry framing. */
       #dashboard-content,.menus-workspace,.menu-workspace-editor,.sidebar-menu-panel{box-shadow:none!important}
       /* Every page section is a flow wrapper; only its child panels should
          carry a border, background, or elevation. */
       .section{background:transparent!important;border:0!important;box-shadow:none!important}
       #dashboard-content{background:transparent!important;border:0!important}
       .sidebar-menu-panel{background:transparent!important;border:0!important;padding:0!important;min-height:0!important;height:auto!important}
       .sidebar-menu-panel .menu-workspace-list{background:var(--ui-surface)!important;border:1px solid var(--ui-border)!important;box-shadow:none!important;min-height:0!important;height:auto!important}
       /* System Setup uses the same content column as Menu Bar. Its legacy
          960px card cap could exceed the available column and slide beneath
          the persistent navigation at narrower widths. */
       #system-setup{min-width:0!important;max-width:none!important;box-sizing:border-box!important}
       #system-setup>.system-setup-card{width:100%!important;max-width:none!important;box-sizing:border-box!important}
       /* When the navigation is in its vertical layout, reserve its full
          width before System Setup starts; otherwise the section begins under
          the rail even though the cards themselves are correctly sized. */
       @media(min-width:701px){#system-setup{margin-left:252px!important;margin-right:16px!important}}
       @media(min-width:1101px){#system-setup{margin-left:232px!important;margin-right:24px!important}}
       @media(min-width:701px) and (max-width:1100px){
         #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{
           margin-left:252px!important;margin-right:16px!important;width:calc(100% - 268px)!important;
           max-width:none!important;box-sizing:border-box!important;transform:none!important
         }
       }
       @media(min-width:1101px){
         #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{
           margin-left:232px!important;margin-right:24px!important;width:auto!important;
           max-width:none!important;box-sizing:border-box!important;transform:none!important
         }
       }
       /* The builder is embedded in a finite HA card. Prevent any child grid
          or control from widening the host and creating a page scrollbar. */
       :host{display:block!important;max-width:100%!important;overflow-x:hidden!important}
       #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{
         min-width:0!important;overflow-x:hidden!important
       }
       @media(min-width:701px){
         /* The persistent menu selector is a sidebar companion, not a
            preceding block that should push the Menus page down or sideways. */
         #dashboard-content{clear:none!important;float:none!important}
       }`;

// src/editor.ts
var _EchoShowEditor = class _EchoShowEditor extends HTMLElement {
  constructor() {
    super(...arguments);
    this.handleViewportResize = () => {
      if (this.isConnected && this.shadowRoot?.querySelector("[data-menu-card]")) this.render();
    };
    this.config = {};
    this.managedDashboards = [];
    this.managedDashboardsLoaded = false;
    this.managedDashboardsLoading = false;
    this.managedDashboardsError = "";
    this.deploymentError = "";
    this.dashboardDestinations = [{ path: "/lovelace/0", label: "Overview \u2014 /lovelace/0" }];
    this.standardDashboards = [{ title: "Overview", url_path: "lovelace" }];
    this.dashboardDestinationsLoaded = false;
    this.dashboardDestinationsLoading = false;
    this.dashboardDestinationsError = "";
    this.areas = [];
    this.entityAreas = {};
    this.areaRegistryLoaded = false;
    this.areaRegistryLoading = false;
    this.areaRegistryError = "";
    this.menuAreaFilters = {};
    this.selectedProfileId = "";
    this.iconCache = { mdiIconNames: [] };
    this.builderTitleChecked = false;
    this.hasUnsavedChanges = false;
    this.savingDraft = false;
    this.activeWorkspacePage = _EchoShowEditor.lastWorkspacePage;
    this.selectedMenuId = "";
    // Preview-only choice. It is intentionally not part of EchoDashboardConfig
    // so changing the visual reference device can never alter a saved Dash.
    this.previewPreset = "all";
    /** Prevent Home Assistant's echo of a normal Save Dash from redrawing this editor. */
    this.preserveEditorOnNextConfig = false;
  }
  menuSelectionKey(profileId) {
    return `echo-show-builder:selected-menu:${window.location.pathname}:${profileId}`;
  }
  rememberSelectedMenu() {
    const profileId = String(this.selectedProfileId || this.config.active_profile_id || "");
    if (!profileId || !this.selectedMenuId) return;
    try {
      window.sessionStorage.setItem(this.menuSelectionKey(profileId), this.selectedMenuId);
    } catch {
    }
  }
  setConfig(config) {
    const masterBuilder = window.location.pathname.split("/").filter(Boolean)[0] === "echo-show-dash-builder";
    if (masterBuilder && Array.isArray(this.config?.saved_profiles) && this.config.saved_profiles.length > 0 && !Array.isArray(config?.saved_profiles)) return;
    const preserveEditor = this.preserveEditorOnNextConfig;
    this.preserveEditorOnNextConfig = false;
    this.config = migrateMenuLayoutModes({ ...config });
    if (!this.selectedProfileId && this.config.active_profile_id) this.selectedProfileId = String(this.config.active_profile_id);
    this.hasUnsavedChanges = false;
    if (!preserveEditor) this.render();
  }
  getCurrentConfig() {
    return readCurrentConfig(this.shadowRoot, this.config);
  }
  getConfigForSave() {
    const config = this.getCurrentConfig();
    const previous = (this.config.saved_profiles || []).find((profile2) => profile2.id === this.selectedProfileId);
    if (!previous) return config;
    const profile = {
      ...previous,
      menus: config.menus || [],
      settings: dashSettings(config)
    };
    return {
      ...config,
      saved_profiles: [...(this.config.saved_profiles || []).filter((item) => item.id !== profile.id), profile],
      active_profile_id: profile.id
    };
  }
  set hass(value) {
    const firstHass = !this._hass;
    this._hass = value;
    if (firstHass && !this.shadowRoot?.querySelector("[data-menu-card]")) this.render();
    if (!this.managedDashboardsLoaded && !this.managedDashboardsLoading) void this.loadManagedDashboards();
    if (!this.dashboardDestinationsLoaded && !this.dashboardDestinationsLoading) void this.loadDashboardDestinations();
    if (!this.areaRegistryLoaded && !this.areaRegistryLoading) void this.loadAreaRegistry();
    if (!this.builderTitleChecked) void this.ensureBuilderTitle();
  }
  connectedCallback() {
    this.render();
    window.addEventListener("resize", this.handleViewportResize);
    this.hostResizeObserver = typeof ResizeObserver === "undefined" ? void 0 : new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width || this.getBoundingClientRect().width;
      this.classList.toggle("embedded-community", width > 0 && width < 760);
    });
    this.hostResizeObserver?.observe(this);
  }
  disconnectedCallback() {
    window.removeEventListener("resize", this.handleViewportResize);
    this.hostResizeObserver?.disconnect();
    this.hostResizeObserver = void 0;
  }
  emit(patch, rerender = true) {
    this.config = migrateMenuLayoutModes({ ...this.config, ...patch });
    this.hasUnsavedChanges = true;
    const masterBuilder = window.location.pathname.split("/").filter(Boolean)[0] === "echo-show-dash-builder";
    if (!this.config.builder_standalone && !masterBuilder) this.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: this.config } }));
    if (rerender) this.render();
  }
  emitCurrentConfig() {
    this.config = this.getCurrentConfig();
    this.hasUnsavedChanges = true;
    const masterBuilder = window.location.pathname.split("/").filter(Boolean)[0] === "echo-show-dash-builder";
    if (!this.config.builder_standalone && !masterBuilder) this.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: this.config } }));
  }
  callWS(message) {
    if (this._hass?.callWS) return this._hass.callWS(message);
    if (this._hass?.connection?.sendMessagePromise) return this._hass.connection.sendMessagePromise(message);
    return Promise.reject(new Error("Home Assistant dashboard management is unavailable."));
  }
  ensureBuilderTitle() {
    this.builderTitleChecked = true;
    return ensureBuilderTitle((message) => this.callWS(message), window.location);
  }
  persistBuilderConfig(config) {
    return persistBuilderConfig((message) => this.callWS(message), window.location, config);
  }
  loadManagedDashboards() {
    this.managedDashboardsLoading = true;
    return scanManaged((message) => this.callWS(message), (result) => {
      if (result.ok) {
        this.managedDashboards = result.value;
        this.managedDashboardsLoaded = true;
        this.managedDashboardsError = "";
      } else {
        this.managedDashboardsError = String(result.error);
      }
      this.managedDashboardsLoading = false;
      this.render();
    });
  }
  loadDashboardDestinations() {
    this.dashboardDestinationsLoading = true;
    return listDestinations(
      (message) => this.callWS(message),
      (items) => {
        this.standardDashboards = items;
      },
      (result) => {
        if (result.ok) {
          this.dashboardDestinations = result.value;
          this.dashboardDestinationsError = "";
        } else {
          this.dashboardDestinationsError = String(result.error);
        }
        this.dashboardDestinationsLoading = false;
        this.dashboardDestinationsLoaded = true;
        this.render();
      }
    );
  }
  loadAreaRegistry() {
    this.areaRegistryLoading = true;
    return listAreas((message) => this.callWS(message), (result) => {
      if (result.ok) {
        this.areas = result.value.areas;
        this.entityAreas = result.value.entityAreas;
        this.areaRegistryLoaded = true;
        this.areaRegistryError = "";
      } else {
        this.areaRegistryError = String(result.error);
      }
      this.areaRegistryLoading = false;
      this.render();
    });
  }
  targets() {
    return targets(this._hass);
  }
  render() {
    const owner = this;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const root = this.shadowRoot;
    const currentConfig = this.getCurrentConfig();
    root.querySelectorAll("[data-menu-card]").forEach((card) => {
      const id = card.dataset.menuCard || "";
      _EchoShowEditor.openMenuCards[id] = card.hasAttribute("open");
      _EchoShowEditor.openMenuPickers[id] = Object.fromEntries(Array.from(card.querySelectorAll("details.content-picker[data-menu-picker]"), (picker) => [picker.dataset.menuPicker || "", picker.open]));
      card.querySelectorAll("details[data-camera-appearance]").forEach((settings) => {
        _EchoShowEditor.openCameraSettings[settings.dataset.cameraAppearance || ""] = settings.open;
      });
    });
    const entities = editorEntities(this._hass, this.config);
    const { cameras, lights, temperatures, menuProfiles, isTemperatureSensor, staleCameraRefs } = entities;
    const choices = headerChoices(this.config, this._hass);
    const savedProfiles = Array.isArray(this.config.saved_profiles) ? this.config.saved_profiles : [];
    const fields = cameraFields(this.config, cameras, this._hass, this.entityAreas, _EchoShowEditor.openCameraSettings);
    const { spans, cameraHeights, iconStateEntities, cameraOrder, actionLibrary } = fields;
    const deployment = deploymentReadiness(this.targets(), this._hass, this.config, this.selectedProfileId, menuProfiles);
    const {
      targets: targets2,
      selectedTarget,
      selectedProfileId,
      cardLibrary,
      savedCardLibrary,
      dependencyIssues,
      readinessItems,
      activeTarget,
      canApplyDash,
      selectedMode,
      selectedKioskMode
    } = deployment;
    const builderPath = window.location.pathname.split("/").filter(Boolean)[0] || "";
    const wantedBuilderPath = "echo-show-dash-builder";
    const header = headerModel(choices, {
      config: this.config,
      hass: this._hass,
      menuProfiles,
      isTemperatureSensor,
      selectedTarget,
      activeTarget,
      managedDashboards: this.managedDashboards,
      selectedProfileId,
      savingDraft: this.savingDraft
    });
    const {
      menuToggles,
      menuStatuses,
      appliedMenuBarDashboard,
      menuBarTroubleshooting
    } = header;
    const detectionEditors = detectionMarkup(fields);
    const { markup: menuMarkup, orderedMenuCameras } = menuEditors({
      entities,
      fields,
      cardLibrary,
      config: this.config,
      areas: this.areas,
      entityAreas: this.entityAreas,
      menuAreaFilters: this.menuAreaFilters,
      areaRegistryLoading: this.areaRegistryLoading,
      areaRegistryError: this.areaRegistryError,
      dashboardDestinationsLoading: this.dashboardDestinationsLoading,
      dashboardDestinations: this.dashboardDestinations,
      dashboardDestinationsError: this.dashboardDestinationsError,
      openMenuCards: _EchoShowEditor.openMenuCards,
      openMenuPickers: _EchoShowEditor.openMenuPickers
    });
    const managedDashboardList = managedListMarkup(this.managedDashboards, this.managedDashboardsError, targets2);
    let rememberedMenuId = "";
    if (selectedProfileId) {
      try {
        rememberedMenuId = window.sessionStorage.getItem(this.menuSelectionKey(selectedProfileId)) || "";
      } catch {
      }
    }
    const selectedMenu = menuProfiles.find((menu) => menu.id === (this.selectedMenuId || rememberedMenuId)) || menuProfiles[0];
    if (selectedMenu) {
      this.selectedMenuId = selectedMenu.id;
      this.rememberSelectedMenu();
    }
    const menuWorkspaceList = menuStructure(menuProfiles, this.selectedMenuId);
    const { requiredRowsForMenu, menuPreviewMarkup } = previewFrame({
      isSaving: () => this.savingDraft,
      getConfig: () => this.config,
      getHass: () => this._hass,
      getPreset: () => this.previewPreset,
      orderedMenuCameras,
      cameras,
      cardLibrary,
      menuProfiles,
      selectedProfileId,
      header
    });
    const managedPreview = findManagedPreview(this.managedDashboards, selectedTarget);
    root.innerHTML = workspaceMarkup({
      builderPath,
      wantedBuilderPath,
      foundationCss,
      workspaceCss,
      precedenceCss,
      menuWorkspaceList,
      savedProfiles,
      selectedProfileId,
      activeTarget,
      readinessItems,
      dependencyIssues,
      sectionNavCollapsed: _EchoShowEditor.sectionNavCollapsed,
      libraryMarkup,
      dialogMarkup,
      menuContentMarkup,
      menuProfiles,
      menuMarkup,
      setupMarkup,
      fields,
      savedCardLibrary,
      detectionEditors,
      headerMarkup,
      header,
      actionLibrary,
      deploymentMarkup,
      deployment,
      managedDashboardList,
      staleCameraRefs,
      hass: this._hass,
      deploymentError: this.deploymentError,
      standardDashboards: this.standardDashboards
    });
    bindEventSettings(root, this.config, this._hass, () => this.getCurrentConfig(), (patch) => this.emit(patch, false));
    const headerControls = {
      getCurrentConfig: () => this.getCurrentConfig(),
      getHass: () => this._hass,
      emit: (patch, rerender) => this.emit(patch, rerender)
    };
    const loadIcons = () => loadMdiIconNames(this.iconCache);
    bindHeaderCanvas(
      root,
      header,
      menuProfiles,
      headerControls,
      iconStateEntities,
      () => this.shadowRoot,
      loadIcons,
      (options) => openBuilderDialog(options)
    );
    insertAppHeader(root, { owner: this, savedProfiles, selectedProfileId });
    preparePreviewRows(root, menuProfiles, requiredRowsForMenu);
    const { menuSection, previewPanel } = arrangeMenuPanels(root, selectedMenu, cameras, this._hass, menuPreviewMarkup);
    appendPreviewSettingsStyle(root, previewPanel);
    const livePreview = createLivePreview({
      owner: this,
      root,
      menuSection,
      selectedMenu,
      cameras,
      menuProfiles,
      lights,
      temperatures,
      cardLibrary,
      headerControls,
      openBuilderDialog: (options) => openBuilderDialog(options),
      orderedMenuCameras,
      resolveLovelaceCards
    });
    const { mountRuntimePreview, scalePreviewScreens, previewResizeObserver, runtimeContentPlaceholder } = livePreview;
    markSelectedMenu(menuSection, selectedMenu, this.selectedMenuId, menuProfiles);
    mountHeaderDefaults(root, this.config, headerControls);
    decorateDeployment(root, deployment, savedProfiles, menuProfiles, managedPreview);
    decorateOverview(root, {
      owner: this,
      savedProfiles,
      selectedProfileId,
      activeTarget,
      menuProfiles,
      menuToggles,
      menuStatuses,
      dependencyIssues,
      selectedTarget,
      selectedMode,
      selectedKioskMode,
      managedPreview,
      escapeHtml,
      tileCountLabel
    });
    root.querySelectorAll("[data-menu-card]").forEach((card) => card.addEventListener("toggle", () => {
      const id = card.dataset.menuCard || "";
      if (card.open) {
        owner.selectedMenuId = id;
        owner.rememberSelectedMenu();
        root.querySelectorAll("[data-menu-focus]").forEach((item) => {
          const selected = item.dataset.menuFocus === id;
          setMenuSelectionState(item, selected);
        });
        root.querySelectorAll("[data-menu-card]").forEach((other) => {
          if (other !== card && other.open) other.open = false;
          if (other !== card) _EchoShowEditor.openMenuCards[other.dataset.menuCard || ""] = false;
        });
      }
      _EchoShowEditor.openMenuCards[id] = card.open;
    }));
    root.querySelectorAll("[data-menu-icon-placement], [data-toggle-icon-placement]").forEach((select) => {
      const label = select.closest("label");
      if (label?.firstChild?.nodeType === Node.TEXT_NODE) label.firstChild.textContent = "Content alignment ";
    });
    const selectPage = bindWorkspace(root, {
      owner: this,
      appliedMenuBarDashboard,
      selectedTarget,
      menuBarLayoutKey,
      menuBarTroubleshooting,
      setLastWorkspacePage: (page) => {
        _EchoShowEditor.lastWorkspacePage = page;
      },
      getSectionNavCollapsed: () => _EchoShowEditor.sectionNavCollapsed,
      setSectionNavCollapsed: (value) => {
        _EchoShowEditor.sectionNavCollapsed = value;
      },
      menuProfiles,
      menuPreviewMarkup,
      extendPreviewColumnOptions,
      scalePreviewScreens,
      previewResizeObserver,
      mountRuntimePreview,
      callWS: (message) => this.callWS(message),
      render: () => this.render(),
      localDashboardPath
    });
    selectPage(this.activeWorkspacePage);
    bindDashboardMaintenance(root, {
      callWS: (message) => this.callWS(message),
      location: window.location,
      builderPath,
      wantedBuilderPath,
      openBuilderDialog: (options) => openBuilderDialog(options),
      get managedDashboards() {
        return owner.managedDashboards;
      },
      set managedDashboards(items) {
        owner.managedDashboards = items;
      },
      get shadowRoot() {
        return owner.shadowRoot;
      },
      render: () => this.render()
    });
    const readMenuProfiles2 = () => readMenuProfiles(root, this.shadowRoot, this.config, menuProfiles);
    const menuActions = {
      readMenuProfiles: readMenuProfiles2,
      emit: headerControls.emit,
      get selectedMenuId() {
        return owner.selectedMenuId;
      },
      set selectedMenuId(id) {
        owner.selectedMenuId = id;
      },
      get defaultMenuId() {
        return owner.config.default_menu_id;
      },
      get root() {
        return owner.shadowRoot;
      },
      rememberPickers: () => rememberOpenPickers(root, _EchoShowEditor.openMenuPickers)
    };
    const openBuilderDialog = bindProfileActions(root, savedProfiles, selectedProfileId, {
      selectProfile: (id, resetMenu) => {
        this.selectedProfileId = id;
        if (resetMenu) this.selectedMenuId = "";
      },
      setLocalConfig: (patch) => {
        this.config = migrateMenuLayoutModes({ ...this.config, ...patch });
        this.hasUnsavedChanges = false;
        this.render();
      },
      emit: (patch, rerender) => this.emit(patch, rerender),
      getCurrentConfig: () => this.getCurrentConfig(),
      get savingDraft() {
        return owner.savingDraft;
      },
      beginSave: () => {
        this.preserveEditorOnNextConfig = true;
        this.savingDraft = true;
      },
      persistBuilderConfig: (config) => this.persistBuilderConfig(config),
      commitSave: (config, id) => {
        this.config = config;
        this.selectedProfileId = id;
        this.hasUnsavedChanges = false;
      },
      rejectSave: () => {
        this.preserveEditorOnNextConfig = false;
      },
      finishSave: () => {
        this.savingDraft = false;
      }
    });
    const cameraActions = {
      get config() {
        return owner.config;
      },
      getCurrentConfig: headerControls.getCurrentConfig,
      getHass: headerControls.getHass,
      emit: (patch, rerender = true) => this.emit(patch, rerender)
    };
    bindStaleCameras(root, cameraActions, staleCameraRefs, openBuilderDialog);
    bindPreviewDevicePreset(root, {
      owner: this,
      getShadowRoot: () => this.shadowRoot,
      root,
      menuSection,
      menuPreviewMarkup,
      extendPreviewColumnOptions,
      mountRuntimePreview,
      scalePreviewScreens,
      requiredRowsForMenu
    });
    bindMenuBasics(root, menuActions, () => this.emitCurrentConfig(), headerControls.getCurrentConfig, mountRuntimePreview);
    bindPreviewSizing(root, {
      owner: this,
      getShadowRoot: () => this.shadowRoot,
      root,
      menuSection,
      menuPreviewMarkup,
      extendPreviewColumnOptions,
      mountRuntimePreview,
      scalePreviewScreens,
      requiredRowsForMenu
    });
    const updateMenus = bindMenuUpdates(root, menuActions);
    bindIconPickers(
      root,
      loadIcons,
      updateMenus,
      () => this.emit({ menu_toggles: readMenuToggles() }, false)
    );
    bindInclusion(root, menuActions, (current) => {
      this.config = { ...this.config, menus: current };
      this.hasUnsavedChanges = true;
      this.render();
    });
    bindVisualCards(root, menuProfiles, readMenuProfiles2, (current) => {
      this.config = { ...this.config, menus: current };
      this.hasUnsavedChanges = true;
      this.render();
    });
    bindMenuOrdering(root, menuActions, (menuId, value) => {
      this.menuAreaFilters[menuId] = value;
      this.render();
    });
    const editor = this;
    bindHolderActions(root, cardLibrary, menuProfiles, {
      get config() {
        return editor.config;
      },
      set config(value) {
        editor.config = value;
      },
      get shadowRoot() {
        return editor.shadowRoot;
      },
      callWS: (message) => this.callWS(message),
      getCurrentConfig: () => this.getCurrentConfig(),
      persistBuilderConfig: (config) => this.persistBuilderConfig(config),
      emit: (patch, rerender) => this.emit(patch, rerender),
      render: () => this.render()
    });
    bindMenuList(root, menuActions, _EchoShowEditor.openMenuCards);
    const readMenuToggles = bindStatusControls(root, headerControls);
    bindCameraActions(root, cameraActions);
    bindToggleControls(root, headerControls, readMenuToggles);
    bindOverlay(root, cameraActions, cameras);
    bindCameraLayout(root, cameraOrder, {
      get config() {
        return owner.config;
      },
      get selectedMenuId() {
        return owner.selectedMenuId;
      },
      getCurrentConfig: headerControls.getCurrentConfig,
      emit: headerControls.emit,
      menuPreviewMarkup,
      mountRuntimePreview
    });
    bindDetectionChanges(root, cameraActions, cameraOrder);
    const presentation = {
      get hass() {
        return owner._hass;
      },
      get standardDashboards() {
        return owner.standardDashboards;
      },
      clearDeploymentError: () => {
        this.deploymentError = "";
      },
      emit: (patch, rerender) => this.emit(patch, rerender)
    };
    bindTargetAndStandard(root, targets2, presentation);
    bindManagedApply(root, {
      canApplyDash,
      targets: targets2,
      selectedProfileId,
      savedProfiles,
      openBuilderDialog,
      cameras,
      lights,
      temperatures
    }, {
      get hass() {
        return owner._hass;
      },
      get shadowRoot() {
        return owner.shadowRoot;
      },
      getCurrentConfig: () => this.getCurrentConfig(),
      callWS: (message) => this.callWS(message),
      persistBuilderConfig: (config) => this.persistBuilderConfig(config),
      set config(value) {
        owner.config = value;
      },
      get managedDashboards() {
        return owner.managedDashboards;
      },
      set managedDashboards(items) {
        owner.managedDashboards = items;
      },
      set managedDashboardsLoaded(value) {
        owner.managedDashboardsLoaded = value;
      },
      get deploymentError() {
        return owner.deploymentError;
      },
      set deploymentError(value) {
        owner.deploymentError = value;
      },
      render: () => this.render()
    });
    bindConnectionFields(root, presentation.emit);
  }
};
_EchoShowEditor.lastWorkspacePage = "overview";
_EchoShowEditor.sectionNavCollapsed = false;
_EchoShowEditor.openMenuPickers = {};
_EchoShowEditor.openMenuCards = {};
_EchoShowEditor.openCameraSettings = {};
var EchoShowEditor = _EchoShowEditor;
if (!customElements.get("echo-show-editor")) customElements.define("echo-show-editor", EchoShowEditor);

// src/echo-frigate-events-card.js
var EchoFrigateEventsCard = class extends HTMLElement {
  static getStubConfig() {
    return { title: "Clips", frigate_client_id: "frigate", event_count: 20, columns: 4 };
  }
  static getConfigForm() {
    return { schema: [
      { name: "title", selector: { text: {} } },
      { name: "frigate_client_id", label: "Frigate client ID", selector: { text: {} } },
      ...["cameras", "labels", "zones"].map((name) => ({ name, selector: { select: { options: [], custom_value: true, multiple: true } } })),
      { name: "event_count", selector: { number: { min: 1, max: 100, mode: "box" } } },
      { name: "columns", selector: { number: { min: 1, max: 8, mode: "box" } } },
      { name: "play_video_action", label: "Standalone Echo action (Apply Dash selects this automatically)", selector: { text: {} } }
    ] };
  }
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._events = [];
    this._generation = 0;
    this._busy = false;
    this._started = false;
  }
  setConfig(config) {
    if (!config || !/^[a-zA-Z0-9_-]+$/.test(config.frigate_client_id || "frigate"))
      throw new Error("Invalid frigate_client_id");
    if (config.play_video_action && !/^esphome\.[a-z0-9_]+_play_video$/.test(config.play_video_action || ""))
      throw new Error("Set play_video_action to the Echo play_video action");
    if (config.cameras && !Array.isArray(config.cameras)) throw new Error("cameras must be a list");
    for (const field of ["labels", "zones", "cameras"]) {
      if (config[field] && (!Array.isArray(config[field]) || config[field].some((x) => typeof x !== "string")))
        throw new Error(field + " must be a list of names");
    }
    this.config = { ...config };
    if (this.isConnected) this._schedule();
    this._generation++;
    this._events = [];
    this._fingerprint = "";
    this._render();
    if (this._hass) this._load();
  }
  set hass(hass) {
    this._hass = hass;
    if (!this._started && this.config) {
      this._started = true;
      this._load();
    }
  }
  connectedCallback() {
    this._schedule();
    if (this._hass && this.config) this._load();
  }
  _schedule() {
    clearInterval(this._timer);
    this._timer = setInterval(
      () => {
        if (!document.hidden && this._hass) this._load();
      },
      Math.max(10, Math.min(3600, Number(this.config?.refresh_seconds) || 30)) * 1e3
    );
  }
  disconnectedCallback() {
    this._clearObservers();
    clearInterval(this._timer);
    clearInterval(this._elapsed);
    clearTimeout(this._dismiss);
    this._generation++;
    this._fingerprint = "";
  }
  getCardSize() {
    return 4;
  }
  async _load() {
    if (!this.config || !this._hass || this._loading || this._busy) return;
    if (this.config.enabled === false) return;
    this._loading = true;
    const gen = this._generation, c = this.config;
    try {
      const result = await this._hass.callWS({
        type: "frigate/events/get",
        has_clip: true,
        instance_id: c.frigate_client_id || "frigate",
        ...c.history_hours > 0 ? { after: Math.floor(Date.now() / 1e3 - c.history_hours * 3600) } : {},
        ...c.cameras?.length ? { cameras: c.cameras } : {},
        ...c.labels?.length ? { labels: c.labels } : {},
        ...c.zones?.length ? { zones: c.zones } : {},
        limit: Math.max(1, Math.min(100, Number(c.event_count) || 20))
      });
      const events = (typeof result === "string" ? JSON.parse(result) : result).filter((e) => e && typeof e.camera === "string" && Number.isFinite(e.start_time)).sort((a, b) => b.start_time - a.start_time);
      if (gen !== this._generation || this._busy) return;
      const fingerprint = JSON.stringify(events.map((e) => [e.id, e.camera, e.label, e.start_time, e.end_time, e.has_snapshot, e.data?.snapshot_frame_time]));
      if (fingerprint !== this._fingerprint) {
        this._events = events;
        this._fingerprint = fingerprint;
        this._render();
      }
      this._status(events.length ? "" : "No events found");
    } catch (e) {
      if (gen === this._generation && !this._busy) this._status("Unable to load Frigate events: " + (e.message || String(e)), true);
    } finally {
      this._loading = false;
      if (gen !== this._generation && this.isConnected) this._load();
    }
  }
  _status(message, error = false) {
    const el = this.shadowRoot.querySelector(".status");
    if (el) {
      el.textContent = message;
      el.classList.toggle("error", error);
    }
  }
  _notice(message, kind, seconds) {
    const box = this.shadowRoot.querySelector(".notice");
    if (!box || !this.isConnected) return;
    clearTimeout(this._dismiss);
    box.dataset.kind = kind;
    box.querySelector("strong").textContent = message;
    box.querySelector("time").textContent = seconds == null ? "" : seconds + "s";
    box.hidden = false;
    if (box.showPopover && !box.matches(":popover-open")) box.showPopover();
    if (kind !== "waiting") this._dismiss = setTimeout(() => {
      box.hidden = true;
      box.hidePopover?.();
    }, kind === "error" ? 12e3 : 4500);
  }
  async _play(event, button) {
    if (this._busy) return;
    if (!this.config.play_video_action) {
      this._notice("Apply this Dash to an Echo or set its playback action.", "error");
      return;
    }
    this._busy = true;
    const camera = event.camera.replaceAll("_", " ").replace(/\b\w/g, (x) => x.toUpperCase());
    const started = Date.now();
    const generation = this._generation;
    this._notice("Preparing " + camera + " clip", "waiting", 0);
    button?.setAttribute("aria-busy", "true");
    this._elapsed = setInterval(() => {
      const timer = this.shadowRoot.querySelector?.(".notice time");
      if (timer) timer.textContent = Math.floor((Date.now() - started) / 1e3) + "s";
    }, 1e3);
    try {
      const now = Math.floor(Date.now() / 1e3);
      const start = Math.max(0, Math.floor(event.start_time) - 2);
      const requestedEnd = Number.isFinite(event.end_time) && event.end_time > 0 ? Math.ceil(event.end_time) + 3 : start + 30;
      const end = Math.min(requestedEnd, now - 1, start + 180);
      if (end <= start) throw new Error("Recording is not available yet");
      const data = {
        instance_id: this.config.frigate_client_id || "frigate",
        camera: event.camera,
        start,
        end,
        play_action: this.config.play_video_action,
        title: (event.camera + " \xB7 " + (event.label || "Event")).slice(0, 100)
      };
      const service = this.config.script || "frigate_play_on_echo";
      if (!this.config.script && this._hass.services?.echo_dash_builder?.play_frigate_event) {
        await this._hass.callService("echo_dash_builder", "play_frigate_event", {
          instance_id: data.instance_id,
          event_id: event.id,
          play_action: data.play_action,
          ...Object.fromEntries(["duration", "resolution", "acceleration"].filter((k) => this.config[k] != null).map((k) => [k, this.config[k]]))
        });
      } else if (this.config.script) {
        await this._hass.callService("script", service, data);
      } else if (this._hass.services?.script?.[service]) {
        const reply = await this._hass.callWS({
          type: "call_service",
          domain: "script",
          service,
          service_data: { ...data, feedback: true },
          return_response: true
        });
        const code = Number(reply?.response?.status);
        if (code === 429) throw new Error("Another clip is being prepared. Try again shortly.");
        if (code && code !== 200) throw new Error("Could not prepare this recording. Try another event.");
      } else {
        throw new Error("Enable Frigate playback in Echo Dash Builder settings.");
      }
      if (generation === this._generation) this._notice(camera + " sent to Echo", "sent");
    } catch (e) {
      const reason = String(e?.message || e);
      const detail = /^(Another clip|Could not prepare|Recording is not|Enable Frigate|Frigate |This event|Select a configured|Selected Echo|The recording|Clip exceeds|Check the HA)/.test(reason) ? reason : "Playback failed. Try again.";
      if (generation === this._generation) this._notice(camera + " \u2014 " + detail, "error");
    } finally {
      clearInterval(this._elapsed);
      button?.removeAttribute("aria-busy");
      this._busy = false;
    }
  }
  _annotate(img, event, thumb) {
    const d = event.data || {}, box = d.box, region = d.region;
    const score = d.score ?? d.top_score;
    if (!box || box.length !== 4 || !box.every(Number.isFinite)) return;
    const [x, y, w, h] = box;
    const aspect = region?.[3] / region?.[2];
    if (!(aspect > 0 && Number.isFinite(aspect) && d.snapshot_area > 0 && w > 0 && h > 0)) return;
    const W = Math.round(Math.sqrt(d.snapshot_area * aspect / (w * h))), H = Math.round(W / aspect);
    const size = Math.max(300, Math.floor(Math.max(Math.round(w * W), Math.round(h * H)) * 1.1 / 4) * 4);
    const off = (pos, length, dim) => Math.max(0, Math.min(dim - size, Math.floor((pos + length / 2) * dim - size / 2)));
    const width = Math.min(W, size), height = Math.min(H, size);
    const shape = document.createElement("span");
    shape.className = "bounds";
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = [event.label, this.config.show_confidence !== false && Number.isFinite(score) ? Math.round(score * 100) + "%" : "", Math.round(d.snapshot_area)].filter(Boolean).join(" ");
    thumb.append(shape, tag);
    shape.hidden = this.config.show_boxes === false;
    const resize = () => {
      const scale = Math.min(thumb.clientWidth / width, thumb.clientHeight / height);
      const left = (thumb.clientWidth - width * scale) / 2 + (x * W - off(x, w, W)) * scale;
      const top = (thumb.clientHeight - height * scale) / 2 + (y * H - off(y, h, H)) * scale;
      Object.assign(shape.style, { left: left + "px", top: top + "px", width: w * W * scale + "px", height: h * H * scale + "px" });
      tag.style.top = Math.max(0, top - tag.offsetHeight) + "px";
      tag.style.left = Math.max(0, Math.min(left, thumb.clientWidth - tag.offsetWidth)) + "px";
    };
    if (window.ResizeObserver) {
      this._observers || (this._observers = []);
      const observer = new ResizeObserver(resize);
      observer.observe(thumb);
      this._observers.push(observer);
    }
    resize();
  }
  _clearObservers() {
    this._observers?.forEach((o) => o.disconnect());
    this._observers = [];
  }
  _render() {
    this._clearObservers();
    const root = this.shadowRoot;
    root.innerHTML = `<style>
      :host{display:block} ha-card{padding:0 14px 14px;display:block}
      .head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
      .title{font-size:20px;font-weight:500;color:var(--primary-text-color)}
      .refresh{min-height:44px;padding:0 10px;border:0;background:transparent;color:var(--primary-color);cursor:pointer;font-size:14px}
      .grid{display:grid;grid-template-columns:repeat(var(--cols,4),minmax(0,1fr));gap:8px}
      button.event{padding:0;border:0;border-radius:10px;overflow:hidden;background:var(--secondary-background-color,#eee);color:var(--primary-text-color,#222);text-align:left;cursor:pointer;min-width:0;display:flex;flex-direction:column;align-items:stretch;font-family:inherit}
      button.event:focus-visible{outline:2px solid var(--primary-color)}
      .thumb{position:relative;aspect-ratio:16/9;background:#20252c;display:grid;place-items:center;color:#fff}
      img{width:100%;height:100%;object-fit:contain;position:absolute;inset:0}
      .play{position:absolute;right:6px;top:6px;border-radius:50%;background:#0009;color:white;width:30px;height:30px;display:grid;place-items:center;z-index:1}
      .caption{padding:9px 10px;overflow:hidden}
      .name,.meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .name{font-weight:600;font-size:15px;text-transform:capitalize}.meta{white-space:normal;overflow-wrap:anywhere;font-size:13px;line-height:1.45;color:var(--secondary-text-color,#666);margin-top:3px}
      .notice{position:fixed;inset:auto 0 24px;margin:auto;z-index:9999;width:max-content;max-width:calc(100vw - 36px);box-sizing:border-box;padding:15px 20px;border:1px solid #ffffff40;border-radius:12px;background:#102330;color:white;box-shadow:0 4px 20px #0005;font:500 18px/1.3 system-ui;pointer-events:none;overflow-wrap:anywhere}
      .notice:not([hidden]){display:flex;align-items:center;gap:14px}
      .notice strong{font-weight:600}
      .notice time{white-space:nowrap;flex:none;color:#89e6ff;font-variant-numeric:tabular-nums}
      .notice time:empty{display:none}
      .notice[data-kind=error]{background:#812622}
      .notice[data-kind=waiting]::before,button[aria-busy] .play::before{content:"";width:18px;height:18px;flex:none;border:3px solid #ffffff50;border-top-color:#89e6ff;border-radius:50%;animation:spin 1s linear infinite}
      button[aria-busy] .play{font-size:0;width:46px;height:46px}
      button[aria-busy]{outline:3px solid #009fc5}
      @keyframes spin{to{transform:rotate(360deg)}}
      @media(prefers-reduced-motion:reduce){.notice::before,button[aria-busy] .play::before{animation:none!important}}
      .status{font-size:13px;color:var(--secondary-text-color);margin-top:8px}.status:empty{display:none}.error{color:var(--error-color,#c33)}
      @media(max-width:480px){.notice{padding:13px;font-size:16px;gap:9px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      .thumb{overflow:hidden}
      .bounds,.tag{position:absolute;pointer-events:none;box-sizing:border-box}
      .bounds{border:2px solid #39d9ff;box-shadow:0 0 0 1px #002436}
      .tag{background:#072d40;color:#fff;font:600 11px/1.4 system-ui;padding:0 4px;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
      .stamp{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent,rgba(0,0,0,.87));color:white;padding:17px 7px 5px;display:flex;align-items:end;gap:5px;font-size:12px;line-height:1.2;font-variant-numeric:tabular-nums;pointer-events:none}
      .stamp b{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-transform:capitalize}
      .stamp time{white-space:nowrap}
      button.event{min-height:44px}
    </style><ha-card><div class="head"><span class="title"></span><button class="refresh" type="button">Refresh</button></div><div class="grid"></div><div class="status" role="status"></div></ha-card><div class="notice" popover="manual" hidden><strong role="status"></strong><time aria-hidden="true"></time></div>`;
    root.querySelector(".title").textContent = this.config?.title || "Frigate Events";
    if (this.config?.enabled === false) {
      root.querySelector(".refresh").remove();
      root.querySelector(".status").textContent = "Frigate Events is off in System Setup.";
      return;
    }
    root.querySelector(".refresh").onclick = () => this._load();
    const grid = root.querySelector(".grid");
    grid.style.setProperty("--cols", String(Math.max(1, Math.min(8, Math.floor(Number(this.config?.columns) || 4)))));
    for (const e of this._events) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "event";
      const thumb = document.createElement("div");
      thumb.className = "thumb";
      const play = document.createElement("span");
      play.className = "play";
      play.textContent = "\u25B6";
      thumb.append(play);
      const caption = document.createElement("span");
      caption.className = "stamp";
      const name = document.createElement("b");
      name.textContent = e.camera.replaceAll("_", " ");
      const date = new Date(e.start_time * 1e3);
      const time = document.createElement("time");
      time.textContent = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
      if (this.config.show_camera !== false) caption.append(name);
      if (this.config.show_time !== false) caption.append(time);
      if (caption.childElementCount) thumb.append(caption);
      button.append(thumb);
      button.title = [name.textContent, e.label, date.toLocaleString()].join(" \xB7 ");
      button.onclick = () => this._play(e, button);
      button.setAttribute("aria-label", "Play " + name.textContent + " " + (e.label || "Event") + " " + date.toLocaleString() + " on Echo");
      grid.append(button);
      if (e.id && this._hass) {
        const instance = encodeURIComponent(this.config.frigate_client_id || "frigate");
        const id = encodeURIComponent(e.id);
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        const load = async (snapshot) => {
          const path = snapshot ? "/api/frigate/" + instance + "/snapshot/" + id : "/api/frigate/" + instance + "/notifications/" + id + "/thumbnail.jpg";
          try {
            const r = await this._hass.callWS({ type: "auth/sign_path", path, expires: 3600 });
            if (!r?.path) throw new Error();
            img.onload = () => {
              if (!snapshot && img.isConnected) this._annotate(img, e, thumb);
            };
            img.onerror = () => snapshot ? load(false) : img.remove();
            img.src = r.path + (snapshot ? (r.path.includes("?") ? "&" : "?") + "bbox=" + (this.config.show_boxes === false || this.config.show_confidence === false ? 0 : 1) + "&crop=1&height=360&timestamp=0" : "");
            thumb.prepend(img);
          } catch {
            if (snapshot) load(false);
          }
        };
        load(e.has_snapshot !== false && !(e.data?.box && e.data?.region && e.data?.snapshot_area));
      }
    }
  }
};
if (!customElements.get("echo-frigate-events-card")) customElements.define("echo-frigate-events-card", EchoFrigateEventsCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "echo-frigate-events-card")) window.customCards.push({ type: "echo-frigate-events-card", name: "Echo Frigate Events", description: "Play Frigate events on a TECHO5 Echo" });

// src/index.ts
registerEchoDashboardStrategy();
export {
  cameraWallLayout,
  cardFingerprint,
  generateEchoDashboard,
  getFeedDimensions,
  kioskModeSetting,
  listAvailableCameras,
  localDashboardPath,
  reconcileCardLibrary,
  registerEchoDashboardStrategy,
  suggestedCardName
};
