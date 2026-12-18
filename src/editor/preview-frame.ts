import { cameraWallLayout } from "../camera-wall-layout";
import { MAX_CONTENT_GRID_ROWS, tileRowSpan } from "../grid-size";
import type { EchoMenuConfig } from "../model/dashboard";
import type { Hass } from "./contracts";
import { escapeHtml } from "./fields";
import type { headerModel } from "./header-view";
import { menuTileLayoutMode } from "./menu-model";

export const PREVIEW_WIDTH = 1280;
// The Show 8 frame is 1280 × 800. Reserve 72 virtual pixels for its menu bar
// and frame; the wall and its arranger must score the same remaining canvas.
export const PREVIEW_CONTENT_HEIGHT = 728;
export type PreviewPreset = "all" | "show8" | "show5";
export const PREVIEW_PRESETS: Record<PreviewPreset, { label: string; width: number; contentHeight: number; screenClass: string }> = {
all: { label: "All Devices", width: 1280, contentHeight: 728, screenClass: "preview-all-devices" },
show8: { label: "Show 8", width: 1280, contentHeight: 728, screenClass: "preview-show8" },
show5: { label: "Show 5", width: 960, contentHeight: 408, screenClass: "preview-show5" },
};

interface PreviewInputs {
  isSaving: () => boolean;
  getConfig: () => any;
  getHass: () => Hass | undefined;
  getPreset: () => PreviewPreset;
  orderedMenuCameras: (menu?: EchoMenuConfig) => string[];
  cameras: readonly { entityId: string; label: string }[];
  cardLibrary: readonly { id: string; name?: string }[];
  menuProfiles: EchoMenuConfig[];
  selectedProfileId: string;
  header: ReturnType<typeof headerModel>;
}

export function previewFrame({
  isSaving, getConfig, getHass, getPreset, orderedMenuCameras, cameras,
  cardLibrary, menuProfiles, selectedProfileId, header,
}: PreviewInputs) {
  const { menuStatuses, menuToggles } = header;
  const requiredRowsForMenu = (menu?: EchoMenuConfig): number => {
    if (!menu || menu.action === "navigate") return 0;
    const ids = orderedMenuCameras(menu).filter((id) => cameras.some((camera) => camera.entityId === id));
    if (!ids.length) return 0;
    const positions = getConfig().camera_positions || {};
    const positioned = ids.filter((id) => positions[id] && Number(positions[id].row) > 0);
    // Existing saved positions are the arrangement the user is about to
    // constrain.  Use their furthest occupied row even when a legacy Dash
    // has only a partial position map; otherwise the auto-packer can report
    // a smaller row count and suppress the warning for a visibly taller
    // saved layout.
    const positionedRows = positioned.length
      ? Math.max(...positioned.map((id) => Math.max(1, Number(positions[id].row) || 1) + tileRowSpan(getConfig().camera_heights?.[id]) - 1))
      : 0;
    const layout = cameraWallLayout(ids.map((id) => ({ span: Number(getConfig().camera_spans?.[id]) || 1, height: Number(getConfig().camera_heights?.[id]) || 1 })), PREVIEW_WIDTH, PREVIEW_CONTENT_HEIGHT, Number(menu.columns) || 0, Number(getConfig().min_tile_width || 180), Boolean((menu.lights || []).length || (menu.temperatures || []).length));
    return Math.max(positionedRows, layout?.rows || 0);
  };
  const menuPreviewMarkup = (menu?: EchoMenuConfig) => {
    const selectedCameras = orderedMenuCameras(menu).filter((id) => cameras.some((camera) => camera.entityId === id));
    let tiles: Array<{ label: string; span: number; kind: "navigation" | "card" | "light" | "temperature" | "camera"; entity?: string; image?: string }> = menu?.action === "navigate" ? [{ label: "Opens another dashboard", span: 2, kind: "navigation" as const }] : [
      ...(menu?.lights || []).map((id) => ({ entity: id, label: String(getHass()?.states[id]?.attributes?.friendly_name || id), span: 1, kind: "light" as const })),
      ...(menu?.temperatures || []).map((id) => ({ entity: id, label: String(getHass()?.states[id]?.attributes?.friendly_name || id), span: 1, kind: "temperature" as const })),
      ...selectedCameras.map((id) => ({ entity: id, label: cameras.find((camera) => camera.entityId === id)?.label || id, image: String(getHass()?.states[id]?.attributes?.entity_picture || ""), span: Math.max(1, Math.min(3, Number(getConfig().camera_spans?.[id]) || 1)), kind: "camera" as const })),
      ...(menu?.lovelace_card_ids || []).map((id) => ({ entity: id, label: cardLibrary.find((card) => card.id === id)?.name || id, span: Math.max(1, Number(menu?.lovelace_card_layouts?.[id]?.width) || 1), kind: "card" as const })),
    ];
    if (menu && menu.action !== "navigate" && Array.isArray(menu.canvas_order) && menu.canvas_order.length) {
      const order = menu.canvas_order.map(String);
      tiles = [...tiles].sort((a: any, b: any) => {
        const key = (item: any) => item.kind === "camera" ? `camera:${item.entity}` : item.kind === "light" ? `light:${item.entity}` : item.kind === "temperature" ? `sensor:${item.entity}` : `card:${item.entity || item.label}`;
        return (order.indexOf(key(a)) < 0 ? 9999 : order.indexOf(key(a))) - (order.indexOf(key(b)) < 0 ? 9999 : order.indexOf(key(b)));
      });
    }
    // Mirror the camera-wall layout scoring used by the runtime card.  The
    // preview uses a Show 8-sized viewport, so column count, row height and
    // fit-mode spans change with the draft rather than being decorative.
    // Compute at the physical Show 8 landscape canvas, then CSS scales the
    // result into the side rail or large-preview dialog.
    const previewPreset = PREVIEW_PRESETS[getPreset()] || PREVIEW_PRESETS.all;
    const previewWidth = previewPreset.width, previewHeight = previewPreset.contentHeight;
    const compact = Boolean((menu?.lights || []).length || (menu?.temperatures || []).length);
    const minWidth = Number(getConfig().min_tile_width || 180);
    const requestedColumns = Number(menu?.columns) > 0 ? Math.max(1, Math.min(10, Number(menu?.columns))) : 0;
    const previewColumnValues = Array.from({ length: 10 }, (_, i) => i + 1);
    const requestedRows = Number(menu?.rows) > 0 ? Math.max(1, Math.min(MAX_CONTENT_GRID_ROWS, Number(menu?.rows))) : 0;
    const manualUnavailable = typeof window !== "undefined" && (window.innerWidth <= 601 || document.documentElement.clientWidth <= 601 || window.matchMedia?.("(max-width: 600px)").matches === true);
    // Keep the phone restriction explicit in the rendered control so users
    // understand why manual placement is unavailable without a camera wall.
    const manualOptionLabel = manualUnavailable ? "Manual placement (desktop only)" : "Manual placement";
    const layoutMode = menuTileLayoutMode(menu);
    const best = cameraWallLayout(tiles, previewWidth, compact ? Math.min(previewHeight, 190) : previewHeight, requestedColumns, minWidth, compact)
      || { columns: 1, rowHeight: previewHeight, spans: tiles.map(() => 1), rows: 1 };
    // Preserve explicit camera spans in the visual preview. The scorer is
    // allowed to choose automatic spans for layout, but must not overwrite a
    // user's saved width when rendering the tile itself.
    best.spans = tiles.map((tile, index) => tile.kind === "camera" ? Math.max(1, Math.min(3, Number(tile.span) || 1)) : (best.spans[index] || 1));
    const leftControls = [...menuStatuses.filter((item) => item.placement !== "right"), ...menuToggles.filter((item) => item.placement !== "right")].sort((a,b) => Number(a.order||0)-Number(b.order||0));
    const rightControls = [...menuToggles.filter((item) => item.placement === "right"), ...menuStatuses.filter((item) => item.placement === "right")].sort((a,b) => Number(a.order||0)-Number(b.order||0));
    const controls = (items: any[]) => items.map((item) => `<span class="preview-control">${escapeHtml(item.label || (item.type === "time" ? "Time" : "Status"))}</span>`).join("") || `<span class="preview-control">—</span>`;
const tileMarkup = tiles.map((tile, index) => { const fit = tile.kind === "camera" ? (getConfig().camera_overlays?.[tile.entity || ""]?.fit || "adaptive") : "contain"; const tileHeight = tile.kind === "camera" ? Math.max(1, Math.min(3, Number(getConfig().camera_heights?.[tile.entity || ""]) || 1)) : 1; const showName = tile.kind !== "camera" || getConfig().camera_overlays?.[tile.entity || ""]?.show !== false; return `<span data-camera-tile="${escapeHtml(tile.kind === "camera" ? tile.entity || "" : "")}" style="grid-column:span ${best.spans[index] || 1};grid-row:span ${tileHeight}" class="preview-tile-${tile.kind} fit-${fit}">${tile.kind === "camera" && tile.image ? `<img src="${escapeHtml(tile.image)}" alt="">` : ""}${showName ? `<b>${escapeHtml(tile.label)}</b>` : ""}${tile.kind === "camera" ? `<span class="preview-tile-actions"><button type="button" data-camera-settings="${escapeHtml(tile.entity || "")}" aria-label="Open ${escapeHtml(tile.label)} camera settings">⚙</button></span><span class="preview-tile-resize" data-camera-resize="${escapeHtml(tile.entity || "")}" aria-label="Resize ${escapeHtml(tile.label)}"></span>` : ""}</span>`; }).join("");
    // Scale the virtual Show 8 row height into the rendered preview.
    const renderedTileHeight = Math.floor(best.rowHeight * 0.625);
    // Camera spans are explicit user settings; keep them on the rendered
    // preview tile instead of letting the auto-layout scorer collapse them.
    const previewRows = requestedRows || best.rows || 0;
    const requiredRows = requiredRowsForMenu(menu);
    const rowWarning = menu?.content_overflow !== "scroll" && requestedRows > 0 && requiredRows > requestedRows
      ? `Current tile arrangement needs ${requiredRows} rows. Setting ${requestedRows} rows will compress/reflow the tiles to fit the menu height.`
      : "";
    const screenMode = `${previewRows ? " rows-fixed" : ""}${menu?.content_overflow === "scroll" ? "" : " fit-area"}`;
    return `<div class="preview-layout-settings" data-preview-settings="${escapeHtml(menu?.id || "")}"><label>Preview device <select data-preview-device-preset aria-label="Preview device"><option value="all" ${getPreset() === "all" ? "selected" : ""}>All Devices</option><option value="show8" ${getPreset() === "show8" ? "selected" : ""}>Show 8</option><option value="show5" ${getPreset() === "show5" ? "selected" : ""}>Show 5</option></select></label><label>Content below menu <select data-preview-content-overflow><option value="fit" ${menu?.content_overflow === "scroll" ? "" : "selected"}>Fit to remaining area</option><option value="scroll" ${menu?.content_overflow === "scroll" ? "selected" : ""}>Scrollable below menu</option></select></label><label>Grid columns <select data-preview-columns><option value="" ${!requestedColumns ? "selected" : ""}>Automatic</option>${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${requestedColumns === n ? "selected" : ""}>${n} ${n === 1 ? "column" : "columns"}</option>`).join("")}</select></label><label>Grid rows <select data-preview-rows><option value="" ${!requestedRows ? "selected" : ""}>Automatic</option>${Array.from({ length: MAX_CONTENT_GRID_ROWS }, (_, i) => i + 1).map((n) => `<option value="${n}" ${requestedRows === n ? "selected" : ""}>${n} ${n === 1 ? "row" : "rows"}</option>`).join("")}</select></label><label>Tile layout <select data-preview-layout-mode><option value="auto" ${layoutMode === "auto" ? "selected" : ""}>Auto arrange</option><option value="manual" ${layoutMode === "manual" ? "selected" : ""} ${manualUnavailable ? "disabled" : ""}>${manualOptionLabel}</option></select></label><button type="button" class="secondary-action preview-reset-layout" data-preview-reset-layout>Reset arrangement</button><button type="button" data-preview-save-draft class="primary-action" ${selectedProfileId && !isSaving() ? "" : "disabled"}>Save Draft</button><div class="preview-save-feedback" data-preview-save-status role="status"></div>${rowWarning ? `<div class="preview-row-warning" role="alert">⚠ ${escapeHtml(rowWarning)}</div>` : ""}</div><div class="echo-preview-screen${screenMode} ${previewPreset.screenClass}" data-preview-preset="${getPreset()}" data-virtual-tile-height="${Math.floor(best.rowHeight)}" data-preview-row-count="${previewRows}"><div class="echo-preview-nav"><div class="preview-control-group left">${controls(leftControls)}</div><div class="echo-preview-menu-buttons">${menuProfiles.map((item) => `<span class="${item.id === menu?.id ? "active" : ""}">${escapeHtml(item.label)}</span>`).join("")}</div><div class="preview-control-group right">${controls(rightControls)}</div></div><div class="echo-preview-content"><div class="echo-preview-tiles preview-cols-${best.columns}" style="--preview-tile-height:${renderedTileHeight}px;--preview-rows:${previewRows || "auto"};grid-template-columns:repeat(${best.columns},minmax(0,1fr))">${tileMarkup || `<span>No content selected</span>`}</div></div></div>`;
  };
  const includedItemsMarkup = (menu?: EchoMenuConfig) => {
    const ids = orderedMenuCameras(menu).concat(menu?.lights || [], menu?.temperatures || [], menu?.lovelace_card_ids || []);
    const labelFor = (id: string) => cardLibrary.find((card) => card.id === id)?.name || cameras.find((camera) => camera.entityId === id)?.label || String(getHass()?.states[id]?.attributes?.friendly_name || id);
    return `<div class="included-items-panel"><div class="panel-heading"><div><span class="eyebrow">CONTENT</span><h4>Included items <em>${ids.length}</em></h4></div></div>${ids.length ? `<ol>${ids.slice(0, 12).map((id, index) => `<li><span class="item-order">${index + 1}</span><strong>${escapeHtml(labelFor(id))}</strong><small>${id.startsWith("camera.") ? cameras.some((camera) => camera.entityId === id) ? "Camera" : "Unavailable camera" : id.startsWith("light.") ? "Light" : id.startsWith("sensor.") ? "Sensor" : "Card"}</small></li>`).join("")}</ol>${ids.length > 12 ? `<div class="hint">+${ids.length - 12} more items</div>` : ""}` : `<p class="hint">Choose content for this menu in the editor above.</p>`}</div>`;
  };
  return { requiredRowsForMenu, menuPreviewMarkup, includedItemsMarkup };
}

export function extendPreviewColumnOptions(scope: ParentNode | null) {
  scope?.querySelectorAll<HTMLSelectElement>("[data-preview-columns]").forEach((select) => {
    for (let column = 7; column <= 10; column += 1) {
      if (!select.querySelector(`option[value="${column}"]`)) select.insertAdjacentHTML("beforeend", `<option value="${column}">${column} columns</option>`);
    }
  });
}

export function preparePreviewRows(
  root: ShadowRoot, menuProfiles: EchoMenuConfig[],
  requiredRowsForMenu: ReturnType<typeof previewFrame>["requiredRowsForMenu"],
) {
  // Scrollable mode owns vertical sizing; fixed row counts are intentionally
  // disabled so switching modes cannot leave a stale row constraint behind.
  root.querySelectorAll<HTMLElement>("[data-preview-settings]").forEach((settings) => {
    const overflow = settings.querySelector<HTMLSelectElement>("[data-preview-content-overflow]")?.value;
    const rows = settings.querySelector<HTMLSelectElement>("[data-preview-rows]");
    const previewMenu = menuProfiles.find((item) => item.id === settings.dataset.previewSettings);
    const requiredRows = requiredRowsForMenu(previewMenu);
    if (rows && requiredRows > 6 && !rows.querySelector(`option[value="${requiredRows}"]`)) {
      for (let row = 7; row <= requiredRows; row += 1) rows.append(new Option(`${row} rows`, String(row)));
    }
    if (rows && overflow === "scroll") {
      rows.disabled = false;
      settings.querySelector("[data-scroll-rows-hint]")?.remove();
    }
  });
}

export function appendPreviewSettingsStyle(root: ShadowRoot, previewPanel: HTMLElement | null | undefined) {
  const previewSettingsStyle = document.createElement("style");
  previewSettingsStyle.textContent = `
      .phone-preview-tile-settings { display:none }
      @media (max-width:601px) {
        .phone-preview-tile-settings { display:block; margin:12px 0 }
        .phone-preview-tile-settings > summary { display:flex; align-items:center; min-height:44px; cursor:pointer }
        .phone-preview-tile-settings > summary::after { content:"+"; margin-left:auto }
        .phone-preview-tile-settings[open] > summary::after { content:"−" }
        .phone-preview-tile-settings button {
          display:block; inline-size:100%; min-height:44px; margin-bottom:4px;
          text-align:start; white-space:normal; overflow-wrap:anywhere
        }
        .camera-settings-modal label:has(:is([data-camera-tile-width], [data-camera-tile-height], [data-canvas-width], [data-canvas-height])),
        .canvas-tile-settings-modal .row:has([data-canvas-move]),
        .canvas-tile-settings-modal .row:has([data-canvas-width]) { display:none }
      }
    `;
  if (previewPanel) root.append(previewSettingsStyle);
}
