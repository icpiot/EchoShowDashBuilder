import { cameraWallLayout } from "../camera-wall-layout";
import { tileRowSpan } from "../grid-size";
import type { EchoMenuConfig } from "../model/dashboard";
import { cameraAppearance, type cameraFields } from "./camera-fields";
import type { DashboardDestination, Hass } from "./contracts";
import type { deploymentReadiness } from "./deployment-view";
import type { editorEntities } from "./discovery";
import { MENU_ICON_CHOICES, escapeHtml, iconChoiceMarkup, iconStateOptions, tileCountLabel } from "./fields";
import { cardLayoutsFor } from "./menu-model";
import { PREVIEW_WIDTH, PREVIEW_CONTENT_HEIGHT, extendPreviewColumnOptions } from "./preview-frame";

type Entities = ReturnType<typeof editorEntities>;
interface MenuInputs {
  entities: Entities;
  fields: ReturnType<typeof cameraFields>;
  cardLibrary: ReturnType<typeof deploymentReadiness>["cardLibrary"];
  config: any;
  areas: { area_id: string; name: string }[];
  entityAreas: Record<string, string>;
  menuAreaFilters: Record<string, string>;
  areaRegistryLoading: boolean;
  areaRegistryError: string;
  dashboardDestinations: DashboardDestination[];
  dashboardDestinationsError: string;
  dashboardDestinationsLoading: boolean;
  openMenuCards: Record<string, boolean>;
  openMenuPickers: Record<string, Record<string, boolean>>;
}

export function menuEditors({
  entities, fields, cardLibrary, config, areas, entityAreas, menuAreaFilters,
  areaRegistryLoading, areaRegistryError, dashboardDestinations, dashboardDestinationsError, dashboardDestinationsLoading,
  openMenuCards, openMenuPickers,
}: MenuInputs) {
  const { cameras, lights, temperatures, menuProfiles } = entities;
  const { spans, cameraHeights, iconStateEntities, cameraOrder } = fields;
  const orderedMenuCameras = (menu?: EchoMenuConfig) => [...(menu?.cameras || [])].sort((a, b) => {
    const aIndex = cameraOrder.indexOf(a);
    const bIndex = cameraOrder.indexOf(b);
    return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
  });
  const rememberedOpenMenuId = menuProfiles.find((menu) => openMenuCards[menu.id])?.id || "";
  const markup = menuProfiles.map((menu, index) => {
    const isLightsMenu = /lights?/i.test(menu.label);
    const pickerOpen = openMenuPickers[menu.id] || {};
    const currentArea = menuAreaFilters[menu.id] || "";
    const matchesArea = (entityId: string) => currentArea === ""
      ? true
      : currentArea === "__no_area__"
        ? !entityAreas[entityId]
        : entityAreas[entityId] === currentArea;
    const menuCameras = cameras.filter((camera) => matchesArea(camera.entityId));
    const menuLights = lights.filter((light: any) => matchesArea(String(light.entity_id)));
    const menuTemperatures = temperatures.filter((sensor: any) => matchesArea(String(sensor.entity_id)));
    const areaSelect = `<label class="area-filter">Area filter <select data-menu-area><option value="" ${currentArea === "" ? "selected" : ""}>All areas</option><option value="__no_area__" ${currentArea === "__no_area__" ? "selected" : ""}>No area assigned</option>${areas.map((area) => `<option value="${escapeHtml(area.area_id)}" ${currentArea === area.area_id ? "selected" : ""}>${escapeHtml(area.name)}</option>`).join("")}</select></label>`;
    const destination = String(menu.destination || "");
    const destinationIsListed = dashboardDestinations.some((item) => item.path === destination);
    const destinationSelect = `<label>Dashboard/view <select data-menu-destination><option value="">Select a dashboard or view</option>${dashboardDestinations.map((item) => `<option value="${escapeHtml(item.path)}" ${item.path === destination ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}<option value="__custom__" ${destination && !destinationIsListed ? "selected" : ""}>Custom path…</option></select></label>`;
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
    const visualLayout = selectedCardIds.length ? `<div class="visual-layout" data-visual-layout-menu="${escapeHtml(menu.id)}"><strong>Arrange cards on the Echo</strong><p class="hint">Drag a card to move it. Use the buttons on a card to resize it. The preview uses the Echo grid and saves the layout immediately.</p><div class="visual-layout-grid">${[...selectedCardIds].sort((a, b) => (cardLayouts[a]?.order || 0) - (cardLayouts[b]?.order || 0)).map((id) => { const card = lovelaceCards.find((item) => item.id === id); const layout = cardLayouts[id] || { order: 1, width: 1, height: 1 }; return `<article class="visual-layout-item span-${layout.width} row-${layout.height}" draggable="true" data-layout-drag="${escapeHtml(id)}" title="Drag to move ${escapeHtml(card?.name || id)}"><span class="visual-layout-name">${escapeHtml(card?.name || id)}</span><span class="visual-layout-type">Card</span><span class="visual-layout-size">${layout.width} wide · ${layout.height} high</span><div class="visual-layout-actions"><button type="button" data-layout-resize="narrower" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} narrower">−</button><button type="button" data-layout-resize="wider" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} wider">+</button><button type="button" data-layout-resize="shorter" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} shorter">−</button><button type="button" data-layout-resize="taller" data-layout-card="${escapeHtml(id)}" aria-label="Make ${escapeHtml(card?.name || id)} taller">+</button></div></article>`; }).join("")}</div><div class="hint">Width: −/+ · Height: −/+ · Drag cards to change their order.</div></div>` : "";
    const selectedCameraIds = orderedMenuCameras(menu);
    const availableCameraIds = selectedCameraIds.filter((id) => cameras.some((camera) => camera.entityId === id));
    const unavailableCameraIds = selectedCameraIds.filter((id) => !cameras.some((camera) => camera.entityId === id));
    const cameraLayout = cameraWallLayout(
      availableCameraIds.map((id) => ({ span: Number(spans[id]) || 1, height: Number(cameraHeights[id]) || 1 })),
      PREVIEW_WIDTH, PREVIEW_CONTENT_HEIGHT, Number(menu.columns) || 0,
      Number(config.min_tile_width || 180),
      Boolean((menu.lights || []).length || (menu.temperatures || []).length),
    );
    const arrangerColumns = cameraLayout?.columns || Math.max(1, Number(menu.columns) || 3);
    const cameraVisualLayout = selectedCameraIds.length ? `<div class="visual-layout camera-visual-layout"><strong>Arrange cameras on the Echo</strong><p class="hint">The grid uses the same available cameras, columns, order and spans as the Echo preview. Selected cameras that are unavailable are listed separately and will not occupy a tile.</p><div class="visual-layout-grid" style="grid-template-columns:repeat(${arrangerColumns},minmax(0,1fr))">${availableCameraIds.map((id, cameraIndex) => { const camera = cameras.find((item) => item.entityId === id); const width = Math.max(1, Math.min(arrangerColumns, Number(spans[id]) || 1)); const height = Math.max(1, Math.min(2, Number(cameraHeights[id]) || 1)); const label = camera?.label || id; return `<article class="visual-layout-item span-${width} row-${height}" draggable="true" data-camera-layout="${escapeHtml(id)}" title="Drag to move ${escapeHtml(label)}"><span class="visual-layout-name">${escapeHtml(label)}</span><span class="visual-layout-type">Camera</span><span class="visual-layout-size">${width} wide · ${height} high</span><div class="visual-layout-actions"><button type="button" data-camera-move="up" data-camera-id="${escapeHtml(id)}" aria-label="Move ${escapeHtml(label)} earlier" ${cameraIndex === 0 ? "disabled" : ""}>↑</button><button type="button" data-camera-move="down" data-camera-id="${escapeHtml(id)}" aria-label="Move ${escapeHtml(label)} later" ${cameraIndex === availableCameraIds.length - 1 ? "disabled" : ""}>↓</button><button type="button" data-camera-size="narrower" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} narrower">−</button><button type="button" data-camera-size="wider" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} wider">+</button><button type="button" data-camera-size="shorter" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} shorter">−</button><button type="button" data-camera-size="taller" data-camera-id="${escapeHtml(id)}" aria-label="Make ${escapeHtml(label)} taller">+</button></div></article>`; }).join("")}</div>${unavailableCameraIds.length ? `<div class="visual-layout-unavailable"><strong>Unavailable cameras</strong><ul>${unavailableCameraIds.map((id) => `<li><span>${escapeHtml(id)}</span><small>Not available in Home Assistant; excluded from preview and Echo layout.</small></li>`).join("")}</ul></div>` : ""}</div>` : "";
    const nativeIds = [...(menu.lights || []), ...(menu.temperatures || [])];
    const nativeVisualLayout = nativeIds.length ? `<div class="visual-layout native-visual-layout"><strong>Arrange controls on the Echo</strong><p class="hint">Use the same width, height and order controls for lights and temperature readings.</p><div class="visual-layout-grid">${nativeIds.map((id, itemIndex) => { const layout = menu.item_layouts?.[id] || {}; const width = Math.max(1, Math.min(Number(menu.columns) || 3, Number(layout.width) || 1)); const height = Math.max(1, Math.min(2, Number(layout.height) || 1)); const item = lights.find((light: any) => light.entity_id === id) || temperatures.find((sensor: any) => sensor.entity_id === id); const itemType = lights.some((light: any) => light.entity_id === id) ? "Light" : "Temperature"; const itemLabel = item?.attributes?.friendly_name || id; return `<article class="visual-layout-item span-${width} row-${height}"><span class="visual-layout-name">${escapeHtml(itemLabel)}</span><span class="visual-layout-type">${itemType}</span><span class="visual-layout-size">${width} wide · ${height} high</span><div class="visual-layout-actions"><button type="button" data-native-move="up" data-native-id="${escapeHtml(id)}" ${itemIndex === 0 ? "disabled" : ""}>↑</button><button type="button" data-native-move="down" data-native-id="${escapeHtml(id)}" ${itemIndex === nativeIds.length - 1 ? "disabled" : ""}>↓</button><button type="button" data-native-size="narrower" data-native-id="${escapeHtml(id)}">−</button><button type="button" data-native-size="wider" data-native-id="${escapeHtml(id)}">+</button><button type="button" data-native-size="shorter" data-native-id="${escapeHtml(id)}">−</button><button type="button" data-native-size="taller" data-native-id="${escapeHtml(id)}">+</button></div></article>`; }).join("")}</div></div>` : "";
    // The selected source controls whether saved cards join the standard menu
    // content. Keep one shared order for every currently included item type.
    const canvasEntities = [
        ...(menu.lights || []).map((id) => ({ id: `light:${id}`, kind: "Light", label: lights.find((item: any) => item.entity_id === id)?.attributes?.friendly_name || id, image: "", width: Number(menu.item_layouts?.[id]?.width) || 1, height: Number(menu.item_layouts?.[id]?.height) || 1 })),
        ...(menu.temperatures || []).map((id) => ({ id: `sensor:${id}`, kind: "Temperature", label: temperatures.find((item: any) => item.entity_id === id)?.attributes?.friendly_name || id, image: "", width: Number(menu.item_layouts?.[id]?.width) || 1, height: Number(menu.item_layouts?.[id]?.height) || 1 })),
        ...availableCameraIds.map((id) => ({ id: `camera:${id}`, kind: "Camera", label: cameras.find((camera) => camera.entityId === id)?.label || id, image: cameras.find((camera) => camera.entityId === id)?.pictureUrl || "", width: Math.max(1, Math.min(arrangerColumns, Number(spans[id]) || 1)), height: tileRowSpan(cameraHeights[id]) })),
        ...(menu.lovelace_card_ids || []).map((id) => ({ id: `card:${id}`, kind: "Card", label: lovelaceCards.find((card) => card.id === id)?.name || id, image: "", width: Number(menu.lovelace_card_layouts?.[id]?.width) || 1, height: Number(menu.lovelace_card_layouts?.[id]?.height) || 1 })),
      ];
    const canvasIds = new Set(canvasEntities.map((item) => item.id));
    const canvasOrder = [...(menu.canvas_order || []).filter((id) => canvasIds.has(id)), ...canvasEntities.map((item) => item.id).filter((id) => !(menu.canvas_order || []).includes(id))];
    const unifiedCanvas = canvasEntities.length ? `<div class="visual-layout unified-canvas" data-unified-canvas="${escapeHtml(menu.id)}"><strong>Menu canvas</strong><p class="hint">Drag any camera, saved card, light, or temperature item to reorder it. Every item uses the same resize controls and the preview follows this canvas.</p><div class="visual-layout-grid" style="grid-template-columns:repeat(${arrangerColumns},minmax(0,1fr))">${canvasOrder.map((id) => { const item = canvasEntities.find((entry) => entry.id === id)!; const layout = menu.canvas_layouts?.[id] || item; return `<article class="visual-layout-item unified-canvas-item span-${Math.max(1, Math.min(arrangerColumns, Number(layout.width) || 1))} row-${Math.max(1, Math.min(3, Number(layout.height) || 1))}" draggable="true" data-canvas-item="${escapeHtml(id)}" title="Drag to move ${escapeHtml(item.label)}">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" aria-hidden="true">` : ""}<span class="visual-layout-name">${escapeHtml(item.label)}</span><span class="visual-layout-type">${escapeHtml(item.kind)}</span><span class="visual-layout-size">${Math.max(1, Number(layout.width) || 1)} wide · ${Math.max(1, Number(layout.height) || 1)} high</span><div class="visual-layout-actions"><button type="button" data-canvas-size="narrower" data-canvas-id="${escapeHtml(id)}">−</button><button type="button" data-canvas-size="wider" data-canvas-id="${escapeHtml(id)}">+</button><button type="button" data-canvas-size="shorter" data-canvas-id="${escapeHtml(id)}">−</button><button type="button" data-canvas-size="taller" data-canvas-id="${escapeHtml(id)}">+</button></div></article>`; }).join("")}</div></div>` : "";
    const cardPicker = menu.action === "navigate" ? "" : `<details class="content-picker card-content-picker" data-menu-picker="cards" ${(pickerOpen.cards ?? false) ? "open" : ""}><summary>Cards · ${selectedCards.size} selected</summary><div class="card-picker"><div class="hint">Choose saved cards to add as tiles in this menu. Standalone menu buttons are managed separately from saved cards.</div>${lovelaceCards.map((card) => {
      const selected = selectedCards.has(card.id);
      return `<div class="custom-card-choice" data-card-layout="${escapeHtml(card.id)}"><label class="camera"><input type="checkbox" data-menu-lovelace-card value="${escapeHtml(card.id)}" ${selected ? "checked" : ""}>${escapeHtml(card.name)}${card.missing ? " (missing from holder)" : ""}</label></div>`;
    }).join("") || `<div class="hint">No cards are available. Open the Custom Card Holder and Sync card library.</div>`}</div><div class="hint">Arrange cards with the other menu tiles in the canvas below.</div></details>`;
    const menuOpen = rememberedOpenMenuId === menu.id;
    return `<details class="menu-config" data-menu-card="${escapeHtml(menu.id)}" ${menuOpen ? "open" : ""}>
      <summary>Menu ${index + 1}: ${escapeHtml(menu.label)}<span class="menu-summary"> · ${menu.action === "navigate" ? "Navigation" :  tileCountLabel((menu.cameras || []).length + (menu.lights || []).length + (menu.temperatures || []).length + selectedCardIds.length)} · Order ${index + 1}</span></summary>
      <section class="menu-editor-group menu-settings-panel"><header class="menu-editor-heading"><div><h3>Menu settings</h3><p>Set up the button that opens this Dash page.</p></div></header><div class="row"><label>Menu name <input type="text" data-menu-label value="${escapeHtml(menu.label)}"></label><label class="icon-field">Icon (optional)<span class="icon-control"><span class="icon-preview" data-icon-preview>${menu.icon ? `<ha-icon icon="${escapeHtml(menu.icon)}"></ha-icon>` : "No icon"}</span><input type="text" data-menu-icon value="${escapeHtml(menu.icon)}" placeholder="Leave blank for no icon"><details class="icon-picker"><summary>Choose icon</summary><label>Icon follows state (optional)<input type="text" list="menu-icon-state-entities-${escapeHtml(menu.id)}" data-menu-icon-entity value="${escapeHtml(menu.icon_entity || "")}" placeholder="Search by name or entity ID">${iconStateOptions(`menu-icon-state-entities-${menu.id}`, iconStateEntities)}</label><input type="search" data-icon-search placeholder="Search all Material Design icons"><div class="icon-options">${MENU_ICON_CHOICES.map(([value, label]) => iconChoiceMarkup(value, label)).join("")}</div><div class="icon-search-status hint"></div></details></span></label></div>
      <div class="row"><label>Action <select data-menu-action><option value="view" ${menu.action === "navigate" ? "" : "selected"}>Show this menu</option><option value="navigate" ${menu.action === "navigate" ? "selected" : ""}>Navigate to Dashboard</option></select></label>${menu.action === "navigate" ? `${destinationSelect}${customDestination}` : ""}</div>
      <div class="row"><label>Menu order <select data-menu-order>${menuProfiles.map((_, position) => `<option value="${position + 1}" ${position === index ? "selected" : ""}>${position + 1}</option>`).join("")}</select></label><label class="menu-default-choice"><input type="checkbox" data-menu-default ${((config.default_menu_id && config.default_menu_id === menu.id) || (!config.default_menu_id && index === 0)) ? "checked" : ""}> Default landing menu</label></div><div class="hint">The default landing menu opens first on the Echo. Choosing it here clears the previous default.</div>${menu.action === "navigate" ? `<div class="hint">Choose any available Home Assistant dashboard or view. Custom paths are limited to this Home Assistant instance and open in the current session without changing the Echo assignment.</div>${dashboardDestinationsLoading ? `<div class="hint">Loading dashboards and views…</div>` : ""}${dashboardDestinationsError ? `<div class="hint">Could not load the dashboard list: ${escapeHtml(dashboardDestinationsError)}</div>` : ""}` : ""}
       <button type="button" data-remove-menu ${menuProfiles.length <= 1 ? "disabled" : ""}>Remove menu</button></section>${menu.action === "navigate" ? "" : `<section class="menu-editor-group dash-contents-panel"><header class="menu-editor-heading"><div><h3>Dash contents</h3><p>Choose the cards and Home Assistant items that appear on this menu.</p></div></header>${cardPicker}<div class="menu-entity-content"><header class="menu-editor-heading entity-content-heading"><div><h4>Home Assistant entities</h4><p>Choose cameras, lights, and temperature sensors. The area filter below applies only to these entities, never to saved cards.</p></div></header><div class="row">${areaSelect.replace("Area filter", "Entity area filter")}</div>${areaRegistryError ? `<div class="hint">Area filters are unavailable: ${escapeHtml(areaRegistryError)}</div>` : areaRegistryLoading ? `<div class="hint">Loading Home Assistant areas…</div>` : `<div class="hint">Filter the entity lists by Home Assistant area, then choose what to show.</div>`}
       <details class="content-picker" data-menu-picker="cameras" ${(pickerOpen.cameras ?? false) ? "open" : ""}><summary>Cameras · ${(menu.cameras || []).length} selected</summary>${menuCameras.length ? menuCameras.map((camera) => `<div class="camera-choice"><label class="camera"><input type="checkbox" data-menu-camera value="${escapeHtml(camera.entityId)}" ${(menu.cameras || []).includes(camera.entityId) ? "checked" : ""}>${escapeHtml(camera.label)}</label>${cameraAppearance(fields, camera, menu.id)}</div>`).join("") : `<div class="hint">No cameras are available in this area.</div>`}</details>
      <details class="content-picker" data-menu-picker="lights" ${(pickerOpen.lights ?? false) ? "open" : ""}><summary>Choose lights · ${(menu.lights || []).length} selected</summary>${menuLights.length ? menuLights.map((light: any) => { const selected = (menu.lights || []).includes(light.entity_id); const order = selected ? (menu.lights || []).indexOf(light.entity_id) + 1 : 0; return `<div class="camera-choice"><label class="camera"><input type="checkbox" data-menu-light value="${escapeHtml(light.entity_id)}" ${selected ? "checked" : ""}>${escapeHtml(light.attributes?.friendly_name || light.entity_id)}</label>${selected ? `<label class="light-order">Order <select data-light-order data-light-id="${escapeHtml(light.entity_id)}">${(menu.lights || []).map((_, index) => `<option value="${index + 1}" ${order === index + 1 ? "selected" : ""}>${index + 1}</option>`).join("")}</select></label>` : ""}</div>`; }).join("") : `<div class="hint">No lights are available in this area.</div>`}</details>
      <details class="content-picker" data-menu-picker="temperatures" ${(pickerOpen.temperatures ?? false) ? "open" : ""}><summary>Temperature sensors · ${(menu.temperatures || []).length} selected</summary>${menuTemperatures.length ? menuTemperatures.map((sensor: any) => `<label class="camera"><input type="checkbox" data-menu-temperature value="${escapeHtml(sensor.entity_id)}" ${(menu.temperatures || []).includes(sensor.entity_id) ? "checked" : ""}>${escapeHtml(sensor.attributes?.friendly_name || sensor.entity_id)}</label>`).join("") : `<div class="hint">No temperature sensors are available in this area.</div>`}</details></div></section>`}
      ${unifiedCanvas}${cameraVisualLayout}${nativeVisualLayout}${visualLayout}
    </details>`;
  }).join("");
  return { markup, orderedMenuCameras };
}

export function menuStructure(menuProfiles: EchoMenuConfig[], selectedMenuId: string) {
  return `<aside class="menu-workspace-list"><div class="panel-heading"><div><span class="eyebrow">STRUCTURE</span><h4>Dashboard menus <em>${menuProfiles.length}</em></h4></div></div><p class="hint">Choose a menu to edit its content.</p><ol>${menuProfiles.map((menu, index) => { const selected = menu.id === selectedMenuId; const style = selected ? "background:#e8faff!important;color:#20243a!important;border:1px solid #13cde5!important;box-shadow:inset 3px 0 #13cde5!important" : "background:#fff!important;color:#20243a!important;border:1px solid #d8e1ef!important;box-shadow:none!important"; return `<li><button type="button" data-menu-focus="${escapeHtml(menu.id)}" class="${selected ? "selected" : ""}" style="${style}" ${selected ? 'aria-current="true"' : ""}><span class="menu-number">${index + 1}</span><span class="menu-list-copy"><strong>${escapeHtml(menu.label)}</strong><small>${menu.action === "navigate" ? "Navigation" : tileCountLabel((menu.cameras?.length || 0) + (menu.lights?.length || 0) + (menu.temperatures?.length || 0) + (menu.lovelace_card_ids?.length || 0))}</small></span></button></li>`; }).join("")}</ol><button type="button" id="add-menu" class="secondary-action" style="background:#fff!important;color:#075bb0!important;border:1px dashed #13cde5!important">＋ Add menu</button></aside>`;
}

export function menuContentMarkup(menuProfiles: EchoMenuConfig[], menuWorkspaceList: string, menuEditors: string) {
  return `<div class="section" id="dashboard-content"><h3>Menus &amp; Content (${menuProfiles.length})</h3><div class="hint">Choose a menu from the list, then edit its content in the panel beside it.</div><div class="menus-workspace">${menuWorkspaceList}<div class="menu-workspace-editor">${menuEditors}</div></div></div>`;
}

export function arrangeMenuPanels(
  root: ShadowRoot, selectedMenu: EchoMenuConfig | undefined, cameras: Entities["cameras"],
  _hass: Hass | undefined, menuPreviewMarkup: (menu?: EchoMenuConfig) => string,
) {
  const menuSection = root.querySelector<HTMLElement>("#dashboard-content");
  // The menu structure lives in the persistent left navigation; remove the
  // legacy workspace copy so selection and the library have one source.
  menuSection?.querySelectorAll<HTMLElement>(".menus-workspace > .menu-workspace-list").forEach((node) => node.remove());
  const previewWorkspace = menuSection?.querySelector<HTMLElement>(".menus-workspace");
  if (previewWorkspace) {
    // Re-renders triggered by live camera settings must reuse the single
    // preview panel instead of appending another screen beneath it.
    const previewPanels = Array.from(previewWorkspace.querySelectorAll<HTMLElement>(":scope > .menu-preview-panel"));
    previewPanels.slice(1).forEach((panel) => panel.remove());
    if (!previewPanels[0]) previewWorkspace.insertAdjacentHTML("beforeend", `<aside class="menu-preview-panel"><div class="panel-heading"><div><span class="eyebrow">PREVIEW</span><h4>Menu layout</h4></div></div><p class="hint">A scaled Show 8 preview using the draft menu layout.</p><div data-menu-preview>${menuPreviewMarkup(selectedMenu)}</div><div class="preview-note">The Echo uses the selected device and its available entities when this Dash is applied.</div></aside>`);
    extendPreviewColumnOptions(previewWorkspace);
  }
  const combinedPreviewPanel = menuSection?.querySelector<HTMLElement>(".menu-preview-panel");
  const combinedPreview = combinedPreviewPanel?.querySelector<HTMLElement>("[data-menu-preview]");
  if (combinedPreviewPanel && combinedPreview) {
    // Keep arrangement and preview as one output workspace. The visual
    // layout remains owned by its menu so switching menus preserves it.
    root.querySelectorAll<HTMLElement>("[data-menu-card] > .visual-layout").forEach((layout) => {
      layout.dataset.menuOwner = layout.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || "";
      layout.hidden = layout.dataset.menuOwner !== (selectedMenu?.id || "");
      combinedPreviewPanel.insertBefore(layout, combinedPreview);
    });
    root.querySelectorAll<HTMLElement>(".camera-visual-layout [data-camera-layout]").forEach((tile) => {
      const actions = tile.querySelector<HTMLElement>(".visual-layout-actions");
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
            (child as HTMLElement).style.position = "relative";
            (child as HTMLElement).style.zIndex = "1";
          }
        });
      }
      if (actions && id && !actions.querySelector("[data-camera-settings]")) actions.insertAdjacentHTML("beforeend", `<button type="button" class="camera-settings-cog" data-camera-settings="${escapeHtml(id)}" aria-label="Open camera settings">⚙</button>`);
    });
  }
  const menuDefaultsPanel = menuSection?.querySelector<HTMLElement>(".menu-secondary-settings");
  const previewPanel = menuSection?.querySelector<HTMLElement>(".menu-preview-panel");
  if (menuDefaultsPanel && previewPanel) previewPanel.after(menuDefaultsPanel);
  return { menuSection, previewPanel };
}

export function markSelectedMenu(
  menuSection: HTMLElement | null, selectedMenu: EchoMenuConfig | undefined,
  selectedMenuId: string, menuProfiles: EchoMenuConfig[],
) {
  menuSection?.querySelectorAll<HTMLDetailsElement>("[data-menu-card]").forEach((card) => {
    card.hidden = card.dataset.menuCard !== selectedMenuId;
  });
  const menuEditor = menuSection?.querySelector<HTMLElement>(".menu-workspace-editor");
  menuEditor?.insertAdjacentHTML("afterbegin", `<div class="selected-menu-heading" data-selected-menu-heading><div><span class="eyebrow">EDITING MENU</span><h4>${escapeHtml(selectedMenu?.label || "Choose a menu")}</h4><p>Configure the button and the content it shows on the Echo.</p></div><span class="editing-badge">Editing</span></div>`);
  const selectedMenuCard = menuEditor?.querySelector<HTMLDetailsElement>(`[data-menu-card="${CSS.escape(selectedMenuId)}"]`);
  const menuHeading = menuSection?.querySelector("h3");
  if (menuHeading) menuHeading.textContent = `Menus & Content (${menuProfiles.length})`;
  return selectedMenuCard;
}
