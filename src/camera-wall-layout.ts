import { tileRowSpan } from "./grid-size";

export type CameraWallItem = { span?: number; height?: number };

export type CameraWallLayout = {
  columns: number;
  rowHeight: number;
  rows: number;
  spans: number[];
};

/** The same virtual grid is used by the Echo wall and the builder arranger. */
export function cameraWallLayout(
  cameras: CameraWallItem[],
  width: number,
  height: number,
  requestedColumns = 0,
  minimumWidth = 180,
  compact = false,
  gap = 6,
): CameraWallLayout | undefined {
  if (!cameras.length) return undefined;
  const maxColumns = requestedColumns > 0
    ? Math.max(1, Math.min(cameras.length, Math.floor(requestedColumns)))
    : Math.min(cameras.length, Math.max(1, Math.floor((width + gap) / (minimumWidth + gap))));
  const spansFor = (columns: number) => {
    const spans = cameras.map((camera) => Math.min(columns, Math.max(1, Number(camera.span) || 1)));
    let occupied = 0;
    for (const span of spans) {
      if (occupied + span > columns) occupied = 0;
      occupied += span;
      if (occupied === columns) occupied = 0;
    }
    if (!compact && occupied > 0) spans[spans.length - 1] += columns - occupied;
    return spans;
  };
  let best: (CameraWallLayout & { score: number }) | undefined;
  const candidates = requestedColumns > 0 ? [maxColumns] : Array.from({ length: maxColumns }, (_, index) => index + 1);
  for (const columns of candidates) {
    const spans = spansFor(columns);
    let rows = 0;
    let occupied = 0;
    let rowHeight = 1;
    spans.forEach((span, index) => {
      const tileHeight = tileRowSpan(cameras[index].height);
      if (occupied + span > columns) { rows += rowHeight; occupied = 0; rowHeight = 1; }
      occupied += span;
      rowHeight = Math.max(rowHeight, tileHeight);
      if (occupied === columns) { rows += rowHeight; occupied = 0; rowHeight = 1; }
    });
    if (occupied > 0) rows += rowHeight;
    rows = Math.max(1, rows);
    const tileWidth = (width - gap * (columns - 1)) / columns;
    const tileHeight = (height - gap * (rows - 1)) / rows;
    // Always return a deterministic layout, even when a bounded preview makes
    // the rows shorter than the normal readability target.  Returning no
    // candidate here makes the card fall back to implicit CSS placement,
    // which clips later cameras and can overlap a wide/tall tile.
    const imageWidth = Math.min(tileWidth, tileHeight * 16 / 9);
    const imageHeight = Math.min(tileHeight, tileWidth * 9 / 16);
    const score = imageWidth * imageHeight;
    if (!best || score > best.score) best = { columns, rowHeight: tileHeight, rows, spans, score };
  }
  return best && { columns: best.columns, rowHeight: best.rowHeight, rows: best.rows, spans: best.spans };
}
