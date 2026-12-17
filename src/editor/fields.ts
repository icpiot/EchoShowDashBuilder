import type { Hass } from "./contracts";

export const MENU_ICON_CHOICES: Array<[string, string]> = [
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
  ["mdi:dots-grid", "More"],
];

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function tileCountLabel(count: number): string {
  return `${count} ${count === 1 ? "tile" : "tiles"}`;
}

export function iconChoiceMarkup(value: string, label: string): string {
  return `<button type="button" data-menu-icon-choice="${escapeHtml(value)}" title="${escapeHtml(label)}">${value ? `<ha-icon icon="${escapeHtml(value)}"></ha-icon>` : `<span class="no-icon-mark">×</span>`}<span>${escapeHtml(label)}</span></button>`;
}

export function toggleIconChoiceMarkup(value: string, label: string): string {
  return `<button type="button" data-toggle-icon-choice="${escapeHtml(value)}" title="${escapeHtml(label)}">${value ? `<ha-icon icon="${escapeHtml(value)}"></ha-icon>` : `<span class="no-icon-mark">×</span>`}<span>${escapeHtml(label)}</span></button>`;
}

export const entityOptionLabel = (state: any) => {
  const name = String(state?.attributes?.friendly_name || state?.entity_id || "");
  const value = String(state?.state ?? "unknown");
  const unit = String(state?.attributes?.unit_of_measurement || "").trim();
  return `${name} — ${value}${unit ? ` ${unit}` : ""} — ${String(state?.entity_id || "")}`;
};

export function getIconStateEntities(states: Hass["states"] | undefined) {
  return Object.values(states || {})
    .filter((state: any) => String(state?.entity_id || "").includes("."))
    .sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
}

export const iconStateOptions = (listId: string, iconStateEntities: readonly any[]) => `<datalist id="${escapeHtml(listId)}">${iconStateEntities.map((state: any) => `<option value="${escapeHtml(String(state.entity_id))}">${escapeHtml(entityOptionLabel(state))}</option>`).join("")}</datalist>`;
