import type { EchoDashboardConfig, EchoMenuBarLayout } from "./dashboard-strategy";
import { tileRowSpan } from "./grid-size";

export const MENU_BAR_MAX_COLUMNS = 30;
export const MENU_BAR_MAX_ROWS = 4;

export function menuBarLayoutKey(config: Pick<EchoDashboardConfig, "menus" | "menu_statuses" | "menu_toggles" | "menu_bar_layout">) {
  const ids = [
    ...(config.menu_statuses || []).map((status, index) => `status:${status.id || `status-${index + 1}`}`),
    ...(config.menus || []).map((menu) => `menu:${menu.id}`),
    ...(config.menu_toggles || []).filter((toggle) => toggle.state_entity?.trim()).map((toggle, index) => `toggle:${toggle.id || `toggle-${index + 1}`}`),
  ];
  const layout = config.menu_bar_layout || {};
  const { columns, rows, positions } = menuBarGrid(ids, layout);
  return JSON.stringify([columns, rows, layout.overflow === "scroll", ids.sort().map((id) => [id, positions[id]])]);
}

export function menuBarGrid(ids: string[], layout: EchoMenuBarLayout, firstId?: string) {
  const columns = Math.max(1, Math.min(MENU_BAR_MAX_COLUMNS, Math.round(Number(layout.columns)) || ids.length));
  const positions: Record<string, { row: number; column: number; width: number; height: number }> = {};
  const occupied = new Set<string>();
  const entries = ids.map((id) => {
    const saved = layout.item_layouts?.[id];
    const width = Math.max(1, Math.min(columns, Math.round(Number(saved?.width)) || 1));
    const height = tileRowSpan(saved?.height, MENU_BAR_MAX_ROWS);
    return { id, width, height, row: Math.round(Number(saved?.row)) || 0, column: Math.round(Number(saved?.column)) || 0 };
  });
  const reserve = (entry: typeof entries[number], row: number, column: number) => {
    const cells: string[] = [];
    for (let y = row; y < row + entry.height; y++) {
      for (let x = column; x < column + entry.width; x++) cells.push(`${y}:${x}`);
    }
    if (cells.some((cell) => occupied.has(cell))) return false;
    cells.forEach((cell) => occupied.add(cell));
    positions[entry.id] = { row, column, width: entry.width, height: entry.height };
    return true;
  };
  const first = entries.find((entry) => entry.id === firstId);
  const ordered = first ? [first, ...entries.filter((entry) => entry !== first)] : entries;
  for (const entry of ordered) {
    if (entry.row > 0 && entry.column > 0) reserve(entry, entry.row, Math.min(entry.column, columns - entry.width + 1));
  }
  for (const entry of entries) {
    for (let row = 1; !positions[entry.id]; row++) {
      for (let column = 1; column <= columns - entry.width + 1; column++) {
        if (reserve(entry, row, column)) break;
      }
    }
  }
  const occupiedRows = Object.values(positions).reduce((last, { row, height }) => Math.max(last, row + height - 1), 1);
  const rows = tileRowSpan(Number(layout.rows) || occupiedRows, MENU_BAR_MAX_ROWS);
  return { columns, rows, positions };
}
