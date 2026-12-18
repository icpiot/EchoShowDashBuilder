import { echoCallDevices } from "../echo-call";
import { MENU_BAR_MAX_COLUMNS, MENU_BAR_MAX_ROWS, menuBarGrid, menuBarLayoutKey } from "../menu-bar-grid";
import type { EchoCameraAction, EchoMenuBarLayout, EchoMenuConfig, EchoMenuStatusConfig } from "../model/dashboard";
import type { EchoTarget, Hass, ManagedDashboard } from "./contracts";
import { MENU_ICON_CHOICES, entityOptionLabel, escapeHtml, toggleIconChoiceMarkup } from "./fields";
import { normaliseMenuToggles } from "./menu-model";

export function headerChoices(config: any, hass: Hass | undefined) {
  const menuToggles = normaliseMenuToggles(config.menu_toggles);
  const menuStatuses: EchoMenuStatusConfig[] = Array.isArray(config.menu_statuses) ? config.menu_statuses : [];
  const toggleEntities = Object.values(hass?.states || {}).filter((state: any) => /^(input_boolean|switch)\./.test(String(state.entity_id || ""))).sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const scripts = Object.values(hass?.states || {}).filter((state: any) => String(state.entity_id || "").startsWith("script.")).sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const automations = Object.values(hass?.states || {}).filter((state: any) => String(state.entity_id || "").startsWith("automation.")).sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  return { menuToggles, menuStatuses, toggleEntities, scripts, automations };
}

interface HeaderContext {
  config: any;
  hass: Hass | undefined;
  menuProfiles: EchoMenuConfig[];
  isTemperatureSensor: (state: any) => boolean;
  selectedTarget: string;
  activeTarget?: EchoTarget;
  managedDashboards: ManagedDashboard[];
  selectedProfileId: string;
  savingDraft: boolean;
}

export function headerModel(choices: ReturnType<typeof headerChoices>, context: HeaderContext) {
  const { menuToggles, menuStatuses, toggleEntities, scripts, automations } = choices;
  const {
    config, hass, menuProfiles, isTemperatureSensor, selectedTarget, activeTarget,
    managedDashboards, selectedProfileId, savingDraft,
  } = context;
  const toggleEditors = menuToggles.map((toggle) => {
    const kind = toggle.type === "automation" ? "automation" : "script";
    const actionTargets = kind === "automation" ? automations : scripts;
    const actionName = kind === "automation" ? "automation" : "script";
    const targetOptions = (selected: string, placeholder: string) => `<option value="">${placeholder}</option>${actionTargets.map((state: any) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === selected ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}`;
    const iconPlacement = toggle.icon_placement === "center" || toggle.icon_placement === "right" ? toggle.icon_placement : "left";
    return `<details class="toggle-config" data-toggle-card="${escapeHtml(toggle.id)}"><summary>${escapeHtml(toggle.label)} toggle</summary>
        <div class="row"><label>Button text <input type="text" data-toggle-label value="${escapeHtml(toggle.label)}"></label><label>Text when on <input type="text" data-toggle-on-label value="${escapeHtml(toggle.on_label)}" placeholder="Meeting mode on"></label><label>Text when off <input type="text" data-toggle-off-label value="${escapeHtml(toggle.off_label)}" placeholder="Meeting mode"></label></div>
        <div class="row"><label class="icon-field">Icon (optional)<span class="icon-control"><span class="icon-preview" data-toggle-icon-preview>${toggle.icon ? `<ha-icon icon="${escapeHtml(toggle.icon)}"></ha-icon>` : "No icon"}</span><input type="text" data-toggle-icon value="${escapeHtml(toggle.icon)}" placeholder="Leave blank for no icon"><details class="icon-picker"><summary>Choose icon</summary><input type="search" data-toggle-icon-search placeholder="Search all Material Design icons"><div class="icon-options">${MENU_ICON_CHOICES.map(([value, label]) => toggleIconChoiceMarkup(value, label)).join("")}</div><div class="icon-search-status hint"></div></details></span></label><label>Icon follows state (optional)<input type="text" data-toggle-icon-entity value="${escapeHtml(toggle.icon_entity || "")}" placeholder="weather.home"></label><label class="state-field">State entity <select data-toggle-state><option value="">Select a toggle/helper</option>${toggleEntities.map((state: any) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === toggle.state_entity ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}</select></label><label class="colour-field">On colour <input type="color" data-toggle-color value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(toggle.active_color || "") ? toggle.active_color : "#13cde5")}"></label><label>Subtitle (optional) <input type="text" data-toggle-subtitle value="${escapeHtml(toggle.subtitle)}" placeholder="Lights dimmed"></label></div>
        <div class="row"><label class="toggle-sync"><input type="checkbox" data-toggle-sync ${toggle.sync_state !== false ? "checked" : ""}> Update the state entity after the action</label></div>
        <div class="toggle-actions"><strong>Actions</strong><div class="row"><label>Button type <select data-toggle-type><option value="script" ${kind === "script" ? "selected" : ""}>Script toggle</option><option value="automation" ${kind === "automation" ? "selected" : ""}>Automation toggle</option></select></label><label>When turning on <select data-toggle-on-target>${targetOptions(toggle.on_target || "", `Select ${actionName}`)}</select></label><label>When turning off <select data-toggle-off-target>${targetOptions(toggle.off_target || "", `Select ${actionName}`)}</select></label></div><div class="row"><label class="toggle-sync"><input type="checkbox" data-toggle-confirm ${toggle.confirm ? "checked" : ""}> Confirm before changing</label><label class="toggle-sync"><input type="checkbox" data-toggle-long-press ${toggle.off_long_press ? "checked" : ""}> Hold 0.7s to turn off</label><label class="toggle-sync"><input type="checkbox" data-toggle-hide-unavailable ${toggle.hide_unavailable ? "checked" : ""}> Hide if the state entity is unavailable</label></div><div class="hint">Scripts run with <code>script.turn_on</code>; automations run with <code>automation.trigger</code>. The state entity controls the label and colour.</div></div>
        <button type="button" data-remove-toggle="${escapeHtml(toggle.id)}">Remove toggle</button>
      </details>`;
  }).join("");
  const statusEntities = Object.values(hass?.states || {})
    .filter((state: any) => String(state.entity_id || "").startsWith("sensor."))
    .sort((a: any, b: any) => String(a.attributes?.friendly_name || a.entity_id).localeCompare(String(b.attributes?.friendly_name || b.entity_id)));
  const statusTemperatureSensors = statusEntities.filter((state: any) => isTemperatureSensor(state));
  const statusGenericSensors = statusEntities.filter((state: any) => !isTemperatureSensor(state));
  const statusOptions = (status: EchoMenuStatusConfig, kind: "temperature" | "sensor") => {
    const current = status.entity ? hass?.states?.[status.entity] : undefined;
    const states = [...(kind === "temperature" ? statusTemperatureSensors : statusGenericSensors)];
    if (current && isTemperatureSensor(current) === (kind === "temperature") && !states.some((state: any) => state.entity_id === status.entity)) states.unshift(current);
    const placeholder = kind === "temperature" ? "Choose a temperature sensor" : "Choose a sensor";
    const missing = !current && status.entity ? `<option value="${escapeHtml(status.entity)}" selected>Unavailable sensor — ${escapeHtml(status.entity)}</option>` : "";
    return `${missing}<option value="">${placeholder}</option>${states.map((state: any) => `<option value="${escapeHtml(state.entity_id)}" ${state.entity_id === status.entity ? "selected" : ""}>${escapeHtml(entityOptionLabel(state))}</option>`).join("")}`;
  };
  const statusEditors = menuStatuses.map((status, index) => {
    const isTime = status.type === "time";
    const isCall = status.type === "call";
    const currentSensor = status.entity ? hass?.states?.[status.entity] : undefined;
    const sensorKind = currentSensor ? (isTemperatureSensor(currentSensor) ? "temperature" : "sensor") : status.sensor_kind || "sensor";
    const name = isTime ? "Time" : isCall ? "Call" : sensorKind === "temperature" ? "Temperature" : "Sensor value";
    const sourceControl = isTime
      ? `<label>Time display <select data-status-time-format><option value="12" ${status.time_format !== "24" ? "selected" : ""}>12-hour (Perth)</option><option value="24" ${status.time_format === "24" ? "selected" : ""}>24-hour (Perth)</option></select></label>`
      : isCall ? `<label>Call type <select data-status-call-type><option value="voice" selected>Voice</option><option value="video" disabled>Video (unavailable)</option></select></label><label>Echo to call <select data-status-call-device><option value="">Show available Echos</option>${echoCallDevices(hass?.services?.esphome).map((device) => `<option value="${escapeHtml(device.id)}">${escapeHtml(device.name)}</option>`).join("")}</select></label>` : `<label>Find ${sensorKind === "temperature" ? "temperature" : "sensor"} <input type="search" data-status-entity-search placeholder="Search name or entity ID"></label><label>${sensorKind === "temperature" ? "Temperature sensor" : "Sensor"} <select data-status-entity>${statusOptions(status, sensorKind)}</select></label>`;
    const iconPlaceholder = isTime ? "mdi:clock-outline" : isCall ? "mdi:phone" : sensorKind === "temperature" ? "mdi:thermometer" : "mdi:chart-line";
    const labelPlaceholder = isTime ? "Clock" : isCall ? "Call" : sensorKind === "temperature" ? "Outdoor" : "Sensor value";
    return `<details class="toggle-config" data-status-card="${escapeHtml(status.id)}" data-status-kind="${isTime ? "time" : sensorKind}"><summary>${escapeHtml(status.label ? `${status.label} · ${name}` : name)}</summary><div class="row"><label>Label <input type="text" data-status-label value="${escapeHtml(status.label || "")}" placeholder="${labelPlaceholder}"></label><label class="icon-field">Icon (optional)<span class="icon-control"><span class="icon-preview" data-status-icon-preview>${status.icon ? `<ha-icon icon="${escapeHtml(status.icon)}"></ha-icon>` : "No icon"}</span><input type="text" data-status-icon value="${escapeHtml(status.icon || "")}" placeholder="${iconPlaceholder}"></span></label><label>Icon follows state (optional)<input type="text" data-status-icon-entity value="${escapeHtml(status.icon_entity || "")}" placeholder="weather.home"></label></div><div class="row">${sourceControl}</div><div class="row"><label>Tap action <select data-status-action><option value="none" ${!status.action || status.action === "none" ? "selected" : ""}>No action</option><option value="navigate" ${status.action === "navigate" ? "selected" : ""}>Navigate</option><option value="service" ${status.action === "service" ? "selected" : ""}>Run service</option></select></label><label>Destination / service <input type="text" data-status-destination value="${escapeHtml(status.destination || status.service || "")}" placeholder="/dashboard-home or script.example"></label></div><button type="button" data-remove-status="${escapeHtml(status.id)}">Remove stat</button></details>`;
  }).join("");
  const menuBarLayout: EchoMenuBarLayout = config.menu_bar_layout || {};
  const menuBarItems = [
    ...menuStatuses.map((status) => ({ id: `status:${status.id}`, kind: "menu-stat", label: String(status.label || (status.type === "time" ? "Time" : status.sensor_kind === "temperature" || (status.entity ? isTemperatureSensor(hass?.states?.[status.entity]) : false) ? "Temperature" : "Sensor value")).replace(/\s*[—-]\s*$/, ""), icon: status.icon || (status.type === "time" ? "mdi:clock-outline" : "mdi:thermometer"), status: status.type === "call" ? undefined : status, width: 1, height: 1 })),
    ...menuProfiles.map((menu) => ({ id: `menu:${menu.id}`, kind: "menu-heading", label: menu.label, icon: menu.icon || "", iconPlacement: menu.icon_placement || "left", active: menu.id === menuProfiles.find((entry) => entry.action !== "navigate")?.id, activeColor: config.menu_bar_active_color || "#03a9f4", layout: menuBarLayout.item_layouts?.[`menu:${menu.id}`], width: 1, height: 1 })),
    ...menuToggles.flatMap((toggle) => {
      const state = hass?.states[toggle.state_entity]?.state;
      if (!toggle.state_entity.trim() || (toggle.hide_unavailable && (!state || state === "unavailable" || state === "unknown"))) return [];
      const active = ["on", "true", "home", "open", "active"].includes(String(state || "").toLowerCase());
      return [{ id: `toggle:${toggle.id}`, kind: "menu-toggle", label: (active ? toggle.on_label : toggle.off_label) || toggle.label, icon: toggle.icon || "", active, activeColor: toggle.active_color, width: 1, height: 1 }];
    }),
  ];
  const menuBarIds = menuBarItems.map(({ id }) => id);
  const { columns: menuBarColumns, rows: menuBarRows, positions: menuBarPositions } = menuBarGrid(menuBarIds, menuBarLayout);
  const currentMenuBarKey = menuBarLayoutKey({ menus: menuProfiles, menu_statuses: menuStatuses, menu_toggles: menuToggles, menu_bar_layout: menuBarLayout });
  const targetDashboardTitle = activeTarget?.dashboardToShow ? hass?.states?.[activeTarget.dashboardToShow]?.state : "";
  const targetDashboards = managedDashboards.filter((dashboard) => dashboard.target === selectedTarget);
  const selectedDashboardHasTitle = activeTarget?.attachMode === "entities" && targetDashboardTitle
    && !["automatic", "unknown", "unavailable"].includes(targetDashboardTitle.toLowerCase());
  const appliedMenuBarDashboard = selectedDashboardHasTitle
    ? targetDashboards.find((dashboard) => dashboard.title === targetDashboardTitle)
    : targetDashboards.find((dashboard) => dashboard.title === targetDashboardTitle) || targetDashboards[0];
  const menuBarTroubleshooting = (appliedKey?: string) => appliedKey && appliedKey !== currentMenuBarKey
    ? `<section class="menu-bar-troubleshooting"><div role="status"><strong>Menu bar changes are pending</strong><p>The dashboard assigned to ${escapeHtml(activeTarget?.label || "this Echo")} has a different menu bar layout. Apply this Dash from Deployment to update it.</p></div><button type="button" data-review-menu-bar-deployment>Review deployment</button></section>`
    : "";
  const outsideMenuBarRows = menuBarItems.filter((item) => menuBarPositions[item.id].row + menuBarPositions[item.id].height - 1 > menuBarRows);
  const menuBarFitMessage = outsideMenuBarRows.length && menuBarLayout.overflow !== "scroll"
    ? `Fixed height hides items outside the grid: ${outsideMenuBarRows.map((item) => item.label).join(", ")}. Increase rows or choose Scroll when full.`
    : outsideMenuBarRows.length
      ? `Items beyond the visible rows are available by scrolling: ${outsideMenuBarRows.map((item) => item.label).join(", ")}.`
      : "";
  const menuBarPreviewMarkup = `<section class="menu-preview-panel menu-bar-preview-panel" style="grid-column:1/-1"><div class="panel-heading"><div><span class="eyebrow">PREVIEW</span><h4>Menu bar</h4></div></div><div class="menu-bar-preview-tools"><label>Grid columns <select data-menu-bar-columns>${Array.from({length:MENU_BAR_MAX_COLUMNS},(_,i)=>i+1).map((n) => `<option value="${n}" ${menuBarColumns === n ? "selected" : ""}>${n} columns</option>`).join("")}</select></label><label>Grid rows <select data-menu-bar-rows>${Array.from({length:MENU_BAR_MAX_ROWS},(_,i)=>i+1).map((n) => `<option value="${n}" ${menuBarRows === n ? "selected" : ""}>${n} ${n === 1 ? "row" : "rows"}</option>`).join("")}</select></label><label>Overflow <select data-menu-bar-overflow><option value="fixed" ${menuBarLayout.overflow !== "scroll" ? "selected" : ""}>Fixed height</option><option value="scroll" ${menuBarLayout.overflow === "scroll" ? "selected" : ""}>Scroll when full</option></select></label><button type="button" data-preview-save-draft class="primary-action" ${selectedProfileId && !savingDraft ? "" : "disabled"}>Save Draft</button></div><div class="preview-save-feedback" data-preview-save-status role="status"></div><div data-menu-bar-deployment>${menuBarTroubleshooting(appliedMenuBarDashboard?.menuBarKey)}</div><div class="menu-bar-preview-frame"><echo-menu-canvas id="menu-bar-layout-canvas"></echo-menu-canvas></div>${menuBarFitMessage ? `<div class="hint menu-bar-overflow-note" role="status">${escapeHtml(menuBarFitMessage)}</div>` : ""}<p class="hint menu-bar-preview-help">Drag a corner or use its arrow keys to resize. Drag one menu button onto another in the same row to swap them.</p></section>`;
  return {
    menuToggles, menuStatuses, toggleEditors, statusEditors, menuBarPreviewMarkup,
    menuBarLayout, menuBarItems, menuBarIds, menuBarColumns, menuBarRows, menuBarPositions,
    appliedMenuBarDashboard, menuBarTroubleshooting,
  };
}

export function headerMarkup(model: ReturnType<typeof headerModel>, actionLibrary: EchoCameraAction[]) {
  const { menuToggles, menuStatuses, statusEditors, toggleEditors, menuBarPreviewMarkup } = model;
  return `<div class="section" id="menu-controls"><h3>Menu Bar</h3><div class="hint">Arrange the menu buttons, live stats, and toggles shown across this Dash.</div><div class="menu-toggles menu-bar-stats"><h4>Menu-bar stats (${menuStatuses.length})</h4><div class="hint">Add a clock, choose from temperature sensors, or choose another sensor. Temperature sensors are left out of the general sensor list.</div>${statusEditors}<div class="row"><button id="add-menu-time" type="button">Add time</button><button id="add-menu-temperature" type="button">Add temperature</button><button id="add-menu-sensor" type="button">Add sensor value</button></div></div><div class="menu-toggles"><h4>Menu-bar toggles (${menuToggles.length})</h4><div class="hint">Add stateful controls such as Meeting mode. Their colour and text follow the chosen helper or switch, and you can run separate actions when turning on and off.</div>${toggleEditors}<button id="add-menu-toggle" type="button">Add toggle</button></div><div class="menu-toggles action-library"><h4>Actions Library (${actionLibrary.length})</h4><div class="hint">Create reusable TECHO5 camera buttons once, then assign and order them per camera in Camera settings.</div>${actionLibrary.map((action) => `<div class="action-library-item" data-action-library-item="${escapeHtml(action.id)}"><div class="row"><label>Label <input type="text" data-action-label value="${escapeHtml(action.label)}"></label><label>Service <input type="text" data-action-service value="${escapeHtml(action.service)}" placeholder="light.toggle"></label><label>Target entity <input type="text" data-action-target value="${escapeHtml(action.target_entity || "")}" placeholder="light.porch"></label><label>Icon <input type="text" data-action-icon value="${escapeHtml(action.icon || "")}" placeholder="mdi:lightbulb"></label></div><button type="button" data-action-remove="${escapeHtml(action.id)}">Remove</button></div>`).join("")}<button id="add-camera-action" type="button">Add reusable action</button></div>${menuBarPreviewMarkup}</div>`;
}
