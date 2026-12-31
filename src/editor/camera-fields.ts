import { tileRowSpan } from "../grid-size";
import type { EchoCameraAction } from "../model/dashboard";
import type { Hass } from "./contracts";
import { entityOptionLabel, escapeHtml, getIconStateEntities } from "./fields";

export function cameraFields(
  config: any,
  cameras: Array<{ entityId: string; label: string }>,
  hass: Hass | undefined,
  entityAreas: Record<string, string>,
  openCameraSettings: Record<string, boolean>,
) {
  const overlays = config.camera_overlays || {};
  const spans = config.camera_spans || {};
  const cameraRefreshIntervals = config.camera_refresh_intervals || {};
  const cameraHeights = config.camera_heights || {};
  const detectionTypes: Array<any> = Array.isArray(config.detection_types) && config.detection_types.length ? config.detection_types : [
    { id: "person", label: "Person", match: "person", animation: "soft-pulse", color: "#ffc107", show_badge: false, badge_text: "Person" },
    { id: "dog", label: "Dog", match: "dog", animation: "soft-pulse", color: "#0876d1", show_badge: true, badge_text: "Dog" },
  ];
  // Preserve earlier per-camera person selections while presenting the new
  // multi-type editor. Saving without touching them must not remove alerts.
  const cameraDetections = { ...(config.camera_detections || {}) } as Record<string, any[]>;
  for (const [camera, entity] of Object.entries(config.camera_person_entities || {})) {
    if (!cameraDetections[camera]?.length && entity) cameraDetections[camera] = [{ id: "person", type_id: "person", entity }];
  }
  const iconStateEntities = getIconStateEntities(hass?.states);
  const cameraRefreshInterval = Math.max(100, Number(config.camera_refresh_interval || config.refresh_interval || 3000));
  const configuredOrder: string[] = Array.isArray(config.camera_order) ? config.camera_order : [];
  const cameraOrder = [...configuredOrder.filter((entity) => cameras.some((camera) => camera.entityId === entity)), ...cameras.filter((camera) => !configuredOrder.includes(camera.entityId)).map((camera) => camera.entityId)];
  const orderedCameras = [...cameras].sort((a, b) => cameraOrder.indexOf(a.entityId) - cameraOrder.indexOf(b.entityId));
  const actionLibrary: EchoCameraAction[] = Array.isArray(config.action_library) ? config.action_library.map((action: any, index: number) => ({ id: String(action.id || `action-${index + 1}`), label: String(action.label || `Action ${index + 1}`), service: String(action.service || ""), target_entity: String(action.target_entity || ""), icon: String(action.icon || ""), enabled: action.enabled !== false })) : [];
  const cameraActionOptions = (entity: string) => {
    const assigned = Array.isArray(config.camera_actions?.[entity]) ? config.camera_actions[entity] : [];
    return `<div class="camera-actions" data-camera-actions="${escapeHtml(entity)}"><strong>Camera actions</strong><p class="hint">Reusable TECHO5 buttons assigned to this camera. Order is per camera.</p>${assigned.map((id, index) => { const action = actionLibrary.find((item) => item.id === id); return `<div class="camera-action-row"><select data-camera-action-select><option value="">No action</option>${actionLibrary.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === id ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}</select><button type="button" title="Move up" aria-label="Move action up" data-camera-action-move="up" data-camera-action-index="${index}">↑</button><button type="button" title="Move down" aria-label="Move action down" data-camera-action-move="down" data-camera-action-index="${index}">↓</button><button type="button" title="Remove action" aria-label="Remove action" data-camera-action-remove data-camera-action-index="${index}">×</button>${action ? `<small>${escapeHtml(action.service)}${action.target_entity ? `:${escapeHtml(action.target_entity)}` : ""}</small>` : ""}</div>`; }).join("") || `<span class="hint">No buttons assigned.</span>`}<button type="button" data-camera-action-add="${escapeHtml(entity)}">Add action</button></div>`;
  };
  return {
    overlays, spans, cameraRefreshIntervals, cameraHeights, detectionTypes, cameraDetections,
    iconStateEntities, cameraRefreshInterval, cameraOrder, actionLibrary, cameraActionOptions,
    hass, entityAreas, openCameraSettings,
  };
}

type CameraFields = ReturnType<typeof cameraFields>;

export function cameraAppearance(
  fields: CameraFields,
  camera: { entityId: string; label: string },
  menuId: string,
) {
  const {
    overlays, spans, cameraRefreshIntervals, cameraHeights, detectionTypes, cameraDetections,
    cameraRefreshInterval, cameraOrder, cameraActionOptions, hass, entityAreas, openCameraSettings,
  } = fields;
  const o = overlays[camera.entityId] || {};
  const span = Math.max(1, Math.min(3, Number(spans[camera.entityId]) || 1));
  const height = tileRowSpan(cameraHeights[camera.entityId]);
  const refreshOverride = Number(cameraRefreshIntervals[camera.entityId]) || 0;
  const position = cameraOrder.indexOf(camera.entityId) + 1;
  const stateKey = `${menuId}::${camera.entityId}`;
  const cameraArea = entityAreas[camera.entityId] || "";
  const cameraWords = `${camera.entityId} ${camera.label}`.toLowerCase().replace(/[_-]+/g, " ").split(/\s+/).filter((word) => word.length > 2 && !["camera"].includes(word));
  const detectionOptions = (type: any) => Object.values(hass?.states || {}).filter((state: any) => {
    const entity = String(state.entity_id || "");
    const text = `${entity} ${state.attributes?.friendly_name || ""}`.toLowerCase().replace(/[_-]+/g, " ");
    const typeWords = String(type.match || type.label || "").toLowerCase().replace(/[_-]+/g, " ").split(/\s+/).filter(Boolean);
    const supportedSignal = entity.startsWith("binary_sensor.") || (entity.startsWith("sensor.") && /(active\s+)?count|occupancy/i.test(text));
    return supportedSignal && typeWords.some((word) => text.includes(word)) && (cameraArea ? entityAreas[entity] === cameraArea : cameraWords.some((word) => text.includes(word)));
  }).sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const detectionRows = detectionTypes.map((type) => {
    const choices = detectionOptions(type); const current = (cameraDetections[camera.entityId] || []).find((item: any) => item.type_id === type.id)?.entity || "";
    return `<label>${escapeHtml(type.label)} entity <select data-camera-detection="${escapeHtml(`${camera.entityId}::${type.id}`)}"><option value="">No ${escapeHtml(type.label)} alert</option>${choices.map((state: any) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === current ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}</select></label>`;
  }).join("");
  // Keep the settings definition inert in the entity list. It is moved into
  // the cog modal on demand; camera configuration must never expand inline.
  return `<details class="camera-appearance" data-camera-appearance="${escapeHtml(stateKey)}" hidden>
        <summary aria-label="Expand camera settings"></summary>
        <div class="camera-settings-row"><label>Show name <input type="checkbox" data-overlay-show="${escapeHtml(camera.entityId)}" ${o.show !== false ? "checked" : ""}></label>
        <label class="overlay-position ${o.show === false ? "overlay-position-hidden" : ""}">Name position <select data-overlay-h="${escapeHtml(camera.entityId)}"><option value="left" ${o.horizontal === "left" || !o.horizontal ? "selected" : ""}>Left</option><option value="center" ${o.horizontal === "center" ? "selected" : ""}>Centre</option><option value="right" ${o.horizontal === "right" ? "selected" : ""}>Right</option></select></label>
        <label class="overlay-position ${o.show === false ? "overlay-position-hidden" : ""}">Vertical position <select data-overlay-v="${escapeHtml(camera.entityId)}"><option value="top" ${o.vertical === "top" ? "selected" : ""}>Top</option><option value="bottom" ${o.vertical !== "top" ? "selected" : ""}>Bottom</option></select></label>
        \n        <label>Image refresh <select data-camera-refresh="${escapeHtml(camera.entityId)}"><option value="0" ${refreshOverride === 0 ? "selected" : ""}>Use default (${cameraRefreshInterval < 1000 ? `${cameraRefreshInterval} ms` : `${cameraRefreshInterval / 1000}s`})</option>${[40, 100, 250, 500, 1000, 2000, 3000, 5000, 10000, 15000].map((value) => `<option value="${value}" ${refreshOverride === value ? "selected" : ""}>${value === 40 ? "40 ms (25 fps, maximum load)" : value === 100 ? "100 ms (10 fps)" : value === 250 ? "250 ms (4 fps)" : value === 500 ? "500 ms (2 fps)" : `${value / 1000}s`}</option>`).join("")}</select></label><label>Image fit <select data-camera-fit="${escapeHtml(camera.entityId)}"><option value="adaptive" ${o.fit !== "contain" && o.fit !== "cover" ? "selected" : ""}>Adaptive (fill tile)</option><option value="contain" ${o.fit === "contain" ? "selected" : ""}>Contain (show whole feed)</option><option value="cover" ${o.fit === "cover" ? "selected" : ""}>Cover (fill and crop)</option></select></label>${detectionRows}</div>
        <div class="hint">These settings apply wherever this camera is used.</div>${cameraActionOptions(camera.entityId)}</details>`;
}

export function detectionMarkup({ detectionTypes }: CameraFields) {
  return detectionTypes.map((type: any) => `<details class="toggle-config" data-detection-type="${escapeHtml(type.id)}"><summary>${escapeHtml(type.label)} detection style</summary><div class="row"><label>Type name <input type="text" data-detection-label value="${escapeHtml(type.label)}"></label><label>Match words <input type="text" data-detection-match value="${escapeHtml(type.match || type.label)}" placeholder="person, dog, car"></label><label>Animation <select data-detection-animation><option value="solid" ${type.animation === "solid" ? "selected" : ""}>Solid glow</option><option value="soft-pulse" ${!type.animation || type.animation === "soft-pulse" ? "selected" : ""}>Soft pulse</option><option value="beacon" ${type.animation === "beacon" ? "selected" : ""}>Beacon pulse</option><option value="corner" ${type.animation === "corner" ? "selected" : ""}>Corner indicator</option><option value="glow-badge" ${type.animation === "glow-badge" ? "selected" : ""}>Glow plus badge</option><option value="none" ${type.animation === "none" ? "selected" : ""}>None</option></select></label><label class="colour-field">Glow colour <input type="color" data-detection-color value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(type.color || "") ? type.color : "#ffc107")}"></label><label class="toggle-sync"><input type="checkbox" data-detection-badge ${type.show_badge ? "checked" : ""}> Show badge</label><label>Badge text <input type="text" data-detection-badge-text value="${escapeHtml(type.badge_text || type.label)}"></label></div><button type="button" data-remove-detection-type="${escapeHtml(type.id)}">Remove type</button></details>`).join("");
}

export function setupMarkup(
  { detectionTypes, cameraRefreshInterval }: CameraFields,
  savedCardLibrary: string,
  detectionEditors: string,
) {
  return `<div class="section" id="system-setup"><h3>System Setup</h3>${savedCardLibrary}<div class="system-setup-card"><h4>Camera and detection defaults</h4><div class="row"><label>Default camera image refresh <select id="camera-refresh-default">${[100, 250, 500, 1000, 2000, 3000, 5000, 10000, 15000].map((value) => `<option value="${value}" ${cameraRefreshInterval === value ? "selected" : ""}>${value === 100 ? "Every 100 ms (10 fps, maximum load)" : value === 250 ? "Every 250 ms (4 fps, high load)" : value === 500 ? "Every 500 ms (2 fps)" : `Every ${value / 1000} seconds`}</option>`).join("")}</select></label></div><div class="hint">Per-camera overrides remain inside each camera.</div><div class="detection-settings"><h4>Detection styles (${detectionTypes.length})</h4><div class="hint">Types are discovered from matching entity names.</div>${detectionEditors}<button id="add-detection-type" type="button">Add detection type</button></div></div></div>`;
}
