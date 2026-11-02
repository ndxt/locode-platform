import { describe, expect, it } from 'vitest';
import { normalizeFlowDocument } from './flow-document';

describe('omitted deadline settings', () => {
  it('normalizes imported edges with the same defaults as newly created edges', () => {
    const document = normalizeFlowDocument({
      nodes: [],
      edges: [
        { id: 'default', startNodeId: 'a', endNodeId: 'b', properties: {} },
        {
          id: 'explicit',
          startNodeId: 'b',
          endNodeId: 'c',
          properties: { limitType: 'F', timeLimit: '1D' },
        },
      ],
    });
    expect(document.edges[0].properties.limitType).toBe('I');
    expect(document.edges[1].properties).toMatchObject({ limitType: 'F', timeLimit: '1D' });
  });
});
