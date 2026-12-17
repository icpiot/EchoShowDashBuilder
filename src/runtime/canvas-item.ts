import { tileRowSpan } from "../grid-size";
import type { Hass } from "./ha";

interface CanvasItemConfig {
  readonly header_grid?: boolean;
  readonly max_item_height?: number;
  readonly layout_mode?: string;
  readonly detection_types?: readonly string[];
  readonly content_overflow?: string;
}

export function buildCanvasItem(
  item: Record<string, any>,
  config: CanvasItemConfig,
  columns: number,
  naturalCardSizing: boolean,
  hass?: Hass,
) {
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
  let child: any;
  if (item.kind === "camera") child = document.createElement("echo-camera-tile");
  else if (item.kind === "light") child = document.createElement("echo-light-controls");
  else if (item.kind === "temperature") child = document.createElement("echo-temperature-readings");
  else if (item.kind === "card") child = document.createElement("echo-card-layout");
  else if (["menu-heading", "menu-stat", "menu-toggle"].includes(String(item.kind))) {
    child = document.createElement("div");
    child.className = `header-canvas-tile ${item.kind === "menu-stat" ? "kind-stat" : item.kind === "menu-heading" ? "kind-heading" : "kind-toggle"}${item.icon || (item.kind === "menu-stat" && item.status?.type === "time") ? " has-icon" : ""}${item.active ? " active" : ""}`;
    if (item.activeColor) child.style.setProperty("--toggle-active", String(item.activeColor));
    const itemStyle = item.layout || {};
    if (Number(itemStyle.font_size) > 0) child.style.fontSize = `${Math.max(12, Math.min(28, Number(itemStyle.font_size)))}px`;
    if (/^#[0-9a-f]{6}$/i.test(String(itemStyle.color || ""))) child.style.color = String(itemStyle.color);
    if (["left", "center", "right"].includes(String(itemStyle.alignment || ""))) child.style.justifyContent = String(itemStyle.alignment) === "center" ? "center" : String(itemStyle.alignment) === "right" ? "flex-end" : "flex-start";
    if (item.kind === "menu-stat" && item.status?.type === "time") {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 24 24"); icon.setAttribute("width", "18"); icon.setAttribute("height", "18"); icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6.5v5.8l3.8 2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
      child.appendChild(icon);
    } else if (item.icon) {
      const iconName = String(item.icon);
      if (!customElements.get("ha-icon") && iconName === "mdi:view-dashboard") {
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24"); icon.setAttribute("width", "24"); icon.setAttribute("height", "24"); icon.setAttribute("aria-hidden", "true");
        icon.innerHTML = '<path fill="currentColor" d="M3 3h8v8H3V3m10 0h8v5h-8V3m0 7h8v11h-8V10M3 13h8v8H3v-8z"/>';
        child.appendChild(icon);
      } else {
        const icon = document.createElement("ha-icon"); icon.setAttribute("icon", iconName); child.appendChild(icon);
      }
    }
    const label = document.createElement("span");
    if (item.kind === "menu-stat" && item.status) {
      const status = item.status;
      const isCallStatus = status.type === "call" || Object.prototype.hasOwnProperty.call(status, "call_device") || /^call(?:\s|$)/i.test(String(status.label || item.label || "").trim());
      const value = isCallStatus ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(new Date()) : String(hass?.states?.[status.entity]?.state || "—");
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
