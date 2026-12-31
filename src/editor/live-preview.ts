import type { EchoMenuConfig } from "../model/dashboard";
import { bindPreviewDialogs } from "./preview-dialogs";
import { PREVIEW_CONTENT_HEIGHT, PREVIEW_PRESETS, PREVIEW_WIDTH } from "./preview-frame";
import { cameraWallLayout } from "../camera-wall-layout";
import { MAX_CONTENT_GRID_ROWS } from "../grid-size";
import { localDashboardPath } from "../dashboard-strategy";
import { menuTileLayoutMode } from "./menu-model";

export interface LivePreviewContext {
  owner: any;
  root: ShadowRoot;
  menuSection: HTMLElement | null;
  selectedMenu: EchoMenuConfig | undefined;
  cameras: any[];
  menuProfiles: EchoMenuConfig[];
  lights: any[];
  temperatures: any[];
  cardLibrary: any[];
  headerControls: { getCurrentConfig: () => any; emit: (patch: Record<string, unknown>, rerender: boolean) => void };
  openBuilderDialog: (options: any) => Promise<any>;
  orderedMenuCameras: (menu: EchoMenuConfig | undefined) => string[];
  resolveLovelaceCards: (callback: (message: any) => Promise<any>, config: any, menus: EchoMenuConfig[]) => Promise<Record<string, Record<string, unknown>>>;
}

export function createLivePreview(context: LivePreviewContext) {
  const { owner, root, menuSection, selectedMenu, cameras, menuProfiles, lights, temperatures,
    cardLibrary, headerControls, openBuilderDialog, orderedMenuCameras, resolveLovelaceCards } = context;
    let previewGeneration = 0;
    const mountRuntimePreview = async (menu: EchoMenuConfig | undefined) => {
      const generation = ++previewGeneration;
      const runtimePreview = menuSection?.querySelector<HTMLElement>("[data-menu-preview]");
      const runtimeHost = runtimePreview?.querySelector<HTMLElement>(".echo-preview-content");
      const runtimeScreen = runtimePreview?.querySelector<HTMLElement>(".echo-preview-screen");
      runtimePreview?.querySelector(".phone-preview-tile-settings")?.remove();
      const runtimeCameras = orderedMenuCameras(menu).map((id) => { const camera = cameras.find((item) => item.entityId === id); return camera ? { entity: camera.entityId, label: camera.label, span: owner.config.camera_spans?.[id], height: owner.config.camera_heights?.[id], position: owner.config.camera_positions?.[id], fit: owner.config.camera_overlays?.[id]?.fit || 'adaptive', zoom: owner.config.camera_overlays?.[id]?.zoom || 100, name_overlay: owner.config.camera_overlays?.[id], refresh_interval: owner.config.camera_refresh_intervals?.[id] || owner.config.camera_refresh_interval || 3000, detections: owner.config.camera_detections?.[id] || [] } : null; }).filter(Boolean);
      const runtimeRows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(menu?.rows) || Number(runtimePreview?.querySelector<HTMLSelectElement>("[data-preview-rows]")?.value) || 0));
      if (!runtimeHost || !runtimeScreen) return;
      runtimeScreen.classList.toggle("rows-fixed", runtimeRows > 0);
      runtimeScreen.classList.toggle("fit-area", menu?.content_overflow !== "scroll");
      runtimeScreen.dataset.previewRowCount = String(runtimeRows);
      runtimeScreen.querySelector<HTMLElement>(".echo-preview-tiles")?.style.setProperty("--preview-rows", String(runtimeRows || "auto"));
      // Reassert the full-width flex contract on every mode switch.  A prior
      // Scrollable mount can leave the custom wall shrink-wrapped to its
      // intrinsic width; Fit must measure the same full preview width again.
      runtimeHost.style.width = "100%";
      runtimeHost.style.minWidth = "0";
      runtimeHost.style.alignSelf = "stretch";
      // Fixed rows define geometry; only explicit Scrollable mode enables
      // overflow. Fit mode must keep the complete fixed-row wall visible.
      const previewScrollable = menu?.content_overflow === "scroll";
      runtimeHost.classList.toggle("preview-scrollable", previewScrollable);
      runtimeHost.classList.toggle("preview-fit", !previewScrollable);
      runtimeHost.style.overflow = previewScrollable ? "auto" : "visible";
      runtimeHost.style.overflowY = previewScrollable ? "auto" : "visible";
      runtimeHost.style.overflowX = previewScrollable ? "auto" : "visible";
      runtimeScreen.style.overflow = previewScrollable ? "hidden" : "visible";
      runtimeHost.querySelector<HTMLElement>(".echo-preview-tiles")?.style.setProperty("display", "none");
      // The runtime menu is mounted beside the content host, so clean up old
      // menu instances there as well as the child cards inside the host.
      runtimeScreen.querySelectorAll("echo-menu").forEach((node) => node.remove());
      // Remove the complete prior content host as well as its child cards.
      // Leaving old runtime-preview-content flex children behind makes each
      // Fit/Scrollable switch divide the available width again (1/4 width
      // after three switches), which collapses the camera wall.
      runtimeHost.querySelectorAll(".runtime-preview-content, echo-light-controls, echo-temperature-readings, echo-card-layout, echo-menu-content, echo-menu").forEach((node) => node.remove());
      const runtimeMenu = document.createElement("echo-menu") as HTMLElement & { setConfig?: (config: unknown) => void; hass?: unknown };
      runtimeMenu.className = "runtime-preview-menu"; runtimeMenu.inert = true; runtimeMenu.style.pointerEvents = "none";
      const menuItems = menuProfiles.map((item) => ({ path: item.id, label: item.label, icon: item.icon, icon_entity: item.icon_entity, icon_placement: item.icon_placement, action: item.action, destination: item.destination }));
      const menuToggles = (Array.isArray(owner.config.menu_toggles) ? owner.config.menu_toggles : []).filter((toggle: any) => String(toggle?.state_entity || "").trim()).map((toggle: any, index: number) => ({ id: String(toggle.id || `toggle-${index + 1}`), label: String(toggle.label || `Toggle ${index + 1}`), on_label: String(toggle.on_label || ""), off_label: String(toggle.off_label || ""), icon: String(toggle.icon || ""), icon_entity: String(toggle.icon_entity || ""), icon_placement: toggle.icon_placement === "center" || toggle.icon_placement === "right" ? toggle.icon_placement : "left", state_entity: String(toggle.state_entity), placement: toggle.placement === "right" ? "right" : "left", order: Math.max(1, Number(toggle.order) || index + 1), active_color: String(toggle.active_color || ""), type: toggle.type === "automation" ? "automation" : "script", on_target: String(toggle.on_target || ""), off_target: String(toggle.off_target || ""), subtitle: String(toggle.subtitle || ""), confirm: toggle.confirm === true, off_long_press: toggle.off_long_press === true, hide_unavailable: toggle.hide_unavailable === true, sync_state: toggle.sync_state !== false }));
      const menuStatuses = (Array.isArray(owner.config.menu_statuses) ? owner.config.menu_statuses : []).map((status: any, index: number) => ({ id: String(status.id || `status-${index + 1}`), label: String(status.label || ""), icon: String(status.icon || ""), icon_entity: String(status.icon_entity || ""), type: status.type === "time" ? "time" : "entity", sensor_kind: status.sensor_kind === "temperature" ? "temperature" : status.sensor_kind === "sensor" ? "sensor" : undefined, time_format: status.time_format === "24" ? "24" : "12", entity: String(status.entity || ""), placement: status.placement === "right" ? "right" : "left", alignment: status.alignment === "center" || status.alignment === "right" ? status.alignment : "left", order: Math.max(1, Number(status.order) || index + 1), action: status.action === "navigate" ? "navigate" : status.action === "service" ? "service" : "none", destination: localDashboardPath(status.destination), service: String(status.service || "") }));
      menuStatuses.forEach((status: any, index: number) => { const raw = Array.isArray(owner.config.menu_statuses) ? owner.config.menu_statuses[index] : undefined; if (raw?.type === "call") Object.assign(status, { type: "call", call_device: String(raw.call_device || ""), call_type: raw.call_type === "video" ? "video" : "voice" }); });
      runtimeMenu.setConfig?.({ items: menuItems, toggles: menuToggles, statuses: menuStatuses, stats_layout: owner.config.menu_bar_layout, call_source: owner.config.echo_target, active_path: menu?.id }); runtimeMenu.hass = owner._hass;
      const fallbackNav = runtimeScreen.querySelector<HTMLElement>(".echo-preview-nav");
      // The registered echo-menu renders the authoritative navigation. Remove
      // the static fallback so live refreshes cannot show two stacked headers.
      if (fallbackNav) fallbackNav.remove();
      runtimeScreen.insertBefore(runtimeMenu, runtimeHost);
      let canvasConfig: { items: any[]; columns: number; rows: number; layout_mode: string; builder_controls: boolean; content_overflow: string; detection_types: unknown[] } | undefined;
      const runtimeLights = (menu?.lights || []).map((id) => lights.find((item: any) => String(item.entity_id) === String(id))).filter(Boolean).map((item: any) => ({ entity: String(item.entity_id), label: String(item.attributes?.friendly_name || item.entity_id) }));
      const runtimeTemperatures = (menu?.temperatures || []).map((id) => temperatures.find((item: any) => String(item.entity_id) === String(id))).filter(Boolean).map((item: any) => ({ entity: String(item.entity_id), label: String(item.attributes?.friendly_name || item.entity_id) }));
      let resolvedCards: Record<string, Record<string, unknown>> = {};
      if (menu && Array.isArray(menu.lovelace_card_ids) && menu.lovelace_card_ids.length) {
        try { resolvedCards = await resolveLovelaceCards((message) => owner.callWS(message), owner.config, [menu]); }
        catch (error) {
          const message = document.createElement("div"); message.className = "preview-note"; message.textContent = `Custom cards unavailable: ${String(error).replace(/^Error:\s*/, "")}`; runtimeContentPlaceholder(runtimeHost, message);
        }
        if (generation !== previewGeneration) return;
      }
      if (menu && menu.action !== "navigate" && customElements.get("echo-menu-canvas")) {
        const canvasItems: any[] = [];
        runtimeLights.forEach((light: any) => canvasItems.push({ id: `light:${light.entity}`, kind: "light", light, width: 1, height: 1 }));
        runtimeTemperatures.forEach((sensor: any) => canvasItems.push({ id: `sensor:${sensor.entity}`, kind: "temperature", sensor, width: 1, height: 1 }));
        runtimeCameras.forEach((camera: any) => canvasItems.push({ id: `camera:${camera.entity}`, kind: "camera", camera, width: Number(owner.config.camera_spans?.[camera.entity]) || 1, height: Number(owner.config.camera_heights?.[camera.entity]) || 1 }));
        Object.entries(resolvedCards).forEach(([id, config]) => { const layout = menu?.lovelace_card_layouts?.[id] || {}; canvasItems.push({ id: `card:${id}`, kind: "card", card: { id, config, width: Number(layout.width) || 1, height: Number(layout.height) || 1 }, width: Number(layout.width) || 1, height: Number(layout.height) || 1 }); });
        const byId = new Map(canvasItems.map((item) => [item.id, item]));
        const savedOrder = Array.isArray(menu.canvas_order) ? menu.canvas_order : [];
        const defaultOrder = canvasItems.map((item) => item.id);
        const order = [...savedOrder.filter((id: string) => byId.has(id)), ...defaultOrder.filter((id) => !savedOrder.includes(id))];
        const requestedCanvasColumns = Math.max(0, Math.min(10, Number(menu.columns) || 0));
        const canvasColumns = requestedCanvasColumns || cameraWallLayout(runtimeCameras.map((camera: any) => ({ span: Number(owner.config.camera_spans?.[camera.entity]) || 1, height: Number(owner.config.camera_heights?.[camera.entity]) || 1 })), PREVIEW_WIDTH, PREVIEW_CONTENT_HEIGHT, 0, Number(owner.config.min_tile_width || 180), Boolean(runtimeLights.length || runtimeTemperatures.length))?.columns || 3;
        const orderedItems = order.map((id) => { const item = byId.get(id); return item ? { ...item, layout: menu.canvas_layouts?.[id] || { width: item.width, height: item.height } } : null; }).filter(Boolean);
        canvasConfig = { items: orderedItems, columns: canvasColumns, rows: runtimeRows, layout_mode: menuTileLayoutMode(menu), builder_controls: true, content_overflow: previewScrollable ? "scroll" : "fit", detection_types: owner.config.detection_types || [] };
      }
      // Mount the same registered child cards used by the generated dashboard
      // directly. This avoids a second card-helper loading path in the editor
      // while preserving each card's own rendering and state behavior.
      const runtimeContent = document.createElement("div");
      runtimeContent.className = "runtime-preview-content";
      Object.assign(runtimeContent.style, {
        display: "flex", flexDirection: "column", minHeight: "0",
        height: previewScrollable ? "auto" : "100%",
        flex: previewScrollable ? "0 0 auto" : "1 1 auto",
        overflow: previewScrollable ? "visible" : "hidden",
      });
      runtimeHost.append(runtimeContent);
      if (canvasConfig) {
        const card = document.createElement("echo-menu-canvas") as HTMLElement & { setConfig: (config: unknown) => void; hass?: unknown };
        if (!previewScrollable) {
          card.setAttribute("data-fit-preview", "");
          card.style.flex = "1 1 auto";
        }
        card.setConfig(canvasConfig);
        card.hass = owner._hass;
        runtimeContent.append(card);
        if (canvasConfig.items.length) {
          const settings = document.createElement("details");
          settings.className = "phone-preview-tile-settings";
          const summary = document.createElement("summary");
          summary.textContent = "Tile settings";
          settings.append(summary);
          for (const item of canvasConfig.items) {
            const label = String(item.camera?.label || item.light?.label || item.sensor?.label
              || cardLibrary.find((entry) => entry.id === item.card?.id)?.name || item.id);
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.setAttribute("aria-label", `Open ${label} settings`);
            button.addEventListener("click", () => runtimeHost.dispatchEvent(new CustomEvent(
              "echo-builder-canvas-settings", { detail: { id: item.id, kind: item.kind } },
            )));
            settings.append(button);
          }
          runtimeScreen.after(settings);
        }
      }
      if (!runtimeHost.dataset.builderCanvasLayout) {
        runtimeHost.dataset.builderCanvasLayout = '1';
        runtimeHost.addEventListener('echo-builder-canvas-place', (event) => {
          const { positions = {} } = (event as CustomEvent<{ positions: Record<string, { row: number; column: number; width: number; height: number }> }>).detail || {};
          const selected = owner.getCurrentConfig().menus.find((entry: any) => entry.id === owner.selectedMenuId);
          if (!selected || !Object.keys(positions).length) return;
          const layouts = { ...(selected.canvas_layouts || {}) };
          for (const [id, position] of Object.entries(positions)) {
            layouts[id] = { ...(layouts[id] || {}), ...position };
          }
          const canvas = runtimeHost.querySelector<HTMLElement & { updateItemPositions?: (positions: Record<string, { row: number; column: number; width: number; height: number }>) => void }>('echo-menu-canvas');
          const visible = Array.from(canvas?.shadowRoot?.querySelectorAll<HTMLElement>('[data-canvas-item]') || [], (tile) => tile.dataset.canvasItem || '').filter(Boolean);
          const canUpdateInPlace = selected.layout_mode === "manual" && Boolean(canvas?.updateItemPositions);
          owner.emit({ menus: owner.getCurrentConfig().menus.map((entry: any) => entry.id === selected.id ? { ...entry, layout_mode: "manual", canvas_order: visible, canvas_layouts: layouts } : entry) }, !canUpdateInPlace);
          if (canUpdateInPlace) canvas?.updateItemPositions?.(positions);
        });
        runtimeHost.addEventListener('echo-builder-canvas-resize', (event) => {
          const { id = '', width = 1, height = 1 } = (event as CustomEvent).detail || {};
          const selected = owner.getCurrentConfig().menus.find((entry: any) => entry.id === owner.selectedMenuId);
          if (!selected || !id) return;
          const liveCanvas = runtimeHost.querySelector<HTMLElement & { updateItemLayout?: (id: string, width: number, height: number) => { width: number; height: number } | undefined }>('echo-menu-canvas');
          const applied = liveCanvas?.updateItemLayout?.(id, width, height) || { width, height };
          const layouts = { ...(selected.canvas_layouts || {}), [id]: { ...(selected.canvas_layouts?.[id] || {}), width: applied.width, height: applied.height } };
          owner.emit({ menus: owner.getCurrentConfig().menus.map((entry: any) => entry.id === selected.id ? { ...entry, canvas_layouts: layouts } : entry) }, false);
          if (!liveCanvas?.updateItemLayout) owner.render();
        });
        runtimeHost.addEventListener('echo-builder-canvas-move', (event) => {
          const { source = '', target = '' } = (event as CustomEvent).detail || {};
          const selected = owner.getCurrentConfig().menus.find((entry: any) => entry.id === owner.selectedMenuId);
          if (!selected || !source || !target || source === target) return;
          const visible = Array.from(runtimeHost.querySelector('echo-menu-canvas')?.shadowRoot?.querySelectorAll<HTMLElement>('[data-canvas-item]') || [], (tile) => tile.dataset.canvasItem || '').filter(Boolean);
          const order = [...(selected.canvas_order || []).filter((id: string) => visible.includes(id)), ...visible.filter((id) => !(selected.canvas_order || []).includes(id))];
          const from = order.indexOf(source), to = order.indexOf(target);
          if (from < 0 || to < 0) return;
          order.splice(from, 1); order.splice(to, 0, source);
          const layouts = Object.fromEntries(Object.entries(selected.canvas_layouts || {}).map(([id, layout]: [string, any]) => [id, { ...layout, row: undefined, column: undefined }]));
          owner.emit({ menus: owner.getCurrentConfig().menus.map((entry: any) => entry.id === selected.id ? { ...entry, canvas_order: order, canvas_layouts: layouts } : entry) }, true);
        });
      }
      bindPreviewDialogs(root, runtimeHost, {
        cameras, runtimeCameras, mountRuntimePreview,
        getHass: () => owner._hass, entityAreas: owner.entityAreas,
        get config() { return owner.config; },
        get selectedMenuId() { return owner.selectedMenuId; },
        getCurrentConfig: headerControls.getCurrentConfig, emit: headerControls.emit,
        openBuilderDialog: (options) => openBuilderDialog(options),
      });
      scalePreviewScreens(runtimePreview || root);
    };
    const runtimeContentPlaceholder = (host: HTMLElement, node: HTMLElement) => { host.append(node); };
    queueMicrotask(() => void mountRuntimePreview(selectedMenu));
    function scalePreviewScreens(scope: ParentNode = root) { scope.querySelectorAll<HTMLElement>(".echo-preview-screen").forEach((screen) => {
      const virtualWidth = screen.dataset.previewPreset === "show5" ? PREVIEW_PRESETS.show5.width : PREVIEW_WIDTH;
      const scale = Math.min(1, Math.max(.2, screen.clientWidth / virtualWidth));
      screen.style.setProperty("--preview-scale", String(scale));
      const virtual = Number(screen.dataset.virtualTileHeight || 0);
      const tiles = screen.querySelector<HTMLElement>(".echo-preview-tiles");
      if (virtual && tiles) tiles.style.setProperty("--preview-tile-height", `${Math.max(40, Math.floor(virtual * scale))}px`);
    }); }
    const previewResizeObserver = new ResizeObserver(() => scalePreviewScreens());
    root.querySelectorAll<HTMLElement>(".echo-preview-screen").forEach((screen) => previewResizeObserver.observe(screen));
    scalePreviewScreens();

    return { mountRuntimePreview, scalePreviewScreens, previewResizeObserver, runtimeContentPlaceholder };
}

