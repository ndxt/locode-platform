import { describe, expect, it } from 'vitest';
import { validateEdgeDeadlineProperties, validateFlowNodeProperties } from './flow-validation';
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

  it('uses the existing no-deadline node default while requiring explicitly enabled deadlines', () => {
    const properties = { optCode: 'page', optType: 'S', roleType: 'NO' };
    expect(validateFlowNodeProperties('commonly', properties)).toEqual([]);
    expect(
      validateFlowNodeProperties('commonly', { ...properties, limitType: 'F' }),
    ).toContainEqual({ field: 'timeLimit', message: '请输入期限设置' });
  });

  it('uses the ignored-edge deadline default without weakening explicit deadline validation', () => {
    expect(validateEdgeDeadlineProperties({})).toEqual([]);
    expect(validateEdgeDeadlineProperties({ limitType: 'N' })).toEqual([]);
    expect(validateEdgeDeadlineProperties({ limitType: 'I' })).toEqual([]);
    expect(validateEdgeDeadlineProperties({ limitType: 'F', transName: 'next' })).toContainEqual({
      field: 'timeLimit',
      message: '请输入连线（next）的期限设置',
    });
    expect(validateEdgeDeadlineProperties({ limitType: 'F', timeLimit: '1D' })).toEqual([]);
  });
});
