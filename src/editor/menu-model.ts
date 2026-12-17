import { MAX_CONTENT_GRID_ROWS, tileRowSpan } from "../grid-size";
import type { EchoDashboardConfig, EchoMenuConfig, EchoMenuToggleConfig } from "../model/dashboard";

export const tileHeightOptions = (height: unknown) => Array.from({ length: MAX_CONTENT_GRID_ROWS }, (_, index) => {
  const rows = index + 1;
  return `<option value="${rows}" ${rows === tileRowSpan(height) ? "selected" : ""}>${rows} ${rows === 1 ? "row" : "rows"}</option>`;
}).join("");

export function menuTileLayoutMode(menu?: EchoMenuConfig): "auto" | "manual" {
  return menu?.layout_mode === "manual" ? "manual" : "auto";
}

export function seedMenuCanvasOrder(menus: EchoMenuConfig[]): EchoMenuConfig[] {
  return menus.map((menu) => {
    if (menu.action === "navigate" || menu.canvas_order?.length) return menu;
    const ids = [
      ...(menu.lights || []).map((id) => `light:${id}`),
      ...(menu.temperatures || []).map((id) => `sensor:${id}`),
      ...(menu.cameras || []).map((id) => `camera:${id}`),
      ...(menu.lovelace_card_ids || (menu.lovelace_card_id ? [menu.lovelace_card_id] : [])).map((id) => `card:${id}`),
    ];
    return ids.length ? { ...menu, canvas_order: ids } : menu;
  });
}

export function migrateMenuLayoutModes(config: EchoDashboardConfig): EchoDashboardConfig {
  const menus = config.menus || [];
  if (config.camera_layout_mode !== "manual" || !menus.length || menus.some((menu) => menu.layout_mode)) return config;
  return { ...config, menus: menus.map((menu, index) => ({ ...menu, layout_mode: index === 0 ? "manual" as const : "auto" as const })) };
}

export function selectedLovelaceCardIds(menus: EchoMenuConfig[]) {
  return new Set(menus.flatMap((menu) => {

    if (menu.lovelace_card_ids?.length) return menu.lovelace_card_ids;
    return menu.lovelace_card_id ? [menu.lovelace_card_id] : [];
  }).map(String));
}

export function moveCameraToPosition(order: string[], entity: string, requestedPosition: number): string[] {
  const next = [...order];
  const from = next.indexOf(entity);
  if (from < 0 || !Number.isFinite(requestedPosition)) return next;
  const to = Math.max(0, Math.min(next.length - 1, Math.trunc(requestedPosition)));
  if (from === to) return next;

  // Shift every camera in the crossed range by one so positions stay contiguous.
  if (from < to) {
    for (let index = from; index < to; index += 1) next[index] = next[index + 1];
  } else {
    for (let index = from; index > to; index -= 1) next[index] = next[index - 1];
  }
  next[to] = entity;
  return next;
}

export function moveMenuToPosition(menus: EchoMenuConfig[], menuId: string, requestedPosition: number): EchoMenuConfig[] {
  const next = [...menus];
  const from = next.findIndex((menu) => menu.id === menuId);
  if (from < 0 || !Number.isFinite(requestedPosition)) return next;
  const to = Math.max(0, Math.min(next.length - 1, Math.trunc(requestedPosition)));
  if (from === to) return next;
  const [menu] = next.splice(from, 1);
  next.splice(to, 0, menu);
  return next;
}

export function moveCardToPosition(ids: string[], cardId: string, requestedPosition: number): string[] {
  const next = [...ids];
  const from = next.indexOf(cardId);
  if (from < 0 || !Number.isFinite(requestedPosition)) return next;
  const to = Math.max(0, Math.min(next.length - 1, Math.trunc(requestedPosition)));
  if (from === to) return next;
  const [card] = next.splice(from, 1);
  next.splice(to, 0, card);
  return next;
}

export function moveToggleToPosition(toggles: EchoMenuToggleConfig[], toggleId: string, placement: "left" | "right", requestedPosition: number): EchoMenuToggleConfig[] {
  const group = toggles.filter((toggle) => (toggle.placement === "right" ? "right" : "left") === placement).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const from = group.findIndex((toggle) => toggle.id === toggleId);
  if (from < 0 || !Number.isFinite(requestedPosition)) return toggles;
  const to = Math.max(0, Math.min(group.length - 1, Math.trunc(requestedPosition)));
  const [moved] = group.splice(from, 1);
  group.splice(to, 0, moved);
  const orders = new Map(group.map((toggle, index) => [toggle.id, index + 1]));
  return toggles.map((toggle) => (toggle.placement === "right" ? "right" : "left") === placement ? { ...toggle, placement, order: orders.get(toggle.id) || 1 } : toggle);
}

export function normaliseMenuToggles(value: unknown): EchoMenuToggleConfig[] {
  const toggles = Array.isArray(value) ? value : [];
  const groups: Record<string, number> = { left: 0, right: 0 };
  return toggles.map((toggle: any, index) => {
    const placement = toggle?.placement === "right" ? "right" : "left";
    groups[placement] += 1;
    return {
      id: String(toggle?.id || `toggle-${index + 1}`), label: String(toggle?.label || `Toggle ${index + 1}`),
      on_label: String(toggle?.on_label || ""), off_label: String(toggle?.off_label || ""), icon: String(toggle?.icon || ""), icon_entity: String(toggle?.icon_entity || ""),
      icon_placement: toggle?.icon_placement === "center" || toggle?.icon_placement === "right" ? toggle.icon_placement : "left",
      state_entity: String(toggle?.state_entity || ""), placement, order: groups[placement],
      active_color: String(toggle?.active_color || "#13cde5"), on_service: String(toggle?.on_service || ""), on_service_data: String(toggle?.on_service_data || ""),
      off_service: String(toggle?.off_service || ""), off_service_data: String(toggle?.off_service_data || ""), sync_state: toggle?.sync_state !== false,
      type: toggle?.type === "automation" ? "automation" : "script", on_target: String(toggle?.on_target || ""), off_target: String(toggle?.off_target || ""),
      subtitle: String(toggle?.subtitle || ""), confirm: toggle?.confirm === true, off_long_press: toggle?.off_long_press === true, hide_unavailable: toggle?.hide_unavailable === true,
    };
  });
}

export function cardLayoutsFor(ids: string[], existing: Record<string, any> | undefined): Record<string, { order: number; width: number; height: number }> {
  return ids.reduce((layouts, id, index) => {
    const current = existing?.[id] || {};
    layouts[id] = {
      order: Math.max(1, Math.min(ids.length, Number(current.order) || index + 1)),
      width: Math.max(1, Math.min(3, Number(current.width) || 1)),
      height: Math.max(1, Math.min(2, Number(current.height) || 1)),
    };
    return layouts;
  }, {} as Record<string, { order: number; width: number; height: number }>);
}

export function getMenuProfiles(config: any, cameras: Array<{ entityId: string }>, lights: any[], temperatures: any[] = []): EchoMenuConfig[] {
  if (Array.isArray(config.menus)) {
    return config.menus.map((menu: any, index: number) => ({
      id: String(menu.id || `menu-${index + 1}`),
      label: String(menu.label || `Menu ${index + 1}`),
      // Old setups with no icon field keep their familiar default. A blank
      // icon field is intentional and must remain blank when the editor saves.
      icon: Object.prototype.hasOwnProperty.call(menu, "icon") ? String(menu.icon || "") : "mdi:view-dashboard",
      icon_entity: String(menu.icon_entity || ""),
      icon_placement: menu.icon_placement === "center" || menu.icon_placement === "right" ? menu.icon_placement : "left",
      cameras: Array.isArray(menu.cameras) ? menu.cameras : [],
      lights: Array.isArray(menu.lights) ? [...menu.lights].sort((a: string, b: string) => a === "light.office_lamp" ? -1 : b === "light.office_lamp" ? 1 : 0) : [],
      temperatures: Array.isArray(menu.temperatures) ? menu.temperatures : [],
      action: menu.action === "navigate" ? "navigate" : "view",
      destination: String(menu.destination || ""),
      source: "menu",
      lovelace_card_ids: Array.isArray(menu.lovelace_card_ids) ? menu.lovelace_card_ids.map(String) : menu.lovelace_card_id ? [String(menu.lovelace_card_id)] : [],
      lovelace_card_id: String(menu.lovelace_card_id || ""),
      lovelace_card_layouts: cardLayoutsFor(Array.isArray(menu.lovelace_card_ids) ? menu.lovelace_card_ids.map(String) : menu.lovelace_card_id ? [String(menu.lovelace_card_id)] : [], menu.lovelace_card_layouts),
      content_overflow: menu.content_overflow === "scroll" ? "scroll" : "fit",
      columns: Number(menu.columns) > 0 ? Math.max(1, Math.min(10, Number(menu.columns))) : undefined,
      // Scrollable content owns its height and therefore cannot also have a
      // fixed grid-row ceiling.  Keep the persisted model unambiguous.
      rows: Number(menu.rows) > 0 ? Math.max(1, Math.min(MAX_CONTENT_GRID_ROWS, Number(menu.rows))) : undefined,
      layout_mode: menu.layout_mode === "manual" ? "manual" : "auto",
      item_layouts: menu.item_layouts || {},
      canvas_order: Array.isArray(menu.canvas_order) ? menu.canvas_order.map(String) : undefined,
      canvas_layouts: menu.canvas_layouts || {},
    }));
  }
  const legacy = Array.isArray(config.menu) && config.menu.length ? config.menu : ["cameras"];
  return legacy.map((key: string, index: number) => ({
    id: key || `menu-${index + 1}`,
    label: key ? key[0].toUpperCase() + key.slice(1) : `Menu ${index + 1}`,
    icon: key === "cameras" ? "mdi:cctv" : key === "lights" ? "mdi:lightbulb" : "mdi:home",
    cameras: key === "cameras" ? (config.included_cameras || cameras.map((camera) => camera.entityId)) : [],
    lights: key === "lights" ? (config.included_lights || lights.map((light) => light.entity_id)) : [],
    temperatures: key === "temperature" ? (config.included_temperatures || temperatures.map((sensor) => sensor.entity_id)) : [],
    canvas_order: undefined,
    canvas_layouts: {},
    action: "view",
    destination: "",
  }));
}
