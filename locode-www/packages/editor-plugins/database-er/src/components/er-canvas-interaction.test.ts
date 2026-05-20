import { describe, expect, it } from 'vitest';
import { buildErEmphasizedEdgeIds, shouldUpdateErMinimap } from './er-canvas-interaction';

describe('er-canvas-interaction', () => {
  it('matches hovered edge and column handles when the canvas is idle', () => {
    const edgeIds = buildErEmphasizedEdgeIds({
      edges: [
        {
          id: 'edge-user-role',
          source: 'users',
          target: 'roles',
          sourceHandle: 'source-ROLE_ID',
          targetHandle: 'target-ID',
        },
        {
          id: 'edge-order-user',
          source: 'orders',
          target: 'users',
          sourceHandle: 'source-USER_ID',
          targetHandle: 'target-ID',
        },
      ],
      hoveredColumn: { nodeId: 'users', columnName: 'ID' },
      hoveredEdgeId: 'edge-user-role',
      isCanvasInteracting: false,
    });

    expect([...edgeIds].sort()).toEqual(['edge-order-user', 'edge-user-role']);
  });

  it('does not emphasize hovered edges or columns while the canvas is interacting', () => {
    const edgeIds = buildErEmphasizedEdgeIds({
      edges: [
        {
          id: 'edge-user-role',
          source: 'users',
          target: 'roles',
          sourceHandle: 'source-ROLE_ID',
          targetHandle: 'target-ID',
        },
      ],
      hoveredColumn: { nodeId: 'roles', columnName: 'ID' },
      hoveredEdgeId: 'edge-user-role',
      isCanvasInteracting: true,
    });

    expect(edgeIds.size).toBe(0);
  });

  it('updates the minimap only while the canvas is idle', () => {
    expect(shouldUpdateErMinimap(false)).toBe(true);
    expect(shouldUpdateErMinimap(true)).toBe(false);
  });
});
