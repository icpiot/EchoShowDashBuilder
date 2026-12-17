import type { Hass } from "./ha";

export const localPath = (value: unknown): string | undefined => {
  const path = String(value ?? "").trim();
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\\\u0000-\u001f]/.test(path)) return undefined;
  try { const parsed = new URL(path, window.location.origin); return parsed.origin === window.location.origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : undefined; } catch { return undefined; }
};
export const stateIcon = (fallback: unknown, entity: unknown, hass?: Hass) => {
  const source = hass?.states?.[String(entity || "")];
  if (!source) return String(fallback || "");
  const supplied = String(source.attributes?.icon || "");
  if (supplied.startsWith("mdi:")) return supplied;
  const weather: Record<string, string> = { sunny: "mdi:weather-sunny", clear: "mdi:weather-sunny", partlycloudy: "mdi:weather-partly-cloudy", cloudy: "mdi:weather-cloudy", rainy: "mdi:weather-rainy", pouring: "mdi:weather-pouring", lightning: "mdi:weather-lightning", lightning_rainy: "mdi:weather-lightning-rainy", snowy: "mdi:weather-snowy", fog: "mdi:weather-fog", windy: "mdi:weather-windy", exceptional: "mdi:weather-hurricane" };
  return weather[String(source.state || "").toLowerCase()] || String(fallback || "");
};
export const setMenuVisibility = (element: HTMLElement, config: any) => {
  const menuId = String(config?.menu_id || "");
  if (!menuId) return;
  const apply = (selected = String((window as any).__echoShowActiveMenu || "")) => {
    element.style.display = !selected || selected === menuId ? "" : "none";
  };
  const previous = (element as any).__echoMenuListener;
  if (previous) window.removeEventListener("echo-show-menu-change", previous);
  const listener = (event: Event) => apply(String((event as CustomEvent).detail?.id || ""));
  (element as any).__echoMenuListener = listener;
  window.addEventListener("echo-show-menu-change", listener);
  apply();
};
