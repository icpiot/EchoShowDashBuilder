export const MAX_CONTENT_GRID_ROWS = 12;

export function tileRowSpan(value: unknown, maxRows = MAX_CONTENT_GRID_ROWS): number {
  return Math.max(1, Math.min(maxRows, Math.round(Number(value)) || 1));
}
