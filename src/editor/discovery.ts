import { listAvailableCameras } from "../camera-feeds";
import { menuBarLayoutKey } from "../menu-bar-grid";
import type { DashboardDestination, EchoTarget, Hass, ManagedDashboard } from "./contracts";
import { getMenuProfiles } from "./menu-model";

type CallWS = NonNullable<Hass["callWS"]>;

// Complete in the final WS continuation so concurrent loads redraw in their original order.
type Complete<T> = (result: { ok: true; value: T } | { ok: false; error: unknown }) => void;

export async function scanManaged(callWS: CallWS, complete: Complete<ManagedDashboard[]>) {
  let result: Parameters<typeof complete>[0];
  try {
    const dashboards = await callWS({ type: "lovelace/dashboards/list" });
    const storageDashboards = (Array.isArray(dashboards) ? dashboards : []).filter((dashboard: any) => dashboard.mode === "storage" && dashboard.id && dashboard.url_path);
    const managed = await Promise.all(storageDashboards.map(async (dashboard: any) => {
      try {
        const saved = await callWS({ type: "lovelace/config", url_path: dashboard.url_path });
        const strategy = saved?.strategy;
        if (strategy?.type === "custom:echo-show" && strategy.echo_managed === true) {
          if (dashboard.show_in_sidebar !== false) await callWS({ type: "lovelace/dashboards/update", dashboard_id: dashboard.id, title: dashboard.title || dashboard.url_path, icon: dashboard.icon || null, show_in_sidebar: false, require_admin: dashboard.require_admin === true });
          return { id: String(dashboard.id), title: String(dashboard.title || dashboard.url_path), url_path: String(dashboard.url_path), target: String(strategy.echo_target || ""), menuBarKey: menuBarLayoutKey(strategy) };
        }
        return null;
      } catch { return null; }
    }));
    result = { ok: true, value: managed.filter((dashboard) => dashboard !== null) };
  } catch (error) {
    result = { ok: false, error };
  }
  complete(result);
}

export async function listDestinations(
  callWS: CallWS,
  publishStandard: (items: Array<{ title: string; url_path: string }>) => void,
  complete: Complete<DashboardDestination[]>,
) {
  let result: Parameters<typeof complete>[0];
  try {
    const dashboards = await callWS({ type: "lovelace/dashboards/list" });
    const listed = Array.isArray(dashboards) ? dashboards : [];
    const standard = [{ title: "Overview", url_path: "lovelace" }, ...listed
      .filter((dashboard: any) => dashboard?.url_path && String(dashboard.url_path) !== "echo-show-dash-builder")
      .map((dashboard: any) => ({ title: String(dashboard.title || dashboard.url_path), url_path: String(dashboard.url_path) }))]
      .filter((dashboard, index, array) => array.findIndex((item) => item.title === dashboard.title) === index)
      .sort((a, b) => a.title.localeCompare(b.title));
    publishStandard(standard);
    const destinations: DashboardDestination[] = [{ path: "/lovelace/0", label: "Overview — /lovelace/0" }];
    for (const dashboard of listed) {
      const urlPath = String(dashboard?.url_path || "").trim();
      if (!urlPath) continue;
      const title = String(dashboard?.title || urlPath);
      try {
        const config = await callWS({ type: "lovelace/config", url_path: urlPath });
        const views = Array.isArray(config?.views) ? config.views : [];
        if (views.length) {
          views.forEach((view: any, index: number) => {
            const viewPath = String(view?.path || index);
            destinations.push({ path: `/${urlPath}/${viewPath}`, label: `${title} — ${String(view?.title || viewPath)} — /${urlPath}/${viewPath}` });
          });
        } else {
          destinations.push({ path: `/${urlPath}/0`, label: `${title} — /${urlPath}/0` });
        }
      } catch {
        destinations.push({ path: `/${urlPath}/0`, label: `${title} — /${urlPath}/0` });
      }
    }
    result = { ok: true, value: Array.from(new Map(destinations.map((item) => [item.path, item])).values())
      .sort((a, b) => a.label.localeCompare(b.label)) };
  } catch (error) {
    result = { ok: false, error };
  }
  complete(result);
}

export async function listAreas(
  callWS: CallWS,
  complete: Complete<{ areas: Array<{ area_id: string; name: string }>; entityAreas: Record<string, string>; echoPrefixes: Record<string, string> }>,
) {
  let result: Parameters<typeof complete>[0];
  try {
    const [areas, entities, devices] = await Promise.all([
      callWS({ type: "config/area_registry/list" }),
      callWS({ type: "config/entity_registry/list" }),
      callWS({ type: "config/device_registry/list" }),
    ]);
    const areasByName = (Array.isArray(areas) ? areas : [])
      .filter((area: any) => area?.area_id)
      .map((area: any) => ({ area_id: String(area.area_id), name: String(area.name || area.area_id) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const deviceNames = new Map<string, string>();
    const echoPrefixes: Record<string, string> = {};
    const deviceAreas = new Map<string, string>();
    for (const device of Array.isArray(devices) ? devices : []) {
      // ESPHome registers actions under the original device name, even after a HA rename.
      if (device?.id && device.name) deviceNames.set(device.id, device.name);
      if (device?.id && device?.area_id) deviceAreas.set(String(device.id), String(device.area_id));
    }
    const entityAreas: Record<string, string> = {};
    for (const entity of Array.isArray(entities) ? entities : []) {
      if (!entity?.entity_id) continue;
      const name = deviceNames.get(entity.device_id);
      if (name && entity.entity_id.endsWith("_dashboard_to_show")) {
        echoPrefixes[entity.entity_id] = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      }
      const areaId = entity.area_id || (entity.device_id ? deviceAreas.get(String(entity.device_id)) : "");
      if (areaId) entityAreas[String(entity.entity_id)] = String(areaId);
    }
    result = { ok: true, value: { areas: areasByName, entityAreas, echoPrefixes } };
  } catch (error) {
    result = { ok: false, error };
  }
  complete(result);
}

export function targets(hass?: Hass, echoPrefixes: Record<string, string> = {}): EchoTarget[] {
  const states = hass?.states || {};
  const esphomeServices = hass?.services?.esphome || {};
  const dashboardEntities = Object.keys(states).filter((entity) => entity.startsWith("select.") && entity.endsWith("_dashboard_to_show"));
  return dashboardEntities.map((dashboardToShow) => {
    const key = dashboardToShow.slice("select.".length, -"_dashboard_to_show".length);
    const dashboard = `select.${key}_dashboard`;
    const idle = `switch.${key}_dashboard_when_idle`;
    const friendly = String(states[dashboardToShow]?.attributes?.friendly_name || key.replace(/_/g, " "));
    const hasPathAndShow = (prefix: string) => Boolean(esphomeServices[`${prefix}_dashboard_path`] && esphomeServices[`${prefix}_dashboard_show`]);
    const aliases = Object.keys(esphomeServices)
      .filter((name) => name.endsWith("_dashboard_path"))
      .map((name) => name.slice(0, -"_dashboard_path".length))
      .filter((prefix) => key.endsWith(`_${prefix}`) && hasPathAndShow(prefix));
    const registered = echoPrefixes[dashboardToShow];
    const actionPrefix = registered || (hasPathAndShow(key) ? key : aliases.length === 1 ? aliases[0] : key);
    const hasServices = hasPathAndShow(actionPrefix);
    const hasServerService = hasServices && Boolean(esphomeServices[`${actionPrefix}_dashboard_server`]);
    const hasDashboardEntities = Boolean(states[dashboard] && states[dashboardToShow] && Array.isArray(states[dashboardToShow]?.attributes?.options));
    // TECHO5 does not expose these optional presentation controls reliably
    // across devices. Do not render unavailable/dead inputs in Deployment.
    return { key, actionPrefix, label: friendly.replace(/ dashboard to show$/i, ""), dashboard, dashboardToShow, idle, canAttach: hasServices || hasDashboardEntities, attachMode: (hasServices ? "service" : "entities") as "service" | "entities", hasServices, hasServerService, presentationControls: [] };
  }).filter((target) => states[target.dashboard] || states[target.dashboardToShow]);
}

export function editorEntities(hass: Hass | undefined, config: any) {
  const cameras = hass ? listAvailableCameras(hass) : [];
  const lights = Object.values(hass?.states || {}).filter((state: any) => String(state.entity_id).startsWith("light.")).sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const isTemperatureSensor = (state: any) => {
    if (!state || !String(state.entity_id || "").startsWith("sensor.")) return false;
    if (state.attributes?.device_class === "temperature") return true;
    const unit = String(state.attributes?.unit_of_measurement || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (/^(?:°\s*)?(?:c|f|k)$/.test(unit) || /^(?:degrees?\s+)?(?:celsius|fahrenheit|kelvin)$/.test(unit)) return true;
    const names = [state.entity_id, state.attributes?.friendly_name, state.attributes?.name, ...(Array.isArray(state.attributes?.aliases) ? state.attributes.aliases : [])];
    return names.some((value) => /(^|[\s_.-])temp(?:erature)?($|[\s_.-])/i.test(String(value || "").replace(/_/g, " ")));
  };
  const temperatures = Object.values(hass?.states || {}).filter((state: any) => {
    const entity = String(state.entity_id || "");
    return entity.startsWith("sensor.") && isTemperatureSensor(state);
  }).sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const menuProfiles = getMenuProfiles(config, cameras, lights, temperatures);
  const availableCameraIds = new Set(cameras.map((camera) => camera.entityId));
  const staleCameraRefs = [...new Set(menuProfiles.flatMap((menu: any) => (menu.cameras || []).filter((entity: string) => !availableCameraIds.has(entity))))];
  return { cameras, lights, temperatures, menuProfiles, isTemperatureSensor, staleCameraRefs };
}
