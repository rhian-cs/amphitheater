/**
 * Tile grid geometry as a pure function (task 4c): N shares pack into
 * the squarest grid — 4 shares read better as 2×2 than 1×4, and one
 * share takes the whole row. Extracted so layout is testable without
 * rendering a single video element.
 */
export type TileGrid = { columns: number; rows: number };

export function tileGrid(count: number): TileGrid {
  // Zero shares never reaches the grid (the empty state renders
  // instead), but the function stays total: one cell, harmlessly.
  if (count <= 1) return { columns: 1, rows: 1 };

  const columns = Math.ceil(Math.sqrt(count));

  return { columns, rows: Math.ceil(count / columns) };
}
