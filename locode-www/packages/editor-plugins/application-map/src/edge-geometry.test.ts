import { describe, expect, it } from 'vitest';
import {
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapGraph,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import {
  APPLICATION_MAP_FEATURE_ROW_HEIGHT,
  APPLICATION_MAP_MENU_ROW_HEIGHT,
  APPLICATION_MAP_SURFACE_COLLAPSED_HEIGHT,
  getApplicationMapEdgeGeometry,
  getApplicationMapFeatureAnchorY,
  getApplicationMapMenuItemAnchorY,
  getApplicationMapNodeSize,
} from './edge-geometry';
import { calculateApplicationMapLayout } from './layout';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';

function surface(id: string, featureCount: number, collapsed?: boolean): ApplicationMapNode {
  return {
    id,
    kind: 'surface',
    surfaceKind: 'page',
    title: id,
    descriptionMarkdown: '',
    position: { x: 0, y: 0 },
    features: Array.from({ length: featureCount }, (_, index) => ({
      ...createEmptyApplicationMapFeaturePoint(`${id}-feature-${index}`),
      title: `功能 ${index + 1}`,
    })),
    syncStatus: 'planned',
    ...(collapsed === undefined ? {} : { collapsed }),
  };
}

describe('application map dynamic node geometry', () => {
  it.each([0, 1, 5, 6, 50])('defaults %i features to expanded dynamic height', (count) => {
    const expanded = surface('page', count);
    const collapsed = surface('page', count, true);
    expect(getApplicationMapNodeSize(expanded).height).toBeGreaterThan(
      APPLICATION_MAP_SURFACE_COLLAPSED_HEIGHT,
    );
    expect(getApplicationMapNodeSize(collapsed).height).toBe(
      APPLICATION_MAP_SURFACE_COLLAPSED_HEIGHT,
    );
    if (count > 1) {
      expect(getApplicationMapNodeSize(expanded).height).toBeGreaterThanOrEqual(
        getApplicationMapNodeSize(surface('smaller', count - 1)).height +
          APPLICATION_MAP_FEATURE_ROW_HEIGHT,
      );
    }
  });

  it('anchors each outgoing cable to its exact expanded feature row', () => {
    const source = surface('source', 6);
    const target = { ...surface('target', 0), position: { x: 500, y: 100 } };
    if (source.kind !== 'surface') throw new Error('surface expected');
    const anchors = source.features.map((feature) =>
      getApplicationMapFeatureAnchorY(source, feature.id),
    );
    expect(new Set(anchors).size).toBe(6);
    expect(anchors[1]! - anchors[0]!).toBe(APPLICATION_MAP_FEATURE_ROW_HEIGHT);
    const geometry = getApplicationMapEdgeGeometry(
      {
        id: 'edge',
        source: source.id,
        target: target.id,
        sourceFeatureId: source.features[4]!.id,
        relation: 'opens',
        origin: 'manual',
      },
      new Map([
        [source.id, source],
        [target.id, target],
      ]),
    );
    expect(geometry?.source.y).toBe(anchors[4]);
    expect(
      getApplicationMapFeatureAnchorY({ ...source, collapsed: true }, source.features[4]!.id),
    ).toBe(APPLICATION_MAP_SURFACE_COLLAPSED_HEIGHT / 2);
  });

  it('anchors menu routes to the exact ordered menu-item row', () => {
    const menu: ApplicationMapNode = {
      id: 'menu',
      kind: 'menu',
      title: 'Web 菜单',
      descriptionMarkdown: '',
      position: { x: 100, y: 40 },
      items: [
        {
          id: 'root',
          title: '会议管理',
          descriptionMarkdown: '',
          origin: 'manual',
          syncStatus: 'planned',
        },
        {
          id: 'list',
          parentItemId: 'root',
          title: '会议列表',
          descriptionMarkdown: '',
          origin: 'manual',
          syncStatus: 'planned',
        },
      ],
      syncStatus: 'planned',
    };
    const target = { ...surface('target', 0), position: { x: 500, y: 100 } };
    const rootY = getApplicationMapMenuItemAnchorY(menu, 'root');
    const listY = getApplicationMapMenuItemAnchorY(menu, 'list');
    expect(listY - rootY).toBe(APPLICATION_MAP_MENU_ROW_HEIGHT);
    expect(
      getApplicationMapEdgeGeometry(
        {
          id: 'menu-route',
          source: menu.id,
          target: target.id,
          sourceMenuItemId: 'list',
          relation: 'routes',
          origin: 'manual',
        },
        new Map([
          [menu.id, menu],
          [target.id, target],
        ]),
      )?.source,
    ).toEqual({ x: menu.position.x + getApplicationMapNodeSize(menu).width, y: 40 + listY });
  });

  it('uses the same dynamic size for layout and spatial queries', () => {
    const graph = createEmptyApplicationMapGraph('geometry');
    const root: ApplicationMapNode = {
      id: 'application',
      kind: 'application',
      title: '应用',
      descriptionMarkdown: '',
      position: { x: 0, y: 0 },
      syncStatus: 'planned',
    };
    const short = surface('short', 1);
    const tall = surface('tall', 50);
    graph.nodes = [root, short, tall];
    graph.edges = [
      {
        id: 'short-edge',
        source: root.id,
        target: short.id,
        relation: 'contains',
        origin: 'manual',
      },
      { id: 'tall-edge', source: root.id, target: tall.id, relation: 'contains', origin: 'manual' },
    ];
    const result = calculateApplicationMapLayout(graph, 'horizontal');
    const shortPosition = result.positions.find((position) => position.id === short.id)!;
    const tallPosition = result.positions.find((position) => position.id === tall.id)!;
    const [top, bottom] =
      shortPosition.y < tallPosition.y
        ? [
            { node: short, position: shortPosition },
            { node: tall, position: tallPosition },
          ]
        : [
            { node: tall, position: tallPosition },
            { node: short, position: shortPosition },
          ];
    expect(bottom.position.y).toBeGreaterThanOrEqual(
      top.position.y + getApplicationMapNodeSize(top.node).height + 44,
    );

    const positionedTall = { ...tall, position: { x: 100, y: 200 } };
    const index = new ApplicationMapNodeSpatialIndex([positionedTall]);
    const height = getApplicationMapNodeSize(positionedTall).height;
    expect(
      index.query({ minX: 110, minY: 200 + height - 2, maxX: 120, maxY: 200 + height + 2 }),
    ).toHaveLength(1);
  });
});
