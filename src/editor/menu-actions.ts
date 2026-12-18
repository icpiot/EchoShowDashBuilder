import { MAX_CONTENT_GRID_ROWS } from "../grid-size";
import type { EchoMenuConfig } from "../model/dashboard";
import type { CanvasPosition } from "../runtime/ha";
import { cardLayoutsFor, moveCardToPosition } from "./menu-model";

interface MenuActions {
  readMenuProfiles: () => EchoMenuConfig[];
  emit: (patch: Record<string, unknown>, rerender: boolean) => void;
  selectedMenuId: string;
  readonly defaultMenuId?: string;
  readonly root: ShadowRoot | null;
  rememberPickers: () => void;
}

export function rememberOpenPickers(root: ShadowRoot, openMenuPickers: Record<string, Record<string, boolean>>) {
  root.querySelectorAll<HTMLElement>("[data-menu-card]").forEach((card) => {
    const id = card.dataset.menuCard || "";
    openMenuPickers[id] = Object.fromEntries(Array.from(card.querySelectorAll<HTMLDetailsElement>("details.content-picker[data-menu-picker]"), (picker) => [picker.dataset.menuPicker || "", picker.open]));
  });
}

export function bindMenuBasics(
  root: ShadowRoot, state: MenuActions, emitCurrentConfig: () => void,
  getCurrentConfig: () => any, mountRuntimePreview: (menu: EchoMenuConfig) => Promise<void>,
) {
  const { readMenuProfiles, emit } = state;
  root.querySelectorAll<HTMLInputElement>("[data-menu-default]").forEach((input) => input.addEventListener("change", () => { const menus = readMenuProfiles(); const menuId = input.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || ""; const default_menu_id = input.checked ? menuId : (menus[0]?.id || ""); emit({ menus, default_menu_id }, true); }));
  root.querySelectorAll<HTMLSelectElement>("[data-menu-order]").forEach((input) => input.addEventListener("change", () => { const menus = readMenuProfiles(); const menuId = input.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard || ""; const from = menus.findIndex((menu) => menu.id === menuId); const to = Math.max(0, Math.min(menus.length - 1, Number(input.value) - 1)); if (from < 0 || from === to) return; const [moved] = menus.splice(from, 1); menus.splice(to, 0, moved); emit({ menus }, true); }));
  root.querySelectorAll<HTMLSelectElement>("[data-menu-action], [data-menu-destination], [data-menu-source], [data-menu-icon-placement], [data-menu-content-overflow], [data-menu-columns], [data-menu-rows], [data-preview-content-overflow], [data-preview-columns], [data-preview-rows], [data-preview-layout-mode], [data-order], [data-overlay-h], [data-overlay-v], [data-span], [data-camera-fit], [data-camera-refresh], #camera-refresh-default, #kiosk-mode").forEach((input) => input.addEventListener("change", () => { const changedColumns = input.matches("[data-preview-columns]") ? Math.max(0, Math.min(10, Number(input.value) || 0)) : undefined; const changedRows = input.matches("[data-preview-rows]") ? Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(input.value) || 0)) : undefined; emitCurrentConfig(); if (input.matches("[data-camera-fit], [data-menu-columns], [data-menu-rows], [data-menu-content-overflow], [data-preview-columns], [data-preview-rows], [data-preview-content-overflow], [data-preview-layout-mode]")) { const current = getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === state.selectedMenuId); if (current) { if (changedColumns !== undefined) current.columns = changedColumns || undefined; if (changedRows !== undefined) current.rows = changedRows || undefined; void mountRuntimePreview(current); } } }));
}

export function bindMenuUpdates(root: ShadowRoot, { readMenuProfiles, emit }: MenuActions) {
  const updateMenus = (rerender = false, persist = true) => {
    if (persist) emit({ menus: readMenuProfiles() }, rerender);
    if (!rerender) {
      root.querySelectorAll<HTMLElement>("[data-menu-card]").forEach((card, index) => {
        const menu = readMenuProfiles()[index];
        if (!menu) return;
        const counts: Record<string, [string, string, number]> = {
          cameras: ["[data-menu-camera]", "Cameras", menu.cameras?.length || 0],
          lights: ["[data-menu-light]", "Choose lights", menu.lights?.length || 0],
          temperatures: ["[data-menu-temperature]", "Temperature sensors", menu.temperatures?.length || 0],
          cards: ["[data-menu-lovelace-card]:checked", "Saved cards", menu.lovelace_card_ids?.length || 0],
        };
        card.querySelectorAll<HTMLElement>("details.content-picker[data-menu-picker]").forEach((picker) => {
          const [selector, name, count] = counts[picker.dataset.menuPicker || ""] || ["", "", 0];
          const title = picker.querySelector<HTMLElement>("summary");
          if (title) {
            title.textContent = `${name} · ${count} selected`;
          }
        });
      });
    }
  };
  root.querySelectorAll<HTMLInputElement>("[data-menu-label], [data-menu-icon], [data-menu-icon-entity], [data-menu-custom-destination]").forEach((input) => input.addEventListener("change", () => {
    const card = input.closest<HTMLElement>("[data-menu-card]");
    const index = Array.from(root.querySelectorAll("[data-menu-card]")).indexOf(card!);
    const label = card?.querySelector<HTMLInputElement>("[data-menu-label]")?.value.trim() || `Menu ${index + 1}`;
    if (card) card.querySelector("summary")!.textContent = `Menu ${index + 1}: ${label}`;
    updateMenus();
  }));
  return updateMenus;
}

export function bindInclusion(root: ShadowRoot, state: MenuActions, applyDraft: (menus: EchoMenuConfig[]) => void) {
  const { readMenuProfiles, emit, rememberPickers } = state;
  root.querySelectorAll<HTMLSelectElement>("[data-menu-action]").forEach((select) => select.addEventListener("change", () => {
    const menus = readMenuProfiles();
    const menu = menus.find((item) => item.id === select.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard);
    emit({ menus }, true);
  }));
  root.querySelectorAll<HTMLInputElement>("[data-menu-lovelace-card], [data-menu-camera], [data-menu-light], [data-menu-temperature]").forEach((input) => input.addEventListener("change", () => {
    const card = input.closest<HTMLElement>("[data-menu-card]");
    const picker = input.closest("details[data-menu-picker]");
    picker?.querySelector(".tile-add-warning")?.remove();
    const current = readMenuProfiles();
    const menu = current.find((item) => item.id === card?.dataset.menuCard);
    if (!menu) return;
    const kind = input.hasAttribute("data-menu-camera") ? "camera" : input.hasAttribute("data-menu-light") ? "light"
      : input.hasAttribute("data-menu-temperature") ? "sensor" : "card";
    if (input.checked) {
      const id = `${kind}:${input.value}`;
      const canvas = root.querySelector<HTMLElement & { getGridPlacement(): { rows: number; columns: number; positions: Record<string, CanvasPosition> } | undefined }>(".runtime-preview-content echo-menu-canvas");
      const grid = menu.id === state.selectedMenuId ? canvas?.getGridPlacement() : undefined;
      const reject = (message: string) => {
        input.checked = false;
        const warning = document.createElement("p");
        warning.className = "tile-add-warning";
        warning.setAttribute("role", "alert");
        warning.textContent = message;
        input.closest("label")?.after(warning);
      };
      if (!grid) {
        reject("The menu preview is loading. Try adding the tile again.");
        return;
      }
      const occupied = Object.values(grid.positions);
      const maxRows = menu.content_overflow === "scroll" ? grid.rows + 1 : Math.max(1, menu.rows || grid.rows);
      let free: CanvasPosition | undefined;
      for (let row = 1; row <= maxRows && !free; row++) {
        for (let column = 1; column <= grid.columns; column++) {
          if (occupied.some((tile) => row >= tile.row && row < tile.row + tile.height && column >= tile.column && column < tile.column + tile.width)) continue;
          free = { row, column, width: 1, height: 1 };
          break;
        }
      }
      if (!free) {
        reject("No room for this tile. Add grid rows or columns, or change Content below menu to Scrollable.");
        return;
      }
      if (occupied.length || menu.rows || menu.columns || menu.layout_mode === "manual") {
        menu.canvas_layouts = { ...menu.canvas_layouts, ...grid.positions, [id]: free };
        menu.canvas_order = [...new Set([...(menu.canvas_order || []), ...Object.keys(grid.positions), id])];
        menu.layout_mode = "manual";
        menu.columns = grid.columns;
      }
    }
    if (kind === "card") menu.lovelace_card_layouts = cardLayoutsFor(menu.lovelace_card_ids || [], menu.lovelace_card_layouts);
    rememberPickers();
    applyDraft(current);
  }));
}

export function bindMenuOrdering(
  root: ShadowRoot, { readMenuProfiles, emit, rememberPickers }: MenuActions,
  filterArea: (menuId: string, value: string) => void,
) {
  root.querySelectorAll<HTMLSelectElement>("[data-menu-destination]").forEach((select) => select.addEventListener("change", () => {
    emit({ menus: readMenuProfiles() }, true);
  }));
  root.querySelectorAll<HTMLSelectElement>("[data-light-order]").forEach((select) => select.addEventListener("change", () => {
    const card = select.closest<HTMLElement>("[data-menu-card]");
    const menuId = card?.dataset.menuCard || "";
    const lightId = select.dataset.lightId || "";
    if (!menuId || !lightId) return;
    const menus = readMenuProfiles();
    const menu = menus.find((entry) => entry.id === menuId);
    if (!menu) return;
    menu.lights = moveCardToPosition([...(menu.lights || [])], lightId, Number(select.value) - 1);
    emit({ menus }, true);
  }));
  root.querySelectorAll<HTMLSelectElement>("[data-menu-area]").forEach((select) => select.addEventListener("change", () => {
    const card = select.closest<HTMLElement>("[data-menu-card]");
    const menuId = card?.dataset.menuCard;
    if (!menuId) return;
    rememberPickers();
    filterArea(menuId, select.value);
  }));
}

export function bindMenuList(root: ShadowRoot, state: MenuActions, openMenuCards: Record<string, boolean>) {
  const { readMenuProfiles, emit } = state;
  root.querySelectorAll<HTMLButtonElement>("[data-remove-menu]").forEach((button) => button.addEventListener("click", () => {
    const removedId = button.closest<HTMLElement>("[data-menu-card]")?.dataset.menuCard;
    const next = readMenuProfiles().filter((menu) => menu.id !== removedId);
    if (next.length) { state.selectedMenuId = next[0].id; const default_menu_id = state.defaultMenuId === removedId ? next[0].id : state.defaultMenuId || next[0].id; emit({ menus: next, default_menu_id }, true); }
  }));
  root.querySelector<HTMLButtonElement>("#add-menu")?.addEventListener("click", () => {
    const next = readMenuProfiles();
    let index = next.length + 1;
    while (next.some((menu) => menu.id === `menu-${index}`)) index += 1;
    next.push({ id: `menu-${index}`, label: `Menu ${index}`, icon: "mdi:view-dashboard", cameras: [], lights: [], temperatures: [], action: "view", destination: "" });
    state.selectedMenuId = `menu-${index}`;
    openMenuCards[`menu-${index}`] = true;
    emit({ menus: next, default_menu_id: state.defaultMenuId || next[0]?.id }, true);
    // The new menu is selected immediately; keep its settings visible even
    // if the render cycle captured the previously open menu first.
    setTimeout(() => {
      const card = state.root?.querySelector<HTMLDetailsElement>(`[data-menu-card="${CSS.escape(`menu-${index}`)}"]`);
      if (card) {
        card.open = true;
        openMenuCards[`menu-${index}`] = true;
      }
    }, 0);
  });
}
