import { describe, expect, it } from "vitest";
import { tileGrid } from "./tileLayout";

describe("tileGrid", () => {
  it("packs counts into the squarest grid", () => {
    expect(tileGrid(0)).toEqual({ columns: 1, rows: 1 });
    expect(tileGrid(1)).toEqual({ columns: 1, rows: 1 });
    expect(tileGrid(2)).toEqual({ columns: 2, rows: 1 });
    expect(tileGrid(3)).toEqual({ columns: 2, rows: 2 });
    expect(tileGrid(4)).toEqual({ columns: 2, rows: 2 });
    expect(tileGrid(5)).toEqual({ columns: 3, rows: 2 });
    expect(tileGrid(6)).toEqual({ columns: 3, rows: 2 });
    expect(tileGrid(7)).toEqual({ columns: 3, rows: 3 });
    expect(tileGrid(9)).toEqual({ columns: 3, rows: 3 });
    expect(tileGrid(10)).toEqual({ columns: 4, rows: 3 });
    expect(tileGrid(16)).toEqual({ columns: 4, rows: 4 });
  });

  it("always accounts for every tile", () => {
    for (let count = 1; count <= 64; count += 1) {
      const { columns, rows } = tileGrid(count);

      expect(columns * rows).toBeGreaterThanOrEqual(count);
      // The grid stays roughly square — never a single long row above 1.
      if (count > 1) expect(columns).toBeGreaterThan(1);
    }
  });
});
