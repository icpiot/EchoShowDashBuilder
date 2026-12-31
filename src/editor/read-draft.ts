import { kioskModeSetting } from "../dashboard-strategy";
import { MAX_CONTENT_GRID_ROWS } from "../grid-size";
import type { EchoMenuConfig } from "../model/dashboard";
import { menuTileLayoutMode, normaliseMenuToggles } from "./menu-model";

export function readCurrentConfig(root: ShadowRoot | null, config: any): any {
  if (!root) return config;
  const menus = Array.from(root.querySelectorAll<HTMLElement>("[data-menu-card]")).map((card, index) => {
    const id = card.dataset.menuCard || `menu-${index + 1}`;
    const existing = (config.menus || []).find((menu: any) => menu.id === id);
    const selected = (selector: string, previous: string[] = []) => {
      const inputs = Array.from(card.querySelectorAll<HTMLInputElement>(selector));
      const visibleIds = new Set(inputs.map((input) => input.value));
      return [...previous.filter((entity) => !visibleIds.has(entity)), ...inputs.filter((input) => input.checked).map((input) => input.value)];
    };
    return {
      id,
      label: card.querySelector<HTMLInputElement>("[data-menu-label]")?.value.trim() || `Menu ${index + 1}`,
      icon: card.querySelector<HTMLInputElement>("[data-menu-icon]")?.value.trim() || "",
      icon_entity: card.querySelector<HTMLInputElement>("[data-menu-icon-entity]")?.value.trim() || "",
      icon_placement: card.querySelector<HTMLSelectElement>("[data-menu-icon-placement]")?.value === "center" ? "center" : card.querySelector<HTMLSelectElement>("[data-menu-icon-placement]")?.value === "right" ? "right" : "left",
      cameras: selected("[data-menu-camera]", existing?.cameras),
      lights: selected("[data-menu-light]", existing?.lights),
      temperatures: selected("[data-menu-temperature]", existing?.temperatures),
      action: (card.querySelector<HTMLSelectElement>("[data-menu-action]")?.value || "view") as EchoMenuConfig["action"],
      destination: card.querySelector<HTMLSelectElement>("[data-menu-destination]")?.value === "__custom__"
        ? card.querySelector<HTMLInputElement>("[data-menu-custom-destination]")?.value.trim() || ""
        : card.querySelector<HTMLSelectElement>("[data-menu-destination]")?.value || "",
      source: "menu",
      lovelace_card_ids: selected("[data-menu-lovelace-card]", existing?.lovelace_card_ids),
      lovelace_card_layouts: existing?.lovelace_card_layouts || {},
      // The active Preview controls are the live source of truth. The menu
      // form retains a legacy copy for compatibility, but it can be stale
      // after a camera/light checkbox causes the editor to rebuild. Reading
      // the preview first prevents adding a new item from silently changing
      // Scrollable back to Fit (or restoring old columns/rows).
      content_overflow: (root?.querySelector<HTMLSelectElement>(`[data-preview-settings="${existing?.id || ""}"] [data-preview-content-overflow]`) || card.querySelector<HTMLSelectElement>("[data-menu-content-overflow]"))?.value === "scroll" ? "scroll" : "fit",
      columns: Math.max(0, Math.min(10, Number((root?.querySelector<HTMLSelectElement>(`[data-preview-settings="${existing?.id || ""}"] [data-preview-columns]`) || card.querySelector<HTMLSelectElement>("[data-menu-columns]"))?.value || existing?.columns || 0))) || undefined,
      rows: (Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number((root?.querySelector<HTMLSelectElement>(`[data-preview-settings="${existing?.id || ""}"] [data-preview-rows]`) || card.querySelector<HTMLSelectElement>("[data-menu-rows]"))?.value || existing?.rows || 0))) || undefined),
      layout_mode: (() => { const input = root?.querySelector<HTMLSelectElement>(`[data-preview-settings="${existing?.id || ""}"] [data-preview-layout-mode]`); return input ? input.value === "manual" ? "manual" : "auto" : menuTileLayoutMode(existing); })(),
      item_layouts: existing?.item_layouts || {},
      canvas_order: existing?.canvas_order || [],
      canvas_layouts: existing?.canvas_layouts || {},
    };
  });
  const orderInputs = Array.from(root.querySelectorAll<HTMLSelectElement>("[data-order]"));
  // The visual arranger is now the source of camera ordering, so there may
  // be no legacy order selects in the DOM. Preserve the saved order instead
  // of replacing it with an empty array during unrelated form edits.
  const cameraOrder = orderInputs.length
    ? orderInputs.sort((a, b) => Number(a.value) - Number(b.value)).map((select) => select.dataset.order || "")
    : [...(config.camera_order || [])];
  const cameraOverlays = { ...(config.camera_overlays || {}) };
  root.querySelectorAll<HTMLInputElement>("[data-overlay-show]").forEach((input) => {
    const entity = input.dataset.overlayShow || "";
    cameraOverlays[entity] = {
      ...cameraOverlays[entity],
      show: input.checked,
      horizontal: root.querySelector<HTMLSelectElement>(`[data-overlay-h="${entity}"]`)?.value || "left",
      vertical: root.querySelector<HTMLSelectElement>(`[data-overlay-v="${entity}"]`)?.value || "bottom",
      fit: root.querySelector<HTMLSelectElement>(`[data-camera-fit="${entity}"]`)?.value || "adaptive",
    };
  });
  const cameraSpans = { ...(config.camera_spans || {}) };
  root.querySelectorAll<HTMLSelectElement>("[data-span]").forEach((select) => { cameraSpans[select.dataset.span || ""] = Number(select.value); });
  const cameraHeights = { ...(config.camera_heights || {}) };
  root.querySelectorAll<HTMLSelectElement>("[data-camera-height]").forEach((select) => { cameraHeights[select.dataset.cameraHeight || ""] = Number(select.value); });
  const cameraRefreshIntervals = { ...(config.camera_refresh_intervals || {}) };
  root.querySelectorAll<HTMLSelectElement>("[data-camera-refresh]").forEach((select) => {
    const entity = select.dataset.cameraRefresh || "";
    if (Number(select.value) > 0) cameraRefreshIntervals[entity] = Number(select.value);
    else delete cameraRefreshIntervals[entity];
  });
  const detectionTypes = Array.from(root.querySelectorAll<HTMLElement>("[data-detection-type]")).map((card, index) => ({
    id: card.dataset.detectionType || `detection-${index + 1}`,
    label: card.querySelector<HTMLInputElement>("[data-detection-label]")?.value.trim() || `Detection ${index + 1}`,
    match: card.querySelector<HTMLInputElement>("[data-detection-match]")?.value.trim() || "",
    animation: card.querySelector<HTMLSelectElement>("[data-detection-animation]")?.value || "soft-pulse",
    color: card.querySelector<HTMLInputElement>("[data-detection-color]")?.value || "#ffc107",
    show_badge: card.querySelector<HTMLInputElement>("[data-detection-badge]")?.checked === true,
    badge_text: card.querySelector<HTMLInputElement>("[data-detection-badge-text]")?.value.trim() || "",
  }));
  const cameraDetections: Record<string, any[]> = { ...(config.camera_detections || {}) };
  root.querySelectorAll<HTMLSelectElement>("[data-camera-detection]").forEach((select) => {
    const [camera, typeId] = String(select.dataset.cameraDetection || "").split("::");
    if (!camera || !typeId) return;
    cameraDetections[camera] = (cameraDetections[camera] || []).filter(item => item.type_id !== typeId);
    if (select.value) cameraDetections[camera].push({ id: typeId, type_id: typeId, entity: select.value });
  });
  const actionLibrary = Array.from(root.querySelectorAll<HTMLElement>("[data-action-library-item]"), (card) => ({
    id: card.dataset.actionLibraryItem || "",
    label: card.querySelector<HTMLInputElement>("[data-action-label]")?.value.trim() || "",
    service: card.querySelector<HTMLInputElement>("[data-action-service]")?.value.trim() || "",
    target_entity: card.querySelector<HTMLInputElement>("[data-action-target]")?.value.trim() || "",
    icon: card.querySelector<HTMLInputElement>("[data-action-icon]")?.value.trim() || "",
    enabled: card.querySelector<HTMLInputElement>("[data-action-enabled]")?.checked !== false,
  })).filter((action) => action.id && action.label && action.service);
  const cameraActions: Record<string, string[]> = { ...(config.camera_actions || {}) };
  root.querySelectorAll<HTMLElement>("[data-camera-actions]").forEach((row) => {
    const camera = row.dataset.cameraActions || "";
    if (camera) cameraActions[camera] = Array.from(row.querySelectorAll<HTMLSelectElement>("[data-camera-action-select]"), (select) => select.value).filter(Boolean);
  });
  const menuToggles = Array.from(root.querySelectorAll<HTMLElement>("[data-toggle-card]")).map((card, index) => {
    const existing = normaliseMenuToggles(config.menu_toggles).find((toggle) => toggle.id === card.dataset.toggleCard);
    return {
    id: card.dataset.toggleCard || `toggle-${index + 1}`,
    label: card.querySelector<HTMLInputElement>("[data-toggle-label]")?.value.trim() || `Toggle ${index + 1}`,
    on_label: card.querySelector<HTMLInputElement>("[data-toggle-on-label]")?.value.trim() || "",
    off_label: card.querySelector<HTMLInputElement>("[data-toggle-off-label]")?.value.trim() || "",
    icon: card.querySelector<HTMLInputElement>("[data-toggle-icon]")?.value.trim() || "",
    icon_entity: card.querySelector<HTMLInputElement>("[data-toggle-icon-entity]")?.value.trim() || "",
    icon_placement: card.querySelector<HTMLSelectElement>("[data-toggle-icon-placement]")?.value === "center" ? "center" : card.querySelector<HTMLSelectElement>("[data-toggle-icon-placement]")?.value === "right" ? "right" : "left",
    state_entity: card.querySelector<HTMLSelectElement>("[data-toggle-state]")?.value || "",
    placement: existing?.placement || "left",
    order: existing?.order || index + 1,
    active_color: card.querySelector<HTMLInputElement>("[data-toggle-color]")?.value.trim() || "#13cde5",
    type: card.querySelector<HTMLSelectElement>("[data-toggle-type]")?.value === "automation" ? "automation" : "script",
    on_target: card.querySelector<HTMLSelectElement>("[data-toggle-on-target]")?.value || "",
    off_target: card.querySelector<HTMLSelectElement>("[data-toggle-off-target]")?.value || "",
    subtitle: card.querySelector<HTMLInputElement>("[data-toggle-subtitle]")?.value.trim() || "",
    confirm: card.querySelector<HTMLInputElement>("[data-toggle-confirm]")?.checked === true,
    off_long_press: card.querySelector<HTMLInputElement>("[data-toggle-long-press]")?.checked === true,
    hide_unavailable: card.querySelector<HTMLInputElement>("[data-toggle-hide-unavailable]")?.checked === true,
    on_service: card.querySelector<HTMLInputElement>("[data-toggle-on-service]")?.value.trim() || "",
    on_service_data: card.querySelector<HTMLInputElement>("[data-toggle-on-data]")?.value.trim() || "",
    off_service: card.querySelector<HTMLInputElement>("[data-toggle-off-service]")?.value.trim() || "",
    off_service_data: card.querySelector<HTMLInputElement>("[data-toggle-off-data]")?.value.trim() || "",
    sync_state: card.querySelector<HTMLInputElement>("[data-toggle-sync]")?.checked !== false,
  };
  });
  const menuStatuses = Array.from(root.querySelectorAll<HTMLElement>("[data-status-card]")).map((card, index) => ({
    id: card.dataset.statusCard || `status-${index + 1}`,
    label: card.querySelector<HTMLInputElement>("[data-status-label]")?.value.trim() || "",
    icon: card.querySelector<HTMLInputElement>("[data-status-icon]")?.value.trim() || "",
    icon_entity: card.querySelector<HTMLInputElement>("[data-status-icon-entity]")?.value.trim() || "",
    type: card.querySelector("[data-status-call-device]") ? "call" : card.dataset.statusKind === "time" ? "time" : card.dataset.statusKind === "call" ? "call" : "entity",
    sensor_kind: card.dataset.statusKind === "temperature" ? "temperature" : card.dataset.statusKind === "sensor" ? "sensor" : undefined,
    time_format: card.querySelector<HTMLSelectElement>("[data-status-time-format]")?.value === "24" ? "24" : "12",
    entity: card.querySelector<HTMLSelectElement>("[data-status-entity]")?.value || "",
    action: card.querySelector<HTMLSelectElement>("[data-status-action]")?.value === "navigate" ? "navigate" : card.querySelector<HTMLSelectElement>("[data-status-action]")?.value === "service" ? "service" : "none",
    destination: card.querySelector<HTMLInputElement>("[data-status-destination]")?.value.trim() || "",
    service: card.querySelector<HTMLInputElement>("[data-status-service]")?.value.trim() || "",
    call_device: card.querySelector<HTMLSelectElement>("[data-status-call-device]")?.value || "",
    call_type: card.querySelector<HTMLSelectElement>("[data-status-call-type]")?.value === "video" ? "video" : "voice",
  }));
  return {
    ...config,
    menus,
    menu_toggles: normaliseMenuToggles(menuToggles),
    menu_statuses: menuStatuses,
    camera_order: cameraOrder,
    camera_layout_mode: config.camera_layout_mode || "auto",
    camera_positions: { ...(config.camera_positions || {}) },
    camera_overlays: cameraOverlays,
    camera_spans: cameraSpans,
    camera_heights: cameraHeights,
    camera_refresh_interval: Math.max(100, Number(root.querySelector<HTMLSelectElement>("#camera-refresh-default")?.value || config.camera_refresh_interval || 3000)),
    camera_refresh_intervals: cameraRefreshIntervals,
    detection_types: detectionTypes,
    camera_detections: cameraDetections,
    action_library: actionLibrary,
    camera_actions: cameraActions,
    echo_target: root.querySelector<HTMLSelectElement>("#echo-target")?.value || "",
    echo_mode: "Streamed",
    echo_dashboard_when_idle: root.querySelector<HTMLInputElement>("#echo-idle")?.checked || false,
    kiosk_mode: kioskModeSetting(root.querySelector<HTMLSelectElement>("#kiosk-mode")?.value, config.echo_managed ? "enabled" : "inherit"),
  };
}

// Menu edits use the rendered profiles as a fallback and preserve light order.
export function readMenuProfiles(
  root: ShadowRoot,
  shadowRoot: ShadowRoot | null,
  config: any,
  menuProfiles: EchoMenuConfig[],
): EchoMenuConfig[] {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-menu-card]")).map((card, index) => {
    const id = card.dataset.menuCard || `menu-${index + 1}`;
    const existing: EchoMenuConfig | undefined = config.menus?.find((menu: EchoMenuConfig) => menu.id === id) || menuProfiles.find((menu) => menu.id === id);
    const readSelection = (selector: string, previous: string[] = []) => {
      const visible = Array.from(card.querySelectorAll<HTMLInputElement>(selector));
      const visibleIds = new Set(visible.map((input) => input.value));
      return [
        ...previous.filter((entity) => !visibleIds.has(entity)),
        ...visible.filter((input) => input.checked).map((input) => input.value),
      ];
    };
    const readLightSelection = () => {
      const selected = readSelection("[data-menu-light]", existing?.lights);
      const order = new Map(Array.from(card.querySelectorAll<HTMLSelectElement>("[data-light-order]"), (select) => [select.dataset.lightId || "", Number(select.value) || 999]));
      return selected.sort((a, b) => (order.get(a) || 999) - (order.get(b) || 999));
    };
    return {
      id,
      label: card.querySelector<HTMLInputElement>("[data-menu-label]")?.value.trim() || `Menu ${index + 1}`,
      icon: card.querySelector<HTMLInputElement>("[data-menu-icon]")?.value.trim() || "",
      icon_placement: card.querySelector<HTMLSelectElement>("[data-menu-icon-placement]")?.value === "center" ? "center" : card.querySelector<HTMLSelectElement>("[data-menu-icon-placement]")?.value === "right" ? "right" : "left",
      cameras: readSelection("[data-menu-camera]", existing?.cameras),
      lights: readLightSelection(),
      temperatures: readSelection("[data-menu-temperature]", existing?.temperatures),
      action: (card.querySelector<HTMLSelectElement>("[data-menu-action]")?.value || "view") as EchoMenuConfig["action"],
      destination: card.querySelector<HTMLSelectElement>("[data-menu-destination]")?.value === "__custom__"
        ? card.querySelector<HTMLInputElement>("[data-menu-custom-destination]")?.value.trim() || ""
        : card.querySelector<HTMLSelectElement>("[data-menu-destination]")?.value || "",
      source: "menu",
      lovelace_card_ids: readSelection("[data-menu-lovelace-card]", existing?.lovelace_card_ids),
      lovelace_card_layouts: existing?.lovelace_card_layouts || {},
      item_layouts: existing?.item_layouts,
      canvas_order: existing?.canvas_order,
      canvas_layouts: existing?.canvas_layouts,
      // Checkbox changes rebuild the editor locally. Preserve the active
      // Preview layout settings instead of dropping them and falling back
      // to Fit/Automatic when a new camera or light is selected.
      content_overflow: shadowRoot?.querySelector<HTMLSelectElement>(`[data-preview-settings="${id}"] [data-preview-content-overflow]`)?.value === "fit" ? "fit" : (shadowRoot?.querySelector<HTMLSelectElement>(`[data-preview-settings="${id}"] [data-preview-content-overflow]`)?.value === "scroll" || existing?.content_overflow === "scroll" ? "scroll" : "fit"),
      columns: Math.max(0, Math.min(10, Number(shadowRoot?.querySelector<HTMLSelectElement>(`[data-preview-settings="${id}"] [data-preview-columns]`)?.value || existing?.columns || 0))) || undefined,
      rows: Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(shadowRoot?.querySelector<HTMLSelectElement>(`[data-preview-settings="${id}"] [data-preview-rows]`)?.value || existing?.rows || 0))) || undefined,
      layout_mode: (() => { const input = shadowRoot?.querySelector<HTMLSelectElement>(`[data-preview-settings="${id}"] [data-preview-layout-mode]`); return input ? input.value === "manual" ? "manual" : "auto" : menuTileLayoutMode(existing); })(),
    };
  });
}
