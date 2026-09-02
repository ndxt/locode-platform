import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';

function node(id: string, x: number, y: number): ApplicationMapNode {
  return {
    id,
    kind: 'page',
    title: id,
    position: { x, y },
    spec: createEmptyApplicationMapNodeSpec(),
    syncStatus: 'planned',
  };
}

describe('ApplicationMapNodeSpatialIndex', () => {
  it('只返回视口和 overscan 覆盖的节点并保持插入顺序', () => {
    const index = new ApplicationMapNodeSpatialIndex([
      node('first', 700, 0),
      node('second', 0, 0),
      node('far', 10_000, 10_000),
    ]);

    expect(
      index.query({ minX: 0, minY: 0, maxX: 500, maxY: 300 }, 250).map((item) => item.id),
    ).toEqual(['first', 'second']);
    expect(
      index.query({ minX: 9_900, minY: 9_900, maxX: 10_500, maxY: 10_500 }).map((item) => item.id),
    ).toEqual(['far']);
  });

  it('单节点移动、替换和删除只更新对应分桶', () => {
    const original = node('moving', 0, 0);
    const index = new ApplicationMapNodeSpatialIndex([original, node('fixed', 2_000, 0)]);
    index.updateNodePosition('moving', { x: 1_000, y: 500 });

    expect(index.query({ minX: -10, minY: -10, maxX: 300, maxY: 200 })).toEqual([]);
    expect(index.query({ minX: 900, minY: 400, maxX: 1_400, maxY: 800 })[0]).toMatchObject({
      id: 'moving',
      position: { x: 1_000, y: 500 },
    });

    const replaced = { ...index.get('moving')!, title: '替换后的引用' };
    index.upsertNode(replaced);
    expect(index.get('moving')).toBe(replaced);
    index.removeNode('moving');
    expect(index.size).toBe(1);
    expect(index.query({ minX: 900, minY: 400, maxX: 1_400, maxY: 800 })).toEqual([]);
  });

  it('把屏幕 viewport 正确转换为逻辑坐标', () => {
    const index = new ApplicationMapNodeSpatialIndex([
      node('visible', 1_000, 500),
      node('outside', 3_000, 500),
    ]);

    expect(
      index
        .queryViewport({ x: -500, y: -250, zoom: 0.5 }, { width: 600, height: 400 }, 0)
        .map((item) => item.id),
    ).toEqual(['visible']);
  });

  it('3 万节点的默认索引成员数量保持线性且局部查询不返回全图', () => {
    const nodes = Array.from({ length: 30_000 }, (_, index) =>
      node(`node-${index}`, (index % 300) * 400, Math.floor(index / 300) * 240),
    );
    const index = new ApplicationMapNodeSpatialIndex(nodes);
    const stats = index.getStats();

    expect(stats.nodeCount).toBe(30_000);
    expect(stats.maximumMembershipsPerNode).toBeLessThanOrEqual(4);
    expect(stats.membershipCount).toBeLessThanOrEqual(120_000);
    expect(index.query({ minX: 0, minY: 0, maxX: 1_000, maxY: 800 }).length).toBeLessThan(20);
  });
});
