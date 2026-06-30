import { describe, expect, it } from 'vitest';
import type { TableNode } from '../types';
import {
  ER_AUTO_LAYOUT_CONFIG,
  buildErAutoLayout,
  buildErAutoLayoutViewport,
} from './er-canvas-layout';

function createTableNode(id: string, columnCount: number): TableNode {
  return {
    id,
    type: 'table',
    position: { x: 0, y: 0 },
    data: {
      tableName: id,
      columns: Array.from({ length: columnCount }, (_, index) => ({
        name: `column_${index + 1}`,
        type: 'VARCHAR',
      })),
    },
  };
}

describe('er-canvas-layout', () => {
  it('uses the tallest table in a row to place the next row', () => {
    const largeTable = createTableNode('ai_logs', 20);
    const smallTable = createTableNode('users', 3);
    const nextRowTable = createTableNode('goods', 4);
    const result = buildErAutoLayout([largeTable, smallTable, nextRowTable], {
      viewportSize: { width: 1200, height: 800 },
    });

    expect(result.columnCount).toBe(2);
    const largePosition = result.positions.get(largeTable.id)!;
    const nextRowPosition = result.positions.get(nextRowTable.id)!;
    const largeSize = result.sizes.get(largeTable.id)!;

    expect(nextRowPosition.y).toBeGreaterThanOrEqual(
      largePosition.y + largeSize.height + ER_AUTO_LAYOUT_CONFIG.rowGap,
    );
  });

  it('prefers measured node size over fallback estimates', () => {
    const first = createTableNode('first', 1);
    const second = createTableNode('second', 1);
    const third = createTableNode('third', 1);
    const result = buildErAutoLayout([first, second, third], {
      viewportSize: { width: 1600, height: 900 },
      measurements: [
        { id: first.id, measured: { width: 520, height: 400 } },
        { id: second.id, width: 380, height: 80 },
        { id: third.id, width: 380, height: 80 },
      ],
    });

    expect(result.columnCount).toBe(2);
    expect(result.sizes.get(first.id)).toEqual({ width: 520, height: 400 });
    expect(result.positions.get(third.id)!.y).toBeGreaterThanOrEqual(
      result.positions.get(first.id)!.y + 400 + ER_AUTO_LAYOUT_CONFIG.rowGap,
    );
  });

  it('keeps layout away from the top and left chrome', () => {
    const result = buildErAutoLayout([createTableNode('users', 2)], {
      viewportSize: { width: 900, height: 600 },
    });
    const position = result.positions.get('users')!;

    expect(position.x).toBeGreaterThanOrEqual(ER_AUTO_LAYOUT_CONFIG.safeMarginLeft);
    expect(position.y).toBeGreaterThanOrEqual(ER_AUTO_LAYOUT_CONFIG.safeMarginTop);
    expect(position.x % ER_AUTO_LAYOUT_CONFIG.gridSize).toBe(0);
    expect(position.y % ER_AUTO_LAYOUT_CONFIG.gridSize).toBe(0);
  });

  it('uses balanced multi-column layout for multi-table canvases', () => {
    const nodes = Array.from({ length: 12 }, (_, index) => createTableNode(`table_${index}`, 2));

    expect(
      buildErAutoLayout(nodes, { viewportSize: { width: 700, height: 600 } }).columnCount,
    ).toBeGreaterThanOrEqual(2);
    expect(
      buildErAutoLayout(nodes, { viewportSize: { width: 2200, height: 1000 } }).columnCount,
    ).toBe(4);
    expect(
      buildErAutoLayout([createTableNode('single_table', 2)], {
        viewportSize: { width: 700, height: 600 },
      }).columnCount,
    ).toBe(1);
  });

  it('returns positions only for the nodes passed into the visible layout set', () => {
    const result = buildErAutoLayout([
      createTableNode('visible_a', 2),
      createTableNode('visible_b', 2),
    ]);

    expect([...result.positions.keys()]).toEqual(['visible_a', 'visible_b']);
    expect(result.positions.has('hidden')).toBe(false);
  });

  it('builds a viewport that keeps the graph inside the bottom drawer safe area', () => {
    const result = buildErAutoLayout(
      [createTableNode('users', 8), createTableNode('ai_logs', 18)],
      {
        viewportSize: { width: 1200, height: 900 },
        hasBottomDrawer: true,
      },
    );
    const viewport = buildErAutoLayoutViewport({
      bounds: result.bounds,
      viewportSize: { width: 1200, height: 900 },
      safeMargins: result.safeMargins,
      maxZoom: 1,
    })!;

    const screenBottom = viewport.y + (result.bounds!.y + result.bounds!.height) * viewport.zoom;
    expect(screenBottom).toBeLessThanOrEqual(
      900 - ER_AUTO_LAYOUT_CONFIG.safeMarginBottomWithDrawer,
    );
  });
});
