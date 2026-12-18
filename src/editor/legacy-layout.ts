import type { EchoMenuConfig } from "../model/dashboard";
import { cardLayoutsFor, moveCardToPosition } from "./menu-model";
import { extendPreviewColumnOptions } from "./preview-frame";

export function bindVisualCards(
  root: ShadowRoot, menuProfiles: EchoMenuConfig[],
  readMenuProfiles: () => EchoMenuConfig[], applyDraft: (menus: EchoMenuConfig[]) => void,
) {
  root.querySelectorAll<HTMLSelectElement>("[data-card-order], [data-card-width], [data-card-height]").forEach((select) => select.addEventListener("change", () => {
    const menuCard = select.closest<HTMLElement>("[data-menu-card]");
    const menuId = menuCard?.dataset.menuCard || "";
    const cardId = select.dataset.cardOrder || select.dataset.cardWidth || select.dataset.cardHeight || "";
    const current = readMenuProfiles();
    const menu = current.find((item) => item.id === menuId);
    if (!menu || !cardId) return;
    const ids = menu.lovelace_card_ids || [];
    const layouts = cardLayoutsFor(ids, menuProfiles.find((item) => item.id === menuId)?.lovelace_card_layouts);
    if (select.dataset.cardOrder) {
      const reordered = moveCardToPosition([...ids].sort((a, b) => layouts[a].order - layouts[b].order), cardId, Number(select.value) - 1);
      menu.lovelace_card_ids = reordered;
      // A move is positional: rebuild every ordinal from the new sequence.
      // Keeping the prior values would make the visual list snap back.
      menu.lovelace_card_layouts = reordered.reduce((next, id, index) => {
        next[id] = { ...layouts[id], order: index + 1 };
        return next;
      }, {} as Record<string, { order: number; width: number; height: number }>);
    } else {
      layouts[cardId] = { ...layouts[cardId], [select.dataset.cardWidth ? "width" : "height"]: Number(select.value) };
      menu.lovelace_card_layouts = layouts;
    }
    // Layout controls are in the selected card's row; preserve the current
    // editor view while recalculating the self-healing order.
    applyDraft(current);
  }));
  const changeVisualCard = (card: HTMLElement, change: (layout: { order: number; width: number; height: number }, ids: string[]) => void) => {
    const menuId = card.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || "";
    const cardId = card.dataset.layoutCard || card.dataset.layoutDrag || "";
    if (!menuId || !cardId) return;
    const current = readMenuProfiles();
    const menu = current.find((item) => item.id === menuId);
    if (!menu) return;
    const ids = menu.lovelace_card_ids || [];
    const layouts = cardLayoutsFor(ids, menu.lovelace_card_layouts);
    change(layouts[cardId], ids);
    menu.lovelace_card_layouts = layouts;
    applyDraft(current);
  };
  root.querySelectorAll<HTMLButtonElement>("[data-layout-resize]").forEach((button) => button.addEventListener("click", () => {
    const card = button.closest<HTMLElement>("[data-layout-card]");
    if (!card) return;
    const direction = button.dataset.layoutResize;
    changeVisualCard(card, (layout) => {
      if (direction === "wider") layout.width = Math.min(3, layout.width + 1);
      if (direction === "narrower") layout.width = Math.max(1, layout.width - 1);
      if (direction === "taller") layout.height = Math.min(2, layout.height + 1);
      if (direction === "shorter") layout.height = Math.max(1, layout.height - 1);
    });
  }));
  root.querySelectorAll<HTMLElement>("[data-layout-drag]").forEach((item) => {
    item.style.touchAction = "none";
    item.style.cursor = "grab";
    let pointerOrigin: { x: number; y: number } | undefined;
    let pointerMoved = false;
    let pointerTarget: HTMLElement | undefined;
    const reorderTo = (target: HTMLElement) => {
      const draggedId = item.dataset.layoutDrag || "";
      const targetId = target.dataset.layoutDrag || "";
      if (!draggedId || !targetId || draggedId === targetId) return;
      const menuId = target.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || "";
      const current = readMenuProfiles();
      const menu = current.find((entry) => entry.id === menuId);
      if (!menu) return;
      const ids = menu.lovelace_card_ids || [];
      const layouts = cardLayoutsFor(ids, menu.lovelace_card_layouts);
      const ordered = [...ids].sort((a, b) => layouts[a].order - layouts[b].order);
      const reordered = moveCardToPosition(ordered, draggedId, Math.max(0, ordered.indexOf(targetId)));
      menu.lovelace_card_ids = reordered;
      menu.lovelace_card_layouts = reordered.reduce((next, id, index) => { next[id] = { ...layouts[id], order: index + 1 }; return next; }, {} as Record<string, { order: number; width: number; height: number }>);
      applyDraft(current);
    };
    item.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || (event.target as Element).closest("button,select,input")) return;
      pointerOrigin = { x: event.clientX, y: event.clientY };
      pointerMoved = false;
      pointerTarget = undefined;
      try { item.setPointerCapture(event.pointerId); } catch { /* browser or synthetic pointer may not support capture */ }
    });
    item.addEventListener("pointermove", (event) => {
      if (!pointerOrigin) return;
      pointerMoved ||= Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 8;
      if (!pointerMoved) return;
      event.preventDefault();
      item.style.opacity = "0.55";
      item.style.cursor = "grabbing";
      pointerTarget = Array.from(item.parentElement?.querySelectorAll<HTMLElement>("[data-layout-drag]") || []).find((candidate) => {
        if (candidate === item) return false;
        const bounds = candidate.getBoundingClientRect();
        return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      });
    });
    item.addEventListener("pointerup", (event) => {
      if (!pointerOrigin) return;
      pointerMoved ||= Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 8;
      const target = pointerTarget;
      pointerOrigin = undefined;
      pointerTarget = undefined;
      item.style.opacity = "";
      item.style.cursor = "grab";
      if (pointerMoved && target) { event.preventDefault(); reorderTo(target); }
      pointerMoved = false;
    });
    item.addEventListener("pointercancel", () => { pointerOrigin = undefined; pointerTarget = undefined; pointerMoved = false; item.style.opacity = ""; item.style.cursor = "grab"; });
    item.addEventListener("dragstart", (event) => { event.dataTransfer?.setData("text/plain", item.dataset.layoutDrag || ""); if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"; });
    item.addEventListener("dragover", (event) => { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = "move"; });
    item.addEventListener("drop", (event) => {
      event.preventDefault();
      const draggedId = event.dataTransfer?.getData("text/plain") || "";
      const targetId = item.dataset.layoutDrag || "";
      if (!draggedId || !targetId || draggedId === targetId) return;
      const menuId = item.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || "";
      const current = readMenuProfiles();
      const menu = current.find((entry) => entry.id === menuId);
      if (!menu) return;
      const ids = menu.lovelace_card_ids || [];
      const layouts = cardLayoutsFor(ids, menu.lovelace_card_layouts);
      const ordered = [...ids].sort((a, b) => layouts[a].order - layouts[b].order);
      const reordered = moveCardToPosition(ordered, draggedId, Math.max(0, ordered.indexOf(targetId)));
      menu.lovelace_card_ids = reordered;
      menu.lovelace_card_layouts = reordered.reduce((next, id, index) => { next[id] = { ...layouts[id], order: index + 1 }; return next; }, {} as Record<string, { order: number; width: number; height: number }>);
      applyDraft(current);
    });
  });
}

interface CameraLayoutContext {
  readonly config: any;
  readonly selectedMenuId: string;
  getCurrentConfig: () => any;
  emit: (patch: Record<string, unknown>, rerender: boolean) => void;
  menuPreviewMarkup: (menu?: EchoMenuConfig) => string;
  mountRuntimePreview: (menu?: EchoMenuConfig) => Promise<void>;
}

export function bindCameraLayout(root: ShadowRoot, cameraOrder: string[], state: CameraLayoutContext) {
  const { menuPreviewMarkup, mountRuntimePreview } = state;
  root.querySelectorAll<HTMLSelectElement>("[data-span]").forEach((input) => input.addEventListener("change", () => {
    const next = { ...(state.config.camera_spans || {}) };
    next[input.dataset.span || ""] = Number(input.value);
    state.emit({ camera_spans: next }, false);
    const preview = root.querySelector<HTMLElement>("[data-menu-preview]");
    if (preview) { const current = state.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === state.selectedMenuId); preview.innerHTML = menuPreviewMarkup(current); extendPreviewColumnOptions(preview); void mountRuntimePreview(current); }
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-native-size]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.nativeId || ""; const layouts = { ...(state.config.menus?.find((m: any) => m.id === state.selectedMenuId)?.item_layouts || {}) } as any; const current = layouts[id] || {}; const columns = Number(state.config.menus?.find((m: any) => m.id === state.selectedMenuId)?.columns) || 3; const action = button.dataset.nativeSize;
    layouts[id] = { ...current, width: Math.max(1, Math.min(columns, Number(current.width || 1) + (action === "wider" ? 1 : action === "narrower" ? -1 : 0))), height: Math.max(1, Math.min(2, Number(current.height || 1) + (action === "taller" ? 1 : action === "shorter" ? -1 : 0))) }; state.emit({ menus: state.getCurrentConfig().menus.map((m: any) => m.id === state.selectedMenuId ? { ...m, item_layouts: layouts } : m) }, true);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-native-move]").forEach((button) => button.addEventListener("click", () => {
    const menu = state.getCurrentConfig().menus.find((m: any) => m.id === state.selectedMenuId);
    const id = button.dataset.nativeId || "";
    if (!menu || !id) return;
    const items = [...(menu.lights || []), ...(menu.temperatures || [])];
    const index = items.indexOf(id);
    const delta = button.dataset.nativeMove === "up" ? -1 : 1;
    const target = index + delta;
    if (index < 0 || target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    state.emit({ menus: state.getCurrentConfig().menus.map((m: any) => m.id === menu.id ? { ...m, lights: items.filter((item) => (m.lights || []).includes(item)), temperatures: items.filter((item) => (m.temperatures || []).includes(item)) } : m) }, true);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-canvas-size]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.canvasId || "";
    const menuId = button.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || state.selectedMenuId;
    const menu = state.getCurrentConfig().menus.find((entry: any) => entry.id === menuId);
    if (!menu || !id) return;
    const layouts = { ...(menu.canvas_layouts || {}) } as Record<string, any>;
    const entityId = id.replace(/^[^:]+:/, "");
    const current = layouts[id] || (id.startsWith("camera:") ? { width: Number(state.config.camera_spans?.[entityId]) || 1, height: Number(state.config.camera_heights?.[entityId]) || 1 } : id.startsWith("card:") ? { width: Number(menu.lovelace_card_layouts?.[entityId]?.width) || 1, height: Number(menu.lovelace_card_layouts?.[entityId]?.height) || 1 } : { width: Number(menu.item_layouts?.[entityId]?.width) || 1, height: Number(menu.item_layouts?.[entityId]?.height) || 1 });
    const action = button.dataset.canvasSize;
    layouts[id] = { width: Math.max(1, Math.min(Number(menu.columns) || 6, Number(current.width || 1) + (action === "wider" ? 1 : action === "narrower" ? -1 : 0))), height: Math.max(1, Math.min(3, Number(current.height || 1) + (action === "taller" ? 1 : action === "shorter" ? -1 : 0))) };
    const order = Array.from(button.closest<HTMLElement>("[data-unified-canvas]")?.querySelectorAll<HTMLElement>("[data-canvas-item]") || []).map((item) => item.dataset.canvasItem || "").filter(Boolean);
    state.emit({ menus: state.getCurrentConfig().menus.map((entry: any) => entry.id === menuId ? { ...entry, canvas_order: order, canvas_layouts: layouts } : entry) }, true);
  }));
  root.querySelectorAll<HTMLElement>("[data-canvas-item]").forEach((item) => {
    item.style.touchAction = "none";
    let origin: { x: number; y: number } | undefined; let target: HTMLElement | undefined; let moved = false;
    const finish = (dropTarget?: HTMLElement) => {
      const sourceId = item.dataset.canvasItem || ""; const targetId = dropTarget?.dataset.canvasItem || "";
      origin = undefined; target = undefined; item.style.opacity = ""; item.style.cursor = "grab";
      if (!moved || !sourceId || !targetId || sourceId === targetId) { moved = false; return; }
      const menuId = item.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || state.selectedMenuId;
      const menus = state.getCurrentConfig().menus.map((entry: any) => {
        if (entry.id !== menuId) return entry;
        const ids = [...(entry.canvas_order || [])];
        const all = Array.from(item.parentElement?.querySelectorAll<HTMLElement>("[data-canvas-item]") || []).map((node) => node.dataset.canvasItem || "").filter(Boolean);
        const order = [...ids.filter((id) => all.includes(id)), ...all.filter((id) => !ids.includes(id))];
        const from = order.indexOf(sourceId); const to = order.indexOf(targetId);
        if (from < 0 || to < 0) return entry;
        order.splice(from, 1); order.splice(to, 0, sourceId);
        return { ...entry, canvas_order: order };
      });
      moved = false; state.emit({ menus }, true);
    };
    item.addEventListener("pointerdown", (event) => { if (event.button !== 0 || (event.target as Element).closest("button")) return; origin = { x: event.clientX, y: event.clientY }; target = undefined; moved = false; try { item.setPointerCapture(event.pointerId); } catch {} });
    item.addEventListener("pointermove", (event) => { if (!origin) return; moved ||= Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8; if (!moved) return; event.preventDefault(); item.style.opacity = ".55"; item.style.cursor = "grabbing"; target = Array.from(item.parentElement?.querySelectorAll<HTMLElement>("[data-canvas-item]") || []).find((candidate) => candidate !== item && (() => { const bounds = candidate.getBoundingClientRect(); return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom; })()); });
    item.addEventListener("pointerup", () => finish(target));
    item.addEventListener("pointercancel", () => { origin = undefined; target = undefined; moved = false; item.style.opacity = ""; item.style.cursor = "grab"; });
  });
  root.querySelectorAll<HTMLSelectElement>("[data-camera-height]").forEach((input) => input.addEventListener("change", () => {
    const next = { ...(state.config.camera_heights || {}) }; next[input.dataset.cameraHeight || ""] = Number(input.value); state.emit({ camera_heights: next }, false);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-camera-size]").forEach((button) => button.addEventListener("click", () => {
    const entity = button.dataset.cameraId || ""; const spans = { ...(state.config.camera_spans || {}) }; const heights = { ...(state.config.camera_heights || {}) };
    const current = button.dataset.cameraSize === "wider" || button.dataset.cameraSize === "narrower" ? Math.max(1, Math.min(3, Number(spans[entity]) || 1)) : Math.max(1, Math.min(2, Number(heights[entity]) || 1));
    const value = button.dataset.cameraSize === "wider" ? Math.min(3, current + 1) : button.dataset.cameraSize === "narrower" ? Math.max(1, current - 1) : button.dataset.cameraSize === "taller" ? Math.min(2, current + 1) : Math.max(1, current - 1);
    if (button.dataset.cameraSize === "wider" || button.dataset.cameraSize === "narrower") spans[entity] = value; else heights[entity] = value;
    state.emit({ camera_spans: spans, camera_heights: heights }, true);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-camera-settings]").forEach((button) => button.addEventListener("click", () => {
    const entity = button.dataset.cameraSettings || "";
    const details = root.querySelector<HTMLDetailsElement>(`details[data-camera-appearance="${CSS.escape(`${state.selectedMenuId}::${entity}`)}"]`);
    if (details) { details.open = true; details.scrollIntoView({ behavior: "smooth", block: "center" }); }
  }));
  root.querySelectorAll<HTMLElement>("[data-camera-resize]").forEach((handle) => {
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const tile = handle.closest<HTMLElement>("[data-camera-tile]");
      const wall = tile?.parentElement;
      if (!tile || !wall) return;
      event.preventDefault();
      const startX = event.clientX, startY = event.clientY;
      const startWidth = tile.getBoundingClientRect().width, startHeight = tile.getBoundingClientRect().height;
      const columns = Math.max(1, Number(getComputedStyle(wall).gridTemplateColumns.split(" ").length));
      const gap = Number.parseFloat(getComputedStyle(wall).columnGap) || 0;
      const cellWidth = (wall.clientWidth - gap * Math.max(0, columns - 1)) / columns;
      const entity = handle.dataset.cameraResize || "";
      const finish = (moveEvent: PointerEvent) => {
        const nextSpan = Math.max(1, Math.min(3, Math.round((startWidth + moveEvent.clientX - startX + gap) / Math.max(1, cellWidth + gap))));
        const nextHeight = Math.max(1, Math.min(3, Math.round((startHeight + moveEvent.clientY - startY) / Math.max(1, startHeight))));
        const spans = { ...(state.config.camera_spans || {}) }, heights = { ...(state.config.camera_heights || {}) };
        spans[entity] = nextSpan; heights[entity] = nextHeight;
        // Resizing must not discard the manual placement map. Keep every
        // existing anchor in the same update so another tile resize cannot
        // silently switch the wall back to auto packing.
        const positions = state.config.camera_layout_mode === "manual" ? { ...(state.config.camera_positions || {}) } : undefined;
        state.emit({ camera_spans: spans, camera_heights: heights, ...(positions && Object.keys(positions).length ? { camera_positions: positions, camera_layout_mode: "manual" } : {}) }, true);
        window.removeEventListener("pointerup", finish);
      };
      window.addEventListener("pointerup", finish, { once: true });
    });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-camera-move]").forEach((button) => button.addEventListener("click", () => {
    const entity = button.dataset.cameraId || ""; const currentOrder = Array.isArray(state.config.camera_order) ? [...state.config.camera_order] : [...cameraOrder]; const index = currentOrder.indexOf(entity); if (index < 0) return;
    const nextIndex = button.dataset.cameraMove === "up" ? Math.max(0, index - 1) : Math.min(currentOrder.length - 1, index + 1); if (nextIndex === index) return;
    [currentOrder[index], currentOrder[nextIndex]] = [currentOrder[nextIndex], currentOrder[index]]; state.emit({ camera_order: currentOrder }, true);
  }));
  root.querySelectorAll<HTMLElement>(".camera-visual-layout [data-camera-layout]").forEach((item) => {
    item.style.touchAction = "none";
    let origin: { x: number; y: number } | undefined;
    let moved = false;
    let target: HTMLElement | undefined;
    const reorder = (dropTarget: HTMLElement, sourceEntity = item.dataset.cameraLayout || "") => {
      const entity = sourceEntity;
      const targetEntity = dropTarget.dataset.cameraLayout || "";
      if (!entity || !targetEntity || entity === targetEntity) return;
      const currentOrder = Array.isArray(state.config.camera_order) ? [...state.config.camera_order] : [...cameraOrder];
      const from = currentOrder.indexOf(entity); const to = currentOrder.indexOf(targetEntity);
      if (from < 0 || to < 0 || from === to) return;
      currentOrder.splice(from, 1); currentOrder.splice(to, 0, entity);
      state.emit({ camera_order: currentOrder }, true);
    };
    item.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || (event.target as Element).closest("button")) return;
      origin = { x: event.clientX, y: event.clientY }; moved = false; target = undefined;
      try { item.setPointerCapture(event.pointerId); } catch { /* unsupported capture */ }
    });
    item.addEventListener("pointermove", (event) => {
      if (!origin) return;
      moved ||= Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8;
      if (!moved) return;
      event.preventDefault(); item.style.opacity = "0.55"; item.style.cursor = "grabbing";
      target = Array.from(item.parentElement?.querySelectorAll<HTMLElement>("[data-camera-layout]") || []).find((candidate) => {
        if (candidate === item) return false;
        const bounds = candidate.getBoundingClientRect();
        return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      });
    });
    item.addEventListener("pointerup", (event) => {
      if (!origin) return;
      moved ||= Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8;
      const dropTarget = target; origin = undefined; target = undefined; item.style.opacity = ""; item.style.cursor = "grab";
      if (moved && dropTarget) { event.preventDefault(); reorder(dropTarget); }
      moved = false;
    });
    item.addEventListener("pointercancel", () => { origin = undefined; target = undefined; moved = false; item.style.opacity = ""; item.style.cursor = "grab"; });
    item.addEventListener("dragstart", (event) => { event.dataTransfer?.setData("text/plain", item.dataset.cameraLayout || ""); if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"; });
    item.addEventListener("dragover", (event) => { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = "move"; });
    item.addEventListener("drop", (event) => { event.preventDefault(); const entity = event.dataTransfer?.getData("text/plain") || ""; if (entity && entity !== item.dataset.cameraLayout) reorder(item, entity); });
  });
}
