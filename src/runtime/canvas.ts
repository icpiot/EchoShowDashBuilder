import { MAX_CONTENT_GRID_ROWS, tileRowSpan } from "../grid-size";
import { MENU_BAR_MAX_COLUMNS } from "../menu-bar-grid";
import type { Hass, CanvasPosition } from "./ha";
import { setMenuVisibility } from "./menu-state";
import { fitMenuBarLabels } from "./header-style";
import { appendCanvasScrollbar, appendPlacementStyle, canvasMarkup } from "./canvas-style";
import { buildCanvasItem } from "./canvas-item";
import { bindPlacement, bindTileControls, measureTracks } from "./canvas-edit";

function gridTrackStarts(template: string, gap: string) {
  const starts = [0];
  for (const track of template.matchAll(/([\d.]+)px/g)) starts.push(starts[starts.length - 1] + Number(track[1]) + (parseFloat(gap) || 0));
  return starts;
}

/** A single shared canvas for mixed cameras, controls, sensors and Lovelace cards. */
export class EchoMenuCanvas extends HTMLElement {
  private config: any = {};
  private headerLabelObserver?: ResizeObserver;
  private gridGuideObserver?: ResizeObserver;
  private _hass?: Hass;
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  getGridPlacement() {
    const canvas = this.shadowRoot?.querySelector<HTMLElement>(".canvas");
    if (!canvas?.getBoundingClientRect().width) return undefined;
    const style = getComputedStyle(canvas);
    const bounds = canvas.getBoundingClientRect();
    const left = bounds.left + (parseFloat(style.paddingLeft) || 0);
    const top = bounds.top + (parseFloat(style.paddingTop) || 0);
    const columns = gridTrackStarts(style.gridTemplateColumns, style.columnGap);
    const rows = gridTrackStarts(style.gridTemplateRows, style.rowGap);
    const trackAt = (starts: number[], offset: number) => Math.max(0, starts.findIndex((start) => start >= offset - 0.5)) + 1;
    const positions: Record<string, CanvasPosition> = {};
    for (const tile of Array.from(canvas.querySelectorAll<HTMLElement>("[data-canvas-item]"))) {
      const rect = tile.getBoundingClientRect();
      positions[tile.dataset.canvasItem!] = {
        column: trackAt(columns, rect.left - left), row: trackAt(rows, rect.top - top),
        width: Number(tile.dataset.canvasWidth) || 1, height: Number(tile.dataset.canvasHeight) || 1,
      };
    }
    return { columns: columns.length - 1, rows: rows.length - 1, positions };
  }
  updateItemPositions(positions: Record<string, CanvasPosition>) {
    const items = this.config.items.map((item: any) => positions[item.id]
      ? { ...item, layout: { ...item.layout, ...positions[item.id] } } : item);
    this.config = { ...this.config, items };
    this.shadowRoot?.querySelectorAll<HTMLElement>("[data-canvas-item]").forEach((tile) => {
      const position = positions[tile.dataset.canvasItem || ""];
      if (position) {
        const area = `${position.row} / ${position.column} / span ${position.height} / span ${position.width}`;
        if (tile.style.gridArea !== area) tile.style.gridArea = area;
      }
    });
  }
  updateItemLayout(id: string, width: number, height: number): { width: number; height: number } | undefined {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    const existing = items.find((item: any) => String(item?.id || "") === id);
    const tile = this.shadowRoot?.querySelector<HTMLElement>(`.item[data-canvas-item="${CSS.escape(id)}"]`);
    if (!existing || !tile) return;

    const columns = Math.max(1, Math.min(this.config.header_grid ? MENU_BAR_MAX_COLUMNS : 10, Number(this.config.columns) || 3));
    const requestedWidth = Math.max(1, Math.min(columns, Math.round(width) || 1));
    const requestedHeight = tileRowSpan(height, this.config.max_item_height);
    const startColumn = Math.max(1, Number(tile.style.gridColumn.match(/^(\d+)\s*\//)?.[1]) || Number(existing.layout?.column) || 1);
    const startRow = Math.max(1, Number(tile.style.gridRow.match(/^(\d+)\s*\//)?.[1]) || Number(existing.layout?.row) || 1);
    const overlaps = (a: { row: number; column: number; width: number; height: number }, b: { row: number; column: number; width: number; height: number }) =>
      a.column < b.column + b.width && a.column + a.width > b.column && a.row < b.row + b.height && a.row + a.height > b.row;
    const siblingPositions: CanvasPosition[] = Array.from(this.shadowRoot?.querySelectorAll<HTMLElement>('.canvas > .item') || [])
      .filter((candidate) => candidate !== tile)
      .map((candidate) => ({
        row: Math.max(1, Number(candidate.style.gridRow.match(/^(\d+)\s*\//)?.[1]) || Number(items.find((item: any) => String(item?.id || "") === candidate.dataset.canvasItem)?.layout?.row) || 1),
        column: Math.max(1, Number(candidate.style.gridColumn.match(/^(\d+)\s*\//)?.[1]) || Number(items.find((item: any) => String(item?.id || "") === candidate.dataset.canvasItem)?.layout?.column) || 1),
        width: Math.max(1, Number(candidate.dataset.canvasWidth) || 1),
        height: Math.max(1, Number(candidate.dataset.canvasHeight) || 1),
      }));
    let nextWidth = requestedWidth;
    let nextHeight = requestedHeight;
    // A resize must never create an overlap with a camera, card, light, or sensor.
    // Prefer the largest rectangle that fits, preserving the requested width when possible.
    if (siblingPositions.some((position) => overlaps({ row: startRow, column: startColumn, width: nextWidth, height: nextHeight }, position))) {
      let found: { width: number; height: number } | undefined;
      for (let candidateHeight = requestedHeight; candidateHeight >= 1 && !found; candidateHeight--) {
        for (let candidateWidth = requestedWidth; candidateWidth >= 1; candidateWidth--) {
          const candidate = { row: startRow, column: startColumn, width: candidateWidth, height: candidateHeight };
          if (!siblingPositions.some((position) => overlaps(candidate, position))) { found = { width: candidateWidth, height: candidateHeight }; break; }
        }
      }
      if (found) { nextWidth = found.width; nextHeight = found.height; }
    }
    const nextItem = { ...existing, width: nextWidth, height: nextHeight, layout: { ...(existing.layout || {}), width: nextWidth, height: nextHeight } };
    this.config = { ...this.config, items: items.map((item: any) => item === existing ? nextItem : item) };
    tile.dataset.canvasWidth = String(nextWidth);
    tile.dataset.canvasHeight = String(nextHeight);

    const columnStart = Number(tile.style.gridColumn.match(/^(\d+)\s*\//)?.[1]);
    const rowStart = Number(tile.style.gridRow.match(/^(\d+)\s*\//)?.[1]);
    tile.style.gridColumn = columnStart ? `${columnStart} / span ${nextWidth}` : `span ${nextWidth}`;
    tile.style.gridRow = rowStart ? `${rowStart} / span ${nextHeight}` : `span ${nextHeight}`;

    const rows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(this.config.rows) || 0));
    const naturalCardSizing = this.config.builder_controls === true && this.config.content_overflow === "scroll" && rows === 0;
    const sizeCardToContent = naturalCardSizing && nextItem.kind === "card" && nextHeight === 1;
    tile.style.height = sizeCardToContent ? "auto" : "100%";
    tile.style.alignSelf = sizeCardToContent ? "start" : "";
    tile.style.overflow = sizeCardToContent ? "visible" : "hidden";

    // A resized Lovelace card may need its own width/height hints. Reconfigure
    // only that card; camera feeds and every sibling retain their live DOM.
    if (nextItem.kind === "card") {
      const child = tile.querySelector<HTMLElement & { setConfig?: (config: unknown) => void; hass?: Hass }>("[data-canvas-child]");
      if (child?.setConfig) {
        child.setConfig({ cards: [{ ...nextItem.card, width: nextWidth, height: nextHeight }], columns: 1, natural_size: sizeCardToContent, fit_size: this.config.content_overflow === "fit" });
        child.hass = this._hass;
      }
    }
    return { width: nextWidth, height: nextHeight };
  }
  set hass(value: Hass) {
    this._hass = value;
    if (this.config.header_grid) { this.refreshHeaderStats(); return; }
    this.shadowRoot?.querySelectorAll<any>("[data-canvas-child]").forEach((child) => { child.hass = value; });
  }
  private refreshHeaderStats() {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    this.shadowRoot?.querySelectorAll<HTMLElement>('.item[data-canvas-kind="menu-stat"]').forEach((tile) => {
      const item = items.find((entry: any) => String(entry?.id || "") === tile.dataset.canvasItem);
      const status = item?.status;
      const label = tile.querySelector<HTMLElement>(".header-canvas-tile > span");
      if (!status || !label) return;
      const isCallStatus = status.type === "call" || Object.prototype.hasOwnProperty.call(status, "call_device") || /^call(?:\s|$)/i.test(String(status.label || item.label || "").trim());
      const value = isCallStatus ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(new Date()) : String(this._hass?.states?.[status.entity]?.state || "—");
      const unit = status.type === "entity" ? String(this._hass?.states?.[status.entity]?.attributes?.unit_of_measurement || "") : "";
      label.textContent = `${status.label ? `${status.label} ` : ""}${value}${unit ? ` ${unit}` : ""}`;
      if (isCallStatus) label.textContent = label.textContent.replace(/\s*[—-]\s*$/, "");
    });
  }
  connectedCallback() { this.render(); }
  disconnectedCallback() {
    this.headerLabelObserver?.disconnect();
    this.gridGuideObserver?.disconnect();
  }
  private render() {
    this.headerLabelObserver?.disconnect();
    this.gridGuideObserver?.disconnect();
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const scrolling = this.config.content_overflow === "scroll";
    // Menu canvases use the same configurable grid as the builder controls.
    // The old six-column cap meant selecting 7–10 columns appeared to save,
    // but the rendered canvas silently stayed at six.
    const maxColumns = this.config.header_grid ? MENU_BAR_MAX_COLUMNS : 10;
    const columns = Math.max(1, Math.min(maxColumns, Number(this.config.columns) || 3));
    const rows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(this.config.rows) || 0));
    const rowHeight = Math.max(32, Math.min(256, Number(this.config.cell_height) || 128));
    const gridGap = Math.max(0, Math.min(16, Number(this.config.gap) || 8));
    const naturalCardSizing = this.config.builder_controls === true && scrolling && rows === 0;
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    root.innerHTML = canvasMarkup({ scrolling, columns, rowHeight, gridGap });
    const canvas = root.querySelector<HTMLElement>(".canvas")!;
    const editing = {
      host: this, canvas, columns, rows, rowHeight, scrolling,
      getConfig: () => this.config,
      tracks: measureTracks(canvas, columns),
    };
    appendPlacementStyle(root, this.config, columns, rowHeight);
    if (rows) canvas.style.gridTemplateRows = `repeat(${rows},minmax(${scrolling ? `${rowHeight}px` : "0"},1fr))`;
    if (this.config.header_grid) {
      const shell = root.querySelector<HTMLElement>(".shell")!;
      const height = rows * rowHeight + Math.max(0, rows - 1) * gridGap;
      this.style.height = `${height}px`;
      shell.style.height = `${height}px`;
      shell.style.overflowY = scrolling ? "auto" : "hidden";
      if (scrolling) appendCanvasScrollbar(root);
      canvas.style.gridAutoRows = `${rowHeight}px`;
      canvas.style.gridTemplateRows = `repeat(${rows || 1},${rowHeight}px)`;
    }
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const built = buildCanvasItem(item, this.config, columns, naturalCardSizing, this._hass);
      if (!built) continue;
      if (this.config.builder_controls) bindTileControls(editing, item, built);
      canvas.appendChild(built.wrapper);
    }
    if (this.config.builder_controls && !this.config.header_grid) {
      const drawGuide = () => {
        const computed = getComputedStyle(canvas);
        const paint = (direction: string, tracks: string, gap: string) => {
          let position = 0;
          const gutter = parseFloat(gap) || 0;
          const color = "rgba(3,169,244,.32)";
          const stops = [`${color} 0 1px`];
          for (const track of tracks.matchAll(/([\d.]+)px/g)) {
            const end = position + Number(track[1]);
            if (end > position + 1) stops.push(`transparent ${position + 1}px ${end - 1}px`, `${color} ${end - 1}px ${end}px`);
            position = end + gutter;
            if (gutter) stops.push(`transparent ${end}px ${position}px`, `${color} ${position}px ${position + 1}px`);
          }
          return `linear-gradient(to ${direction}, ${stops.join(", ")})`;
        };
        canvas.style.backgroundImage = [
          paint("right", computed.gridTemplateColumns, computed.columnGap),
          paint("bottom", computed.gridTemplateRows, computed.rowGap),
        ].join(", ");
      };
      this.gridGuideObserver = new ResizeObserver(drawGuide);
      this.gridGuideObserver.observe(canvas);
      canvas.querySelectorAll(".item").forEach((tile) => this.gridGuideObserver?.observe(tile));
    }
    if (this.config.header_grid) {
      const fitHeaderLabels = () => fitMenuBarLabels(canvas, ".kind-heading, .kind-stat");
      this.headerLabelObserver = new ResizeObserver(fitHeaderLabels);
      this.headerLabelObserver.observe(canvas);
      requestAnimationFrame(fitHeaderLabels);
    }
    if (this.config.builder_controls) bindPlacement(editing);
  }
}
