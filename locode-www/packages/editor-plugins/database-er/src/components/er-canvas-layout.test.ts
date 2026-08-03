import { describe, expect, it } from 'vitest';
import type { RelationEdge, TableNode } from '../types';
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

function createRelationEdge(id: string, source: string, target: string): RelationEdge {
  return {
    id,
    type: 'relation',
    source,
    target,
  };
}

function intersects(
  first: { x: number; y: number; width: number; height: number },
  second: { x: number; y: number; width: number; height: number },
) {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  );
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

  it('uses relation edges to place parent tables before child tables', () => {
    const account = createTableNode('account', 4);
    const order = createTableNode('order', 8);
    const item = createTableNode('item', 6);
    const result = buildErAutoLayout([account, order, item], {
      viewportSize: { width: 1200, height: 800 },
      edges: [
        createRelationEdge('rel-account-order', account.id, order.id),
        createRelationEdge('rel-order-item', order.id, item.id),
      ],
    });

    expect(result.positions.get(account.id)!.x).toBeLessThan(result.positions.get(order.id)!.x);
    expect(result.positions.get(order.id)!.x).toBeLessThan(result.positions.get(item.id)!.x);
  });

  it('lays out disconnected relation components without overlap', () => {
    const nodes = [
      createTableNode('account', 6),
      createTableNode('order', 6),
      createTableNode('product', 6),
      createTableNode('stock', 6),
    ];
    const result = buildErAutoLayout(nodes, {
      viewportSize: { width: 1440, height: 900 },
      edges: [
        createRelationEdge('rel-account-order', 'account', 'order'),
        createRelationEdge('rel-product-stock', 'product', 'stock'),
      ],
    });

    const rects = nodes.map((node) => {
      const position = result.positions.get(node.id)!;
      const size = result.sizes.get(node.id)!;
      return { ...position, ...size };
    });

    for (let index = 0; index < rects.length; index += 1) {
      for (let nextIndex = index + 1; nextIndex < rects.length; nextIndex += 1) {
        expect(intersects(rects[index], rects[nextIndex])).toBe(false);
      }
    }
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
