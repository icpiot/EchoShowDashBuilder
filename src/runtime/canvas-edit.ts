import { tileRowSpan } from "../grid-size";
import type { buildCanvasItem } from "./canvas-item";

interface CanvasEditContext {
  host: EventTarget;
  canvas: HTMLElement;
  columns: number;
  rows: number;
  rowHeight: number;
  scrolling: boolean;
  getConfig: () => { header_grid?: boolean; max_item_height?: number; content_overflow?: string };
  tracks: ReturnType<typeof measureTracks>;
}

export function measureTracks(canvas: HTMLElement, columns: number) {
  const trackWidths = () => {
    const actual = getComputedStyle(canvas).gridTemplateColumns.split(/\s+/).map((value) => parseFloat(value)).filter(Number.isFinite).slice(0, columns);
    if (actual.length === columns) return actual;
    const bounds = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    const gap = parseFloat(style.columnGap) || 0;
    const inner = bounds.width - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - gap * (columns - 1);
    return Array.from({ length: columns }, () => inner / columns);
  };
  const columnOffset = (column: number) => {
    const widths = trackWidths();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
    return widths.slice(0, Math.max(0, column - 1)).reduce((sum, width) => sum + width, 0) + Math.max(0, column - 1) * gap;
  };
  const spanPixelWidth = (column: number, span: number) => {
    const widths = trackWidths();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
    return widths.slice(column - 1, column - 1 + span).reduce((sum, width) => sum + width, 0) + Math.max(0, span - 1) * gap;
  };
  const columnForPoint = (x: number) => {
    const widths = trackWidths();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
    let edge = 0;
    for (let index = 0; index < widths.length; index += 1) {
      const midpoint = edge + widths[index] / 2;
      if (x <= midpoint || index === widths.length - 1) return index + 1;
      edge += widths[index] + gap;
    }
    return widths.length;
  };
  return { columnOffset, spanPixelWidth, columnForPoint };
}

export function bindTileControls(
  context: CanvasEditContext,
  item: { id?: unknown; kind?: unknown },
  built: NonNullable<ReturnType<typeof buildCanvasItem>>,
) {
  const { host, canvas, columns, rows, scrolling, getConfig, tracks } = context;
  const { columnForPoint, spanPixelWidth } = tracks;
  const { wrapper, itemLabel, layout, itemWidth, itemHeight } = built;
  wrapper.style.position = "relative";
  wrapper.draggable = false;
  const settings = document.createElement("button");
  settings.type = "button";
  settings.className = "canvas-settings-cog";
  settings.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm7.43 4.98c.04-.32.07-.65.07-.98s-.03-.66-.08-.98l2.12-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.6-.22l-2.5 1.01a8 8 0 0 0-1.69-.98l-.38-2.64a.5.5 0 0 0-.5-.42h-4a.5.5 0 0 0-.5.42l-.38 2.64a8 8 0 0 0-1.69.98l-2.5-1.01a.5.5 0 0 0-.6.22l-2 3.46a.5.5 0 0 0 .12.64l2.12 1.65a7.6 7.6 0 0 0 0 1.96l-2.12 1.65a.5.5 0 0 0-.12.64l2 3.46a.5.5 0 0 0 .6.22l2.5-1.01c.51.4 1.08.73 1.69.98l.38 2.64a.5.5 0 0 0 .5.42h4a.5.5 0 0 0 .5-.42l.38-2.64c.61-.25 1.18-.58 1.69-.98l2.5 1.01a.5.5 0 0 0 .6-.22l2-3.46a.5.5 0 0 0-.12-.64l-2.11-1.65z"/></svg>';
  settings.setAttribute("aria-label", `Open ${itemLabel} settings`);
  settings.addEventListener("click", (event) => {
    event.stopPropagation();
    host.dispatchEvent(new CustomEvent("echo-builder-canvas-settings", { bubbles: true, composed: true, detail: { id: String(item.id || ""), kind: String(item.kind || "") } }));
  });
  wrapper.appendChild(settings);
  const move = document.createElement("button");
  move.type = "button";
  move.className = "canvas-move-handle";
  move.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M11 10V6H8l4-4 4 4h-3v4zm3 1h4V8l4 4-4 4v-3h-4zm-3 3v4h-3l4 4 4-4h-3v-4zm-1-3H6V8l-4 4 4 4v-3h4z"/></svg>';
  move.setAttribute("aria-label", `Move ${itemLabel}`);
  move.setAttribute("aria-description", "Drag this tile, or activate to choose a position. Keyboard users can activate and then use the arrow keys.");
  move.title = "Drag to move, or activate then choose a position";
  move.draggable = false;
  wrapper.appendChild(move);
  const handle = document.createElement("span");
  handle.className = "canvas-resize-handle";
  handle.setAttribute("role", "button");
  handle.setAttribute("aria-label", `Resize ${itemLabel}`);
  handle.setAttribute("aria-description", "Drag to resize, or use the arrow keys to resize by one grid cell.");
  handle.title = "Drag to resize; arrow keys resize by one grid cell";
  handle.tabIndex = 0;
  handle.draggable = false;
  const currentWidth = () => Math.max(1, Math.min(columns, Number(wrapper.dataset.canvasWidth) || itemWidth));
  const currentHeight = () => tileRowSpan(wrapper.dataset.canvasHeight || itemHeight, getConfig().max_item_height);
  const columnAtTile = () => {
    const explicitColumn = Number(wrapper.style.gridColumn.match(/^(\d+)\s*\//)?.[1]);
    if (explicitColumn) return Math.max(1, Math.min(columns, explicitColumn));
    const bounds = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    const gap = parseFloat(style.columnGap) || 8;
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    return Math.max(1, Math.min(columns, columnForPoint(wrapper.getBoundingClientRect().left - bounds.left - paddingLeft)));
  };
  const maxResizeHeight = getConfig().header_grid && !scrolling
    ? Math.max(1, rows - (Number(layout.row) || 1) + 1)
    : getConfig().max_item_height;
  handle.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const maxWidth = columns - columnAtTile() + 1;
    const widthBefore = currentWidth();
    const heightBefore = currentHeight();
    const width = event.key === "ArrowLeft" ? Math.max(1, widthBefore - 1) : event.key === "ArrowRight" ? Math.min(maxWidth, widthBefore + 1) : widthBefore;
    const height = event.key === "ArrowUp" ? Math.max(1, heightBefore - 1)
      : event.key === "ArrowDown" && heightBefore < tileRowSpan(heightBefore + 1, maxResizeHeight) ? heightBefore + 1 : heightBefore;
    if (width !== widthBefore || height !== heightBefore) host.dispatchEvent(new CustomEvent("echo-builder-canvas-resize", { bubbles: true, composed: true, detail: { id: String(item.id || ""), width, height } }));
  });
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const widthBefore = currentWidth();
    const heightBefore = currentHeight();
    const startX = event.clientX, startY = event.clientY;
    const tile = wrapper.getBoundingClientRect();
    const grid = canvas.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(canvas).columnGap) || 8;
    const rowGap = parseFloat(getComputedStyle(canvas).rowGap) || gap;
    const column = columnAtTile();
    const cellWidth = spanPixelWidth(column, 1);
    const rowHeight = Math.max(1, (tile.height - rowGap * (heightBefore - 1)) / heightBefore);
    const maxWidth = columns - columnAtTile() + 1;
    const resizePreview = document.createElement("div");
    resizePreview.className = "canvas-resize-preview";
    resizePreview.setAttribute("aria-hidden", "true");
    const gridBounds = canvas.getBoundingClientRect();
    const tileBounds = wrapper.getBoundingClientRect();
    resizePreview.style.left = `${tileBounds.left - gridBounds.left}px`;
    resizePreview.style.top = `${tileBounds.top - gridBounds.top}px`;
    canvas.appendChild(resizePreview);
    wrapper.setAttribute("data-canvas-selected-resize", "true");
    const dimensionsAt = (pointer: PointerEvent) => ({
      width: getConfig().header_grid
        ? Array.from({ length: maxWidth }, (_, index) => index + 1).reduce((best, span) => Math.abs(spanPixelWidth(column, span) - (tile.width + pointer.clientX - startX)) < Math.abs(spanPixelWidth(column, best) - (tile.width + pointer.clientX - startX)) ? span : best, 1)
        : Math.max(1, Math.min(maxWidth, Math.round((tile.width + pointer.clientX - startX + gap) / (cellWidth + gap)))),
      height: tileRowSpan((tile.height + pointer.clientY - startY + rowGap) / Math.max(1, rowHeight + rowGap), maxResizeHeight),
    });
    const updateResizePreview = (pointer: PointerEvent) => {
      const next = dimensionsAt(pointer);
      resizePreview.style.width = `${getConfig().header_grid ? spanPixelWidth(column, next.width) : Math.max(1, next.width * cellWidth + Math.max(0, next.width - 1) * gap)}px`;
      resizePreview.style.height = `${Math.max(1, next.height * rowHeight + Math.max(0, next.height - 1) * rowGap)}px`;
    };
    updateResizePreview(event);
    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", updateResizePreview);
    const finish = (end: PointerEvent) => {
      const { width, height } = dimensionsAt(end);
      handle.removeEventListener("pointermove", updateResizePreview);
      handle.releasePointerCapture(end.pointerId);
      if (width !== widthBefore || height !== heightBefore) host.dispatchEvent(new CustomEvent("echo-builder-canvas-resize", { bubbles: true, composed: true, detail: { id: String(item.id || ""), width, height } }));
      resizePreview.remove();
      wrapper.removeAttribute("data-canvas-selected-resize");
    };
    handle.addEventListener("pointerup", finish, { once: true });
    handle.addEventListener("pointercancel", () => {
      handle.removeEventListener("pointermove", updateResizePreview);
      resizePreview.remove();
      wrapper.removeAttribute("data-canvas-selected-resize");
    }, { once: true });
  });
  wrapper.appendChild(handle);
}

export function bindPlacement(context: CanvasEditContext) {
  const { host, canvas, columns, rows, rowHeight, scrolling, getConfig, tracks } = context;
  const { columnForPoint, spanPixelWidth, columnOffset } = tracks;
  canvas.style.position = "relative";
  const placementPreview = document.createElement("div");
  placementPreview.className = "canvas-drop-preview";
  placementPreview.setAttribute("aria-hidden", "true");
  placementPreview.hidden = true;
  canvas.appendChild(placementPreview);
  const rowGeometry = (style: CSSStyleDeclaration) => {
    const tracks = Array.from(style.gridTemplateRows.matchAll(/([\d.]+)px/g), (match) => Number(match[1]));
    const gap = parseFloat(style.rowGap) || 0;
    const fallback = tracks[tracks.length - 1] || rowHeight;
    const starts = [0];
    for (const track of tracks) starts.push(starts[starts.length - 1] + track + gap);
    const offset = (row: number) => starts[row - 1] ?? starts[tracks.length] + (row - 1 - tracks.length) * (fallback + gap);
    return {
      count: tracks.length,
      offset,
      height: (row: number, span: number) => offset(row + span) - offset(row) - gap,
      rowAt: (top: number) => Math.max(0, starts.findIndex((start) => start >= top - 0.5)) + 1,
    };
  };
  const placementAt = (source: string, clientX: number, clientY: number) => {
    const tiles = Array.from(canvas.querySelectorAll<HTMLElement>(".item"));
    const dragged = tiles.find((tile) => tile.dataset.canvasItem === source);
    if (!dragged || !source) return undefined;
    const grid = canvas.getBoundingClientRect();
    const gridStyle = getComputedStyle(canvas);
    const gap = parseFloat(gridStyle.columnGap) || 0;
    const geometry = rowGeometry(gridStyle);
    if (!geometry.count) return undefined;
    const paddingLeft = parseFloat(gridStyle.paddingLeft) || 0;
    const paddingTop = parseFloat(gridStyle.paddingTop) || 0;
    const cellWidth = spanPixelWidth(1, 1);
    const startX = grid.left + paddingLeft, startY = grid.top + paddingTop;
    const positions: Record<string, { row: number; column: number; width: number; height: number }> = {};
    for (const tile of tiles) {
      const id = tile.dataset.canvasItem || "";
      const rect = tile.getBoundingClientRect();
      positions[id] = {
        row: geometry.rowAt(rect.top - startY),
        column: Math.max(1, Math.min(columns, columnForPoint(rect.left - startX))),
        width: Math.max(1, Number(tile.style.gridColumn.match(/span (\d+)/)?.[1]) || 1),
        height: Math.max(1, Number(tile.style.gridRow.match(/span (\d+)/)?.[1]) || 1),
      };
    }
    const moving = positions[source];
    if (!moving) return undefined;
    const spanWidth = getConfig().header_grid ? spanPixelWidth(moving.column, moving.width) : moving.width * cellWidth + (moving.width - 1) * gap;
    const sameRowHeading = getConfig().header_grid && dragged.dataset.canvasKind === "menu-heading"
      ? tiles.find((tile) => {
        const target = positions[tile.dataset.canvasItem || ""];
        const rect = tile.getBoundingClientRect();
        return tile !== dragged && tile.dataset.canvasKind === "menu-heading" && target?.row === moving.row
          && clientX >= rect.left && clientX < rect.right && clientY >= rect.top && clientY < rect.bottom;
      })
      : undefined;
    const swapId = sameRowHeading?.dataset.canvasItem;
    const column = swapId ? positions[swapId].column : getConfig().header_grid
      ? Math.max(1, Math.min(columns - moving.width + 1, Array.from({ length: Math.max(1, columns - moving.width + 1) }, (_, index) => index + 1).reduce((best, candidate) => Math.abs(columnOffset(candidate) + spanPixelWidth(candidate, moving.width) / 2 - (clientX - startX)) < Math.abs(columnOffset(best) + spanPixelWidth(best, moving.width) / 2 - (clientX - startX)) ? candidate : best, 1)))
      : Math.max(1, Math.min(columns, Math.round((clientX - startX - spanWidth / 2) / (cellWidth + gap)) + 1));
    const lastRow = scrolling ? geometry.count : geometry.count - moving.height + 1;
    const distanceToRow = (row: number) => Math.abs(geometry.offset(row) + geometry.height(row, moving.height) / 2 - (clientY - startY));
    let row = 1;
    for (let candidate = 2; candidate <= lastRow; candidate++) {
      if (distanceToRow(candidate) < distanceToRow(row)) row = candidate;
    }
    if (swapId) row = moving.row;
    const destination = { ...moving, row, column };
    const swapDestination = swapId ? { ...positions[swapId], column: moving.column } : undefined;
    const fitsInGrid = (place: typeof moving) => place.column + place.width - 1 <= columns
      && (!getConfig().header_grid || getConfig().content_overflow === "scroll" || place.row + place.height - 1 <= rows);
    const overlaps = (a: typeof moving, b: typeof moving) => a.column < b.column + b.width && a.column + a.width > b.column
      && a.row < b.row + b.height && a.row + a.height > b.row;
    const fits = fitsInGrid(destination) && (!swapDestination || fitsInGrid(swapDestination));
    const occupied = Boolean(swapDestination && overlaps(destination, swapDestination)) || Object.entries(positions).some(
      ([id, place]) => id !== source && id !== swapId && (overlaps(destination, place) || Boolean(swapDestination && overlaps(swapDestination, place))),
    );
    const preview = {
      left: paddingLeft + (getConfig().header_grid ? columnOffset(column) : (column - 1) * (cellWidth + gap)),
      top: paddingTop + geometry.offset(row),
      width: getConfig().header_grid ? spanPixelWidth(column, moving.width) : spanWidth,
      height: geometry.height(row, moving.height),
    };
    return { positions, destination, swapId, swapDestination, fits, occupied, preview };
  };
  const showPlacementPreview = (source: string, clientX: number, clientY: number) => {
    const placement = placementAt(source, clientX, clientY);
    if (!placement) { placementPreview.hidden = true; return false; }
    placementPreview.hidden = false;
    placementPreview.style.left = `${placement.preview.left}px`;
    placementPreview.style.top = `${placement.preview.top}px`;
    placementPreview.style.width = `${placement.preview.width}px`;
    placementPreview.style.height = `${placement.preview.height}px`;
    placementPreview.classList.toggle("is-valid", placement.fits && !placement.occupied);
    placementPreview.classList.toggle("is-blocked", !placement.fits || placement.occupied);
    return placement.fits && !placement.occupied;
  };
  const placeTileAt = (source: string, clientX: number, clientY: number) => {
    const placement = placementAt(source, clientX, clientY);
    if (!placement || !placement.fits || placement.occupied) {
      showPlacementPreview(source, clientX, clientY);
      return false;
    }
    const { positions, destination, swapId, swapDestination } = placement;
    positions[source] = destination;
    if (swapId && swapDestination) positions[swapId] = swapDestination;
    placementPreview.hidden = true;
    host.dispatchEvent(new CustomEvent("echo-builder-canvas-place", { bubbles: true, composed: true, detail: { source, positions } }));
    return true;
  };
  let armedSource = "";
  let skipClickSource = "";
  const moveHandles = Array.from(canvas.querySelectorAll<HTMLButtonElement>(".canvas-move-handle"));
  const updateArmedState = () => moveHandles.forEach((handle) => {
    const source = handle.closest<HTMLElement>(".item")?.dataset.canvasItem || "";
    const armed = Boolean(armedSource && source === armedSource);
    handle.setAttribute("aria-pressed", String(armed));
    const tile = handle.closest<HTMLElement>(".item");
    if (armed) tile?.setAttribute("data-canvas-selected-move", "true");
    else tile?.removeAttribute("data-canvas-selected-move");
    handle.title = armed ? "Choose an empty position; use arrow keys to move, Escape to cancel" : "Drag to move, or activate then choose a position";
    handle.setAttribute("aria-description", armed ? "Choose an empty spot, or use the arrow keys to move one grid cell. Press Escape to cancel." : "Drag this tile, or activate to choose a position. Keyboard users can activate and then use the arrow keys.");
  });
  const pointerDrag: { source: string; pointerId?: number; start?: { x: number; y: number }; point?: { x: number; y: number }; moved: boolean } = { source: "", moved: false };
  moveHandles.forEach((handle) => {
    handle.tabIndex = 0;
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const tile = handle.closest<HTMLElement>(".item");
      if (!tile) return;
      pointerDrag.source = tile.dataset.canvasItem || "";
      pointerDrag.pointerId = event.pointerId;
      pointerDrag.start = { x: event.clientX, y: event.clientY };
      pointerDrag.point = pointerDrag.start;
      pointerDrag.moved = false;
      handle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    handle.addEventListener("pointermove", (event) => {
      if (!pointerDrag.source || pointerDrag.pointerId !== event.pointerId || !pointerDrag.start) return;
      pointerDrag.point = { x: event.clientX, y: event.clientY };
      pointerDrag.moved ||= Math.hypot(event.clientX - pointerDrag.start.x, event.clientY - pointerDrag.start.y) > 8;
      if (pointerDrag.moved) {
        const tile = canvas.querySelector<HTMLElement>(`.item[data-canvas-item="${CSS.escape(pointerDrag.source)}"]`);
        if (tile) tile.setAttribute("data-canvas-selected-move", "true");
        showPlacementPreview(pointerDrag.source, event.clientX, event.clientY);
        if (tile) tile.style.opacity = ".45";
      }
    });
    const clearPointerDrag = () => {
      const tile = canvas.querySelector<HTMLElement>(`.item[data-canvas-item="${CSS.escape(pointerDrag.source)}"]`);
      if (tile) { tile.style.opacity = ""; tile.removeAttribute("data-canvas-selected-move"); }
      pointerDrag.source = "";
      pointerDrag.pointerId = undefined;
      pointerDrag.start = undefined;
      pointerDrag.point = undefined;
      pointerDrag.moved = false;
    };
    handle.addEventListener("pointerup", (event) => {
      if (!pointerDrag.source || pointerDrag.pointerId !== event.pointerId) return;
      const source = pointerDrag.source;
      const point = pointerDrag.point || { x: event.clientX, y: event.clientY };
      const moved = pointerDrag.moved;
      if (moved) {
        skipClickSource = source;
        window.setTimeout(() => { if (skipClickSource === source) skipClickSource = ""; }, 0);
        if (placeTileAt(source, point.x, point.y)) {
          armedSource = "";
          updateArmedState();
        }
      }
      clearPointerDrag();
    });
    handle.addEventListener("pointercancel", () => { placementPreview.hidden = true; clearPointerDrag(); });
    handle.addEventListener("click", (event) => {
      event.stopPropagation();
      const source = handle.closest<HTMLElement>(".item")?.dataset.canvasItem || "";
      if (skipClickSource === source) { skipClickSource = ""; return; }
      armedSource = armedSource === source ? "" : source;
      placementPreview.hidden = true;
      updateArmedState();
    });
    handle.addEventListener("keydown", (event) => {
      const source = handle.closest<HTMLElement>(".item")?.dataset.canvasItem || "";
      if (!source) return;
      if (event.key === "Escape" && armedSource) {
        event.preventDefault();
        armedSource = "";
        placementPreview.hidden = true;
        updateArmedState();
        return;
      }
      if (!armedSource || source !== armedSource || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const tile = handle.closest<HTMLElement>(".item");
      const grid = canvas.getBoundingClientRect();
      const gridStyle = getComputedStyle(canvas);
      const paddingLeft = parseFloat(gridStyle.paddingLeft) || 0;
      const startY = grid.top + (parseFloat(gridStyle.paddingTop) || 0);
      const geometry = rowGeometry(gridStyle);
      if (!tile || !geometry.count) return;
      event.preventDefault();
      const rect = tile.getBoundingClientRect();
      const deltaX = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const deltaY = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      const currentColumn = Math.max(1, Math.min(columns, columnForPoint(tile.getBoundingClientRect().left - grid.left - paddingLeft)));
      const targetColumn = Math.max(1, Math.min(columns, currentColumn + deltaX));
      const targetX = deltaX ? grid.left + paddingLeft + columnOffset(targetColumn) + spanPixelWidth(targetColumn, Number(tile?.dataset.canvasWidth) || 1) / 2 : rect.left + rect.width / 2;
      const targetRow = Math.max(1, geometry.rowAt(rect.top - startY) + deltaY);
      const targetY = startY + geometry.offset(targetRow) + geometry.height(targetRow, Number(tile.dataset.canvasHeight) || 1) / 2;
      showPlacementPreview(source, targetX, targetY);
      if (placeTileAt(source, targetX, targetY)) {
        armedSource = "";
        placementPreview.hidden = true;
        updateArmedState();
      }
    });
  });
  canvas.addEventListener("click", (event) => {
    if (!armedSource) return;
    const target = event.target as Element | null;
    if (target?.closest(".item") && !getConfig().header_grid) return;
    if (placeTileAt(armedSource, event.clientX, event.clientY)) {
      armedSource = "";
      placementPreview.hidden = true;
      updateArmedState();
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!armedSource) return;
    const target = event.target as Element | null;
    if (target?.closest(".item")) { placementPreview.hidden = true; return; }
    showPlacementPreview(armedSource, event.clientX, event.clientY);
  });
}
