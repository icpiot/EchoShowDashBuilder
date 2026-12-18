import { tileRowSpan } from "../grid-size";
import { MENU_BAR_MAX_COLUMNS, MENU_BAR_MAX_ROWS, menuBarGrid } from "../menu-bar-grid";
import type { EchoMenuBarLayout, EchoMenuConfig, EchoMenuStatusConfig } from "../model/dashboard";
import type { Hass } from "./contracts";
import { MENU_ICON_CHOICES, escapeHtml, iconChoiceMarkup, iconStateOptions } from "./fields";
import type { headerModel } from "./header-view";
import { normaliseMenuToggles } from "./menu-model";
import type { bindProfileActions } from "./profiles";

interface HeaderControls {
  getCurrentConfig: () => any;
  getHass: () => Hass | undefined;
  emit: (patch: Record<string, unknown>, rerender: boolean) => void;
}

export function bindHeaderCanvas(
  root: ShadowRoot, header: ReturnType<typeof headerModel>, menuProfiles: EchoMenuConfig[],
  { getCurrentConfig, getHass, emit }: HeaderControls,
  iconStateEntities: readonly any[], getRoot: () => ShadowRoot | null, loadIcons: () => Promise<string[]>,
  openBuilderDialog: ReturnType<typeof bindProfileActions>,
) {
  const {
    menuToggles, menuStatuses, menuBarLayout, menuBarItems, menuBarIds,
    menuBarColumns, menuBarRows, menuBarPositions,
  } = header;
  const menuBarCanvas = root.querySelector<HTMLElement & { setConfig?: (config: unknown) => void; hass?: unknown }>("#menu-bar-layout-canvas");
  if (menuBarCanvas?.setConfig) {
    menuBarCanvas.setConfig({
      items: menuBarItems.map((item) => ({ ...item, layout: { ...menuBarPositions[item.id], ...((item as any).layout || {}) } })),
      columns: menuBarColumns, rows: menuBarRows, layout_mode: "manual",
      content_overflow: menuBarLayout.overflow === "scroll" ? "scroll" : "fit",
      builder_controls: true, header_grid: true, cell_height: 46, max_item_height: MENU_BAR_MAX_ROWS, gap: 4,
    });
    menuBarCanvas.hass = getHass();
    menuBarCanvas.addEventListener("echo-builder-canvas-place", (event) => {
      const { positions = {} } = (event as CustomEvent).detail || {};
      const current = getCurrentConfig().menu_bar_layout || {};
      const item_layouts = { ...(current.item_layouts || {}) };
      for (const [id, position] of Object.entries(positions as Record<string, { row: number; column: number; width: number; height: number }>)) item_layouts[id] = { ...(item_layouts[id] || {}), ...position };
      emit({ menu_bar_layout: { ...current, item_layouts } }, true);
    });
    menuBarCanvas.addEventListener("echo-builder-canvas-resize", (event) => {
      const { id = "", width = 1, height = 1 } = (event as CustomEvent).detail || {};
      if (!id) return;
      const current = getCurrentConfig().menu_bar_layout || {};
      const focused = menuBarCanvas.shadowRoot?.activeElement?.classList.contains("canvas-resize-handle");
      const proposed = { ...current, item_layouts: { ...current.item_layouts, [id]: { ...menuBarPositions[id], width, height } } };
      const { positions } = menuBarGrid(menuBarIds, proposed, id);
      emit({ menu_bar_layout: { ...current, item_layouts: { ...current.item_layouts, ...positions } } }, true);
      if (focused) getRoot()?.querySelector("#menu-bar-layout-canvas")?.shadowRoot
        ?.querySelector<HTMLElement>(`[data-canvas-item="${CSS.escape(id)}"] .canvas-resize-handle`)?.focus({ preventScroll: true });
    });
    menuBarCanvas.addEventListener("echo-builder-canvas-settings", (event) => {
      const { id = "", kind = "" } = (event as CustomEvent).detail || {};
      if (!id) return;
      const openMenuBarItemModal = (itemId: string, itemKind: string) => {
        root.querySelector('.menu-bar-item-settings-modal')?.remove();
        const currentConfig = getCurrentConfig();
        const modal = document.createElement('div');
        modal.className = 'camera-settings-modal menu-bar-item-settings-modal';
        modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
        const removeLabel = itemKind === 'menu-heading' ? 'Remove menu button' : itemKind === 'menu-toggle' ? 'Remove toggle' : 'Remove stat';
        const itemLabel = itemKind === 'menu-heading'
          ? (menuProfiles.find((entry) => `menu:${entry.id}` === itemId)?.label || 'Menu button')
          : itemKind === 'menu-toggle'
            ? (menuToggles.find((entry) => `toggle:${entry.id}` === itemId)?.label || 'Toggle')
            : (menuStatuses.find((entry) => `status:${entry.id}` === itemId)?.label || 'Menu-bar stat');
        const detailsSelector = itemKind === 'menu-heading'
          ? `[data-menu-card="${CSS.escape(itemId.replace(/^menu:/, ""))}"]`
          : itemKind === 'menu-toggle'
            ? `[data-toggle-card="${CSS.escape(itemId.replace(/^toggle:/, ""))}"]`
            : `[data-status-card="${CSS.escape(itemId.replace(/^status:/, ""))}"]`;
        const detail = root.querySelector<HTMLElement>(detailsSelector);
        const summaryText = detail?.querySelector('summary')?.textContent?.trim() || itemLabel;
        const layout = currentConfig.menu_bar_layout?.item_layouts?.[itemId] || {};
        const sourceItem: any = itemKind === 'menu-heading' ? menuProfiles.find((entry) => `menu:${entry.id}` === itemId) : itemKind === 'menu-toggle' ? menuToggles.find((entry) => `toggle:${entry.id}` === itemId) : menuStatuses.find((entry) => `status:${entry.id}` === itemId);
        const alignment = sourceItem?.icon_placement || layout.alignment || "left";
        const fontSize = Number(layout.font_size) || 18;
        const color = /^#[0-9a-f]{6}$/i.test(String(layout.color || "")) ? layout.color : "#f5f7fa";
        const iconValue = String(sourceItem?.icon || "");
        const iconEntity = String(sourceItem?.icon_entity || "");
        const activeColor = String(layout.active_color || "");
        const activeColorMode = /^#[0-9a-f]{6}$/i.test(activeColor) ? "custom" : "default";
        modal.innerHTML = `<section class="camera-settings-dialog"><header><div><span class="eyebrow">MENU BAR ITEM</span><h3>${escapeHtml(summaryText)}</h3></div><button type="button" class="camera-settings-close" aria-label="Close settings">×</button></header><div class="row menu-bar-item-fields"><label>Label <input type="text" data-menu-bar-field="label" value="${escapeHtml(sourceItem?.label || itemLabel)}"></label><label class="icon-field">Icon <span class="icon-control"><span class="icon-preview" data-menu-bar-icon-preview>${iconValue ? `<ha-icon icon="${escapeHtml(iconValue)}"></ha-icon>` : "No icon"}</span><input type="text" data-menu-bar-field="icon" value="${escapeHtml(iconValue)}" placeholder="mdi:view-dashboard"><details class="icon-picker"><summary>Choose icon</summary><label>Icon follows state (optional)<input type="text" list="menu-bar-icon-state-entities" data-menu-bar-field="icon_entity" value="${escapeHtml(iconEntity)}" placeholder="Search by name or entity ID"></label><input type="search" data-menu-bar-icon-search placeholder="Search all Material Design icons"><div class="icon-options">${MENU_ICON_CHOICES.map(([value, label]) => iconChoiceMarkup(value, label)).join("")}</div><div class="icon-search-status hint"></div></details></span></label><label>Alignment <select data-menu-bar-field="alignment"><option value="left" ${alignment === "left" ? "selected" : ""}>Left</option><option value="center" ${alignment === "center" ? "selected" : ""}>Centre</option><option value="right" ${alignment === "right" ? "selected" : ""}>Right</option></select></label><label>Font size <select data-menu-bar-field="font_size"><option value="14" ${fontSize === 14 ? "selected" : ""}>14 px</option><option value="16" ${fontSize === 16 ? "selected" : ""}>16 px</option><option value="18" ${fontSize === 18 ? "selected" : ""}>18 px</option><option value="20" ${fontSize === 20 ? "selected" : ""}>20 px</option><option value="22" ${fontSize === 22 ? "selected" : ""}>22 px</option></select></label><label>Text colour <input type="color" data-menu-bar-field="color" value="${color}"></label><label>Active colour <select data-menu-bar-field="active_color_mode"><option value="default" ${activeColorMode === "default" ? "selected" : ""}>Default from System Setup</option><option value="custom" ${activeColorMode === "custom" ? "selected" : ""}>Select colour</option></select><input type="color" data-menu-bar-field="active_color" value="${/^#[0-9a-f]{6}$/i.test(activeColor) ? activeColor : "#03a9f4"}" ${activeColorMode === "default" ? "disabled hidden" : ""}></label></div><div class="row"><button type="button" class="danger-action" data-remove-menu-bar-item>${removeLabel}</button></div>${iconStateOptions("menu-bar-icon-state-entities", iconStateEntities)}</section>`;
        root.append(modal);
        const dialog = modal.querySelector<HTMLElement>('.camera-settings-dialog');
        const placeholder = detail && itemKind !== 'menu-heading' ? document.createComment('menu-bar-item-settings-placeholder') : null;
        if (detail && placeholder && dialog) { detail.parentNode?.insertBefore(placeholder, detail); dialog.append(detail); detail.setAttribute('open', ''); }
        const close = () => { if (detail && placeholder) { placeholder.parentNode?.insertBefore(detail, placeholder.nextSibling); placeholder.remove(); } modal.remove(); };
        modal.querySelector('.camera-settings-close')?.addEventListener('click', close);
        modal.addEventListener('click', (click) => { if (click.target === modal) close(); });
        const updateMenuBarIconPreview = (icon: string) => {
          const preview = modal.querySelector<HTMLElement>("[data-menu-bar-icon-preview]");
          if (preview) preview.innerHTML = icon ? `<ha-icon icon="${escapeHtml(icon)}"></ha-icon>` : "No icon";
        };
        const commitMenuBarIcon = (icon: string) => {
          const input = modal.querySelector<HTMLInputElement>('[data-menu-bar-field="icon"]');
          if (input) input.value = icon;
          updateMenuBarIconPreview(icon);
          const layoutCurrent = getCurrentConfig().menu_bar_layout || {};
          if (itemKind === 'menu-heading') {
            const menuId = itemId.replace(/^menu:/, '');
            emit({ menus: getCurrentConfig().menus.map((entry: any) => entry.id === menuId ? { ...entry, icon } : entry) }, true);
          } else if (itemKind === 'menu-toggle') {
            const toggleId = itemId.replace(/^toggle:/, '');
            emit({ menu_toggles: (getCurrentConfig().menu_toggles || []).map((entry: any) => entry.id === toggleId ? { ...entry, icon } : entry) }, true);
          } else {
            const statusId = itemId.replace(/^status:/, '');
            emit({ menu_statuses: (getCurrentConfig().menu_statuses || []).map((entry: any) => entry.id === statusId ? { ...entry, icon } : entry) }, true);
          }
          emit({ menu_bar_layout: { ...layoutCurrent, item_layouts: { ...(layoutCurrent.item_layouts || {}), [itemId]: { ...(layoutCurrent.item_layouts?.[itemId] || {}), icon } } } }, true);
        };
        modal.querySelector<HTMLInputElement>('[data-menu-bar-field="icon"]')?.addEventListener('input', (event) => updateMenuBarIconPreview((event.target as HTMLInputElement).value.trim()));
        modal.querySelector<HTMLElement>(".icon-picker")?.addEventListener("click", (event) => {
          const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-menu-icon-choice]");
          if (!button) return;
          commitMenuBarIcon(button.dataset.menuIconChoice || "");
          modal.querySelector<HTMLDetailsElement>(".icon-picker")?.removeAttribute("open");
        });
        modal.querySelector<HTMLInputElement>("[data-menu-bar-icon-search]")?.addEventListener("input", async (event) => {
          const input = event.target as HTMLInputElement;
          const picker = input.closest<HTMLElement>(".icon-picker");
          const options = picker?.querySelector<HTMLElement>(".icon-options");
          const status = picker?.querySelector<HTMLElement>(".icon-search-status");
          if (!options || !status) return;
          const query = input.value.trim().toLowerCase();
          const names = await loadIcons();
          if (input.value.trim().toLowerCase() !== query) return;
          const matches = (query ? names.filter((name) => name.includes(query)) : MENU_ICON_CHOICES.map(([value]) => value)).slice(0, 48);
          options.innerHTML = matches.map((name) => iconChoiceMarkup(name, name.slice(4))).join("");
          status.textContent = query ? `${matches.length} matching icons shown.` : "";
          options.querySelectorAll<HTMLButtonElement>("[data-menu-icon-choice]").forEach((button) => button.addEventListener("click", () => {
            commitMenuBarIcon(button.dataset.menuIconChoice || "");
            picker?.removeAttribute("open");
          }));
        });
        modal.querySelectorAll<HTMLElement>('[data-menu-bar-field]').forEach((field) => field.addEventListener('change', (event) => {
          const key = field.dataset.menuBarField || ""; const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
          if (itemKind === 'menu-heading') {
            const menuId = itemId.replace(/^menu:/, ''); const menus = getCurrentConfig().menus.map((entry: any) => entry.id === menuId ? { ...entry, ...(key === "label" ? { label: value } : key === "icon" ? { icon: value } : key === "alignment" ? { icon_placement: value } : {}) } : entry); emit({ menus }, true);
          } else if (itemKind === 'menu-toggle') {
            const id = itemId.replace(/^toggle:/, ''); const menu_toggles = (getCurrentConfig().menu_toggles || []).map((entry: any) => entry.id === id ? { ...entry, ...(key === "label" ? { label: value } : key === "icon" ? { icon: value } : key === "alignment" ? { icon_placement: value } : {}) } : entry); emit({ menu_toggles }, true);
          } else {
            const id = itemId.replace(/^status:/, ''); const menu_statuses = (getCurrentConfig().menu_statuses || []).map((entry: any) => entry.id === id ? { ...entry, ...(key === "label" ? { label: value } : key === "icon" ? { icon: value } : key === "alignment" ? { alignment: value } : {}) } : entry); emit({ menu_statuses }, true);
          }
          if (key === "icon_entity") {
            const updateIconEntity = (entry: any) => ({ ...entry, icon_entity: value });
            if (itemKind === 'menu-heading') { const id = itemId.replace(/^menu:/, ''); emit({ menus: getCurrentConfig().menus.map((entry: any) => entry.id === id ? updateIconEntity(entry) : entry) }, true); }
            else if (itemKind === 'menu-toggle') { const id = itemId.replace(/^toggle:/, ''); emit({ menu_toggles: (getCurrentConfig().menu_toggles || []).map((entry: any) => entry.id === id ? updateIconEntity(entry) : entry) }, true); }
            else { const id = itemId.replace(/^status:/, ''); emit({ menu_statuses: (getCurrentConfig().menu_statuses || []).map((entry: any) => entry.id === id ? updateIconEntity(entry) : entry) }, true); }
          }
          if (key === "active_color_mode" || key === "active_color") {
            const layoutCurrent = getCurrentConfig().menu_bar_layout || {};
            const item_layouts = { ...(layoutCurrent.item_layouts || {}), [itemId]: { ...(layoutCurrent.item_layouts?.[itemId] || {}), active_color: key === "active_color_mode" && value === "default" ? "" : key === "active_color" ? value : layoutCurrent.item_layouts?.[itemId]?.active_color || "" } };
            emit({ menu_bar_layout: { ...layoutCurrent, item_layouts } }, true);
            if (key === "active_color_mode") { const input = modal.querySelector<HTMLInputElement>('[data-menu-bar-field="active_color"]'); if (input) input.disabled = value !== "custom"; }
          }
          if (["font_size", "color", "alignment"].includes(key)) { const layoutCurrent = getCurrentConfig().menu_bar_layout || {}; const item_layouts = { ...(layoutCurrent.item_layouts || {}), [itemId]: { ...(layoutCurrent.item_layouts?.[itemId] || {}), ...(key === "font_size" ? { font_size: Number(value) } : key === "color" ? { color: value } : { alignment: value }) } }; emit({ menu_bar_layout: { ...layoutCurrent, item_layouts } }, true); }
        }));
        modal.querySelector('[data-remove-menu-bar-item]')?.addEventListener('click', async () => {
          if (await openBuilderDialog({ title: `Remove “${itemLabel}” from the menu bar?`, message: 'This removes the item from this Dash configuration. It does not delete the underlying menu or sensor.', kind: 'confirm', confirmLabel: 'Remove item' }) !== true) return;
          const next = itemKind === 'menu-heading'
            ? { menus: currentConfig.menus.filter((entry: any) => `menu:${entry.id}` !== itemId) }
            : itemKind === 'menu-toggle'
              ? { menu_toggles: (currentConfig.menu_toggles || []).filter((entry: any) => `toggle:${entry.id}` !== itemId) }
              : { menu_statuses: (currentConfig.menu_statuses || []).filter((entry: any) => `status:${entry.id}` !== itemId) };
          close(); emit(next, true);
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
  root.querySelectorAll<HTMLSelectElement>("[data-menu-bar-columns]").forEach((select) => select.querySelectorAll<HTMLOptionElement>("option").forEach((option) => {
    const value = Number(option.value);
    if (Number.isFinite(value) && value > 0) option.textContent = `${value} ${value === 1 ? "column" : "columns"}`;
  }));
  root.querySelectorAll<HTMLSelectElement>("[data-menu-bar-columns], [data-menu-bar-rows], [data-menu-bar-overflow]").forEach((select) => select.addEventListener("change", () => {
    const current = getCurrentConfig().menu_bar_layout || {};
    const next: EchoMenuBarLayout = { ...current };
    if (select.matches("[data-menu-bar-columns]")) next.columns = Math.max(1, Math.min(MENU_BAR_MAX_COLUMNS, Number(select.value) || 1));
    if (select.matches("[data-menu-bar-rows]")) next.rows = tileRowSpan(select.value, MENU_BAR_MAX_ROWS);
    if (select.matches("[data-menu-bar-overflow]")) next.overflow = select.value === "scroll" ? "scroll" : "fixed";
    emit({ menu_bar_layout: next }, true);
  }));
}

export function mountHeaderDefaults(root: ShadowRoot, config: any, { emit }: HeaderControls) {
  const systemSetup = root.querySelector<HTMLElement>("#system-setup");
  if (systemSetup && !systemSetup.querySelector("[data-menu-bar-active-color]")) {
    const defaults = document.createElement("div");
    defaults.className = "system-setup-card menu-bar-defaults";
    defaults.innerHTML = `<h4>Menu bar defaults</h4><div class="row"><label>Active menu button colour <input type="color" data-menu-bar-active-color value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(config.menu_bar_active_color || "") ? config.menu_bar_active_color : "#03a9f4")}"></label></div><p class="hint">Used when the current menu is highlighted in the menu bar. Individual item styling is available from each menu-bar item’s cog.</p>`;
    systemSetup.insertBefore(defaults, systemSetup.firstElementChild?.nextElementSibling || null);
    defaults.querySelector<HTMLInputElement>("[data-menu-bar-active-color]")?.addEventListener("change", (event) => {
      emit({ menu_bar_active_color: (event.target as HTMLInputElement).value }, true);
    });
  }
}

export function bindStatusControls(root: ShadowRoot, { getCurrentConfig, getHass, emit }: HeaderControls) {
  const readMenuToggles = () => normaliseMenuToggles(getCurrentConfig().menu_toggles);
  const readMenuStatuses = () => getCurrentConfig().menu_statuses || [];
  const nextStatusId = (statuses: EchoMenuStatusConfig[], preferred: string) => {
    if (!statuses.some((status) => status.id === preferred)) return preferred;
    let index = statuses.length + 1;
    while (statuses.some((status) => status.id === `status-${index}`)) index += 1;
    return `status-${index}`;
  };
  const sensorButton = root.querySelector<HTMLButtonElement>("#add-menu-sensor");
  if (sensorButton && !root.querySelector("#add-menu-call")) {
    const callButton = document.createElement("button");
    callButton.id = "add-menu-call";
    callButton.type = "button";
    callButton.textContent = "Add call";
    sensorButton.insertAdjacentElement("afterend", callButton);
  }
  root.querySelector<HTMLButtonElement>("#add-menu-time")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-time"), label: "", icon: "mdi:clock-outline", type: "time", time_format: "12", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelector<HTMLButtonElement>("#add-menu-temperature")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-temperature"), label: "", icon: "mdi:thermometer", type: "entity", sensor_kind: "temperature", entity: "", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelector<HTMLButtonElement>("#add-menu-sensor")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-sensor"), label: "", icon: "", type: "entity", sensor_kind: "sensor", entity: "", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelector<HTMLButtonElement>("#add-menu-call")?.addEventListener("click", () => {
    const next = readMenuStatuses();
    next.push({ id: nextStatusId(next, "status-call"), label: "Call", icon: "mdi:phone", type: "call", call_type: "voice", action: "none" });
    emit({ menu_statuses: next }, true);
  });
  root.querySelectorAll<HTMLButtonElement>("[data-remove-status]").forEach((button) => button.addEventListener("click", () => emit({ menu_statuses: readMenuStatuses().filter((status: any) => status.id !== button.dataset.removeStatus) }, true)));
  root.querySelectorAll<HTMLInputElement>("[data-status-label], [data-status-icon], [data-status-icon-entity], [data-status-destination]").forEach((input) => input.addEventListener("change", () => emit({ menu_statuses: readMenuStatuses() }, true)));
  const filterStatusSensors = (card: HTMLElement | null) => {
    const select = card?.querySelector<HTMLSelectElement>("[data-status-entity]");
    const search = card?.querySelector<HTMLInputElement>("[data-status-entity-search]")?.value.trim().toLowerCase() || "";
    select?.querySelectorAll<HTMLOptionElement>("option").forEach((option, index) => {
      const matchesText = !search || option.text.toLowerCase().includes(search);
      option.hidden = index > 0 && !matchesText;
    });
  };
  root.querySelectorAll<HTMLInputElement>("[data-status-entity-search]").forEach((input) => input.addEventListener("input", () => filterStatusSensors(input.closest<HTMLElement>("[data-status-card]"))));
  root.querySelectorAll<HTMLSelectElement>("[data-status-time-format], [data-status-action]").forEach((input) => input.addEventListener("change", () => emit({ menu_statuses: readMenuStatuses() }, true)));
  root.querySelectorAll<HTMLSelectElement>("[data-status-entity]").forEach((input) => input.addEventListener("change", () => {
    const card = input.closest<HTMLElement>("[data-status-card]");
    const label = card?.querySelector<HTMLInputElement>("[data-status-label]");
    const selected = input.value ? getHass()?.states?.[input.value] : undefined;
    if (label && !label.value.trim() && selected) label.value = String(selected.attributes?.friendly_name || selected.entity_id || "");
    emit({ menu_statuses: readMenuStatuses() }, true);
  }));
  root.querySelector<HTMLButtonElement>("#add-menu-toggle")?.addEventListener("click", () => {
    const next = readMenuToggles();
    let index = next.length + 1;
    while (next.some((toggle) => toggle.id === `toggle-${index}`)) index += 1;
    const leftOrder = next.filter((toggle) => toggle.placement !== "right").length + 1;
    next.push({ id: `toggle-${index}`, label: `Toggle ${index}`, on_label: "", off_label: "", icon: "mdi:toggle-switch", state_entity: "", placement: "left", order: leftOrder, active_color: "#13cde5", type: "script", on_target: "", off_target: "", subtitle: "", confirm: false, off_long_press: false, hide_unavailable: false, sync_state: true });
    emit({ menu_toggles: next }, true);
  });
  return readMenuToggles;
}

export function bindToggleControls(
  root: ShadowRoot, { emit }: HeaderControls, readMenuToggles: ReturnType<typeof bindStatusControls>,
) {
  root.querySelectorAll<HTMLButtonElement>("[data-remove-toggle]").forEach((button) => button.addEventListener("click", () => {
    emit({ menu_toggles: readMenuToggles().filter((toggle) => toggle.id !== button.dataset.removeToggle) }, true);
  }));
  root.querySelectorAll<HTMLInputElement>("[data-toggle-label], [data-toggle-on-label], [data-toggle-off-label], [data-toggle-icon], [data-toggle-icon-entity], [data-toggle-color], [data-toggle-subtitle], [data-toggle-sync], [data-toggle-confirm], [data-toggle-long-press], [data-toggle-hide-unavailable]").forEach((input) => input.addEventListener("change", () => emit({ menu_toggles: readMenuToggles() }, false)));
  root.querySelectorAll<HTMLSelectElement>("[data-toggle-state], [data-toggle-icon-placement], [data-toggle-on-target], [data-toggle-off-target]").forEach((input) => input.addEventListener("change", () => emit({ menu_toggles: readMenuToggles() }, false)));
  root.querySelectorAll<HTMLSelectElement>("[data-toggle-type]").forEach((input) => input.addEventListener("change", () => emit({ menu_toggles: readMenuToggles() }, true)));
}
